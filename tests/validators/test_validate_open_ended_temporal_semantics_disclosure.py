from __future__ import annotations

import copy
import importlib.util
import json
import subprocess
import socket
import sys
import tempfile
import unittest
from decimal import localcontext
from pathlib import Path
from unittest import mock

from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parents[2]
MODULE_PATH = ROOT / "tools/validators/validate_open_ended_temporal_semantics_disclosure.py"
SPEC = importlib.util.spec_from_file_location("open_ended_temporal_semantics_disclosure_validator", MODULE_PATH)
assert SPEC and SPEC.loader
MODULE = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = MODULE
SPEC.loader.exec_module(MODULE)


class OpenEndedTemporalSemanticsDisclosureTests(unittest.TestCase):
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

    def test_fixture_manifest_matches_exact_outcomes(self) -> None:
        results = MODULE.validate_fixture_manifest()
        self.assertEqual(len(results), 21)
        self.assertTrue(all(item["ok"] for item in results), results)

    def test_pass_cases_cover_all_end_semantics(self) -> None:
        names = ("pass_explicit_end", "pass_unknown_end", "pass_current_until_superseded", "pass_now_relative_release_time")
        candidates = [self._candidate(name) for name in names]
        self.assertEqual({item["period"]["end_semantics"] for item in candidates}, set(MODULE.INTERPRETATIONS))
        self.assertTrue(all(MODULE.validate_candidate(item).outcome == "PASS" for item in candidates))

    def test_unresolved_and_incomplete_inputs_abstain(self) -> None:
        for name in ("abstain_claim_scope_unresolved", "abstain_disclosure_incomplete", "abstain_disclosure_unknown"):
            self.assertEqual(MODULE.validate_candidate(self._candidate(name)).outcome, "ABSTAIN")

    def test_open_end_and_sentinel_failures_deny(self) -> None:
        expected = {
            "deny_far_future_sentinel": ["FAR_FUTURE_SENTINEL_FORBIDDEN"],
            "deny_missing_as_of_time": ["AS_OF_TIME_REQUIRED"],
            "deny_end_semantics_mismatch": ["END_SEMANTICS_MISMATCH"],
            "deny_current_missing_now_basis": ["NOW_BASIS_REQUIRED"],
            "deny_interpretation_mismatch": ["INTERPRETATION_MISMATCH"],
            "deny_required_obligation_missing": ["REQUIRED_OBLIGATION_MISSING"],
            "deny_time_order_invalid": ["TIME_ORDER_INVALID"],
            "deny_public_review_record_missing": ["PUBLIC_REVIEW_RECORD_REQUIRED"],
        }
        for name, codes in expected.items():
            self.assertEqual(MODULE.validate_candidate(self._candidate(name)).codes, codes)

    def test_profile_hash_replays_and_binds_semantics(self) -> None:
        candidate = self._candidate("pass_unknown_end")
        self.assertEqual(candidate["profile_spec_hash"], MODULE.compute_profile_hash(candidate))
        changed = copy.deepcopy(candidate)
        changed["period"]["as_of_time"] = "2026-08-11T14:00:01Z"
        self.assertNotEqual(candidate["profile_spec_hash"], MODULE.compute_profile_hash(changed))

    def test_public_case_requires_review_without_granting_authority(self) -> None:
        candidate = self._candidate("pass_public_explanation_reviewed")
        self.assertEqual(MODULE.validate_candidate(candidate).outcome, "PASS")
        self.assertTrue(all(value is False for value in candidate["authority_claims"].values()))

    def test_fixture_replay_is_deterministic_and_no_network(self) -> None:
        with mock.patch.object(socket, "create_connection", side_effect=AssertionError("network denied")), mock.patch.object(socket, "socket", side_effect=AssertionError("network denied")):
            first = MODULE.validate_fixture_manifest()
            second = MODULE.validate_fixture_manifest()
        self.assertEqual(first, second)



    def _precision_candidate(self):
        candidate = self._candidate("pass_explicit_end")
        candidate["period"]["as_of_time"] = candidate["period"]["start"]
        return candidate

    def _timestamps(self, candidate):
        return [("/observed_at", candidate, "observed_at")] + [
            ("/period/" + key, candidate["period"], key) for key in ("start", "end", "as_of_time")
            if candidate["period"][key] is not None
        ]

    def _prepare_utc_denial(self, candidate, index):
        pass  # Invalid spellings do not make present end/as-of fields null.

    def test_exact_as_of_order_preserves_all_end_semantics(self):
        fixtures = ("pass_explicit_end", "pass_unknown_end",
                    "pass_current_until_superseded", "pass_now_relative_release_time")
        for fixture in fixtures:
            for relation in ("before", "equal", "after"):
                for digits in (6, 7, 9, 40):
                    with self.subTest(fixture=fixture, relation=relation, digits=digits), localcontext() as context:
                        context.prec = 6
                        candidate = self._candidate(fixture)
                        low = "2026-08-03T12:00:00." + "0" * (digits - 1) + "1Z"
                        high = low[:-2] + "2Z"
                        start, as_of = ((high, low) if relation == "before" else
                                        ((low, high) if relation == "after" else (low, low)))
                        candidate["period"].update(start=start, as_of_time=as_of)
                        if candidate["period"]["end"] is not None:
                            candidate["period"]["end"] = "2027-01-01T00:00:00Z"
                        denied = relation == "before"
                        self._assert_result(candidate, "DENY" if denied else "PASS",
                                            ["TIME_ORDER_INVALID"] if denied else [])

    def test_explicit_positive_intervals_at_calendar_limits(self):
        for date in ("0001-01-01", "2026-08-03", "9999-12-31"):
            for relation in ("before", "equal", "after"):
                for digits in (6, 7, 9, 40):
                    with self.subTest(date=date, relation=relation, digits=digits), localcontext() as context:
                        context.prec = 6
                        candidate = self._candidate("pass_explicit_end")
                        low = date + "T00:00:00." + "0" * (digits - 1) + "1Z"
                        high = low[:-2] + "2Z"
                        start, end = ((low, high) if relation == "before" else
                                      ((high, low) if relation == "after" else (low, low)))
                        candidate["period"].update(start=start, end=end, as_of_time=None)
                        denied = relation != "before"
                        self._assert_result(candidate, "DENY" if denied else "PASS",
                                            ["TIME_ORDER_INVALID"] if denied else [])

    def test_invalid_open_end_clock_does_not_become_missing(self):
        for fixture in ("pass_unknown_end", "pass_current_until_superseded",
                        "pass_now_relative_release_time"):
            for key in ("start", "as_of_time"):
                for suffix in ("z", "+00:00"):
                    with self.subTest(fixture=fixture, key=key, suffix=suffix):
                        candidate = self._candidate(fixture)
                        candidate["period"][key] = candidate["period"][key][:-1] + suffix
                        result = self._assert_result(candidate, "DENY", ["UTC_TIMESTAMP_REQUIRED"])
                        self.assertEqual([MODULE.Finding("UTC_TIMESTAMP_REQUIRED", "/period/" + key)],
                                         list(result.findings))

    def _assert_result(self, candidate, outcome, codes):
        candidate["profile_spec_hash"] = MODULE.compute_profile_hash(candidate)
        original = copy.deepcopy(candidate)
        result = MODULE.validate_candidate(candidate)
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
            checkers = MODULE.FormatChecker.checkers.copy() if optional else {}
            with mock.patch.dict(MODULE.FormatChecker.checkers, checkers, clear=True):
                for index in range(len(self._timestamps(self._precision_candidate()))):
                    for value in invalid:
                        with self.subTest(optional=optional, index=index, value=value):
                            candidate = self._precision_candidate()
                            field, target, key = self._timestamps(candidate)[index]
                            target[key] = value
                            result = self._assert_result(candidate, "ERROR", ["SCHEMA_INVALID"])
                            self.assertEqual([MODULE.Finding("SCHEMA_INVALID", field)], list(result.findings))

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
                    self.assertNotEqual(previous, MODULE.compute_profile_hash(candidate))
                    self._assert_result(candidate, "PASS", [])

    def test_cli_returns_structured_utc_denial(self):
        candidate = self._precision_candidate()
        _, target, key = self._timestamps(candidate)[1]
        target[key] = target[key][:-1] + "z"
        self._prepare_utc_denial(candidate, 1)
        candidate["profile_spec_hash"] = MODULE.compute_profile_hash(candidate)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "candidate.json"
            data = json.dumps(candidate).encode()
            path.write_bytes(data)
            result = subprocess.run(
                [sys.executable, str(Path(MODULE.__file__)), "--input", str(path)],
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
                    self.assertEqual([MODULE.Finding("UTC_TIMESTAMP_REQUIRED", field)], list(result.findings))


if __name__ == "__main__":
    unittest.main()
