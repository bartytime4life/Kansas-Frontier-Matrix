from __future__ import annotations

import copy
import hashlib
import importlib.util
import json
import sys
import tempfile
import unittest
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
            "docs/demo.md": b"# Demo\n\n## Rollback\n",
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
            "lineage": {"rollback_ref": "docs/demo.md#rollback"},
            "provenance": {"run_receipt_ref": "data/receipts/demo/demo-places/build-receipt.json"},
        }
        self.candidate["spec_hash"] = VALIDATOR._CANDIDATE.compute_manifest_spec_hash(self.candidate)
        self.candidate["id"] = VALIDATOR._CANDIDATE.compute_manifest_id(self.candidate)
        self.decision = {
            "decision": "APPROVE",
            "evidence_ref": CANDIDATE_REF,
            "candidate_spec_hash": self.candidate["spec_hash"],
        }
        self._write_json(CANDIDATE_REF, self.candidate)
        self._write_json(DECISION_REF, self.decision)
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
        self._write_json(DECISION_REF, {"decision": "DENY", "evidence_ref": CANDIDATE_REF})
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
        self.assertEqual(self._codes(manifest), ["CANDIDATE_REPLACED"])

    def test_decision_without_candidate_hash_is_not_enough(self) -> None:
        del self.decision["candidate_spec_hash"]
        self._write_json(DECISION_REF, self.decision)
        with self.assertRaises(TOOL.ReleaseError):
            self._release()

    def test_repository_published_manifests_pass(self) -> None:
        paths = VALIDATOR.published_manifests(REPO_ROOT)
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


if __name__ == "__main__":
    unittest.main()
