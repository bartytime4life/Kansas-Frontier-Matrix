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

from tools.validators import validate_temporal_reference_integrity_assessment as validator


class TemporalReferenceIntegrityAssessmentTests(unittest.TestCase):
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
        self.assertFalse(schema["x-kfm"]["constraint_execution"])
        self.assertFalse(schema["x-kfm"]["authority_effects"])

    def test_fixture_manifest_matches_exact_outcomes(self) -> None:
        results = validator.validate_fixture_manifest()
        self.assertEqual(28, len(results))
        self.assertTrue(all(item["ok"] for item in results), results)

    def test_modes_roles_and_constraints_have_positive_coverage(self) -> None:
        for name in (
            "pass_valid_time_geography_within",
            "pass_transaction_time_source_overlap",
            "pass_bitemporal_identity",
            "pass_subject_start_within_other",
            "pass_subject_end_within_source",
        ):
            self.assertEqual("PASS", validator.validate_candidate(self._candidate(name)).outcome)

    def test_unresolved_records_and_windows_abstain(self) -> None:
        for name in (
            "abstain_subject_record_unresolved",
            "abstain_target_record_unresolved",
            "abstain_subject_window_unresolved",
            "abstain_target_window_unresolved",
        ):
            self.assertEqual("ABSTAIN", validator.validate_candidate(self._candidate(name)).outcome)

    def test_missing_records_and_temporal_violations_deny(self) -> None:
        for name in (
            "deny_target_record_missing_quarantine_recommendation",
            "deny_subject_record_missing",
            "deny_subject_not_within_target",
            "deny_disjoint_overlap",
            "deny_shared_endpoint_excluded",
        ):
            self.assertEqual("DENY", validator.validate_candidate(self._candidate(name)).outcome)

    def test_axis_role_state_and_disposition_mismatches_deny(self) -> None:
        for name in (
            "deny_check_state_mismatch",
            "deny_overall_state_mismatch",
            "deny_mode_axis_set_mismatch",
            "deny_duplicate_temporal_axis",
            "deny_target_role_kind_mismatch",
            "deny_failure_action_mismatch",
            "deny_failure_review_reference_missing",
        ):
            self.assertEqual("DENY", validator.validate_candidate(self._candidate(name)).outcome)

    def test_boundary_inclusion_changes_overlap(self) -> None:
        denied = self._candidate("deny_shared_endpoint_excluded")
        check = denied["checks"][0]
        self.assertFalse(
            validator.evaluate_constraint(
                check["constraint"], check["subject_window"], check["target_window"]
            )
        )
        included = copy.deepcopy(denied)
        included["checks"][0]["target_window"]["start_inclusive"] = True
        self.assertTrue(
            validator.evaluate_constraint(
                check["constraint"],
                included["checks"][0]["subject_window"],
                included["checks"][0]["target_window"],
            )
        )

    def test_profile_hash_binds_both_bitemporal_axes(self) -> None:
        candidate = self._candidate("pass_bitemporal_identity")
        self.assertEqual(candidate["profile_spec_hash"], validator.compute_profile_hash(candidate))
        changed = copy.deepcopy(candidate)
        changed["checks"][1]["target_window"]["end_inclusive"] = True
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



    def _precision_candidate(self, mode="BITEMPORAL"):
        candidate = self._candidate("pass_valid_time_geography_within")
        candidate["temporal_mode"] = mode
        template = candidate["checks"][0]
        candidate["checks"] = [dict(copy.deepcopy(template), axis=axis)
                               for axis in validator.AXES_BY_MODE[mode]]
        return candidate

    def _timestamps(self, candidate):
        fields = [("/assessed_at", candidate, "assessed_at")]
        for index, check in enumerate(candidate["checks"]):
            for side in ("subject", "target"):
                window = check[side + "_window"]
                fields.extend((f"/checks/{index}/{side}_window/{key}", window, key)
                              for key in ("start", "end"))
        return fields

    def _prepare_utc_denial(self, candidate, index):
        if index:
            candidate["declared_overall_state"] = "VIOLATED"
            candidate["failure_handling"].update(
                recommended_action="DENY_CANDIDATE",
                review_record_refs=["kfm:review:synthetic:utc-diagnostic"],
            )

    def test_exact_precision_preserves_all_four_constraints(self):
        invalid_codes = ["CHECK_STATE_MISMATCH", "FAILURE_ACTION_REQUIRED",
                         "FAILURE_REVIEW_REFERENCE_REQUIRED", "OVERALL_STATE_MISMATCH",
                         "TEMPORAL_REFERENCE_INVALID"]
        constraints = ("SUBJECT_WITHIN_TARGET", "SUBJECT_OVERLAPS_TARGET",
                       "SUBJECT_START_WITHIN_TARGET", "SUBJECT_END_WITHIN_TARGET")
        for mode in validator.AXES_BY_MODE:
            for constraint in constraints:
                for relation in ("valid", "invalid", "equal"):
                    for digits in (6, 7, 9, 40):
                        with self.subTest(mode=mode, constraint=constraint, relation=relation, digits=digits), localcontext() as context:
                            context.prec = 6
                            candidate = self._precision_candidate(mode)
                            second = "00" if constraint in constraints[::2] else "01"
                            low = "2026-08-03T12:00:" + second + "." + "0" * (digits - 1) + "1Z"
                            high = low[:-2] + "2Z"
                            left, right = ((low, high) if relation == "invalid" else
                                           ((high, low) if relation == "valid" else (low, low)))
                            for check in candidate["checks"]:
                                check["constraint"] = constraint
                                subject, target = check["subject_window"], check["target_window"]
                                subject.update(start="2026-08-03T12:00:00Z", end="2026-08-03T12:00:01Z",
                                               start_inclusive=True, end_inclusive=True)
                                target.update(start="2026-08-03T12:00:00Z", end="2026-08-03T12:00:02Z",
                                              start_inclusive=True, end_inclusive=True)
                                if constraint in constraints[::2]:
                                    subject["start"], target["start"] = left, right
                                elif constraint == "SUBJECT_OVERLAPS_TARGET":
                                    subject["end"], target["start"] = left, right
                                else:
                                    subject["end"], target["end"] = right, left
                            denied = relation == "invalid"
                            self._assert_result(candidate, "DENY" if denied else "PASS",
                                                invalid_codes if denied else [])

    def test_narrow_intervals_at_finite_calendar_limits(self):
        for mode in validator.AXES_BY_MODE:
            for date in ("0001-01-01", "9999-12-31"):
                for digits in (7, 40):
                    with self.subTest(mode=mode, date=date, digits=digits), localcontext() as context:
                        context.prec = 6
                        candidate = self._precision_candidate(mode)
                        low = date + "T00:00:00." + "0" * (digits - 1) + "1Z"
                        for check in candidate["checks"]:
                            check["subject_window"].update(start=low, end=low[:-2] + "2Z")
                            check["target_window"].update(start=date + "T00:00:00Z", end=date + "T00:00:01Z")
                        self._assert_result(candidate, "PASS", [])

    def test_fractional_equal_boundary_respects_containment_flags(self):
        for subject_inclusive in (False, True):
            for target_inclusive in (False, True):
                for endpoint in ("start", "end"):
                    with self.subTest(subject=subject_inclusive, target=target_inclusive, endpoint=endpoint):
                        candidate = self._precision_candidate("VALID_TIME")
                        check = candidate["checks"][0]
                        subject, target = check["subject_window"], check["target_window"]
                        subject.update(start="2026-01-01T00:00:00.0000001Z",
                                       end="2026-01-01T00:00:00.0000002Z")
                        target.update(start=subject["start"], end=subject["end"])
                        for side in (subject, target):
                            side.update(start_inclusive=True, end_inclusive=True)
                        subject[endpoint + "_inclusive"] = subject_inclusive
                        target[endpoint + "_inclusive"] = target_inclusive
                        self.assertEqual(not subject_inclusive or target_inclusive,
                                         validator.evaluate_constraint("SUBJECT_WITHIN_TARGET", subject, target))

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
