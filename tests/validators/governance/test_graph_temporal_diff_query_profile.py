from __future__ import annotations

import copy
import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from decimal import localcontext
from unittest import mock

from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parents[3]
VALIDATOR = ROOT / "tools/validators/governance/validate_graph_temporal_diff_query_profile.py"
SCHEMA = ROOT / "schemas/contracts/v1/governance/graph_temporal_diff_query_profile.schema.json"
CASES = ROOT / "fixtures/contracts/v1/governance/graph_temporal_diff_query_profile/cases.json"

SPEC = importlib.util.spec_from_file_location("validate_graph_temporal_diff_query_profile", VALIDATOR)
assert SPEC is not None and SPEC.loader is not None
MODULE = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = MODULE
SPEC.loader.exec_module(MODULE)


class GraphTemporalDiffQueryProfileTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.corpus = json.loads(CASES.read_text(encoding="utf-8"))

    def test_schema_is_closed_draft_2020_12(self) -> None:
        schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
        Draft202012Validator.check_schema(schema)
        self.assertFalse(schema["additionalProperties"])
        self.assertEqual("PROPOSED_INACTIVE", schema["x-kfm"]["status"])
        governance = schema["properties"]["governance"]["properties"]
        self.assertFalse(governance["query_execution_authorized"]["const"])
        self.assertFalse(governance["publication_authorized"]["const"])

    def test_exact_fixture_polarity(self) -> None:
        cases = self.corpus["cases"]
        self.assertEqual(14, len(cases))
        self.assertEqual(2, sum(case["expected"]["outcome"] == "PASS" for case in cases))
        for case in cases:
            with self.subTest(case=case["id"]):
                result = MODULE.validate_candidate(MODULE.materialize_case(self.corpus, case))
                self.assertEqual(case["expected"]["outcome"], result.outcome)
                self.assertEqual(case["expected"]["findings"], sorted({item.code for item in result.findings}))

    def test_public_identity_replays(self) -> None:
        candidate = MODULE.materialize_case(self.corpus, self.corpus["cases"][0])
        spec_hash, profile_id = MODULE.canonical_identity(candidate)
        self.assertEqual(candidate["spec_hash"], spec_hash)
        self.assertEqual(candidate["profile_id"], profile_id)

    def test_fixture_cli_is_deterministic(self) -> None:
        command = [sys.executable, str(VALIDATOR), "--fixtures"]
        first = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, check=False)
        second = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, check=False)
        self.assertEqual(0, first.returncode, first.stdout + first.stderr)
        self.assertEqual(first.stdout, second.stdout)
        self.assertEqual(14, len(first.stdout.splitlines()))

    def test_templates_are_parameterized_and_read_only(self) -> None:
        candidate = MODULE.materialize_case(self.corpus, self.corpus["cases"][0])
        for query in candidate["queries"]:
            self.assertTrue(query["cypher_template"].startswith("MATCH "))
            self.assertNotIn(";", query["cypher_template"])
            self.assertTrue(query["read_only"])
            self.assertTrue(query["bounded"])

    def test_duplicate_keys_and_nonfinite_numbers_fail_closed(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            duplicate = root / "duplicate.json"
            nonfinite = root / "nonfinite.json"
            duplicate.write_text('{"object_type":"a","object_type":"b"}', encoding="utf-8")
            nonfinite.write_text('{"value":NaN}', encoding="utf-8")
            self.assertEqual(["JSON_DUPLICATE_KEY"], [item.code for item in MODULE.validate_record(duplicate).findings])
            self.assertEqual(["JSON_NONFINITE_NUMBER"], [item.code for item in MODULE.validate_record(nonfinite).findings])

    def test_missing_and_symlink_inputs_fail_closed(self) -> None:
        self.assertEqual(["INPUT_NOT_FILE"], [item.code for item in MODULE.validate_record(ROOT / "missing-graph-query-profile.json").findings])
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            target = root / "target.json"
            link = root / "link.json"
            target.write_text("{}", encoding="utf-8")
            try:
                link.symlink_to(target)
            except OSError:
                self.skipTest("symlinks unavailable")
            self.assertEqual(["INPUT_SYMLINK_DENIED"], [item.code for item in MODULE.validate_record(link).findings])

    def test_validator_has_no_network_or_effect_surface(self) -> None:
        source = VALIDATOR.read_text(encoding="utf-8")
        for forbidden in ("import requests", "import urllib", "import socket", "import subprocess", "subprocess.run", "os.system", "neo4j"):
            self.assertNotIn(forbidden, source)

    def _candidate(self):
        return MODULE.materialize_case(self.corpus, self.corpus["cases"][0])

    def _assert_result(self, candidate, outcome, findings):
        candidate["spec_hash"], candidate["profile_id"] = MODULE.canonical_identity(candidate)
        original = copy.deepcopy(candidate)
        result = MODULE.validate_candidate(candidate)
        self.assertEqual(outcome, result.outcome)
        self.assertEqual(sorted(findings), [(f.code, f.path) for f in result.findings])
        self.assertEqual(original, candidate)

    def _stamp(self, digits, rank, zone="Z"):
        return "2026-08-03T12:00:00." + "0" * (digits - 1) + str(rank) + zone

    def test_strict_window_order_preserves_exact_fractional_precision(self):
        for order in ("increasing", "equal", "reversed"):
            for digits in (6, 7, 9, 40):
                for zone in ("Z", "z", "+00:00", "-00:00", "+01:00"):
                    with self.subTest(order=order, digits=digits, zone=zone), localcontext() as context:
                        context.prec = 6
                        candidate = self._candidate()
                        candidate["snapshot_window"].update(valid_time_start=self._stamp(digits, 2, zone),
                            valid_time_end=self._stamp(digits, {"increasing": 3, "equal": 2, "reversed": 1}[order], zone))
                        self._assert_result(candidate, "PASS" if order == "increasing" else "FAIL",
                                            [] if order == "increasing" else [("SNAPSHOT_WINDOW_INVALID", "/snapshot_window")])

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
                for key in ("valid_time_start", "valid_time_end"):
                    for value in invalid:
                        with self.subTest(optional=optional, key=key, value=value):
                            candidate = self._candidate()
                            candidate["snapshot_window"][key] = value
                            self._assert_result(candidate, "FAIL", [("SCHEMA_INVALID", "/snapshot_window/" + key)])

    def test_equivalent_rfc3339_spellings_preserve_original_identity(self):
        for key in ("valid_time_start", "valid_time_end"):
            for spelling in ("lowercase_t", "lowercase_z", "zero_fraction", "zero_offset"):
                with self.subTest(key=key, spelling=spelling):
                    candidate = self._candidate()
                    previous = candidate["spec_hash"]
                    value = candidate["snapshot_window"][key]
                    candidate["snapshot_window"][key] = {"lowercase_t": value.replace("T", "t"),
                        "lowercase_z": value[:-1] + "z", "zero_fraction": value[:-1] + "." + "0" * 40 + "Z",
                        "zero_offset": value[:-1] + "+00:00"}[spelling]
                    self.assertNotEqual(previous, MODULE.canonical_identity(candidate)[0])
                    self._assert_result(candidate, "PASS", [])

    def test_equivalent_instants_and_calendar_limits_keep_strict_order(self):
        for start, end, allowed in (
            ("2026-01-01T00:00:00.1Z", "2026-01-01T01:00:00.1000000000000000000000000000000000000000+01:00", False),
            ("0001-01-01T00:00:00.1+23:59", "0001-01-01T00:00:00.1Z", True),
            ("9999-12-31T23:59:59.1Z", "9999-12-31T23:59:59.2-23:59", True),
        ):
            with self.subTest(start=start, end=end):
                candidate = self._candidate()
                candidate["snapshot_window"].update(valid_time_start=start, valid_time_end=end)
                self._assert_result(candidate, "PASS" if allowed else "FAIL",
                                    [] if allowed else [("SNAPSHOT_WINDOW_INVALID", "/snapshot_window")])

    def test_positive_fractional_window_does_not_bypass_graph_guards(self):
        for case in self.corpus["cases"]:
            if case["id"] not in ("same-snapshot", "write-clause", "parameter-closure", "unordered-governance-refs"):
                continue
            with self.subTest(case=case["id"]):
                candidate = MODULE.materialize_case(self.corpus, case)
                expected = MODULE.validate_candidate(candidate)
                candidate["snapshot_window"].update(valid_time_start=self._stamp(40, 1), valid_time_end=self._stamp(40, 2))
                self._assert_result(candidate, expected.outcome, [(f.code, f.path) for f in expected.findings])

    def test_cli_accepts_a_valid_fractional_window(self):
        candidate = self._candidate()
        candidate["snapshot_window"].update(valid_time_start=self._stamp(40, 1), valid_time_end=self._stamp(40, 2))
        candidate["spec_hash"], candidate["profile_id"] = MODULE.canonical_identity(candidate)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "candidate.json"
            original = json.dumps(candidate).encode()
            path.write_bytes(original)
            result = subprocess.run([sys.executable, str(VALIDATOR), str(path)], capture_output=True, text=True, timeout=15)
            self.assertEqual(0, result.returncode)
            self.assertEqual("", result.stderr)
            payload = json.loads(result.stdout)
            self.assertEqual("PASS", payload["outcome"])
            self.assertEqual([], payload["findings"])
            self.assertEqual(original, path.read_bytes())


if __name__ == "__main__":
    unittest.main()
