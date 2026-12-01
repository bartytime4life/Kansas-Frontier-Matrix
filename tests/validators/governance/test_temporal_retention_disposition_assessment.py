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
from decimal import localcontext
from unittest import mock

from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parents[3]
MODULE_PATH = (
    ROOT
    / "tools/validators/governance/validate_temporal_retention_disposition_assessment.py"
)
SPEC = importlib.util.spec_from_file_location(
    "validate_temporal_retention_disposition_assessment", MODULE_PATH
)
assert SPEC and SPEC.loader
MODULE = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = MODULE
SPEC.loader.exec_module(MODULE)


class TemporalRetentionDispositionAssessmentTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        manifest = json.loads(MODULE.FIXTURES.read_text(encoding="utf-8"))
        cls.cases = {case["case_id"]: case for case in manifest["cases"]}

    def _candidate(self, case_id: str) -> dict[str, object]:
        return copy.deepcopy(self.cases[case_id]["candidate"])

    def test_schema_is_valid_draft_2020_12(self) -> None:
        Draft202012Validator.check_schema(
            json.loads(MODULE.SCHEMA.read_text(encoding="utf-8"))
        )

    def test_exact_fixture_matrix(self) -> None:
        for case_id, case in self.cases.items():
            with self.subTest(case_id=case_id):
                result = MODULE.validate_payload(case["candidate"])
                self.assertEqual(result.outcome, case["expected_outcome"])
                self.assertEqual(
                    [finding.code for finding in result.findings],
                    case["expected_findings"],
                )

    def test_finite_outcomes_are_covered(self) -> None:
        outcomes = {
            MODULE.validate_payload(case["candidate"]).outcome
            for case in self.cases.values()
        }
        self.assertEqual(outcomes, {"PASS", "ABSTAIN", "DENY", "ERROR"})

    def test_only_retain_archive_and_compact_can_pass(self) -> None:
        passing = {
            case["candidate"]["subject"]["disposition"]
            for case in self.cases.values()
            if MODULE.validate_payload(case["candidate"]).outcome == "PASS"
        }
        self.assertEqual(passing, {"RETAIN", "ARCHIVE", "COMPACT"})

    def test_erasure_never_passes_local_assessment(self) -> None:
        erasure_results = {
            MODULE.validate_payload(case["candidate"]).outcome
            for case in self.cases.values()
            if case["candidate"]["subject"]["disposition"] == "ERASE"
        }
        self.assertTrue(erasure_results)
        self.assertNotIn("PASS", erasure_results)

    def test_every_fixture_denies_all_authority(self) -> None:
        for case_id, case in self.cases.items():
            with self.subTest(case_id=case_id):
                self.assertFalse(any(case["candidate"]["authority"].values()))
                self.assertFalse(case["candidate"]["decision"]["execution_authorized"])

    def test_identity_binds_disposition_semantics(self) -> None:
        candidate = self._candidate("pass_retain_complete_history")
        digest, assessment_id = MODULE.canonical_identity(candidate)
        self.assertEqual(candidate["spec_hash"], digest)
        self.assertEqual(candidate["assessment_id"], assessment_id)
        changed = copy.deepcopy(candidate)
        changed["retention_controls"]["proof_preservation"] = "DIGEST_ONLY"
        self.assertNotEqual(digest, MODULE.canonical_identity(changed)[0])

    def test_noncanonical_decision_fails_closed(self) -> None:
        candidate = self._candidate("pass_archive_complete_history")
        candidate["decision"]["recommendation"] = "REJECT"
        candidate["spec_hash"], candidate["assessment_id"] = MODULE.canonical_identity(
            candidate
        )
        result = MODULE.validate_payload(candidate)
        self.assertEqual(result.outcome, "DENY")
        self.assertEqual(
            [finding.code for finding in result.findings],
            ["RETENTION_DECISION_MISMATCH"],
        )

    def test_file_loader_rejects_unsafe_json(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            duplicate = root / "duplicate.json"
            duplicate.write_text('{"a":1,"a":2}', encoding="utf-8")
            self.assertEqual(
                [finding.code for finding in MODULE.validate_file(duplicate).findings],
                ["RETENTION_JSON_DUPLICATE_KEY"],
            )
            nonfinite = root / "nonfinite.json"
            nonfinite.write_text('{"a":Infinity}', encoding="utf-8")
            self.assertEqual(
                [finding.code for finding in MODULE.validate_file(nonfinite).findings],
                ["RETENTION_JSON_NONFINITE_NUMBER"],
            )

    def test_fixture_replay_is_deterministic_and_no_network(self) -> None:
        with mock.patch.object(
            socket, "create_connection", side_effect=AssertionError("network denied")
        ), mock.patch.object(
            socket, "socket", side_effect=AssertionError("network denied")
        ):
            first = [
                MODULE.validate_payload(case["candidate"])
                for case in self.cases.values()
            ]
            second = [
                MODULE.validate_payload(case["candidate"])
                for case in self.cases.values()
            ]
        self.assertEqual(first, second)

    def _assert_result(self, candidate, outcome, findings):
        candidate["spec_hash"], candidate["assessment_id"] = MODULE.canonical_identity(candidate)
        original = copy.deepcopy(candidate)
        result = MODULE.validate_payload(candidate)
        self.assertEqual(outcome, result.outcome)
        self.assertEqual(sorted(findings), [(f.code, f.path) for f in result.findings])
        self.assertEqual(original, candidate)

    def _stamp(self, digits, rank, zone="Z"):
        return "2026-08-03T12:00:00." + "0" * (digits - 1) + str(rank) + zone

    def test_proposal_order_preserves_all_fractional_digits_and_decisions(self):
        fixtures = ("pass_retain_complete_history", "pass_archive_complete_history",
                    "pass_compact_with_archive_and_rollback", "abstain_verified_erasure_handoff")
        for fixture in fixtures:
            control = MODULE.validate_payload(self._candidate(fixture))
            for order in ("increasing", "equal", "reversed"):
                for digits in (6, 7, 9, 40):
                    for zone in ("Z", "+00:00", "-00:00", "+01:00"):
                        with self.subTest(fixture=fixture, order=order, digits=digits, zone=zone), localcontext() as context:
                            context.prec = 6
                            candidate = self._candidate(fixture)
                            candidate["subject"].update(proposed_at=self._stamp(digits, 2, zone),
                                effective_at=self._stamp(digits, {"increasing": 3, "equal": 2, "reversed": 1}[order], zone))
                            findings = ([("RETENTION_TIME_ORDER_INVALID", "/subject/effective_at")] if order == "reversed"
                                        else [(f.code, f.path) for f in control.findings])
                            self._assert_result(candidate, "DENY" if order == "reversed" else control.outcome, findings)
                            self.assertFalse(candidate["decision"]["execution_authorized"])
                            self.assertFalse(any(candidate["authority"].values()))

    def test_nullable_effective_time_keeps_disposition_requirements(self):
        for fixture in ("pass_retain_complete_history", "pass_archive_complete_history",
                        "pass_compact_with_archive_and_rollback", "abstain_verified_erasure_handoff"):
            with self.subTest(fixture=fixture):
                candidate = self._candidate(fixture)
                candidate["subject"]["effective_at"] = None
                retained = candidate["subject"]["disposition"] == "RETAIN"
                self._assert_result(candidate, "PASS" if retained else "DENY",
                                    [] if retained else [("RETENTION_DECISION_MISMATCH", "/decision")])

    def test_timestamp_shape_is_enforced_without_optional_checkers(self):
        invalid = (
            "2026-01-01T00:00:00", "2026-01-01 00:00:00Z",
            "2026-01-01T24:00:00Z", "9999-12-31T24:00:00Z",
            "2026-01-01T23:59:60Z", "2026-01-01T00:60:00Z",
            "2026-02-29T00:00:00Z", "0000-01-01T00:00:00Z",
            "2026-01-01T00:00:00+24:00", "2026-01-01T00:00:00+00:60",
            "2026-01-01T00:00:00,1Z", "2026-W01-1T00:00:00Z",
            "2026-01-01T00:00Z", "2026-01-01T00:00:00Z\n",
        )
        for optional in (True, False):
            checkers = MODULE.FormatChecker.checkers.copy() if optional else {}
            with mock.patch.dict(MODULE.FormatChecker.checkers, checkers, clear=True):
                for key in ("proposed_at", "effective_at"):
                    for value in invalid:
                        with self.subTest(optional=optional, key=key, value=value):
                            candidate = self._candidate("pass_retain_complete_history")
                            candidate["subject"][key] = value
                            self._assert_result(candidate, "DENY", [("RETENTION_SCHEMA_INVALID", "/subject/" + key)])

    def test_lowercase_z_retains_schema_rejection(self):
        for key in ("proposed_at", "effective_at"):
            with self.subTest(key=key):
                candidate = self._candidate("pass_retain_complete_history")
                candidate["subject"][key] = "2026-08-03T12:00:00z"
                self._assert_result(candidate, "DENY", [("RETENTION_SCHEMA_INVALID", "/subject/" + key)])

    def test_exact_comparison_keeps_raw_identity_and_finite_calendar_bounds(self):
        pairs = (
            ("2026-01-01T00:00:00.1Z", "2026-01-01T01:00:00.1000000000000000000000000000000000000000+01:00"),
            ("0001-01-01T00:00:00.1+23:59", "0001-01-01T00:00:00.1Z"),
            ("9999-12-31T23:59:59.1Z", "9999-12-31T23:59:59.2-23:59"),
        )
        for proposed, effective in pairs:
            with self.subTest(proposed=proposed, effective=effective):
                candidate = self._candidate("pass_retain_complete_history")
                previous = candidate["spec_hash"]
                candidate["subject"].update(proposed_at=proposed, effective_at=effective)
                self.assertNotEqual(previous, MODULE.canonical_identity(candidate)[0])
                self._assert_result(candidate, "PASS", [])
        for key in ("proposed_at", "effective_at"):
            for spelling in ("lowercase_t", "zero_fraction", "zero_offset"):
                with self.subTest(key=key, spelling=spelling):
                    candidate = self._candidate("pass_retain_complete_history")
                    candidate["subject"].update(proposed_at="2026-01-01T00:00:00Z", effective_at="2026-01-01T00:00:00Z")
                    self._assert_result(candidate, "PASS", [])
                    previous = candidate["spec_hash"]
                    value = candidate["subject"][key]
                    candidate["subject"][key] = {"lowercase_t": value.replace("T", "t"),
                        "zero_fraction": value[:-1] + "." + "0" * 40 + "Z", "zero_offset": value[:-1] + "+00:00"}[spelling]
                    self.assertNotEqual(previous, MODULE.canonical_identity(candidate)[0])
                    self._assert_result(candidate, "PASS", [])

    def test_time_findings_do_not_hide_independent_decision_mismatch(self):
        candidate = self._candidate("pass_archive_complete_history")
        candidate["subject"].update(proposed_at=self._stamp(40, 2), effective_at=self._stamp(40, 1))
        candidate["decision"]["recommendation"] = "REJECT"
        self._assert_result(candidate, "DENY", [("RETENTION_DECISION_MISMATCH", "/decision"),
                                                ("RETENTION_TIME_ORDER_INVALID", "/subject/effective_at")])

    def test_cli_reports_exact_time_order_denial(self):
        candidate = self._candidate("pass_retain_complete_history")
        candidate["subject"].update(proposed_at=self._stamp(40, 2), effective_at=self._stamp(40, 1))
        candidate["spec_hash"], candidate["assessment_id"] = MODULE.canonical_identity(candidate)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "candidate.json"
            original = json.dumps(candidate).encode()
            path.write_bytes(original)
            result = subprocess.run([sys.executable, str(MODULE_PATH), str(path)], capture_output=True, text=True, timeout=15)
            self.assertEqual(4, result.returncode)
            self.assertEqual("", result.stderr)
            payload = json.loads(result.stdout)
            self.assertEqual("DENY", payload["outcome"])
            self.assertEqual([{"code": "RETENTION_TIME_ORDER_INVALID", "path": "/subject/effective_at"}], payload["findings"])
            self.assertEqual(original, path.read_bytes())


if __name__ == "__main__":
    unittest.main()
