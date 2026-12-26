from __future__ import annotations

import json
import subprocess
import sys
import unittest
from dataclasses import asdict, replace
from decimal import Decimal
from pathlib import Path
from unittest.mock import patch

from tools.local_data import county_comparison_rehearsal as rehearsal

ROOT = Path(__file__).resolve().parents[2]


class CountyComparisonRehearsalTests(unittest.TestCase):
    def setUp(self):
        self.left, self.right = rehearsal.demo_rows()

    def compare(self, **changes):
        return rehearsal.compare_synthetic(self.left, replace(self.right, **changes))

    def test_matching_declarations_remain_held_and_non_authoritative(self):
        result = self.compare()
        self.assertEqual("CONSISTENT", result.relationship)
        self.assertEqual(("DECLARATIONS_MATCH_ONLY",), result.reason_codes)
        self.assertEqual("FIXTURE_ONLY", result.execution_mode)
        self.assertTrue(result.hold)
        for field in ("evidence_resolved", "policy_evaluated", "publication_authorized",
                      "claim_resolution_allowed"):
            self.assertIs(False, getattr(result, field))

    def test_every_context_axis_requires_exact_match(self):
        for axis in rehearsal.AXES:
            with self.subTest(axis=axis):
                replacement = 2024 if axis == "year" else "different"
                if axis == "uncertainty_kind":
                    row = replace(self.right, uncertainty_kind="EXACT", uncertainty=None)
                else:
                    row = replace(self.right, **{axis: replacement})
                result = rehearsal.compare_synthetic(self.left, row)
                self.assertEqual("INAPPLICABLE", result.relationship)
                self.assertEqual((axis.upper() + "_MISMATCH",), result.reason_codes)

    def test_different_window_same_year_is_not_comparable(self):
        self.assertEqual("INAPPLICABLE", self.compare(
            reference_period="2021-01-01/2025-12-31").relationship)

    def test_conflict_is_preserved_without_averaging_or_winner(self):
        for changes in ({"value": Decimal("120")}, {"uncertainty": Decimal("7")}):
            with self.subTest(changes=changes):
                result = self.compare(**changes)
                self.assertEqual("CONFLICTING", result.relationship)
                self.assertFalse(result.claim_resolution_allowed)
                self.assertFalse(any(key in asdict(result) for key in ("value", "winner", "confidence")))

    def test_missing_suppressed_and_true_zero_remain_distinct(self):
        for missingness in ("MISSING", "SUPPRESSED"):
            with self.subTest(missingness=missingness):
                result = self.compare(value=None, missingness=missingness)
                self.assertEqual("INSUFFICIENT", result.relationship)
                self.assertEqual(("MISSING_OR_SUPPRESSED_VALUE",), result.reason_codes)
        self.assertEqual("CONFLICTING", self.compare(value=Decimal("0")).relationship)

    def test_republication_and_revision_do_not_become_independent_support(self):
        for edition in (self.left.source_edition, "synthetic-revised-edition"):
            result = self.compare(source_origin=self.left.source_origin, source_edition=edition)
            self.assertEqual(("SHARED_ORIGIN_NOT_INDEPENDENT",), result.reason_codes)

    def test_revocation_precedes_comparison_and_staleness(self):
        result = self.compare(evidence_state="REVOKED", freshness="STALE", value=Decimal("120"))
        self.assertEqual("REVOKED_EVIDENCE", result.relationship)

    def test_unknown_denied_stale_or_restricted_declarations_cannot_clear_hold(self):
        for field, values in rehearsal.STATES.items():
            for value in values:
                if field == "missingness" or value in {
                    "REVOKED", "LOCAL_REVIEW_DECLARED", "SYNTHETIC", "RETAINED", "CURRENT_DECLARED"
                }:
                    continue
                with self.subTest(field=field, value=value):
                    result = self.compare(**{field: value})
                    self.assertEqual("INSUFFICIENT", result.relationship)
                    self.assertTrue(result.hold)

    def test_invalid_records_fail_closed_without_echoing_inputs(self):
        variants = [None, {}, replace(self.right, year=True),
                    replace(self.right, year=1799), replace(self.right, citation_locator=" "),
                    replace(self.right, metric_definition="x" * 257),
                    replace(self.right, value=True), replace(self.right, value=100.0),
                    replace(self.right, value=Decimal("NaN")),
                    replace(self.right, value=Decimal("Infinity")),
                    replace(self.right, uncertainty=Decimal("-1")),
                    replace(self.right, uncertainty=Decimal("NaN")),
                    replace(self.right, uncertainty=None),
                    replace(self.right, value=None), replace(self.right, missingness="MISSING"),
                    replace(self.right, rights=[]), replace(self.right, freshness="SECRET_SENTINEL"),
                    replace(self.right, uncertainty_kind="UNKNOWN")]
        for row in variants:
            with self.subTest(row=row):
                result = rehearsal.compare_synthetic(self.left, row)
                self.assertEqual(("INVALID_SYNTHETIC_RECORD",), result.reason_codes)
                self.assertNotIn("SECRET_SENTINEL", json.dumps(asdict(result)))

    def test_exact_counts_require_no_uncertainty(self):
        left = replace(self.left, uncertainty_kind="EXACT", uncertainty=None)
        right = replace(self.right, uncertainty_kind="EXACT", uncertainty=None)
        self.assertEqual("CONSISTENT", rehearsal.compare_synthetic(left, right).relationship)
        self.assertEqual("INSUFFICIENT", rehearsal.compare_synthetic(
            left, replace(right, uncertainty=Decimal("0"))).relationship)

    def test_order_invariance_for_each_demo_and_non_mutation(self):
        original = asdict(self.left), asdict(self.right)
        variants = [self.right, replace(self.right, year=2024),
                    replace(self.right, value=Decimal("120")),
                    replace(self.right, evidence_state="REVOKED"),
                    replace(self.right, rights="UNKNOWN", freshness="STALE")]
        for row in variants:
            with self.subTest(row=row):
                self.assertEqual(rehearsal.compare_synthetic(self.left, row),
                                 rehearsal.compare_synthetic(row, self.left))
        self.assertEqual(original, (asdict(self.left), asdict(self.right)))

    def test_core_needs_no_files_or_network(self):
        with patch("builtins.open", side_effect=AssertionError("file access")), \
             patch("socket.socket", side_effect=AssertionError("network access")):
            self.assertEqual("CONSISTENT", self.compare().relationship)

    def test_demo_cli_is_deterministic_and_reports_seven_held_cases(self):
        command = [sys.executable, "tools/local_data/county_comparison_rehearsal.py", "--demo"]
        first = subprocess.run(command, cwd=ROOT, text=True, capture_output=True, check=True)
        second = subprocess.run(command, cwd=ROOT, text=True, capture_output=True, check=True)
        self.assertEqual(first.stdout, second.stdout)
        self.assertEqual("", first.stderr)
        report = json.loads(first.stdout)
        self.assertEqual(7, len(report))
        self.assertTrue(all(row["hold"] and not row["publication_authorized"] for row in report.values()))
        self.assertEqual({"CONSISTENT", "CONFLICTING", "INAPPLICABLE", "INSUFFICIENT", "REVOKED_EVIDENCE"},
                         {row["relationship"] for row in report.values()})

    def test_cli_rejects_external_inputs(self):
        for args in ([], ["--demo", "--input", "private.json"]):
            result = subprocess.run([sys.executable, "tools/local_data/county_comparison_rehearsal.py", *args],
                                    cwd=ROOT, text=True, capture_output=True, check=False)
            self.assertNotEqual(0, result.returncode)
            self.assertEqual("", result.stdout)


if __name__ == "__main__":
    unittest.main()
