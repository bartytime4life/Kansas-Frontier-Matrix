from __future__ import annotations

import copy
import hashlib
import importlib.util
import json
import sys
import tempfile
import unittest
from unittest import mock
from pathlib import Path

from jsonschema import Draft202012Validator

REPO_ROOT = Path(__file__).resolve().parents[2]
SCHEMA_PATH = REPO_ROOT / "schemas/contracts/v1/release/published_release_manifest.schema.json"


def _load(name: str, relative: str):
    spec = importlib.util.spec_from_file_location(name, REPO_ROOT / relative)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


VALIDATOR = _load("validate_published_release", "tools/validators/release/validate_published_release.py")
TOOL = _load("publish_release", "tools/release/publish_release.py")

CANDIDATE_REF = "release/manifests/demo/demo-places-v1.json"
DECISION_REF = "release/promotion_decisions/demo/demo-places-v1.json"
LICENSE = "CC0-1.0"
DECISIONS = REPO_ROOT / "fixtures/release/promotion_decision"


def _digest(data: bytes) -> str:
    return "sha256:" + hashlib.sha256(data).hexdigest()


class PublishedReleaseTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        files = {
            "data/processed/demo/demo-places/v1/places.csv": b"name,county\nAbilene,Dickinson\n",
            "data/processed/demo/demo-places/v1/validation_report.json": b'{"outcome":"PASS"}\n',
            "data/raw/demo/demo-places/capture-manifest.json": b'{"files":[]}\n',
            "data/receipts/demo/demo-places/build-receipt.json": b'{"run":"r1"}\n',
            "docs/demo.md": b"# Demo\n\n## Rollback\nWithdraw the affected dataset.\n",
        }
        for ref, data in files.items():
            path = self.root / ref
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        roles = {
            "data/processed/demo/demo-places/v1/places.csv": ("DATASET", "text/csv"),
            "data/processed/demo/demo-places/v1/validation_report.json": ("REPORT", "application/json"),
            "data/raw/demo/demo-places/capture-manifest.json": ("EVIDENCE_BUNDLE", "application/json"),
        }
        self.candidate = {
            "object_type": "ReleaseManifest",
            "schema_version": "1.0.0",
            "profile_status": "PROPOSED_INACTIVE",
            "execution_mode": "FIXTURE_ONLY",
            "governance": dict.fromkeys(TOOL.GOVERNANCE, False),
            "artifact_count": len(roles),
            "proof_refs": [],
            "release_id": "release:demo:demo-places:v1",
            "release_version": "v1",
            "title": "Demo places v1",
            "lifecycle_state": "CANDIDATE",
            "release_state": "CANDIDATE",
            "artifacts": [
                {"artifact_ref": ref, "digest": _digest(files[ref]), "media_type": media, "role": role}
                for ref, (role, media) in sorted(roles.items())
            ],
            "source_descriptor_refs": ["https://example.org/places.xls"],
            "evidence_bundle_refs": ["data/raw/demo/demo-places/capture-manifest.json"],
            "policy_decision_refs": [],
            "promotion_decision_refs": [DECISION_REF],
            "review_record_refs": ["https://example.org/review/1"],
            "catalog_refs": [],
            "receipt_refs": ["data/receipts/demo/demo-places/build-receipt.json"],
            "attestation_refs": [],
            "release_scope": {
                "audience": "INTERNAL",
                "rights_status": "APPROVED",
                "sensitivity_status": "PUBLIC_SAFE",
                "generalized": False,
                "transform_receipt_refs": [],
            },
            "temporal": {"assembled_at": "2026-12-17T00:00:00Z", "effective_from": None, "effective_to": None},
            "lineage": {
                "rollback_ref": "docs/demo.md#rollback",
                "previous_release_manifest_ref": None,
                "correction_refs": [],
                "withdrawal_ref": None,
            },
            "provenance": {
                "run_receipt_ref": "data/receipts/demo/demo-places/build-receipt.json",
                "validator_implementation_ref": "tools/validators/release/validate_release_manifest.py",
            },
        }
        self.decision = json.loads((DECISIONS / "valid/release_approve.json").read_bytes())
        self._write_candidate()
        # The validator resolves its own tool/validator refs inside the root it checks.
        for ref in ("tools/release/publish_release.py", "tools/validators/release/validate_published_release.py"):
            target = self.root / ref
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes((REPO_ROOT / ref).read_bytes())

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _write_candidate(self, keep_decision_hash: bool = False) -> None:
        self.candidate["spec_hash"] = VALIDATOR._CANDIDATE.compute_manifest_spec_hash(self.candidate)
        self.candidate["id"] = VALIDATOR._CANDIDATE.compute_manifest_id(self.candidate)
        self._write_json(CANDIDATE_REF, self.candidate)
        if not keep_decision_hash:
            self.decision["candidate_spec_hash"] = self.candidate["spec_hash"]
            self._write_json(DECISION_REF, self.decision)

    def _write_json(self, ref: str, value: object) -> None:
        path = self.root / ref
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")

    def _release(self) -> dict:
        return TOOL.build_release(
            Path(CANDIDATE_REF), released_at="2026-12-22T00:00:00Z", license_text=LICENSE, root=self.root
        )

    def _codes(self, manifest: dict) -> list[str]:
        return sorted({item.code for item in VALIDATOR.validate_manifest(manifest, self.root).findings})

    def _rehash(self, manifest: dict) -> dict:
        manifest = copy.deepcopy(manifest)
        manifest["spec_hash"] = VALIDATOR._CANDIDATE.compute_manifest_spec_hash(manifest)
        manifest["id"] = VALIDATOR._CANDIDATE.compute_manifest_id(manifest)
        return manifest

    def test_schema_is_valid_and_keeps_unperformed_checks_false(self) -> None:
        schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
        Draft202012Validator.check_schema(schema)
        governance = schema["$defs"]["governance"]["properties"]
        for flag in ("policy_evaluated", "review_authenticated", "signatures_verified"):
            self.assertIs(governance[flag]["const"], False)
        self.assertEqual(schema["properties"]["lifecycle_state"]["const"], "PUBLISHED")

    def test_release_copies_promoted_bytes_and_validates(self) -> None:
        manifest = self._release()
        published = self.root / "data/published/demo/demo-places/v1"
        self.assertEqual(sorted(p.name for p in published.iterdir()), ["places.csv", "sha256sums.txt", "validation_report.json"])
        self.assertEqual(
            (published / "places.csv").read_bytes(),
            (self.root / "data/processed/demo/demo-places/v1/places.csv").read_bytes(),
        )
        self.assertEqual(manifest["lifecycle_state"], "PUBLISHED")
        self.assertEqual(manifest["lineage"]["previous_release_manifest_ref"], CANDIDATE_REF)
        self.assertEqual(self._codes(manifest), [])
        written = self.root / "release/manifests/demo/demo-places-v1.published.json"
        self.assertEqual(json.loads(written.read_text(encoding="utf-8")), manifest)

    def test_release_is_idempotent(self) -> None:
        first = self._release()
        self.assertEqual(self._release(), first)

    def test_rerun_refuses_to_overwrite_changed_published_bytes(self) -> None:
        self._release()
        (self.root / "data/published/demo/demo-places/v1/places.csv").write_bytes(b"changed\n")
        with self.assertRaises(TOOL.ReleaseError):
            self._release()

    def test_refuses_without_an_approving_decision(self) -> None:
        self._write_json(DECISION_REF, dict(self.decision, decision="DENY"))
        with self.assertRaises(TOOL.ReleaseError):
            self._release()
        self.assertFalse((self.root / "data/published").exists())

    def test_refuses_when_rights_are_not_approved(self) -> None:
        self.candidate["release_scope"]["rights_status"] = "UNKNOWN"
        self._write_candidate()
        with self.assertRaises(TOOL.ReleaseError):
            self._release()

    def test_refuses_when_processed_bytes_drifted(self) -> None:
        (self.root / "data/processed/demo/demo-places/v1/places.csv").write_bytes(b"drift\n")
        with self.assertRaises(TOOL.ReleaseError):
            self._release()

    def test_validator_catches_tampered_published_file(self) -> None:
        manifest = self._release()
        (self.root / "data/published/demo/demo-places/v1/places.csv").write_bytes(b"tampered\n")
        self.assertIn("ARTIFACT_DIGEST_MISMATCH", self._codes(manifest))

    def test_validator_catches_bytes_that_were_not_promoted(self) -> None:
        manifest = self._release()
        other = b"name,county\nNowhere,None\n"
        (self.root / "data/published/demo/demo-places/v1/places.csv").write_bytes(other)
        sums = self.root / "data/published/demo/demo-places/v1/sha256sums.txt"
        lines = [
            line if not line.endswith("places.csv") else f"{_digest(other)[7:]}  places.csv"
            for line in sums.read_text(encoding="utf-8").splitlines()
        ]
        sums.write_text("\n".join(lines) + "\n", encoding="utf-8")
        for item in manifest["artifacts"]:
            if item["artifact_ref"].endswith("places.csv"):
                item["digest"] = _digest(other)
            if item["artifact_ref"].endswith("sha256sums.txt"):
                item["digest"] = _digest(sums.read_bytes())
        self.assertEqual(self._codes(self._rehash(manifest)), ["RELEASED_BYTES_NOT_PROMOTED_BYTES"])

    def test_validator_catches_unresolved_reference_and_identity_drift(self) -> None:
        manifest = self._release()
        manifest["receipt_refs"] = ["data/receipts/demo/missing.json"]
        self.assertIn("SPEC_HASH_MISMATCH", self._codes(manifest))
        self.assertIn("REFERENCE_UNRESOLVED", self._codes(self._rehash(manifest)))

    def test_validator_resolves_transform_receipt_refs(self) -> None:
        manifest = self._release()
        manifest["release_scope"]["transform_receipt_refs"] = ["data/receipts/demo/missing-transform.json"]
        self.assertIn("REFERENCE_UNRESOLVED", self._codes(self._rehash(manifest)))

    def test_release_refuses_missing_transform_receipt(self) -> None:
        self.candidate["release_scope"]["transform_receipt_refs"] = ["data/receipts/demo/missing-transform.json"]
        self._write_candidate()
        with self.assertRaises(TOOL.ReleaseError):
            self._release()
        self.assertFalse((self.root / "release/manifests/demo/demo-places-v1.published.json").exists())

    def test_validator_rejects_claims_of_unperformed_checks(self) -> None:
        manifest = self._release()
        manifest["governance"]["signatures_verified"] = True
        self.assertEqual(self._codes(self._rehash(manifest)), ["SCHEMA_INVALID"])

    def test_undeclared_published_files_are_reported(self) -> None:
        self._release()
        published = self.root / "data/published"
        (published / "README.md").write_text("# lane\n", encoding="utf-8")
        (published / "demo/demo-places/v1/extra.csv").write_bytes(b"x\n")
        (published / "demo/orphan").mkdir(parents=True)
        (published / "demo/orphan/raw.csv").write_bytes(b"y\n")
        self.assertEqual(
            VALIDATOR.unreleased_published_files(self.root),
            ["data/published/demo/demo-places/v1/extra.csv", "data/published/demo/orphan/raw.csv"],
        )

    def test_repository_has_no_undeclared_published_files(self) -> None:
        self.assertEqual(VALIDATOR.unreleased_published_files(REPO_ROOT), [])

    def test_refuses_a_replaced_candidate_under_an_old_approval(self) -> None:
        other = b"name,county\nSomewhere,Else\n"
        (self.root / "data/processed/demo/demo-places/v1/places.csv").write_bytes(other)
        for item in self.candidate["artifacts"]:
            if item["artifact_ref"].endswith("places.csv"):
                item["digest"] = _digest(other)
        self._write_candidate(keep_decision_hash=True)
        with self.assertRaises(TOOL.ReleaseError):
            self._release()

    def test_validator_catches_candidate_swapped_after_release(self) -> None:
        manifest = self._release()
        self.candidate["title"] = "Swapped"
        self._write_candidate(keep_decision_hash=True)
        self.assertEqual(self._codes(manifest), ["CANDIDATE_REPLACED", "PROMOTION_NOT_BOUND_TO_CANDIDATE"])

    def test_decision_without_candidate_hash_is_not_enough(self) -> None:
        del self.decision["candidate_spec_hash"]
        self._write_json(DECISION_REF, self.decision)
        with self.assertRaises(TOOL.ReleaseError):
            self._release()

    def _refuse_before_write(self, code):
        with mock.patch.object(TOOL.tempfile, "NamedTemporaryFile", side_effect=AssertionError("write")):
            with self.assertRaisesRegex(TOOL.ReleaseError, code):
                self._release()
        self.assertFalse((self.root / "data/published").exists())
        self.assertEqual(list((self.root / "release").rglob("*.published.json")), [])

    def test_rollback_must_resolve_before_any_write(self):
        doc = self.root / "docs/demo.md"
        for content in (
            "## Renamed\nWithdraw.\n",
            "## Rollback\n\n## Other\nWithdraw.\n",
            "## Rollback\nWithdraw.\n## Rollback\nWithdraw again.\n",
            "<!--\n## Rollback\nWithdraw.\n-->\n",
            "```md\n## Rollback\nWithdraw.\n```\n",
            "## Rollback\n~~~\nWithdraw.\n~~~\n",
            "Rollback\n--------\n## Rollback\nWithdraw.\n",
            '<a id="rollback"></a>\n## Rollback\nWithdraw.\n',
            "## Rollback\n\nOther\n-----\nWithdraw.\n",
        ):
            with self.subTest(content=content):
                doc.write_text(content, encoding="utf-8")
                self._refuse_before_write("ROLLBACK_SECTION_UNRESOLVED")
        doc.write_bytes(b"## Rollback\n\xff")
        self._refuse_before_write("ROLLBACK_SECTION_UNREADABLE")
        doc.unlink()
        self._refuse_before_write("REFERENCE_UNRESOLVED")

    def test_replay_catches_rollback_drift_without_a_manifest_change(self):
        manifest = self._release()
        doc = self.root / "docs/demo.md"
        doc.write_text("## Other\nWithdraw.\n", encoding="utf-8")
        self.assertEqual(self._codes(manifest), ["ROLLBACK_SECTION_UNRESOLVED"])
        doc.write_text("## Rollback\nWithdraw.\n", encoding="utf-8")
        self.assertEqual(self._codes(manifest), [])

    def test_rollback_checks_preserve_whole_file_and_external_references(self):
        for ref in ("docs/demo.md", "https://example.org/guide.md#rollback"):
            with self.subTest(ref=ref):
                self.assertIsNone(VALIDATOR._rollback_problem(self.root, ref, archived=False))

    def _shared_procedure(self):
        shared = self.root / VALIDATOR.SHARED_ROLLBACK
        shared.parent.mkdir(parents=True, exist_ok=True)
        shared.write_text("## Rollback\n1. File.\n2. Stop.\n3. Keep.\n4. Correct.\n", encoding="utf-8")
        link = "[Procedure](domains/settlements-infrastructure/kansas-county-history.md#rollback)"
        (self.root / "docs/demo.md").write_text("## Rollback\n" + link, encoding="utf-8")
        return shared, link

    def test_archived_procedure_link_must_be_visible_in_the_approved_section(self):
        _, link = self._shared_procedure()
        ref = "docs/demo.md#rollback"
        self.assertIsNone(VALIDATOR._rollback_problem(self.root, ref, archived=True))
        for body in (
            "Withdraw.\n## Other\n" + link,
            "Withdraw.\n`" + link + "`",
            "Withdraw.\n!" + link,
            "Withdraw.\n<!-- " + link + " -->",
            link.removesuffix(")"),
            "\\" + link,
            link.replace("#rollback", "#promotion"),
            link.replace("county-history", "county-income"),
        ):
            with self.subTest(body=body):
                (self.root / "docs/demo.md").write_text("## Rollback\n" + body, encoding="utf-8")
                self.assertEqual(VALIDATOR._rollback_problem(self.root, ref, archived=True),
                                 "ROLLBACK_PROCEDURE_UNRESOLVED")

    def test_archive_rechecks_shared_steps_on_both_paths(self):
        shared, _ = self._shared_procedure()
        for content in ("## Renamed\nWithdraw.\n", "## Rollback\n1. File.\n2. Stop.\n4. Correct.\n"):
            shared.write_text(content, encoding="utf-8")
            for ref in ("docs/demo.md#rollback", VALIDATOR.SHARED_ROLLBACK + "#rollback"):
                with self.subTest(ref=ref, content=content):
                    self.assertIsNotNone(VALIDATOR._rollback_problem(self.root, ref, archived=True))

    def test_complete_candidate_decision_lineage_round_trip(self):
        self.assertTrue(VALIDATOR._CANDIDATE.validate_candidate(self.candidate).ok)
        self.assertEqual(self.decision, json.loads((DECISIONS / "valid/release_approve.json").read_bytes()))
        manifest = self._release()
        self.assertEqual(self.decision["candidate_spec_hash"], manifest["lineage"]["previous_release_manifest_spec_hash"])
        self.assertEqual(manifest["promotion_decision_refs"], [DECISION_REF])
        for flag in ("policy_evaluated", "review_authenticated", "signatures_verified"):
            self.assertIs(manifest["governance"][flag], False)
        self.assertEqual(self._codes(manifest), [])

    def test_rejects_invalid_decisions_before_writing(self):
        short = {k: self.decision[k] for k in ("decision", "candidate_spec_hash", "evidence_ref")}
        for bad in [short, dict(self.decision, review={"reviewer": "project-owner", "ticket": " "}),
                    dict(self.decision, review={"reviewer": "project-owner"}),
                    dict(self.decision, review=dict(self.decision["review"], signature="unverified")),
                    dict(self.decision, candidate_spec_hash="sha256:" + "F"*64),
                    dict(self.decision, decided_at="2026-02-30T12:00:00Z"), dict(self.decision, extra=True)]:
            with self.subTest(fields=sorted(bad)):
                self._write_json(DECISION_REF, bad)
                self._refuse_before_write("PROMOTION_DECISION_INVALID")

    def test_decision_context_must_match_candidate(self):
        for key, wrong in [
            ("domain", "other"), ("evidence_ref", CANDIDATE_REF + ".old"),
            ("evidence_bundle_uri", "other.json"), ("run_id", "different-run"),
            ("rollback_card_uri", "docs/demo.md#other"),
            ("review", dict(self.decision["review"], reviewer="automation-smoke")),
        ]:
            with self.subTest(key=key):
                self._write_json(DECISION_REF, dict(self.decision, **{key: wrong}))
                self._refuse_before_write("PROMOTION_CONTEXT_MISMATCH")

    def test_no_date_based_exception_and_no_postdated_approval(self):
        for stamp in ("2026-12-21T00:00:00Z", "2026-12-22T00:00:00Z", "2026-12-23T00:00:00Z"):
            decision = dict(self.decision, decided_at=stamp)
            del decision["candidate_spec_hash"]
            self._write_json(DECISION_REF, decision)
            self._refuse_before_write("PROMOTION_DECISION_INVALID")
        for stamp in ("2026-12-16T23:59:59Z", "2026-12-21T23:30:00-01:00"):
            self._write_json(DECISION_REF, dict(self.decision, decided_at=stamp))
            self._refuse_before_write("PROMOTION_TIME_INVALID")

    def test_nonapprovals_never_release_with_or_without_hash(self):
        for outcome in ("deny", "abstain"):
            d = json.loads((DECISIONS / f"valid/release_{outcome}.json").read_bytes())
            for record in (d, dict(d, candidate_spec_hash=self.candidate["spec_hash"])):
                self._write_json(DECISION_REF, record)
                self._refuse_before_write("PROMOTION_APPROVAL_MISSING")

    def test_no_cherry_picking_from_mixed_decisions(self):
        second = "release/promotion_decisions/demo/second.json"
        self.candidate["promotion_decision_refs"].append(second)
        self._write_candidate()
        approving = dict(self.decision, id="promo:demo:second")
        for outcome in ("DENY", "ABSTAIN"):
            self._write_json(second, dict(approving, decision=outcome))
            self._refuse_before_write("PROMOTION_APPROVAL_MISSING")
        self._write_json(second, dict(approving, candidate_spec_hash="sha256:" + "a" * 64))
        self._refuse_before_write("PROMOTION_NOT_BOUND_TO_CANDIDATE")
        self._write_json(second, self.decision)
        self._refuse_before_write("PROMOTION_DECISION_DUPLICATE")
        self._write_json(second, approving)
        manifest = self._release()
        manifest["promotion_decision_refs"] = [DECISION_REF]
        self.assertIn("PROMOTION_REFS_MISMATCH", self._codes(self._rehash(manifest)))
        self._write_json(second, dict(approving, decision="DENY"))
        self.assertIn("PROMOTION_APPROVAL_MISSING", self._codes(self._rehash(manifest)))

    def test_recheck_cannot_substitute_decision_or_context(self):
        manifest = self._release()
        other = "release/promotion_decisions/demo/other.json"
        self._write_json(other, self.decision)
        replaced = dict(manifest, promotion_decision_refs=[other])
        self.assertIn("PROMOTION_REFS_MISMATCH", self._codes(self._rehash(replaced)))
        changed = dict(manifest, lineage=dict(manifest["lineage"], rollback_ref="docs/demo.md#other"))
        self.assertIn("PROMOTION_CONTEXT_MISMATCH", self._codes(self._rehash(changed)))
        self._write_json(DECISION_REF, dict(self.decision, review={}))
        self.assertIn("PROMOTION_DECISION_INVALID", self._codes(manifest))

    def test_recheck_preserves_evidence_bytes_even_after_rehash(self):
        manifest = self._release()
        evidence = next(a for a in manifest["artifacts"] if a["role"] == "EVIDENCE_BUNDLE")
        path = self.root / evidence["artifact_ref"]
        path.write_bytes(b'{"files":["changed"]}')
        evidence["digest"] = _digest(path.read_bytes())
        self.assertEqual(self._codes(self._rehash(manifest)), ["RELEASED_BYTES_NOT_PROMOTED_BYTES"])

    def test_recheck_preserves_reviewed_context_and_report(self):
        manifest = self._release()
        for parent, key, value in (
            (None, "source_descriptor_refs", ["https://example.invalid/other"]),
            (None, "attestation_refs", ["https://example.invalid/unverified"]),
            ("release_scope", "generalized", True),
            ("temporal", "effective_from", "2028-02-01T12:00:00Z"),
        ):
            changed = copy.deepcopy(manifest)
            (changed[parent] if parent else changed)[key] = value
            self.assertIn("PROMOTION_CONTEXT_MISMATCH", self._codes(self._rehash(changed)))
        report = next(a for a in manifest["artifacts"] if a["role"] == "REPORT")
        report["media_type"] = "text/plain"
        self.assertIn("RELEASED_BYTES_NOT_PROMOTED_BYTES", self._codes(self._rehash(manifest)))

    def test_approval_time_uses_instants(self):
        self._write_json(DECISION_REF, dict(self.decision, decided_at="2026-12-22t00:00:00z"))
        self.assertEqual(self._codes(self._release()), [])

    def test_no_legacy_bypass_by_id_or_date(self):
        legacy_id = next(iter(self._archived_ids()))
        for with_hash in (False, True):
            d = dict(self.decision, id=legacy_id)
            if not with_hash:
                del d["candidate_spec_hash"]
            self._write_json(DECISION_REF, d)
            self._refuse_before_write("PROMOTION_NOT_BOUND_TO_CANDIDATE")

    @staticmethod
    def _archived_ids():
        schema = json.loads(VALIDATOR.DECISION_SCHEMA.read_bytes())
        return schema["$defs"]["archivedDecisionId"]["enum"]

    def test_frozen_legacy_set_matches_schema_and_original_bytes(self):
        bindings = VALIDATOR.LEGACY_DECISION_BINDINGS
        self.assertEqual(len(bindings), 17)
        archived = []
        for ref, (file_hash, candidate_hash) in bindings.items():
            d = json.loads((REPO_ROOT / ref).read_bytes())
            c = json.loads((REPO_ROOT / d["evidence_ref"]).read_bytes())
            self.assertNotIn("candidate_spec_hash", d)
            self.assertEqual(VALIDATOR.sha256_file(REPO_ROOT / ref), file_hash)
            self.assertEqual(VALIDATOR._CANDIDATE.compute_manifest_spec_hash(c), candidate_hash)
            archived.append(d["id"])
        self.assertEqual(sorted(archived), self._archived_ids())

    def test_synthetic_legacy_exact_match_only(self):
        # Model one frozen record in memory. Production pins and original files are untouched.
        shared, _ = self._shared_procedure()
        archived = dict(self.decision, id=self._archived_ids()[0])
        archived.pop("candidate_spec_hash")
        self._write_json(DECISION_REF, archived)
        path = self.root / DECISION_REF
        original = path.read_bytes()
        pin = (_digest(original), self.candidate["spec_hash"])
        with mock.patch.dict(VALIDATOR.LEGACY_DECISION_BINDINGS, {DECISION_REF: pin}), \
                mock.patch.object(TOOL, "_load_validator", return_value=VALIDATOR):
            procedure = shared.read_bytes()
            shared.unlink()
            self._refuse_before_write("ROLLBACK_PROCEDURE_UNRESOLVED")
            shared.write_bytes(procedure)
            manifest = self._release()
            self.assertEqual(self._codes(manifest), [])
            shared.unlink()
            self.assertIn("ROLLBACK_PROCEDURE_UNRESOLVED", self._codes(manifest))
            shared.write_bytes(procedure)
            path.write_bytes(original + b" ")
            self.assertIn("PROMOTION_NOT_BOUND_TO_CANDIDATE", self._codes(manifest))
            self._write_json(DECISION_REF, dict(archived, candidate_spec_hash=pin[1]))
            self.assertIn("PROMOTION_NOT_BOUND_TO_CANDIDATE", self._codes(manifest))
            path.write_bytes(original)
            self.candidate["title"] = "Changed after binding"
            self._write_candidate(keep_decision_hash=True)
            self.assertIn("PROMOTION_NOT_BOUND_TO_CANDIDATE", self._codes(manifest))

    def test_held_and_degraded_are_ineligible_even_when_bound(self):
        for state in ("HELD", "DEGRADED"):
            self.candidate["release_state"] = state
            self._write_candidate()
            self._refuse_before_write("CANDIDATE_ON_HOLD")

    def test_rejects_duplicate_json_members_before_write(self):
        for ref in (DECISION_REF, CANDIDATE_REF):
            path = self.root / ref
            original = path.read_bytes()
            path.write_bytes(b'{"id":"other",' + original[1:])
            self._refuse_before_write("unreadable|PROMOTION_DECISION_UNREADABLE")
            path.write_bytes(original)

    def test_rejects_noncanonical_decision_path(self):
        for ref in (DECISION_REF + "#alias", DECISION_REF.replace("/demo/", "/demo/../demo/"),
                    "https://example.invalid/decision.json"):
            self.candidate["promotion_decision_refs"] = [ref]
            self._write_candidate()
            self._refuse_before_write("PROMOTION_DECISION_UNREADABLE")

    def test_missing_decision_schema_fails_closed(self):
        manifest = self._release()
        with mock.patch.object(VALIDATOR, "DECISION_SCHEMA", self.root / "absent.json"):
            result = VALIDATOR.validate_manifest(manifest, self.root)
            self.assertEqual(result.outcome, "ERROR")
            self.assertIn("SCHEMA_UNAVAILABLE", [finding.code for finding in result.findings])

    def test_repository_published_manifests_pass(self) -> None:
        paths = VALIDATOR.published_manifests(REPO_ROOT)
        self.assertTrue(paths)
        for path in paths:
            with self.subTest(path=path.name):
                result = VALIDATOR.validate_record(path)
                self.assertEqual(result.outcome, "PASS", result.findings)


