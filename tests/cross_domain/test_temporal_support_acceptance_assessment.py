from __future__ import annotations

import copy
import importlib.util
import json
import socket
import sys
import unittest
from decimal import Inexact, Rounded, localcontext
from pathlib import Path
from unittest import mock

from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parents[2]
MODULE_PATH = ROOT / "tools/validators/validate_temporal_support_acceptance_assessment.py"
SPEC = importlib.util.spec_from_file_location("temporal_support_acceptance_validator", MODULE_PATH)
assert SPEC and SPEC.loader
MODULE = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = MODULE
SPEC.loader.exec_module(MODULE)

SUBJECT_KINDS = ("TILE_ARTIFACT", "LAYER_MANIFEST", "EVIDENCE_BUNDLE", "POLICY_DECISION", "AI_ENVELOPE")
CLOCK_FIELDS = ("valid_time/start", "valid_time/end", "observed_at", "source_updated_at",
                "retrieved_at", "release_time", "correction_time", "as_of_time", "evaluated_at")
ORDER_CODES = {
    "valid_time": "INVALID_VALID_TIME_INTERVAL",
    "observed_at": "OBSERVED_AFTER_RETRIEVAL",
    "source_updated_at": "SOURCE_UPDATED_AFTER_RETRIEVAL",
    "correction_time": "CORRECTION_BEFORE_RELEASE",
}


class TemporalSupportAcceptanceAssessmentTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.manifest = json.loads(MODULE.FIXTURE_PATH.read_text(encoding="utf-8"))
        cls.cases = {case["name"]: case for case in cls.manifest["cases"]}

    def candidate(self, name: str) -> dict[str, object]:
        return MODULE.build_fixture_candidate(self.cases[name])

    def _relation_candidate(self, rule: str, left: str, right: str, kind: str) -> dict[str, object]:
        candidate = self.candidate("pass_released_layer")
        candidate["subject"]["kind"] = kind
        dimensions = candidate["time_dimensions"]
        if rule == "valid_time":
            dimensions["valid_time"] = {"start": left, "end": right}
        elif rule == "correction_time":
            candidate["release_state"] = "CORRECTED"
            dimensions["release_time"], dimensions["correction_time"] = left, right
        else:
            dimensions[rule], dimensions["retrieved_at"] = left, right
        return candidate

    def _set_clock(self, candidate: dict[str, object], field: str, value: object) -> None:
        target = candidate if field == "evaluated_at" else candidate["time_dimensions"]
        parts = field.split("/")
        if len(parts) == 2:
            target = target[parts[0]]
        target[parts[-1]] = value

    def _assert_result(self, candidate: dict[str, object], outcome: str, codes=()) -> None:
        candidate["profile_spec_hash"] = MODULE.compute_profile_hash(candidate)
        original = json.dumps(candidate, sort_keys=True)
        self.assertEqual(MODULE.validate_candidate(candidate).as_dict(), {"outcome": outcome, "codes": list(codes)})
        self.assertEqual(json.dumps(candidate, sort_keys=True), original)

    def test_all_subjects_compare_every_fractional_digit(self) -> None:
        for kind in SUBJECT_KINDS:
            for rule, code in ORDER_CODES.items():
                for digits in (6, 7, 9, 40):
                    prefix = "2026-08-03T12:00:00." + "0" * (digits - 1)
                    low, high = prefix + "1Z", prefix + "2Z"
                    for left, right, relation in ((low, high, "before"), (low, low, "equal"), (high, low, "after")):
                        with self.subTest(kind=kind, rule=rule, digits=digits, relation=relation):
                            denied = relation != "before" if rule == "valid_time" else relation == "after"
                            self._assert_result(self._relation_candidate(rule, left, right, kind),
                                                "DENY" if denied else "PASS", (code,) if denied else ())

    def test_lowercase_utc_spelling_is_valid_for_every_subject(self) -> None:
        for kind in SUBJECT_KINDS:
            for field in CLOCK_FIELDS:
                with self.subTest(kind=kind, field=field):
                    candidate = self.candidate("pass_released_layer")
                    candidate["subject"]["kind"] = kind
                    candidate["release_state"] = "CORRECTED"
                    candidate["time_dimensions"]["correction_time"] = "2026-06-05T00:00:00Z"
                    source = candidate if field == "evaluated_at" else candidate["time_dimensions"]
                    for part in field.split("/"):
                        source = source[part]
                    self._set_clock(candidate, field, source[:-1] + "z")
                    self._assert_result(candidate, "PASS")

    def test_comparison_is_independent_of_decimal_context(self) -> None:
        low = "2026-08-03T12:00:00.1234567890123456789012345678901234567891Z"
        high = "2026-08-03T12:00:00.1234567890123456789012345678901234567892Z"
        with localcontext() as context:
            context.prec = 2
            context.traps[Inexact] = context.traps[Rounded] = True
            for kind in SUBJECT_KINDS:
                for rule, code in ORDER_CODES.items():
                    with self.subTest(kind=kind, rule=rule):
                        left, right = (low, high) if rule == "valid_time" else (high, low)
                        self._assert_result(self._relation_candidate(rule, left, right, kind),
                                            "PASS" if rule == "valid_time" else "DENY",
                                            () if rule == "valid_time" else (code,))

    def test_offsets_and_calendar_bounds_preserve_strict_intervals(self) -> None:
        cases = (
            ("2026-08-03T12:00:00.0000001Z", "2026-08-03T07:00:00.0000002-05:00", False),
            ("2026-08-03T12:00:00.0000001Z", "2026-08-03T07:00:00.00000010-05:00", True),
            ("2026-08-03T12:00:00.0000002Z", "2026-08-03T07:00:00.0000001-05:00", True),
            ("0001-01-01T00:00:00+23:59", "0001-01-01T00:01:00+23:59", False),
            ("9999-12-31T23:59:58-23:59", "9999-12-31T23:59:59-23:59", False),
            ("2024-02-29T23:59:59.9999999Z", "2024-03-01T00:00:00Z", False),
            ("2026-08-03t12:00:00.0000001z", "2026-08-03T12:00:00.0000002Z", False),
            ("2026-08-03T12:00:00-00:00", "2026-08-03T12:00:00+00:00", True),
        )
        for start, end, denied in cases:
            with self.subTest(start=start, end=end):
                self._assert_result(self._relation_candidate("valid_time", start, end, "LAYER_MANIFEST"),
                                    "DENY" if denied else "PASS", ("INVALID_VALID_TIME_INTERVAL",) if denied else ())

    def test_invalid_clocks_return_schema_error_without_optional_formats(self) -> None:
        malformed = (
            "2026-08-03T12:00:00", "2026-08-03 12:00:00Z", "20260803T120000Z",
            "2026-08-03T12:00:00,1Z", "2026-08-03T12:00:00+0000",
            "2026-08-03T12:00:00+00:00:30", "2026-08-03T12:00:00+00:60",
            "2026-02-30T12:00:00Z", "2026-08-03T24:00:00Z", "9999-12-31T24:00:00Z",
            "2026-08-03T12:00:60Z", "synthetic-invalidZ", "2026-W32-1T12:00:00Z",
            "2026-08-03T12:00:00Z\n",
        )
        with mock.patch.dict(FormatChecker.checkers, {}, clear=True):
            for field in CLOCK_FIELDS:
                for value in malformed:
                    with self.subTest(field=field, value=value):
                        candidate = self.candidate("pass_released_layer")
                        candidate["release_state"] = "CORRECTED"
                        candidate["time_dimensions"]["correction_time"] = "2026-06-05T00:00:00Z"
                        self._set_clock(candidate, field, value)
                        self._assert_result(candidate, "ERROR", ("SCHEMA_INVALID",))

    def test_declared_error_and_unresolved_states_keep_priority(self) -> None:
        cases = (
            ({"assessment_state": "INCOMPLETE"}, "ABSTAIN", ("ASSESSMENT_INCOMPLETE",)),
            ({"assessment_state": "UNKNOWN"}, "ABSTAIN", ("ASSESSMENT_INCOMPLETE",)),
            ({"assessment_state": "ERROR"}, "ERROR", ("ASSESSMENT_EVALUATION_ERROR",)),
            ({"subject": {"resolution": "UNRESOLVED"}}, "ABSTAIN", ("SUBJECT_UNRESOLVED",)),
            ({"temporal_support_assessment": {"resolution": "UNRESOLVED"}}, "ABSTAIN", ("TEMPORAL_SUPPORT_ASSESSMENT_UNRESOLVED",)),
            ({"subject": {"resolution": "UNRESOLVED"}, "temporal_support_assessment": {"resolution": "UNRESOLVED"}},
             "ABSTAIN", ("SUBJECT_UNRESOLVED", "TEMPORAL_SUPPORT_ASSESSMENT_UNRESOLVED")),
        )
        for patch, outcome, codes in cases:
            with self.subTest(patch=patch):
                candidate = MODULE.build_fixture_candidate({"patch": patch})
                candidate["time_dimensions"]["valid_time"] = {
                    "start": "2026-08-03T12:00:00.0000002Z", "end": "2026-08-03T12:00:00.0000001Z"}
                self._assert_result(candidate, outcome, codes)

    def test_optional_nulls_and_evaluation_hash_exclusion_are_preserved(self) -> None:
        with self.subTest(scope="nullable dimensions"):
            candidate = self.candidate("pass_internal_policy_decision")
            for field in ("observed_at", "source_updated_at", "retrieved_at", "release_time", "correction_time"):
                candidate["time_dimensions"][field] = None
            self._assert_result(candidate, "PASS")
        with self.subTest(scope="evaluation hash exclusion"):
            candidate = self.candidate("pass_released_layer")
            original_hash = candidate["profile_spec_hash"]
            candidate["evaluated_at"] = "2026-08-10t23:00:00.0000001z"
            self.assertEqual(MODULE.compute_profile_hash(candidate), original_hash)
            self._assert_result(candidate, "PASS")

    def test_schema_is_draft_2020_12_valid(self) -> None:
        schema = json.loads(MODULE.SCHEMA_PATH.read_text(encoding="utf-8"))
        Draft202012Validator.check_schema(schema)

    def test_all_reviewed_cases_match_exactly(self) -> None:
        results = MODULE.validate_fixture_manifest()
        self.assertEqual(len(results), 20)
        self.assertTrue(all(result["ok"] for result in results), results)

    def test_all_five_subject_families_have_a_passing_fixture(self) -> None:
        names = (
            "pass_released_layer",
            "pass_internal_evidence_bundle",
            "pass_internal_policy_decision",
            "pass_public_ai_envelope",
        )
        kinds = {self.candidate(name)["subject"]["kind"] for name in names}
        self.assertEqual(kinds, {"LAYER_MANIFEST", "EVIDENCE_BUNDLE", "POLICY_DECISION", "AI_ENVELOPE"})
        tile = copy.deepcopy(self.candidate("pass_released_layer"))
        tile["subject"]["kind"] = "TILE_ARTIFACT"
        tile["profile_spec_hash"] = MODULE.compute_profile_hash(tile)
        self.assertEqual(MODULE.validate_candidate(tile).outcome, "PASS")

    def test_undated_layer_is_denied(self) -> None:
        result = MODULE.validate_candidate(self.candidate("deny_undated_layer"))
        self.assertEqual(result.outcome, "DENY")
        self.assertEqual(result.codes, ["MISSING_VALID_TIME"])

    def test_unresolved_inputs_abstain(self) -> None:
        for name in ("abstain_incomplete_assessment", "abstain_subject_unresolved", "abstain_support_unresolved"):
            self.assertEqual(MODULE.validate_candidate(self.candidate(name)).outcome, "ABSTAIN")

    def test_profile_hash_binds_time_semantics(self) -> None:
        candidate = self.candidate("pass_released_layer")
        self.assertEqual(candidate["profile_spec_hash"], MODULE.compute_profile_hash(candidate))
        changed = copy.deepcopy(candidate)
        changed["time_dimensions"]["valid_time"]["end"] = "2027-02-01T00:00:00Z"
        self.assertNotEqual(candidate["profile_spec_hash"], MODULE.compute_profile_hash(changed))

    def test_profile_carries_no_source_payload_or_runtime_answer(self) -> None:
        text = json.dumps(self.candidate("pass_released_layer"), sort_keys=True)
        for forbidden in ("source_payload", "runtime_answer", "policy_result", "published_url"):
            self.assertNotIn(forbidden, text)

    def test_fixture_replay_is_deterministic_and_no_network(self) -> None:
        with mock.patch.object(socket, "create_connection", side_effect=AssertionError("network denied")), mock.patch.object(
            socket, "socket", side_effect=AssertionError("network denied")
        ):
            first = MODULE.validate_fixture_manifest()
            second = MODULE.validate_fixture_manifest()
        self.assertEqual(first, second)


if __name__ == "__main__":
    unittest.main()
