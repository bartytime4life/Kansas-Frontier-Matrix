from __future__ import annotations

import copy
import json
import subprocess
import sys
import socket
import tempfile
import unittest
from decimal import localcontext
from pathlib import Path
from unittest import mock

from jsonschema import Draft202012Validator

from tools.validators import validate_temporal_uniqueness_assessment as validator


class TemporalUniquenessAssessmentTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.manifest = json.loads(validator.FIXTURE_PATH.read_text(encoding="utf-8"))

    def _case(self, name: str) -> dict[str, object]:
        return next(item for item in self.manifest["cases"] if item["name"] == name)

    def _candidate(self, name: str) -> dict[str, object]:
        return validator.materialize_fixture_case(self.manifest, self._case(name))

    def test_schema_is_valid_closed_draft_2020_12(self) -> None:
        schema = validator._load_schema()
        Draft202012Validator.check_schema(schema)
        self.assertFalse(schema["additionalProperties"])
        self.assertFalse(schema["x-kfm"]["table_inspection"])
        self.assertFalse(schema["x-kfm"]["constraint_execution"])
        self.assertFalse(schema["x-kfm"]["authority_effects"])

    def test_fixture_manifest_matches_exact_outcomes(self) -> None:
        results = validator.validate_fixture_manifest()
        self.assertEqual(31, len(results))
        self.assertTrue(all(item["ok"] for item in results), results)

    def test_modes_conflict_rules_and_allowance_policies_have_positive_coverage(self) -> None:
        for name in (
            "pass_valid_time_half_open_nonoverlap",
            "pass_no_declared_peers",
            "pass_supersession_overlap_allowed",
            "pass_reviewed_parallel_overlap_allowed",
            "pass_transaction_time_nonoverlap",
            "pass_bitemporal_all_axes_rule_nonconflict",
        ):
            self.assertEqual("PASS", validator.validate_candidate(self._candidate(name)).outcome)

    def test_unresolved_profile_policy_records_and_windows_abstain(self) -> None:
        for name in (
            "abstain_key_profile_unresolved",
            "abstain_overlap_policy_unresolved",
            "abstain_subject_record_unresolved",
            "abstain_peer_record_unresolved",
            "abstain_subject_window_unresolved",
            "abstain_peer_window_unresolved",
        ):
            self.assertEqual("ABSTAIN", validator.validate_candidate(self._candidate(name)).outcome)

    def test_known_overlap_conflicts_deny(self) -> None:
        for name in (
            "deny_overlap_conflict",
            "deny_closed_endpoint_conflict",
            "deny_bitemporal_any_axis_conflict",
        ):
            result = validator.validate_candidate(self._candidate(name))
            self.assertEqual("DENY", result.outcome)
            self.assertIn("TEMPORAL_UNIQUENESS_CONFLICT", result.codes)

    def test_policy_lineage_state_and_action_guards_deny(self) -> None:
        for name in (
            "deny_supersession_lineage_missing",
            "deny_parallel_review_reference_missing",
            "deny_declared_state_mismatch",
            "deny_failure_action_and_review_required",
            "deny_failure_action_mismatch",
        ):
            self.assertEqual("DENY", validator.validate_candidate(self._candidate(name)).outcome)

    def test_endpoint_inclusion_changes_pair_conflict(self) -> None:
        candidate = self._candidate("pass_valid_time_half_open_nonoverlap")
        axis = candidate["comparisons"][0]["axes"][0]
        self.assertFalse(validator.intervals_overlap(axis["subject_window"], axis["peer_window"]))
        closed = copy.deepcopy(candidate)
        closed["comparisons"][0]["axes"][0]["subject_window"]["end_inclusive"] = True
        closed_axis = closed["comparisons"][0]["axes"][0]
        self.assertTrue(validator.intervals_overlap(closed_axis["subject_window"], closed_axis["peer_window"]))

    def test_profile_hash_binds_key_policy_and_bitemporal_axes(self) -> None:
        candidate = self._candidate("pass_bitemporal_all_axes_rule_nonconflict")
        self.assertEqual(candidate["profile_spec_hash"], validator.compute_profile_hash(candidate))
        changed = copy.deepcopy(candidate)
        changed["key_profile"]["pair_conflict_rule"] = "ANY_DECLARED_AXIS_OVERLAP"
        self.assertNotEqual(candidate["profile_spec_hash"], validator.compute_profile_hash(changed))

    def test_fixture_replay_is_deterministic_and_no_network(self) -> None:
        with mock.patch.object(socket, "create_connection", side_effect=AssertionError("network denied")), mock.patch.object(
            socket, "socket", side_effect=AssertionError("network denied")
        ):
            first = validator.validate_fixture_manifest()
            second = validator.validate_fixture_manifest()
        self.assertEqual(first, second)

    def test_duplicate_nonfinite_symlink_and_oversize_are_errors(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            duplicate = root / "duplicate.json"
            duplicate.write_text('{"a":1,"a":2}', encoding="utf-8")
            nonfinite = root / "nonfinite.json"
            nonfinite.write_text('{"a":NaN}', encoding="utf-8")
            target = root / "target.json"
            target.write_text("{}", encoding="utf-8")
            link = root / "link.json"
            link.symlink_to(target)
            oversized = root / "oversized.json"
            oversized.write_bytes(b" " * (validator.MAX_FILE_BYTES + 1))
            for path, code in (
                (duplicate, "JSON_DUPLICATE_KEY"),
                (nonfinite, "JSON_NONFINITE_NUMBER"),
                (link, "INPUT_SYMLINK_DENIED"),
                (oversized, "FILE_TOO_LARGE"),
            ):
                value, findings = validator.load_json_object(path)
                self.assertIsNone(value)
                self.assertEqual(code, findings[0].code)



    def _precision_candidate(self, mode="BITEMPORAL", rule="ANY_DECLARED_AXIS_OVERLAP"):
        candidate = self._candidate("pass_valid_time_half_open_nonoverlap")
        candidate["key_profile"].update(temporal_mode=mode, pair_conflict_rule=rule)
        template = candidate["comparisons"][0]["axes"][0]
        candidate["comparisons"][0]["axes"] = [
            dict(copy.deepcopy(template), axis=axis) for axis in validator.AXES_BY_MODE[mode]
        ]
        return candidate

    def _timestamps(self, candidate):
        fields = [("/assessed_at", candidate, "assessed_at")]
        for index, axis in enumerate(candidate["comparisons"][0]["axes"]):
            for side in ("subject", "peer"):
                window = axis[side + "_window"]
                fields.extend((f"/comparisons/0/axes/{index}/{side}_window/{key}", window, key)
                              for key in ("start", "end"))
        return fields

    def _prepare_utc_denial(self, candidate, index):
        pass  # Invalid axes already block classification; NONE remains coherent.

    def test_exact_precision_preserves_overlap_gap_and_positive_intervals(self):
        conflicts = ["AXIS_OVERLAP_MISMATCH", "DECLARED_STATE_MISMATCH",
                     "FAILURE_ACTION_REQUIRED", "FAILURE_REVIEW_REFERENCE_REQUIRED",
                     "TEMPORAL_UNIQUENESS_CONFLICT"]
        variants = (("VALID_TIME", "ANY_DECLARED_AXIS_OVERLAP"),
                    ("TRANSACTION_TIME", "ANY_DECLARED_AXIS_OVERLAP"),
                    ("BITEMPORAL", "ANY_DECLARED_AXIS_OVERLAP"),
                    ("BITEMPORAL", "ALL_DECLARED_AXES_OVERLAP"))
        for mode, rule in variants:
            for digits in (6, 7, 9, 40):
                for pattern in ("overlap", "gap", "narrow", "equal_open", "equal_closed"):
                    with self.subTest(mode=mode, rule=rule, digits=digits, pattern=pattern), localcontext() as context:
                        context.prec = 6
                        candidate = self._precision_candidate(mode, rule)
                        low = "2026-08-03T12:00:01." + "0" * (digits - 1) + "1Z"
                        high = low[:-2] + "2Z"
                        for axis in candidate["comparisons"][0]["axes"]:
                            subject, peer = axis["subject_window"], axis["peer_window"]
                            subject.update(start="2026-08-03T12:00:00Z", end=high,
                                           start_inclusive=True, end_inclusive=False)
                            peer.update(start=low, end="2026-08-03T12:00:02Z",
                                        start_inclusive=True, end_inclusive=False)
                            if pattern == "gap":
                                subject.update(end=low, end_inclusive=True)
                                peer["start"] = high
                            elif pattern == "narrow":
                                subject.update(start=low, end=high)
                                peer["start"] = "2026-08-03T12:00:02Z"
                                peer["end"] = "2026-08-03T12:00:03Z"
                            elif pattern.startswith("equal"):
                                subject.update(end=low, end_inclusive=pattern == "equal_closed")
                        denied = pattern in ("overlap", "equal_closed")
                        self._assert_result(candidate, "DENY" if denied else "PASS", conflicts if denied else [])

    def test_fractional_shared_endpoint_requires_both_inclusions(self):
        for digits in (7, 40):
            for subject_end in (False, True):
                for peer_start in (False, True):
                    with self.subTest(digits=digits, subject_end=subject_end, peer_start=peer_start):
                        candidate = self._precision_candidate("VALID_TIME")
                        axis = candidate["comparisons"][0]["axes"][0]
                        instant = "2026-01-01T00:00:01." + "0" * (digits - 1) + "1Z"
                        axis["subject_window"].update(start="2026-01-01T00:00:00Z",
                                                      end=instant, end_inclusive=subject_end)
                        axis["peer_window"].update(start=instant, end="2026-01-01T00:00:02Z",
                                                   start_inclusive=peer_start)
                        self.assertEqual(subject_end and peer_start,
                                         validator.intervals_overlap(axis["subject_window"], axis["peer_window"]))

    def _assert_result(self, candidate, outcome, codes):
        candidate["profile_spec_hash"] = validator.compute_profile_hash(candidate)
        original = copy.deepcopy(candidate)
        result = validator.validate_candidate(candidate)
        self.assertEqual((outcome, sorted(codes)), (result.outcome, result.codes))
        self.assertEqual(original, candidate)
        return result

    def test_timestamp_format_is_enforced_without_optional_checkers(self):
        invalid = (
            "2026-01-01T00:00:00", "2026-01-01 00:00:00Z",
            "2026-01-01T24:00:00Z", "2026-01-01T24:01:00Z",
            "2026-01-01T23:59:60Z", "2026-01-01T00:60:00Z",
            "2026-02-29T00:00:00Z", "0000-01-01T00:00:00Z",
            "2026-01-01T00:00:00+24:00", "2026-01-01T00:00:00+00:60",
            "2026-01-01T00:00:00,1Z", "2026-W01-1T00:00:00Z",
            "2026-01-01T00:00Z", "2026-01-01T00:00:00Z\n",
        )
        for optional in (True, False):
            checkers = validator.FormatChecker.checkers.copy() if optional else {}
            with mock.patch.dict(validator.FormatChecker.checkers, checkers, clear=True):
                for index in range(len(self._timestamps(self._precision_candidate()))):
                    for value in invalid:
                        with self.subTest(optional=optional, index=index, value=value):
                            candidate = self._precision_candidate()
                            field, target, key = self._timestamps(candidate)[index]
                            target[key] = value
                            result = self._assert_result(candidate, "ERROR", ["SCHEMA_INVALID"])
                            self.assertEqual([validator.Finding("SCHEMA_INVALID", field)], list(result.findings))

    def test_comparison_normalization_preserves_complete_hash_inputs(self):
        for index in range(len(self._timestamps(self._precision_candidate()))):
            for spelling in ("lowercase_t", "zero_fraction"):
                with self.subTest(index=index, spelling=spelling):
                    candidate = self._precision_candidate()
                    self._assert_result(candidate, "PASS", [])
                    previous = candidate["profile_spec_hash"]
                    _, target, key = self._timestamps(candidate)[index]
                    target[key] = (target[key].replace("T", "t") if spelling == "lowercase_t"
                                   else target[key][:-1] + ".0000000000000000000000000000000000000000Z")
                    self.assertNotEqual(previous, validator.compute_profile_hash(candidate))
                    self._assert_result(candidate, "PASS", [])

    def test_cli_returns_structured_utc_denial(self):
        candidate = self._precision_candidate()
        _, target, key = self._timestamps(candidate)[1]
        target[key] = target[key][:-1] + "z"
        self._prepare_utc_denial(candidate, 1)
        candidate["profile_spec_hash"] = validator.compute_profile_hash(candidate)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "candidate.json"
            data = json.dumps(candidate).encode()
            path.write_bytes(data)
            result = subprocess.run(
                [sys.executable, str(Path(validator.__file__)), "--input", str(path)],
                capture_output=True, text=True, timeout=15,
            )
            self.assertEqual(1, result.returncode)
            self.assertEqual("", result.stderr)
            self.assertEqual({"outcome": "DENY", "codes": ["UTC_TIMESTAMP_REQUIRED"]}, json.loads(result.stdout))
            self.assertEqual(data, path.read_bytes())

    def test_noncanonical_utc_returns_existing_finite_diagnostic(self):
        for index in range(len(self._timestamps(self._precision_candidate()))):
            for suffix in ("z", "+00:00", "-00:00", "+01:00"):
                with self.subTest(index=index, suffix=suffix):
                    candidate = self._precision_candidate()
                    field, target, key = self._timestamps(candidate)[index]
                    target[key] = target[key][:-1] + suffix
                    self._prepare_utc_denial(candidate, index)
                    result = self._assert_result(candidate, "DENY", ["UTC_TIMESTAMP_REQUIRED"])
                    self.assertEqual([validator.Finding("UTC_TIMESTAMP_REQUIRED", field)], list(result.findings))


if __name__ == "__main__":
    unittest.main()
