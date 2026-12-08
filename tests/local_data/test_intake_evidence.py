"""Native Intake evidence tests use only generated originals and local receipts."""
import json
from pathlib import Path
import sqlite3
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch
from urllib.parse import urlencode

from tools.local_data import intake, manage
from tools.local_data.intake_studio import acceptance, dataset_evidence, intake_evidence
from tools.local_data.intake_studio.intake_server import Store
from tests.local_data.test_intake_studio_handoff import PNG, fake_extract


class IntakeEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name).resolve()
        self.root = self.base / "working"
        manage.init_store(self.root)
        self.store = Store(self.base / "studio", self.base / "runtime", kfm_root=self.root,
                           pipeline_lock=self.base / "pipeline.lock")
        with patch("tools.local_data.intake_studio.intake_server.subprocess.run", side_effect=fake_extract):
            self.record, _ = self.store.ingest("synthetic-history.png", PNG)

    def ready(self, record=None):
        r = record or self.record
        return self.store.review(r["id"], {"version": r["version"], **r["review"],
            "source": "SYNTHETIC PRIVATE PROVENANCE", "title": "SYNTHETIC PRIVATE TITLE",
            "reviewer": "SYNTHETIC PRIVATE REVIEWER", "description": "SYNTHETIC PRIVATE DESCRIPTION",
            "rights": "Owned by me", "sensitivity": "Public", "domain": "archaeology",
            "surface": "Reference library", "decision": "Ready for integration review"})

    def capture(self, record=None):
        r = self.ready(record)
        return self.store.send(r["id"], {"version": r["version"]})[0]

    def view(self, record=None, **kwargs):
        r = record or self.record
        return intake_evidence.record_view(self.store, r["id"], **kwargs)

    def request(self, params, method="GET", role="admin", allowed=True, store=None):
        request = SimpleNamespace(path=acceptance.PREFIX + "/intake?" + urlencode(params),
            guard=Mock(return_value=allowed), principal={"role": role}, respond=Mock())
        acceptance.dispatch(request, method, store or self.store)
        return request.respond

    def test_integrity_plan_is_metadata_only_and_requires_exact_selection(self):
        sent = self.capture()
        key = sent["transfer"]["reviewSha256"]
        pointer = self.view(sent)["integrityPlan"]
        self.assertFalse(pointer["executionEnabled"])
        self.assertFalse(any(scope["selectionMatched"] for scope in pointer["scopes"]))
        exact = self.view(sent, sha=sent["sha256"], revision=sent["version"], review=key)["integrityPlan"]
        self.assertEqual(exact["mode"], "metadata-only")
        self.assertEqual(exact["release"], "HOLD")
        self.assertTrue(all(scope["selectionMatched"] for scope in exact["scopes"]))
        self.assertEqual(exact["scopes"][2]["payloadBytes"], 2 * sent["size"])

    def test_unsent_original_metadata_only_no_rewrite(self):
        r = self.ready()
        db = self.store.root / "intake.sqlite"
        before = db.read_bytes()
        with patch.object(self.store, "get", side_effect=AssertionError("native mutable read")), \
                patch.object(self.store, "save", side_effect=AssertionError("must never save")):
            value = self.view(r, sha=r["sha256"], revision=r["version"])
        self.assertEqual(value["state"], "exact-record")
        self.assertEqual(value["record"]["decision"], "Ready for integration review")
        self.assertEqual(value["record"]["domain"], "archaeology")
        self.assertEqual(value["selectedHandoff"]["state"], "not-recorded")
        self.assertFalse(any(value["authority"].values()))
        body = json.dumps(value)
        for private in ("SYNTHETIC PRIVATE", "Kansas water notes", str(self.base)):
            self.assertNotIn(private, body)
        self.assertEqual(before, db.read_bytes())
        self.assertEqual(self.view()["state"], "current-pointer")

    def test_exact_native_chain_and_dataset_backlink(self):
        sent = self.capture()
        transfer = sent["transfer"]
        view = self.view(sent, sha=sent["sha256"], revision=sent["version"])
        selected = view["selectedHandoff"]
        self.assertEqual(selected["state"], "matched")
        self.assertEqual(selected["relation"], "current-captured-review")
        self.assertEqual(selected["receiptState"], "matches-record")
        self.assertEqual(selected["reviewState"], "matches-digest")
        self.assertEqual(selected["indexState"], "matches-edition")
        self.assertEqual(len(view["handoffs"]), 1)
        self.assertIn(transfer["itemId"], selected["datasetHref"])
        dataset = dataset_evidence.dataset_record(self.root, transfer["itemId"], sent["sha256"], self.store)
        origin = dataset["studioHandoff"]
        self.assertEqual(origin["state"], "matched")
        self.assertEqual(origin["receiptSha256"], selected["receiptSha256"])
        self.assertIn(transfer["reviewSha256"], origin["inspectionHref"])
        self.assertEqual(dataset["qwen"]["state"], "no-current-record")

    def test_reopened_then_new_capture_never_reassigns_old_review(self):
        first = self.capture()
        old_transfer = first["transfer"]
        changed = self.store.review(first["id"], {"version": first["version"], **first["review"],
            "source": "Corrected synthetic provenance"})
        stale = self.view(first, sha=first["sha256"], revision=first["version"])
        self.assertEqual(stale["state"], "revision-changed")
        self.assertNotIn("record", stale)
        self.assertNotIn("handoffs", stale)
        reopened = self.view(changed, sha=changed["sha256"])
        self.assertEqual(reopened["record"]["decision"], "Needs review")
        self.assertEqual(reopened["selectedHandoff"]["relation"], "historical-handoff")
        second = self.capture(changed)
        self.assertNotEqual(old_transfer["itemId"], second["transfer"]["itemId"])
        value = self.view(second, sha=second["sha256"], review=old_transfer["reviewSha256"])
        self.assertEqual(value["state"], "original-matches-current-review")
        self.assertEqual(len(value["handoffs"]), 2)
        self.assertEqual(value["selectedHandoff"]["relation"], "historical-handoff")
        self.assertIn(old_transfer["itemId"], value["selectedHandoff"]["datasetHref"])
        self.assertNotIn(second["transfer"]["itemId"], value["selectedHandoff"]["datasetHref"])
        old_item = dataset_evidence.dataset_record(self.root, old_transfer["itemId"], first["sha256"], self.store)
        self.assertEqual(old_item["studioHandoff"]["relation"], "historical-handoff")

    def test_tampered_receipt_snapshot_and_missing_index_are_distinct(self):
        sent = self.capture()
        transfer = sent["transfer"]
        review = self.root / transfer["reviewPath"]
        receipt = review.with_name("receipt.json")
        original = receipt.read_bytes()
        receipt.write_text(json.dumps({**transfer, "captureRunId": "changed"}))
        self.assertEqual(self.view(sent)["selectedHandoff"]["receiptState"], "mismatch")
        self.assertNotIn("datasetHref", self.view(sent)["selectedHandoff"])
        receipt.write_bytes(b"invalid synthetic receipt")
        self.assertEqual(self.view(sent)["selectedHandoff"]["receiptState"], "invalid")
        receipt.write_bytes(original)
        snapshot = review.read_bytes()
        review.write_bytes(snapshot + b" ")
        self.assertEqual(self.view(sent)["selectedHandoff"]["reviewState"], "mismatch")
        self.assertNotIn("datasetHref", self.view(sent)["selectedHandoff"])
        review.write_bytes(snapshot)
        with sqlite3.connect(intake.intake_dir(self.root) / "index.sqlite") as db:
            db.execute("UPDATE items SET present=0 WHERE id=?", (transfer["itemId"],))
        selected = self.view(sent)["selectedHandoff"]
        self.assertEqual(selected["receiptState"], "matches-record")
        self.assertEqual(selected["reviewState"], "matches-digest")
        self.assertEqual(selected["indexState"], "missing")
        self.assertNotIn("datasetHref", selected)

    def test_conflicting_unknown_and_invalid_path_transfers_do_not_match(self):
        sent = self.capture()
        transfer = sent["transfer"]
        conflict = {**transfer, "captureRunId": "conflicting native record"}
        sent["history"].append({"transfer": conflict})
        self.store.save(sent)
        with patch.object(intake_evidence, "read_regular", side_effect=AssertionError("must not resolve conflict")):
            view = self.view(sent, sha=sent["sha256"], review=transfer["reviewSha256"])
        self.assertEqual(view["selectedHandoff"]["state"], "conflicting-records")
        self.assertTrue(view["handoffs"][0]["conflicting"])
        sent["history"] = [{"transfer": {**transfer, "reviewPath": "../untrusted-review.json"}}]
        sent.pop("transfer")
        self.store.save(sent)
        with patch.object(intake_evidence, "read_regular", side_effect=AssertionError("invalid reference must not be opened")):
            view = self.view(sent)
        self.assertEqual(view["invalidHandoffRecords"], 1)
        self.assertEqual(view["selectedHandoff"]["state"], "invalid-records")
        self.assertEqual(self.view(sent, sha=sent["sha256"], review="f"*64)["selectedHandoff"]["state"], "review-not-found")

    def test_detached_or_unavailable_working_data_does_not_hide_inbox(self):
        sent = self.capture()
        with patch.object(self.store, "kfm_root", None):
            value = self.view(sent)
        self.assertEqual(value["record"]["name"], sent["name"])
        self.assertEqual(value["selectedHandoff"]["workspaceState"], "not-configured")
        with patch.object(self.store, "check_volume", side_effect=RuntimeError("offline")):
            self.assertEqual(self.view(sent)["selectedHandoff"]["workspaceState"], "unavailable")

    def test_query_authorization_revision_limits_and_absent_database(self):
        params = {"file": self.record["id"]}
        with patch.object(intake_evidence, "original_record", side_effect=AssertionError("denied before read")):
            for role, method, expected in (("viewer", "GET", 403), ("reviewer", "GET", 403),
                                            ("admin", "POST", 405)):
                self.assertEqual(self.request(params, method, role).call_args.args[0], expected)
            self.assertFalse(self.request(params, allowed=False).called)
            for p in ({"file": "../record"}, {**params, "sha256": "bad"}, {**params, "path": "anything"},
                      {**params, "revision": "0"}, {**params, "revision": "1"}, {**params, "review": "f"*64}):
                self.assertEqual(self.request(p).call_args.args[0], 400)
        self.assertEqual(self.request(params).call_args.args[0], 200)
        self.assertEqual(self.view(sha="0"*64)["state"], "original-changed")
        self.assertEqual(self.request({"file": "e"*32}).call_args.args[1]["state"], "not-found")
        absent = SimpleNamespace(root=self.base / "missing", kfm_root=None)
        self.assertEqual(self.request(params, store=absent).call_args.args[0], 503)
        self.assertFalse(absent.root.exists())

    def test_committed_wal_and_oversized_record_hold(self):
        identity = self.record["id"]
        path = self.store.root / "intake.sqlite"
        with sqlite3.connect(path) as db:
            db.execute("PRAGMA journal_mode=WAL")
            updated = self.store._load_record(identity)
            updated["version"] += 1
            db.execute("UPDATE files SET data=? WHERE id=?", (json.dumps(updated), identity))
            db.commit()
            self.assertEqual(self.view()["currentRevision"], updated["version"])
            with patch.object(intake_evidence, "MAX_RECORD_BYTES", 256):
                result = self.request({"file": identity})
                self.assertEqual(result.call_args.args[0], 503)
            self.assertEqual(self.view()["currentRevision"], updated["version"])

    def test_recovered_sensitivity_hold_not_rewritten(self):
        r = self.ready()
        stored = self.store._load_record(r["id"])
        stored["history"].append({"previousReview": {"description": "sacred synthetic context"}})
        self.store.save(stored)
        value = self.view(r)
        self.assertEqual(value["record"]["decision"], "Needs review")
        self.assertGreater(value["record"]["sensitivityFlagCount"], 0)
        self.assertEqual(self.store._load_record(r["id"])["review"]["decision"], "Ready for integration review")
        self.assertNotIn("sacred synthetic context", json.dumps(value))
