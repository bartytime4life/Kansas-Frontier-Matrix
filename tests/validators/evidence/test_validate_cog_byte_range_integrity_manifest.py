from __future__ import annotations

import copy
import importlib.util
import json
import socket
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parents[3]
MODULE_PATH = (
    ROOT
    / "tools/validators/evidence/validate_cog_byte_range_integrity_manifest.py"
)
SPEC = importlib.util.spec_from_file_location(
    "cog_byte_range_integrity_manifest_validator", MODULE_PATH
)
assert SPEC and SPEC.loader
MODULE = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = MODULE
SPEC.loader.exec_module(MODULE)

REFERENCE_FIELDS = (
    ("artifact", "artifact_ref"),
    ("artifact", "source_artifact_manifest_ref"),
    ("format_validation", "validator_report_ref"),
    ("governance", "evidence_refs", 0),
    ("governance", "release_manifest_ref"),
    ("governance", "rollback_ref"),
)
LONE_SURROGATES = ("\ud800", "\udbff", "\udc00", "\udfff")


def replace_reference(candidate: dict[str, object], path: tuple, value: str) -> None:
    target = candidate
    for part in path[:-1]:
        target = target[part]
    target[path[-1]] = value


class COGByteRangeIntegrityManifestTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.manifest = json.loads(MODULE.FIXTURE_PATH.read_text(encoding="utf-8"))

    def _case(self, name: str) -> dict[str, object]:
        return next(entry for entry in self.manifest["cases"] if entry["name"] == name)

    def _candidate(self, name: str) -> dict[str, object]:
        return MODULE.materialize_fixture_case(self.manifest, self._case(name))

    def test_schema_is_valid_closed_draft_2020_12(self) -> None:
        schema = MODULE._load_schema()
        Draft202012Validator.check_schema(schema)
        self.assertFalse(schema["additionalProperties"])
        self.assertEqual(schema["x-kfm"]["status"], "PROPOSED_INACTIVE")
        self.assertFalse(schema["x-kfm"]["payload_fixture_is_cog"])

    def test_fixture_manifest_matches_exact_outcomes(self) -> None:
        results = MODULE.validate_fixture_manifest()
        self.assertEqual(len(results), 30)
        self.assertTrue(all(item["ok"] for item in results), results)

    def test_synthetic_payload_is_explicitly_not_a_cog_claim(self) -> None:
        payload_path = (
            ROOT
            / "fixtures/contracts/v1/evidence/cog_byte_range_integrity_manifest"
            / "synthetic-range-payload.bin"
        )
        self.assertEqual(payload_path.stat().st_size, 65)
        candidate = self._candidate(
            "pass_complete_range_integrity_without_format_claim"
        )
        self.assertEqual(candidate["artifact"]["media_type"], "application/octet-stream")
        self.assertEqual(
            set(candidate["format_validation"].values()),
            {"NOT_EVALUATED", None},
        )
        self.assertEqual(MODULE.validate_candidate(candidate).outcome, "PASS")

    def test_unavailable_or_unknown_states_abstain(self) -> None:
        for name in (
            "abstain_payload_missing",
            "abstain_payload_unknown",
            "abstain_payload_unavailable",
            "abstain_sidecar_freshness_unknown",
            "abstain_immutability_unknown",
        ):
            self.assertEqual(MODULE.validate_candidate(self._candidate(name)).outcome, "ABSTAIN")

    def test_byte_identity_failures_deny(self) -> None:
        expected = {
            "deny_byte_length_mismatch": ["BYTE_LENGTH_MISMATCH"],
            "deny_whole_digest_mismatch": ["WHOLE_DIGEST_MISMATCH"],
            "deny_range_digest_mismatch": ["RANGE_DIGEST_MISMATCH"],
            "deny_manifest_spec_hash_tamper": ["MANIFEST_SPEC_HASH_MISMATCH"],
        }
        for name, codes in expected.items():
            self.assertEqual(MODULE.validate_candidate(self._candidate(name)).codes, codes)

    def test_range_topology_and_role_failures_deny(self) -> None:
        expected = {
            "deny_range_gap": ["RANGE_GAP"],
            "deny_range_overlap": ["RANGE_OVERLAP"],
            "deny_range_out_of_bounds": ["RANGE_OUT_OF_BOUNDS"],
            "deny_range_coverage_incomplete": ["RANGE_COVERAGE_INCOMPLETE"],
            "deny_ranges_not_canonical": ["RANGES_NOT_CANONICAL"],
            "deny_duplicate_range_id": ["DUPLICATE_RANGE_ID"],
            "deny_required_role_missing": ["REQUIRED_RANGE_ROLE_MISSING"],
        }
        for name, codes in expected.items():
            self.assertEqual(MODULE.validate_candidate(self._candidate(name)).codes, codes)

    def test_format_and_governance_overclaims_deny(self) -> None:
        for name in (
            "deny_sidecar_stale",
            "deny_mutable_artifact",
            "deny_format_validation_reference_required",
            "deny_format_validation_failed",
            "deny_interpretation_authority",
            "deny_format_conformance_authority",
            "deny_review_overclaim",
            "deny_release_overclaim",
            "deny_policy_overclaim",
            "deny_release_manifest_reference_unexpected",
            "deny_evidence_refs_not_canonical",
        ):
            self.assertEqual(MODULE.validate_candidate(self._candidate(name)).outcome, "DENY")

    def test_manifest_hash_replays_and_binds_range_semantics(self) -> None:
        candidate = self._candidate(
            "pass_complete_range_integrity_without_format_claim"
        )
        self.assertEqual(
            candidate["manifest_spec_hash"],
            MODULE.compute_manifest_spec_hash(candidate),
        )
        changed = copy.deepcopy(candidate)
        changed["range_profile"]["entries"][2]["length"] = 15
        self.assertNotEqual(
            candidate["manifest_spec_hash"],
            MODULE.compute_manifest_spec_hash(changed),
        )

    def test_non_fixture_artifact_reference_is_denied(self) -> None:
        candidate = self._candidate(
            "pass_complete_range_integrity_without_format_claim"
        )
        candidate["artifact"]["artifact_ref"] = "https://example.invalid/raster.tif"
        candidate["manifest_spec_hash"] = MODULE.compute_manifest_spec_hash(candidate)
        result = MODULE.validate_candidate(candidate)
        self.assertEqual(result.outcome, "DENY")
        self.assertEqual(result.codes, ["ARTIFACT_REF_SCHEME_DENIED"])

    def test_fixture_replay_is_deterministic_and_no_network(self) -> None:
        with mock.patch.object(
            socket,
            "create_connection",
            side_effect=AssertionError("network denied"),
        ), mock.patch.object(
            socket,
            "socket",
            side_effect=AssertionError("network denied"),
        ):
            first = MODULE.validate_fixture_manifest()
            second = MODULE.validate_fixture_manifest()
        self.assertEqual(first, second)

    def test_unencodable_references_return_finite_error_and_recover(self) -> None:
        original = self._candidate("pass_complete_range_integrity_without_format_claim")
        payload = MODULE._fixture_payload_path(original["artifact"]["artifact_ref"])[0]
        original_bytes = payload.read_bytes()
        for path in REFERENCE_FIELDS:
            for surrogate in LONE_SURROGATES:
                with self.subTest(path=path, codepoint=ord(surrogate)):
                    candidate = copy.deepcopy(original)
                    replace_reference(candidate, path, "kfm://fixture/private_marker" + surrogate)
                    before = copy.deepcopy(candidate)
                    self.assertEqual(MODULE._schema_findings(candidate), [])
                    try:
                        result = MODULE.validate_candidate(candidate)
                        self.assertEqual(result.outcome, "ERROR")
                        self.assertEqual(result.codes, ["MANIFEST_CANONICALIZATION_INVALID"])
                        self.assertEqual(result.findings[0].field, "/manifest_spec_hash")
                        self.assertNotIn("private_marker", repr(result))
                    finally:
                        self.assertEqual(candidate, before)
                        self.assertEqual(payload.read_bytes(), original_bytes)
                        self.assertEqual(MODULE.validate_candidate(original).outcome, "PASS")

    def test_cli_rejects_unencodable_json_without_traceback_or_payload_echo(self) -> None:
        original = self._candidate("pass_complete_range_integrity_without_format_claim")
        with tempfile.TemporaryDirectory() as temp:
            input_path = Path(temp) / "candidate.json"
            for path in REFERENCE_FIELDS:
                for surrogate in LONE_SURROGATES:
                    with self.subTest(path=path, codepoint=ord(surrogate)):
                        candidate = copy.deepcopy(original)
                        replace_reference(candidate, path, "kfm://fixture/private_marker" + surrogate)
                        # Valid UTF-8 JSON bytes can contain an escaped lone surrogate.
                        raw = json.dumps(candidate, ensure_ascii=True).encode("utf-8")
                        input_path.write_bytes(raw)
                        loaded, findings = MODULE.load_json_object(input_path)
                        self.assertEqual(findings, [])
                        self.assertEqual(loaded, candidate)
                        result = subprocess.run(
                            [sys.executable, str(MODULE_PATH), "--input", str(input_path)],
                            cwd=ROOT, capture_output=True, text=True, timeout=30, check=False,
                        )
                        self.assertEqual(result.returncode, 1, (result.stdout, result.stderr))
                        self.assertEqual(result.stderr, "")
                        self.assertEqual(json.loads(result.stdout), {
                            "outcome": "ERROR", "codes": ["MANIFEST_CANONICALIZATION_INVALID"],
                        })
                        self.assertNotIn("private_marker", result.stdout)
                        self.assertNotIn(str(input_path), result.stdout)
                        self.assertEqual(input_path.read_bytes(), raw)

    def test_valid_unicode_reference_api_and_cli_preserve_pass(self) -> None:
        for suffix in ("café", "農業", "🌾", "e\u0301", "\ufffd"):
            with self.subTest(suffix=suffix), tempfile.TemporaryDirectory() as temp:
                candidate = self._candidate("pass_complete_range_integrity_without_format_claim")
                candidate["artifact"]["source_artifact_manifest_ref"] = "kfm://fixture/" + suffix
                candidate["manifest_spec_hash"] = MODULE.compute_manifest_spec_hash(candidate)
                self.assertEqual(MODULE.validate_candidate(candidate).outcome, "PASS")
                input_path = Path(temp) / "candidate.json"
                for escaped in (False, True):
                    with self.subTest(escaped=escaped):
                        raw = json.dumps(candidate, ensure_ascii=escaped).encode("utf-8")
                        input_path.write_bytes(raw)
                        result = subprocess.run(
                            [sys.executable, str(MODULE_PATH), "--input", str(input_path)],
                            cwd=ROOT, capture_output=True, text=True, timeout=30, check=False,
                        )
                        self.assertEqual(result.returncode, 0, (result.stdout, result.stderr))
                        self.assertEqual(result.stderr, "")
                        self.assertEqual(json.loads(result.stdout), {"outcome": "PASS", "codes": []})
                        self.assertEqual(input_path.read_bytes(), raw)

    def test_valid_unicode_canonical_bytes_retain_existing_hashes(self) -> None:
        vectors = (
            ("café", "2d7fba14f0a7cffed454bc268d791c0f32d11f62946998a323087ccf5df29075"),
            ("農業", "1edfec5ac24c75fe91d7b19458354ecc82589777992babb4aaf8aa9c18805dc8"),
            ("🌾", "615aad8b04ec8655ba39060b4c1eb9021a0da1f55577641fd1b9fe651effddb2"),
            ("e\u0301", "bf1c0db8e2dcab417156b09650994aeebd8c0275198748bccb42f0b97de669c2"),
        )
        for value, digest in vectors:
            with self.subTest(value=value):
                self.assertEqual(MODULE.canonical_hash({"label": value}), "sha256:" + digest)

    def test_unexpected_hash_failures_and_process_control_propagate(self) -> None:
        candidate = self._candidate("pass_complete_range_integrity_without_format_claim")
        for error in (RuntimeError, KeyboardInterrupt, SystemExit):
            with self.subTest(error=error.__name__), mock.patch.object(
                MODULE, "compute_manifest_spec_hash", side_effect=error("unexpected"),
            ):
                with self.assertRaises(error):
                    MODULE.validate_candidate(candidate)


if __name__ == "__main__":
    unittest.main()
