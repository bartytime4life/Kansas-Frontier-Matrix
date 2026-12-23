"""Read-only Studio projections over generated native evidence."""
import json
from pathlib import Path
import sqlite3
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock

from tools.local_data import ai_acceptance, intake, intake_review, intake_route, manage
from tools.local_data.intake_studio import acceptance, dataset_evidence as evidence, research
from tests.local_data.test_ai_acceptance import FakeQwen


class DatasetEvidenceTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve() / "store"
        manage.init_store(self.root)
        self.source = self.root / "data/raw/sql-feeds/fixture-feed/synthetic-water.csv"
        self.source.parent.mkdir(parents=True)
        self.source.write_text("station,river_level_m\nQA,2.4\n")
        intake.analyze(self.root)
        self.identity = intake.item_id("raw", "sql-feeds/fixture-feed/synthetic-water.csv")
        self.item = intake.get_item(self.root, self.identity)
        self.sha = self.item["sha256"]
        self.store = SimpleNamespace(root=Path(tmp.name).resolve() / "studio", kfm_root=self.root,
                                     check_volume=Mock(), qwen_model=FakeQwen.model, qwen_digest=FakeQwen.digest)

    def read(self, expected=None):
        return evidence.dataset_record(self.root, self.identity, expected, self.store)

    def capture_receipt(self, **changes):
        relative = self.source.relative_to(self.root)
        receipt = self.root / "data/receipts/ingest" / self.source.relative_to(self.root / "data/raw")
        receipt = receipt.with_name(receipt.name + ".json")
        receipt.parent.mkdir(parents=True, exist_ok=True)
        receipt.write_text(json.dumps({"format": "kfm-sql-feed-receipt-v1", "feed": "fixture-feed",
            "path": relative.as_posix(), "sha256": self.sha, "bytes": self.source.stat().st_size,
            "source_url": "https://example.test/capture?synthetic-private-query=1",
            "retrieved_at": "2026-11-28T00:00:00Z", **changes}))
        return receipt

    def fake_review(self, *, held=False):
        client = FakeQwen()
        client.hold = held
        manager = ai_acceptance.Manager(self.root, client)
        manager.start({"admin": "Fixture owner", "filters": {}, "limit": 100, "retryHeld": False})
        self.addCleanup(manager.stop.set)
        manager.thread.join(10)
        self.assertFalse(manager.thread.is_alive())
        self.assertEqual(client.calls, 1)

    def request(self, suffix, *, method="GET", role="admin", allowed=True):
        response = Mock()
        request = SimpleNamespace(path=acceptance.PREFIX + suffix, guard=Mock(return_value=allowed),
                                  principal={"role": role}, respond=response)
        acceptance.dispatch(request, method, self.store)
        return request

    def test_exact_capture_and_unreviewed_states(self):
        self.capture_receipt()
        value = self.read(self.sha)
        self.assertEqual(value["state"], "matched")
        self.assertEqual(value["indexedSha256"], self.sha)
        self.assertEqual(value["sourceReceipt"]["state"], "matches-index")
        self.assertEqual(value["operator"]["state"], "not-recorded")
        self.assertEqual(value["qwen"]["state"], "no-current-record")
        self.assertFalse(any(value["authority"].values()))
        self.assertNotIn("synthetic-private-query", json.dumps(value))
        self.assertEqual(self.read()["state"], "current-index")

    def test_capture_receipt_unavailable_is_separate_from_index_match(self):
        self.capture_receipt(sha256="0" * 64)
        value = self.read(self.sha)
        self.assertEqual(value["state"], "matched")
        self.assertEqual(value["sourceReceipt"], {"state": "not-matched"})

    def test_changed_missing_and_unknown_editions_never_return_decisions(self):
        self.fake_review()
        self.source.write_text("station,river_level_m\nQA,3.0\n")
        intake.analyze(self.root)
        changed = self.read(self.sha)
        self.assertEqual(changed["state"], "edition-changed")
        self.assertNotIn("operator", changed)
        self.assertNotIn("qwen", changed)
        self.source.unlink()
        intake.analyze(self.root)
        self.assertEqual(self.read(self.sha)["state"], "missing")
        absent = evidence.dataset_record(self.root, "e" * 32, self.sha, self.store)
        self.assertEqual(absent["state"], "not-indexed")
        self.assertNotIn("item", absent)

    def test_unhashed_index_row_cannot_establish_current_receipts(self):
        with intake.open_index(self.root) as db:
            db.execute("UPDATE items SET sha256=NULL WHERE id=?", (self.identity,))
        result = self.read()
        self.assertEqual(result["state"], "digest-unavailable")
        self.assertNotIn("qwen", result)

    def test_native_qwen_and_operator_receipts_match_and_do_not_rehash_payload(self):
        self.fake_review()
        self.capture_receipt()
        value = self.read(self.sha)
        self.assertEqual(value["item"]["status"], "reviewed")
        self.assertEqual(value["operator"]["decision"], "local")
        self.assertEqual(value["operator"]["receipt"]["state"], "matches-index")
        self.assertEqual(value["qwen"]["outcome"], "accepted")
        self.assertEqual(value["qwen"]["receipt"]["state"], "matches-index")
        self.assertEqual(value["qwen"]["pinState"], "matches-recorded")
        self.assertIn("REVIEWED_LOCAL_ONLY", value["item"]["holds"])
        public = json.dumps(value)
        for key in ("input_path", "response_path", "description", "source_url", "quote"):
            self.assertNotIn('"' + key + '"', public)
        self.store.qwen_digest = "f" * 64
        self.assertEqual(self.read(self.sha)["qwen"]["pinState"], "differs-from-recorded")

    def test_missing_or_changed_receipts_keep_indexed_claims_separate(self):
        self.fake_review()
        value = self.read(self.sha)
        operator = self.root / value["operator"]["receipt"]["reference"]
        qwen = self.root / value["qwen"]["receipt"]["reference"]
        operator.write_text("{}")
        qwen.unlink()
        result = self.read(self.sha)
        self.assertEqual(result["operator"]["receipt"]["state"], "mismatch")
        self.assertEqual(result["qwen"]["receipt"]["state"], "unavailable")
        self.assertEqual(result["qwen"]["outcome"], "accepted")
        self.assertFalse(any(result["authority"].values()))

    def test_held_native_model_result_is_not_operator_clearance(self):
        self.fake_review(held=True)
        value = self.read(self.sha)
        self.assertEqual(value["qwen"]["outcome"], "held")
        self.assertEqual(value["qwen"]["receipt"]["state"], "matches-index")
        self.assertEqual(value["operator"]["state"], "not-recorded")

    def test_reopened_review_does_not_reuse_previous_qwen_result(self):
        self.fake_review()
        item = intake.get_item(self.root, self.identity)
        intake_review.save(self.root, {"id": self.identity, "sha256": self.sha,
            "revision": item["review_history"][0]["revision"], "decision": "reopen", "domain": "",
            "rights": "unknown", "sensitivity": "unknown", "reference": "", "reviewer": "Fixture owner",
            "note": "Reopen the synthetic review for additional checks.", "confirmed": True}, intake_route.load_budget())
        value = self.read(self.sha)
        self.assertEqual(value["operator"]["state"], "historical-or-reopened")
        self.assertIn(value["qwen"]["state"], ("no-current-record", "historical-or-unbound"))
        self.assertNotIn("outcome", value["qwen"])

    def test_listing_is_paged_and_filterable_without_initializing_state(self):
        for i in range(85):
            (self.source.parent / f"synthetic-water-{i:03}.csv").write_text("station,river_level_m\nQA,2\n")
        intake.analyze(self.root)
        index = intake.intake_dir(self.root) / "index.sqlite"
        before = index.read_bytes()
        all_ids = []
        cursor = ""
        page_sizes = []
        while cursor is not None:
            value = evidence.dataset_page(self.root, after=cursor, search="synthetic-water")
            page_sizes.append(len(value["items"]))
            all_ids.extend(item["id"] for item in value["items"])
            cursor = value["nextAfter"]
        self.assertEqual(page_sizes, [40, 40, 6])
        self.assertEqual(all_ids, sorted(set(all_ids)))
        self.assertEqual(evidence.dataset_page(self.root, domain="not-a-domain")["items"], [])
        self.assertEqual(index.read_bytes(), before)

    def test_live_wal_snapshot_reads_committed_index_state(self):
        index = intake.intake_dir(self.root) / "index.sqlite"
        with sqlite3.connect(index) as writer:
            writer.execute("PRAGMA journal_mode=WAL")
            writer.execute("UPDATE items SET present=0 WHERE id=?", (self.identity,))
            writer.commit()
            self.assertEqual(self.read(self.sha)["state"], "missing")
            self.assertEqual(evidence.dataset_page(self.root, status="missing")["items"][0]["id"], self.identity)
            self.assertEqual(writer.execute("SELECT present FROM items WHERE id=?", (self.identity,)).fetchone(), (0,))

    def test_dispatch_requires_session_and_admin_before_data_access(self):
        denied = self.request("/datasets", allowed=False)
        denied.respond.assert_not_called()
        for role in ("viewer", "operator"):
            denied = self.request("/dataset?item=" + self.identity, role=role)
            self.assertEqual(denied.respond.call_args.args[0], 403)
        self.store.check_volume.assert_not_called()
        self.assertFalse(self.store.root.exists())
        ok = self.request("/dataset?item=" + self.identity + "&sha256=" + self.sha)
        self.assertEqual(ok.respond.call_args.args[0], 200)
        self.assertFalse(self.store.root.exists())

    def test_dispatch_has_bounded_selectors_and_no_mutation(self):
        for suffix in ("/dataset", "/dataset?item=" + self.identity + "&sha256=invalid",
                       "/dataset?item=" + self.identity + "&item=" + self.identity,
                       "/datasets?limit=500", "/datasets?after=invalid", "/datasets?status=wrong"):
            req = self.request(suffix)
            self.assertEqual(req.respond.call_args.args[0], 400, suffix)
        req = self.request("/datasets", method="POST")
        self.assertEqual(req.respond.call_args.args[0], 405)
        self.store.check_volume.assert_not_called()

    def test_missing_index_or_volume_returns_unavailable_without_creating_files(self):
        self.store.kfm_root = self.root.parent / "absent"
        req = self.request("/datasets")
        self.assertEqual(req.respond.call_args.args[0], 503)
        self.assertFalse(self.store.kfm_root.exists())
        self.store.check_volume.side_effect = RuntimeError("synthetic volume unavailable")
        req = self.request("/datasets")
        self.assertEqual(req.respond.call_args.args[0], 503)


