from __future__ import annotations

import ast
import copy
import importlib.util
import json
import os
import subprocess
import sys
import unittest
from pathlib import Path
from unittest import mock

from jsonschema import Draft202012Validator

REPO_ROOT = Path(__file__).resolve().parents[3]
SCHEMA_PATH = REPO_ROOT / "schemas/contracts/v1/governance/temporal_query_disclosure.schema.json"
BUILDER_PATH = REPO_ROOT / "tools/generators/temporal_query_disclosure/build.py"
VALIDATOR_PATH = REPO_ROOT / "tools/validators/governance/validate_temporal_query_disclosure.py"


def load_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    if spec is None or spec.loader is None:
        raise RuntimeError("module could not be loaded")
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


BUILDER = load_module("test_temporal_query_disclosure_builder", BUILDER_PATH)
VALIDATOR = load_module("test_temporal_query_disclosure_validator", VALIDATOR_PATH)


class TemporalQueryDisclosureTests(unittest.TestCase):
    def current(self):
        return BUILDER.build_disclosure(
            query_run_ref="kfm:query-run:" + "a" * 64,
            temporal_query_type="CURRENT_STATE",
            time_basis="VALID_TIME",
            evaluated_at="2026-08-08T20:00:00Z",
            requested_as_of=None,
            valid_start=None,
            valid_end=None,
            transaction_cutoff=None,
            snapshot_refs=["kfm:temporal-snapshot:" + "b" * 64],
            evidence_refs=["kfm:evidence-ref:" + "c" * 64],
        )

    def test_schema_is_draft_2020_12_valid(self):
        Draft202012Validator.check_schema(json.loads(SCHEMA_PATH.read_text(encoding="utf-8")))

    def test_builder_is_deterministic_and_has_fixed_explanation(self):
        first = self.current()
        second = self.current()
        self.assertEqual(first, second)
        self.assertEqual(first["public_explanation_code"], "CURRENT_STATE_AT_EVALUATION")
        self.assertNotIn("summary", first)

    def test_current_state_validates(self):
        result = VALIDATOR.validate_disclosure(self.current())
        self.assertEqual(result.outcome, "PASS", result.findings)

    def test_query_class_semantics_do_not_collapse(self):
        prior = BUILDER.build_disclosure(
            query_run_ref="kfm:query-run:" + "a" * 64,
            temporal_query_type="PRIOR_STATE",
            time_basis="VALID_TIME",
            evaluated_at="2026-08-08T20:00:00Z",
            requested_as_of="2020-01-01T00:00:00Z",
            valid_start=None,
            valid_end=None,
            transaction_cutoff=None,
            snapshot_refs=["kfm:temporal-snapshot:" + "b" * 64],
            evidence_refs=["kfm:evidence-ref:" + "c" * 64],
        )
        self.assertNotEqual(prior["disclosure_id"], self.current()["disclosure_id"])
        self.assertEqual(VALIDATOR.validate_disclosure(prior).outcome, "PASS")

    def test_fixture_suite_has_exact_polarity(self):
        ok, report = VALIDATOR.run_fixture_suite()
        self.assertTrue(ok, report)
        self.assertEqual(len(report["cases"]), 12)
        self.assertTrue(all(case["ok"] for case in report["cases"]))

    def test_identity_tampering_is_denied(self):
        value = self.current()
        value["disclosure_id"] = "kfm:temporal-query-disclosure:" + "0" * 64
        result = VALIDATOR.validate_disclosure(value)
        self.assertIn("DISCLOSURE_ID_MISMATCH", {finding.code for finding in result.findings})

    def test_sources_have_no_network_database_or_write_surface(self):
        imports = set()
        attributes = set()
        for path in (BUILDER_PATH, VALIDATOR_PATH):
            tree = ast.parse(path.read_text(encoding="utf-8"))
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    imports.update(alias.name.split(".")[0] for alias in node.names)
                elif isinstance(node, ast.ImportFrom) and node.module:
                    imports.add(node.module.split(".")[0])
                elif isinstance(node, ast.Attribute):
                    attributes.add(node.attr)
        self.assertTrue({"socket", "requests", "urllib3", "httpx", "sqlite3", "psycopg", "duckdb"}.isdisjoint(imports))
        self.assertTrue({"write_text", "write_bytes", "unlink", "rename"}.isdisjoint(attributes))

    def test_fixture_cli_is_deterministic(self):
        env = dict(os.environ)
        env["PYTHONHASHSEED"] = "0"
        command = [sys.executable, str(VALIDATOR_PATH), "--fixtures"]
        first = subprocess.run(command, cwd=REPO_ROOT, env=env, check=False, capture_output=True, text=True)
        second = subprocess.run(command, cwd=REPO_ROOT, env=env, check=False, capture_output=True, text=True)
        self.assertEqual(first.returncode, 0, first.stderr)
        self.assertEqual(first.stdout, second.stdout)
        json.loads(first.stdout)

    def _arguments(self):
        suite = json.loads(VALIDATOR.FIXTURE_PATH.read_text())
        keys = ("query_run_ref", "temporal_query_type", "time_basis", "evaluated_at", "requested_as_of",
                "valid_start", "valid_end", "transaction_cutoff", "snapshot_refs", "evidence_refs")
        return [{key: copy.deepcopy(case[key]) for key in keys}
                for case in suite["cases"] if case["expected"]["outcome"] == "PASS"]

    def _timestamps(self, candidate):
        fields = [("$." + key, candidate, key, key)
                  for key in ("evaluated_at", "requested_as_of", "transaction_cutoff") if candidate[key] is not None]
        if candidate["valid_interval"] is not None:
            fields.extend(("$.valid_interval", candidate["valid_interval"], key, "valid_" + key)
                          for key in ("start", "end"))
        return fields

    def _assert_result(self, candidate, outcome, findings, validator=VALIDATOR):
        candidate["spec_hash"] = BUILDER.compute_spec_hash(candidate)
        candidate["disclosure_id"] = BUILDER.compute_disclosure_id(candidate)
        original = copy.deepcopy(candidate)
        result = validator.validate_disclosure(candidate)
        self.assertEqual(outcome, result.outcome)
        self.assertEqual(sorted(findings), [(f.code, f.path) for f in result.findings])
        self.assertEqual(original, candidate)

    def test_every_query_clock_requires_an_exact_whole_second(self):
        for args in self._arguments():
            for index in range(len(self._timestamps(BUILDER.build_disclosure(**args)))):
                for digits in (6, 7, 9, 40):
                    for nonzero in (False, True):
                        with self.subTest(query=args["temporal_query_type"], index=index, digits=digits, nonzero=nonzero):
                            candidate = BUILDER.build_disclosure(**args)
                            path, target, key, _ = self._timestamps(candidate)[index]
                            target[key] = target[key][:-1] + "." + "0" * (digits - 1) + ("1Z" if nonzero else "0Z")
                            self._assert_result(candidate, "DENY" if nonzero else "PASS",
                                                [("TIME_FORMAT_INVALID", path)] if nonzero else [])

    def test_builder_never_silently_discards_nonzero_fractions(self):
        for args in self._arguments():
            template = BUILDER.build_disclosure(**args)
            for _, _, _, argument in self._timestamps(template):
                for digits in (6, 7, 9, 40):
                    for nonzero in (False, True):
                        with self.subTest(query=args["temporal_query_type"], argument=argument, digits=digits, nonzero=nonzero):
                            changed = copy.deepcopy(args)
                            changed[argument] = changed[argument][:-1] + "." + "0" * (digits - 1) + ("1Z" if nonzero else "0Z")
                            original = copy.deepcopy(changed)
                            if nonzero:
                                with self.assertRaisesRegex(ValueError, "UTC second precision"):
                                    BUILDER.build_disclosure(**changed)
                            else:
                                self.assertEqual(template, BUILDER.build_disclosure(**changed))
                            self.assertEqual(original, changed)

    def test_clock_syntax_is_independent_of_optional_format_packages(self):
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
            checkers = VALIDATOR.FormatChecker.checkers.copy() if optional else {}
            with mock.patch.dict(VALIDATOR.FormatChecker.checkers, checkers, clear=True):
                # Reload because the original validator constructs its checker at import.
                validator = load_module("query_optional_" + str(optional), VALIDATOR_PATH)
                for args in self._arguments():
                    for index in range(len(self._timestamps(BUILDER.build_disclosure(**args)))):
                        for value in invalid:
                            with self.subTest(optional=optional, query=args["temporal_query_type"], index=index, value=value):
                                candidate = BUILDER.build_disclosure(**args)
                                path, target, key, _ = self._timestamps(candidate)[index]
                                target[key] = value
                                self._assert_result(candidate, "DENY", [("SCHEMA_INVALID", path)], validator)

    def test_builder_requires_rfc3339_utc_clock_syntax(self):
        invalid = (
            "2026-01-01T00:00:00", "2026-01-01 00:00:00Z",
            "2026-01-01T24:00:00Z", "9999-12-31T24:00:00Z",
            "2026-01-01T23:59:60Z", "2026-01-01T00:60:00Z",
            "2026-02-29T00:00:00Z", "0000-01-01T00:00:00Z",
            "2026-01-01T00:00:00+24:00", "2026-01-01T00:00:00+00:60",
            "2026-01-01T00:00:00,0Z", "2026-W01-1T00:00:00Z",
            "2026-01-01T00:00Z", "2026-01-01T00:00:00Z\n",
            "2026-01-01T00:00:00z", "2026-01-01T00:00:00+01:00",
        )
        for args in self._arguments():
            for _, _, _, argument in self._timestamps(BUILDER.build_disclosure(**args)):
                for value in invalid:
                    with self.subTest(query=args["temporal_query_type"], argument=argument, value=value):
                        changed = copy.deepcopy(args)
                        changed[argument] = value
                        with self.assertRaises(ValueError):
                            BUILDER.build_disclosure(**changed)

    def test_validator_retains_literal_z_requirement(self):
        for args in self._arguments():
            for index in range(len(self._timestamps(BUILDER.build_disclosure(**args)))):
                for suffix in ("z", "+00:00", "-00:00", "+01:00"):
                    with self.subTest(query=args["temporal_query_type"], index=index, suffix=suffix):
                        candidate = BUILDER.build_disclosure(**args)
                        path, target, key, _ = self._timestamps(candidate)[index]
                        target[key] = target[key][:-1] + suffix
                        self._assert_result(candidate, "DENY", [("TIME_FORMAT_INVALID", path)])

    def test_builder_normalization_and_validator_identity_remain_distinct(self):
        for args in self._arguments():
            template = BUILDER.build_disclosure(**args)
            for index, (_, _, _, argument) in enumerate(self._timestamps(template)):
                for spelling in ("lowercase_t", "zero_fraction", "positive_zero", "negative_zero"):
                    with self.subTest(query=args["temporal_query_type"], argument=argument, spelling=spelling):
                        changed = copy.deepcopy(args)
                        value = changed[argument]
                        changed[argument] = {"lowercase_t": value.replace("T", "t"),
                                             "zero_fraction": value[:-1] + "." + "0" * 40 + "Z",
                                             "positive_zero": value[:-1] + "+00:00",
                                             "negative_zero": value[:-1] + "-00:00"}[spelling]
                        self.assertEqual(template, BUILDER.build_disclosure(**changed))
                        if spelling in ("lowercase_t", "zero_fraction"):
                            candidate = copy.deepcopy(template)
                            _, target, key, _ = self._timestamps(candidate)[index]
                            target[key] = changed[argument]
                            self.assertNotEqual(template["spec_hash"], BUILDER.compute_spec_hash(candidate))
                            self._assert_result(candidate, "PASS", [])
                            self.assertNotEqual(template["disclosure_id"], candidate["disclosure_id"])

    def test_builder_preserves_four_digit_calendar_years(self):
        for value in ("0001-01-01T00:00:00Z", "0999-12-31T23:59:59Z", "9999-12-31T23:59:59Z"):
            with self.subTest(value=value):
                args = self._arguments()[0]
                args["evaluated_at"] = value
                candidate = BUILDER.build_disclosure(**args)
                self.assertEqual(value, candidate["evaluated_at"])
                self._assert_result(candidate, "PASS", [])


if __name__ == "__main__":
    unittest.main()