class PromotionDecisionBindingSchemaTests(unittest.TestCase):
    """New decisions must be able to carry candidate_spec_hash (ADR-0052 rule 6)."""

    def setUp(self):
        schema = json.loads((REPO_ROOT / "schemas/contracts/v1/release/promotion_decision.schema.json").read_text())
        self.validator = Draft202012Validator(schema)
        self.decision = json.loads((REPO_ROOT / "fixtures/release/promotion_decision/valid/hydrology_valid_1.json").read_text())

    def test_decision_with_candidate_spec_hash_is_schema_valid(self):
        decision = dict(self.decision, candidate_spec_hash="sha256:" + "0" * 64)
        self.assertEqual(list(self.validator.iter_errors(decision)), [])

    def test_malformed_candidate_spec_hash_is_rejected(self):
        decision = dict(self.decision, candidate_spec_hash="abc")
        self.assertNotEqual(list(self.validator.iter_errors(decision)), [])


    def test_new_release_approvals_require_a_strict_digest(self):
        d = json.loads((DECISIONS / "valid/release_approve.json").read_bytes())
        good = d.pop("candidate_spec_hash")
        self.assertFalse(self.validator.is_valid(d))
        for bad in (None, 0, "", good.upper(), good[:-1], good + "a", good + "\n", good[7:], " " + good):
            with self.subTest(bad=bad):
                self.assertFalse(self.validator.is_valid(dict(d, candidate_spec_hash=bad)))
        for outcome in ("DENY", "ABSTAIN"):
            self.assertTrue(self.validator.is_valid(dict(d, decision=outcome)))
            self.assertFalse(self.validator.is_valid(dict(d, decision=outcome, candidate_spec_hash="bad")))
        self.assertTrue(self.validator.is_valid(self.decision))


if __name__ == "__main__":
    unittest.main()