class ResearchEvidenceLinkTests(unittest.TestCase):
    def test_sql_results_link_only_when_path_and_digest_match_the_index(self):
        relative = "sql-feeds/fixture-feed/synthetic.csv"
        ident, sha = intake.item_id("raw", relative), "a" * 64
        with sqlite3.connect(":memory:") as db, sqlite3.connect(":memory:") as index:
            db.executescript("CREATE TABLE kfm_sql_sources(file_id,source_id,source_path,sha256,source_url,receipt_json)")
            db.execute("INSERT INTO kfm_sql_sources VALUES(?,?,?,?,?,?)",
                       (1, "fixture", research.PREFIX + relative.removeprefix("sql-feeds/"), sha, "https://example.test/report", "{}"))
            index.executescript("CREATE TABLE items(id,sha256,present,status)")
            index.execute("INSERT INTO items VALUES(?,?,1,'reviewed')", (ident, sha))
            result = research.source_rows(db, index, {1})[0]
            self.assertEqual(result["acceptanceHref"], research.acceptance_link(ident, sha))
            index.execute("UPDATE items SET sha256=?", ("b" * 64,))
            result = research.source_rows(db, index, {1})[0]
            self.assertIsNone(result["acceptanceHref"])
            self.assertIsNone(result["itemStatus"])


if __name__ == "__main__":
    unittest.main()
