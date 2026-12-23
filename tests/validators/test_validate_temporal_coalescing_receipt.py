from __future__ import annotations

import copy
import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from decimal import localcontext
from pathlib import Path
from unittest import mock

from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parents[2]
MODULE_PATH = (
    ROOT
    / "tools/validators/evidence/validate_temporal_coalescing_receipt.py"
)
SPEC = importlib.util.spec_from_file_location(
    "temporal_coalescing_receipt_validator", MODULE_PATH
)
assert SPEC and SPEC.loader
MODULE = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = MODULE
SPEC.loader.exec_module(MODULE)


class TemporalCoalescingReceiptTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.manifest = json.loads(
            MODULE.FIXTURE_PATH.read_text(encoding="utf-8")
        )

    def _case(self, name: str) -> dict[str, object]:
        return next(
            entry for entry in self.manifest["cases"] if entry["name"] == name
        )

    def test_schema_is_valid_draft_2020_12(self) -> None:
        Draft202012Validator.check_schema(MODULE._load_schema())

    def test_fixture_manifest_matches_exact_outcomes(self) -> None:
        results = MODULE.validate_fixture_manifest()
        self.assertEqual(len(results), 11)
        self.assertTrue(all(item["ok"] for item in results), results)

    def test_valid_profile_hash_and_set_digests_replay(self) -> None:
        candidate = MODULE.materialize_fixture_case(
            self.manifest, self._case("pass_coalesce_adjacent_intervals")
        )
        self.assertEqual(
            candidate["profile_spec_hash"], MODULE.compute_profile_hash(candidate)
        )
        for name in ("input_set", "output_set"):
            interval_set = candidate[name]
            self.assertEqual(
                interval_set["digest"],
                MODULE.compute_interval_set_digest(interval_set),
            )

    def test_all_three_source_dispositions_are_accepted(self) -> None:
        for name in (
            "pass_coalesce_adjacent_intervals",
            "pass_split_interval",
            "pass_preserve_separate_intervals",
        ):
            candidate = MODULE.materialize_fixture_case(
                self.manifest, self._case(name)
            )
            self.assertEqual(MODULE.validate_candidate(candidate).outcome, "PASS")

    def test_method_resolution_abstains_without_changing_coverage(self) -> None:
        candidate = MODULE.materialize_fixture_case(
            self.manifest, self._case("abstain_unresolved_method")
        )
        result = MODULE.validate_candidate(candidate)
        self.assertEqual(result.outcome, "ABSTAIN")
        self.assertEqual(result.codes, ["METHOD_UNRESOLVED"])

    def test_coverage_loss_and_fact_key_collapse_fail_closed(self) -> None:
        coverage = MODULE.materialize_fixture_case(
            self.manifest, self._case("deny_coverage_gap")
        )
        collapse = MODULE.materialize_fixture_case(
            self.manifest, self._case("deny_fact_key_collapse")
        )
        self.assertEqual(
            MODULE.validate_candidate(coverage).codes, ["COVERAGE_MISMATCH"]
        )
        self.assertEqual(
            MODULE.validate_candidate(collapse).codes,
            ["COVERAGE_MISMATCH", "LINEAGE_FACT_KEY_MISMATCH"],
        )

    def test_fixture_replay_is_deterministic(self) -> None:
        self.assertEqual(
            MODULE.validate_fixture_manifest(), MODULE.validate_fixture_manifest()
        )

    def _candidate(self, operation="COALESCE"):
        fixture = {"COALESCE": "pass_coalesce_adjacent_intervals",
                   "SPLIT": "pass_split_interval",
                   "PRESERVE": "pass_preserve_separate_intervals"}[operation]
        return MODULE.materialize_fixture_case(self.manifest, self._case(fixture))

    def _assert_result(self, candidate, outcome, codes, fields=None):
        for side in ("input_set", "output_set"):
            candidate[side]["digest"] = MODULE.compute_interval_set_digest(candidate[side])
        candidate["profile_spec_hash"] = MODULE.compute_profile_hash(candidate)
        original = copy.deepcopy(candidate)
        result = MODULE.validate_candidate(candidate)
        self.assertEqual((outcome, sorted(codes)), (result.outcome, result.codes))
        if fields is not None:
            self.assertEqual(sorted(fields), [(f.code, f.field) for f in result.findings])
        self.assertEqual(original, candidate)
        return result

    def _timestamps(self, candidate):
        return [("/observed_at", candidate, "observed_at")] + [
            (f"/{side}/intervals/{index}/{key}", interval, key)
            for side in ("input_set", "output_set")
            for index, interval in enumerate(candidate[side]["intervals"])
            for key in ("valid_from", "valid_to")
        ]

    def _stamp(self, digits, rank, second="00"):
        return "2026-08-03T12:00:" + second + "." + "0" * (digits - 1) + str(rank) + "Z"

    def test_all_operations_preserve_positive_fractional_intervals(self):
        for operation in ("COALESCE", "SPLIT", "PRESERVE"):
            for digits in (6, 7, 9, 40):
                with self.subTest(operation=operation, digits=digits), localcontext() as context:
                    context.prec = 6
                    candidate = self._candidate(operation)
                    fields = self._timestamps(candidate)[1:]
                    values = sorted({target[key] for _, target, key in fields})
                    stamps = {value: self._stamp(digits, index + 1) for index, value in enumerate(values)}
                    for _, target, key in fields:
                        target[key] = stamps[target[key]]
                    self._assert_result(candidate, "PASS", [])

    def test_exact_coverage_distinguishes_gaps_overlaps_and_short_outputs(self):
        patterns = {"coalesce_gap": ("COALESCE", "COVERAGE_MISMATCH"),
                    "coalesce_short_output": ("COALESCE", "COVERAGE_MISMATCH"),
                    "coalesce_overlap": ("COALESCE", None),
                    "split_gap": ("SPLIT", "COVERAGE_MISMATCH"),
                    "split_overlap": ("SPLIT", "SPLIT_OUTPUT_OVERLAP"),
                    "split_adjacent": ("SPLIT", None)}
        for pattern, (operation, code) in patterns.items():
            for digits in (6, 7, 9, 40):
                with self.subTest(pattern=pattern, digits=digits):
                    candidate = self._candidate(operation)
                    inputs, outputs = candidate["input_set"]["intervals"], candidate["output_set"]["intervals"]
                    low, high = self._stamp(digits, 1, "01"), self._stamp(digits, 2, "01")
                    start, end = "2026-08-03T12:00:00Z", "2026-08-03T12:00:02Z"
                    if operation == "COALESCE":
                        inputs[0].update(valid_from=start, valid_to=high if pattern == "coalesce_overlap" else low)
                        inputs[1].update(valid_from=high if pattern == "coalesce_gap" else low, valid_to=end)
                        outputs[0].update(valid_from=start, valid_to=end)
                        if pattern == "coalesce_short_output":
                            inputs[1]["valid_to"] = self._stamp(digits, 2, "02")
                            outputs[0]["valid_to"] = self._stamp(digits, 1, "02")
                    else:
                        inputs[0].update(valid_from=start, valid_to=end)
                        outputs[0].update(valid_from=start, valid_to=high if pattern == "split_overlap" else low)
                        outputs[1].update(valid_from=high if pattern == "split_gap" else low, valid_to=end)
                    self._assert_result(candidate, "DENY" if code else "PASS", [code] if code else [],
                                        [(code, "/output_set/intervals")] if code else [])

    def test_coalescing_matches_declared_boundaries_not_only_union_or_count(self):
        # Inputs overlap, then meet: both permitted representations reduce count.
        # Shifted or overlapping output boundaries preserve union and row count,
        # but neither is the canonical representation for PRESERVE adjacency.
        for adjacency in ("COALESCE", "PRESERVE"):
            for pattern in ("merged", "preserved", "shifted", "overlapping"):
                for digits in (0, 7, 40):
                    with self.subTest(adjacency=adjacency, pattern=pattern, digits=digits):
                        candidate = self._candidate()
                        template = candidate["input_set"]["intervals"][0]
                        def interval(identifier, start, end):
                            stamp = (lambda rank: self._stamp(digits, rank + 1)) if digits else (lambda rank: f"2026-08-03T12:00:0{rank}Z")
                            return dict(template, interval_id=identifier, valid_from=stamp(start), valid_to=stamp(end))
                        candidate["input_set"]["intervals"] = [interval("input:001", 0, 2), interval("input:002", 1, 3), interval("input:003", 3, 4)]
                        outputs = {"merged": [(0, 4)], "preserved": [(0, 3), (3, 4)],
                                   "shifted": [(0, 2), (2, 4)], "overlapping": [(0, 3), (2, 4)]}[pattern]
                        candidate["output_set"]["intervals"] = [interval(f"output:00{index + 1}", start, end) for index, (start, end) in enumerate(outputs)]
                        candidate["lineage"] = [
                            {"output_interval_id": item["interval_id"], "input_interval_ids": ["input:001", "input:002", "input:003"]}
                            for item in candidate["output_set"]["intervals"]
                        ]
                        candidate["interval_policy"]["adjacency"] = adjacency
                        allowed = pattern == ("merged" if adjacency == "COALESCE" else "preserved")
                        code = "COALESCE_OUTPUT_NOT_CANONICAL"
                        self._assert_result(candidate, "PASS" if allowed else "DENY", [] if allowed else [code],
                                            [] if allowed else [(code, "/output_set/intervals")])

    def test_preserve_retains_literal_values_even_for_equivalent_instants(self):
        for digits in (6, 7, 9, 40):
            with self.subTest(digits=digits):
                candidate = self._candidate("PRESERVE")
                output = candidate["output_set"]["intervals"][0]
                output["valid_to"] = output["valid_to"][:-1] + "." + "0" * digits + "Z"
                self._assert_result(candidate, "DENY", ["PRESERVE_VALUE_MISMATCH"], [("PRESERVE_VALUE_MISMATCH", "/output_set/intervals")])

    def test_timestamp_format_is_enforced_without_optional_checkers(self):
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
                for operation in ("COALESCE", "SPLIT", "PRESERVE"):
                    for index in range(len(self._timestamps(self._candidate(operation)))):
                        for value in invalid:
                            with self.subTest(optional=optional, operation=operation, index=index, value=value):
                                candidate = self._candidate(operation)
                                field, target, key = self._timestamps(candidate)[index]
                                target[key] = value
                                self._assert_result(candidate, "ERROR", ["SCHEMA_INVALID"], [("SCHEMA_INVALID", field)])

    def test_noncanonical_utc_returns_existing_finite_diagnostic(self):
        for operation in ("COALESCE", "SPLIT", "PRESERVE"):
            for index in range(len(self._timestamps(self._candidate(operation)))):
                for suffix in ("z", "+00:00", "-00:00", "+01:00"):
                    with self.subTest(operation=operation, index=index, suffix=suffix):
                        candidate = self._candidate(operation)
                        field, target, key = self._timestamps(candidate)[index]
                        target[key] = target[key][:-1] + suffix
                        finding_field = field if index == 0 else field.rsplit("/", 1)[0]
                        self._assert_result(candidate, "DENY", ["UTC_TIMESTAMP_REQUIRED"], [("UTC_TIMESTAMP_REQUIRED", finding_field)])

    def test_comparison_normalization_preserves_profile_and_set_digests(self):
        for operation in ("COALESCE", "SPLIT"):
            for index in range(len(self._timestamps(self._candidate(operation)))):
                for spelling in ("lowercase_t", "zero_fraction"):
                    with self.subTest(operation=operation, index=index, spelling=spelling):
                        candidate = self._candidate(operation)
                        previous = candidate["profile_spec_hash"]
                        field, target, key = self._timestamps(candidate)[index]
                        target[key] = (target[key].replace("T", "t") if spelling == "lowercase_t"
                                       else target[key][:-1] + "." + "0" * 40 + "Z")
                        self.assertNotEqual(previous, MODULE.compute_profile_hash(candidate))
                        if index:
                            side = field.split("/")[1]
                            self.assertNotEqual(candidate[side]["digest"], MODULE.compute_interval_set_digest(candidate[side]))
                            # The declared ordering uses the original spellings.
                            candidate[side]["intervals"].sort(key=MODULE._interval_sort_key)
                        self._assert_result(candidate, "PASS", [])

    def test_equal_or_reversed_fractional_intervals_still_deny(self):
        for side in ("input_set", "output_set"):
            for reverse in (False, True):
                with self.subTest(side=side, reverse=reverse):
                    candidate = self._candidate()
                    interval = candidate[side]["intervals"][0]
                    prefix = interval["valid_from"][:-1] + "." + "0" * 39
                    interval.update(valid_from=prefix + "2Z", valid_to=prefix + ("1Z" if reverse else "2Z"))
                    self._assert_result(candidate, "DENY", ["INTERVAL_NOT_POSITIVE"], [("INTERVAL_NOT_POSITIVE", f"/{side}/intervals/0")])

    def test_cli_returns_structured_utc_denial(self):
        candidate = self._candidate()
        candidate["input_set"]["intervals"][0]["valid_to"] = candidate["input_set"]["intervals"][0]["valid_to"][:-1] + "z"
        self._assert_result(candidate, "DENY", ["UTC_TIMESTAMP_REQUIRED"])
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "candidate.json"
            original = json.dumps(candidate).encode()
            path.write_bytes(original)
            result = subprocess.run([sys.executable, str(MODULE_PATH), "--input", str(path)], capture_output=True, text=True, timeout=15)
            self.assertEqual(1, result.returncode)
            self.assertEqual("", result.stderr)
            self.assertEqual({"outcome": "DENY", "codes": ["UTC_TIMESTAMP_REQUIRED"]}, json.loads(result.stdout))
            self.assertEqual(original, path.read_bytes())


if __name__ == "__main__":
    unittest.main()
