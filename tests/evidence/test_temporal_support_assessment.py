from __future__ import annotations

import copy
import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta
from decimal import localcontext
from pathlib import Path
from unittest import mock

from jsonschema import Draft202012Validator

REPO_ROOT = Path(__file__).resolve().parents[2]
MODULE_PATH = REPO_ROOT / "tools/validators/evidence/validate_temporal_support_assessment.py"
SPEC = importlib.util.spec_from_file_location("temporal_support_validator", MODULE_PATH)
assert SPEC and SPEC.loader
MODULE = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = MODULE
SPEC.loader.exec_module(MODULE)


def test_schema_is_valid_draft_2020_12() -> None:
    schema = json.loads((REPO_ROOT / "schemas/contracts/v1/evidence/temporal_support_assessment.schema.json").read_text())
    Draft202012Validator.check_schema(schema)


def test_fixture_matrix_has_expected_polarity() -> None:
    assert MODULE.fixture_profile() == 0


def test_stale_supported_mismatch_is_rejected() -> None:
    path = REPO_ROOT / "fixtures/contracts/v1/evidence/temporal_support_assessment/invalid/stale_marked_supported.json"
    codes = {finding.code for finding in MODULE.validate(path).findings}
    assert "TEMPORAL_OUTCOME_MISMATCH" in codes


def test_corrected_release_requires_correction_reference() -> None:
    path = REPO_ROOT / "fixtures/contracts/v1/evidence/temporal_support_assessment/invalid/corrected_missing_reference.json"
    codes = {finding.code for finding in MODULE.validate(path).findings}
    assert "CORRECTION_REF_REQUIRED" in codes


class ExactTemporalSupportTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.path = Path(self.directory.name) / "assessment.json"

    def _candidate(self):
        candidate = json.loads((MODULE.FIXTURES / "valid/current_supported.json").read_text())
        candidate["query"].update(start="2026-08-07T00:00:00Z", end="2026-08-07T00:00:01Z")
        candidate["support"]["valid_time"].update(start="2026-08-06T00:00:00Z", end="2026-08-08T00:00:00Z")
        candidate["support"].update(source_updated_at="2026-08-07T00:00:00Z", retrieved_at="2026-08-07T00:00:00Z")
        candidate["evaluated_at"] = "2026-08-07T00:00:01Z"
        return candidate

    def _stamp(self, digits, rank, seconds=0):
        clock = (datetime(2026, 8, 7) + timedelta(seconds=seconds)).isoformat(timespec="seconds")
        return clock + "." + "0" * (digits - 1) + str(rank) + "Z"

    def _assert_findings(self, candidate, findings):
        candidate["spec_hash"] = MODULE.canonical_hash(candidate)
        original = json.dumps(candidate).encode()
        self.path.write_bytes(original)
        result = MODULE.validate(self.path)
        self.assertEqual(sorted(findings), [(f.code, f.path) for f in result.findings])
        self.assertEqual(not findings, result.ok)
        self.assertEqual(original, self.path.read_bytes())
        self.assertEqual(original, json.dumps(candidate).encode())

    def _scope_findings(self):
        return [("TEMPORAL_OUTCOME_MISMATCH", "/outcome"), ("TEMPORAL_REASON_REQUIRED", "/reason_codes"),
                ("TEMPORAL_OBLIGATION_REQUIRED", "/obligations")]

    def test_exact_interval_order_clock_order_and_containment(self):
        for group in ("query", "valid", "source", "evaluation", "left_scope", "right_scope"):
            for digits in (6, 7, 9, 40):
                for rank in (1, 2, 3):
                    with self.subTest(group=group, digits=digits, rank=rank), localcontext() as context:
                        context.prec = 6
                        candidate = self._candidate()
                        start, end = self._stamp(digits, 2), self._stamp(digits, rank)
                        findings = []
                        if group == "query":
                            candidate["query"].update(start=start, end=end)
                            if rank < 2:
                                findings = [("QUERY_INTERVAL_INVALID", "/query")]
                        elif group == "valid":
                            candidate["support"]["valid_time"].update(start=start, end=end)
                            candidate["query"].update(start=start, end=start)
                            if rank < 2:
                                findings = [("VALID_INTERVAL_INVALID", "/support/valid_time")] + self._scope_findings()
                        elif group == "source":
                            candidate["support"].update(source_updated_at=start, retrieved_at=end)
                            if rank < 2:
                                findings = [("SOURCE_UPDATE_AFTER_RETRIEVAL", "/support/source_updated_at")]
                        elif group == "evaluation":
                            candidate["support"]["retrieved_at"] = start
                            candidate["evaluated_at"] = end
                            if rank < 2:
                                findings = [("RETRIEVAL_AFTER_EVALUATION", "/support/retrieved_at")]
                        else:
                            candidate["support"]["valid_time"]["start" if group == "left_scope" else "end"] = start
                            candidate["query"].update(start=end, end=end)
                            if (rank < 2 if group == "left_scope" else rank > 2):
                                findings = self._scope_findings()
                        self._assert_findings(candidate, findings)

    def test_freshness_uses_an_exact_inclusive_deadline(self):
        for ttl in (0, 1, 31536000):
            for digits in (6, 7, 9, 40):
                for rank in (1, 2, 3):
                    for declared in ("SUPPORTED", "STALE"):
                        with self.subTest(ttl=ttl, digits=digits, rank=rank, declared=declared), localcontext() as context:
                            context.prec = 6
                            candidate = self._candidate()
                            candidate["support"].update(source_updated_at=self._stamp(digits, 2),
                                retrieved_at=self._stamp(digits, 2), freshness_ttl_seconds=ttl)
                            candidate["evaluated_at"] = self._stamp(digits, rank, ttl)
                            candidate["outcome"] = declared
                            if declared == "STALE":
                                candidate.update(reason_codes=["TEMPORAL_STALE"], obligations=["SHOW_STALE_BADGE"])
                            findings = []
                            if rank > 2 and declared == "SUPPORTED":
                                findings = self._scope_findings()
                            elif rank <= 2 and declared == "STALE":
                                findings = [("TEMPORAL_OUTCOME_MISMATCH", "/outcome")]
                            if ttl == 0 and rank < 2:
                                findings = findings + [("RETRIEVAL_AFTER_EVALUATION", "/support/retrieved_at")]
                            self._assert_findings(candidate, findings)

    def test_all_clock_formats_are_checked_without_optional_packages(self):
        paths = (("evaluated_at",), ("query", "start"), ("query", "end"),
                 ("support", "observed_at"), ("support", "valid_time", "start"),
                 ("support", "valid_time", "end"), ("support", "source_updated_at"), ("support", "retrieved_at"))
        invalid = ("not-a-time", "2026-08-07T00:00:00", "2026-08-07 00:00:00Z",
                   "2026-08-07T24:00:00Z", "9999-12-31T24:00:00Z", "2026-08-07T23:59:60Z",
                   "2026-02-29T00:00:00Z", "0000-01-01T00:00:00Z", "2026-08-07T00:00:00+24:00",
                   "2026-08-07T00:00:00+00:60", "2026-08-07T00:00:00,0Z", "2026-W32-5T00:00:00Z",
                   "2026-08-07T00:00Z", "2026-08-07T00:00:00Z\n")
        for optional in (True, False):
            checkers = MODULE.FormatChecker.checkers.copy() if optional else {}
            with mock.patch.dict(MODULE.FormatChecker.checkers, checkers, clear=True):
                for path in paths:
                    for value in invalid:
                        with self.subTest(optional=optional, path=path, value=value):
                            candidate = self._candidate()
                            target = candidate
                            for key in path[:-1]:
                                target = target[key]
                            target[path[-1]] = value
                            self._assert_findings(candidate, [("SCHEMA_INVALID", "/" + "/".join(path))])

    def test_semantic_utc_rules_do_not_expand_to_observation_metadata(self):
        for path in (("evaluated_at",), ("query", "start"), ("support", "retrieved_at")):
            for suffix in ("z", "+00:00", "-00:00"):
                with self.subTest(path=path, suffix=suffix):
                    candidate = self._candidate()
                    target = candidate if len(path) == 1 else candidate[path[0]]
                    target[path[-1]] = target[path[-1]][:-1] + suffix
                    code = "TEMPORAL_FIELDS_INVALID" if path == ("evaluated_at",) else "TEMPORAL_TIMESTAMP_INVALID"
                    self._assert_findings(candidate, [(code, "/")])
        for value in (None, "2026-08-07t00:00:00z", "2026-08-07T00:00:00-00:00"):
            with self.subTest(observed_at=value):
                candidate = self._candidate()
                candidate["support"]["observed_at"] = value
                self._assert_findings(candidate, [])

    def test_exact_fraction_does_not_change_outcome_precedence_or_corrections(self):
        for outcome, reason in (("SUPPORTED", None), ("STALE", "TEMPORAL_STALE"),
                                ("OUT_OF_SCOPE", "TEMPORAL_OUT_OF_SCOPE"), ("UNKNOWN", "TEMPORAL_BASIS_INCOMPLETE"),
                                ("CONFLICTED", "TEMPORAL_CONFLICT")):
            with self.subTest(outcome=outcome):
                candidate = self._candidate()
                candidate["support"].update(source_updated_at=self._stamp(40, 2), retrieved_at=self._stamp(40, 2), freshness_ttl_seconds=1)
                candidate["evaluated_at"] = self._stamp(40, 2 if outcome == "SUPPORTED" else 3, 1)
                candidate["outcome"] = outcome
                if reason:
                    candidate.update(reason_codes=[reason], obligations=["REQUIRE_REVIEW"])
                if outcome in ("OUT_OF_SCOPE", "UNKNOWN", "CONFLICTED"):
                    candidate["query"].update(start="2026-08-09T00:00:00Z", end="2026-08-09T00:00:00Z")
                if outcome in ("UNKNOWN", "CONFLICTED"):
                    candidate["support"]["temporal_basis_complete"] = False
                if outcome == "CONFLICTED":
                    candidate["conflict_refs"] = ["kfm:conflict:a", "kfm:conflict:b"]
                self._assert_findings(candidate, [])
                candidate["release_state"].update(status="CORRECTED", correction_ref=None)
                self._assert_findings(candidate, [("CORRECTION_REF_REQUIRED", "/release_state/correction_ref")])

    def test_original_timestamp_spelling_and_identity_are_preserved(self):
        candidate = self._candidate()
        self._assert_findings(candidate, [])
        original_hash = candidate["spec_hash"]
        candidate["evaluated_at"] = "2026-08-07t00:00:01." + "0" * 40 + "Z"
        self._assert_findings(candidate, [])
        self.assertNotEqual(original_hash, candidate["spec_hash"])
        for year in ("0001", "9999"):
            with self.subTest(year=year):
                candidate = self._candidate()
                stamp = year + "-01-01T00:00:00." + "0" * 39 + "1Z"
                candidate["query"].update(start=stamp, end=stamp)
                candidate["support"]["valid_time"].update(start=stamp, end=stamp)
                candidate["support"].update(source_updated_at=stamp, retrieved_at=stamp, observed_at=stamp, freshness_ttl_seconds=0)
                candidate["evaluated_at"] = stamp
                self._assert_findings(candidate, [])

    def test_cli_reports_a_fractionally_stale_supported_assessment(self):
        candidate = self._candidate()
        candidate["support"].update(source_updated_at=self._stamp(40, 1), retrieved_at=self._stamp(40, 1), freshness_ttl_seconds=1)
        candidate["evaluated_at"] = self._stamp(40, 2, 1)
        self._assert_findings(candidate, self._scope_findings())
        original = self.path.read_bytes()
        result = subprocess.run([sys.executable, str(MODULE_PATH), str(self.path)], capture_output=True, text=True, timeout=15)
        self.assertEqual(1, result.returncode)
        self.assertEqual("", result.stderr)
        payload = json.loads(result.stdout)
        self.assertEqual("FAIL", payload["outcome"])
        self.assertEqual(sorted(self._scope_findings()), [(f["code"], f["path"]) for f in payload["findings"]])
        self.assertEqual(original, self.path.read_bytes())
