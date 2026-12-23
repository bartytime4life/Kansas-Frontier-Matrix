from __future__ import annotations

import contextlib
import importlib.util
import io
import json
import socket
import subprocess
import sys
import tempfile
import unittest
from decimal import Inexact, Rounded, localcontext
from pathlib import Path
from unittest import mock

from jsonschema import FormatChecker

REPO_ROOT = Path(__file__).resolve().parents[2]
MODULE_PATH = REPO_ROOT / "tools/validators/validate_temporal_slice.py"
FIXTURE_ROOT = REPO_ROOT / "fixtures/contracts/v1/data/temporal_slice"
VALID_ROOT = FIXTURE_ROOT / "valid"
INVALID_ROOT = FIXTURE_ROOT / "invalid"
MANIFEST_PATH = INVALID_ROOT / "expected_findings_manifest.json"
TIME_KINDS = ("observed", "published", "ingested", "effective", "corrected", "superseded")

SPEC = importlib.util.spec_from_file_location("validate_temporal_slice", MODULE_PATH)
assert SPEC and SPEC.loader
validator = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = validator
SPEC.loader.exec_module(validator)


def load_json(path: Path) -> dict[str, object]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise AssertionError(f"{path.name} must contain a JSON object")
    return value


class TemporalSliceTests(unittest.TestCase):
    def _interval_payload(self, start: object, end: object, kind: str = "observed") -> dict[str, object]:
        payload = load_json(VALID_ROOT / "valid_baseline_slice.json")
        payload["temporal_window"] = {"start": start, "end": end, "time_kind": kind}
        payload["slice_id"] = validator.canonical_slice_id(payload)
        return payload

    def _assert_interval(self, start: object, end: object, kind: str = "observed", *, expected=()) -> None:
        payload = self._interval_payload(start, end, kind)
        data = json.dumps(payload, sort_keys=True).encode()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "slice.json"
            path.write_bytes(data)
            result = validator.validate_slice(path)
            self.assertEqual(list(expected), [(finding.code, finding.field) for finding in result.findings])
            self.assertEqual(path.read_bytes(), data)
        self.assertEqual(payload["slice_id"], validator.canonical_slice_id(payload))

    def test_every_time_kind_preserves_fractional_interval_order(self) -> None:
        for kind in TIME_KINDS:
            for digits in (6, 7, 9, 40):
                prefix = "2026-08-03T12:00:00." + "0" * (digits - 1)
                low, high = prefix + "1Z", prefix + "2Z"
                for start, end, invalid in ((low, high, False), (low, low, False), (high, low, True)):
                    with self.subTest(kind=kind, digits=digits, invalid=invalid, equal=start == end):
                        expected = (("TEMPORAL_ORDER_INVALID", "/temporal_window/end"),) if invalid else ()
                        self._assert_interval(start, end, kind, expected=expected)

    def test_lowercase_and_mixed_date_time_spelling_cannot_skip_ordering(self) -> None:
        for kind in TIME_KINDS:
            for start_suffix, end_suffix in (("z", "z"), ("z", "Z"), ("Z", "Z")):
                for left, right in ((1, 2), (1, 1), (2, 1)):
                    with self.subTest(kind=kind, spelling=(start_suffix, end_suffix), order=(left, right)):
                        start = f"2026-08-03t12:00:00.00000{left}{start_suffix}"
                        end = f"2026-08-03T12:00:00.00000{right}{end_suffix}"
                        expected = (("TEMPORAL_ORDER_INVALID", "/temporal_window/end"),) if left > right else ()
                        self._assert_interval(start, end, kind, expected=expected)

    def test_mixed_naive_and_aware_endpoints_return_findings_for_every_kind(self) -> None:
        for kind in TIME_KINDS:
            for field in ("start", "end"):
                with self.subTest(kind=kind, field=field):
                    values = {"start": "2026-08-03T12:00:00Z", "end": "2026-08-03T12:05:00Z"}
                    values[field] = values[field][:-1]
                    self._assert_interval(**values, kind=kind, expected=(
                        ("SCHEMA_INVALID", "/temporal_window/" + field),
                        ("TEMPORAL_TIMEZONE_REQUIRED", "/temporal_window/" + field),
                    ))

    def test_offsets_and_calendar_boundaries_preserve_order_and_equality(self) -> None:
        cases = (
            ("2026-08-03T12:00:00.0000001Z", "2026-08-03T07:00:00.00000010-05:00", False),
            ("2026-08-03T12:00:00.0000002Z", "2026-08-03T07:00:00.0000001-05:00", True),
            ("0001-01-01T00:00:00+23:59", "0001-01-01T00:00:00+23:59", False),
            ("9999-12-31T23:59:59-23:59", "9999-12-31T23:59:59-23:59", False),
            ("0001-01-01T00:00:00+23:58", "0001-01-01T00:01:00+23:59", False),
            ("9999-12-31T23:58:59-23:59", "9999-12-31T23:59:59-23:58", False),
            ("2024-02-29T23:59:59.9999999Z", "2024-03-01T00:00:00Z", False),
            ("2026-08-03T23:59:59.9999999Z", "2026-08-04T00:00:00Z", False),
        )
        for start, end, invalid in cases:
            with self.subTest(start=start, end=end):
                expected = (("TEMPORAL_ORDER_INVALID", "/temporal_window/end"),) if invalid else ()
                self._assert_interval(start, end, expected=expected)

    def test_interval_order_is_independent_of_decimal_context(self) -> None:
        low = "2026-08-03T12:00:00.1234567890123456789012345678901234567891Z"
        high = "2026-08-03T12:00:00.1234567890123456789012345678901234567892Z"
        with localcontext() as context:
            context.prec = 2
            context.traps[Inexact] = context.traps[Rounded] = True
            for kind in TIME_KINDS:
                with self.subTest(kind=kind):
                    self._assert_interval(high, low, kind, expected=(("TEMPORAL_ORDER_INVALID", "/temporal_window/end"),))

    def test_malformed_endpoints_fail_without_optional_format_checkers(self) -> None:
        malformed = (
            "2026-08-03 12:00:00Z", "20260803T120000Z",
            "2026-08-03T12:00:00,1Z", "2026-08-03T12:00:00+0000",
            "2026-08-03T12:00:00+00:00:30", "2026-08-03T12:00:00+00:60",
            "2026-02-30T12:00:00Z", "2026-08-03T24:00:00Z",
            "2026-08-03T12:00:60Z", "synthetic-invalidZ",
            "2026-W32-1T12:00:00Z", "2026-08-03T12:00:00Z\n",
        )
        with mock.patch.dict(FormatChecker.checkers, {}, clear=True):
            for field in ("start", "end"):
                for value in malformed:
                    with self.subTest(field=field, value=value):
                        values = {"start": "2026-08-03T12:00:00Z", "end": "2026-08-03T12:05:00Z"}
                        values[field] = value
                        self._assert_interval(**values, expected=(("SCHEMA_INVALID", "/temporal_window/" + field),))

    def test_naive_and_nonstring_endpoints_preserve_diagnostics_without_optional_formats(self) -> None:
        with mock.patch.dict(FormatChecker.checkers, {}, clear=True):
            for field in ("start", "end"):
                for value in ("2026-08-03T12:00:00", "2026-08-03T12:00:00.0000001", None, 3):
                    with self.subTest(field=field, value=value):
                        values = {"start": "2026-08-03T12:00:00Z", "end": "2026-08-03T12:05:00Z"}
                        values[field] = value
                        expected = [("SCHEMA_INVALID", "/temporal_window/" + field)]
                        if isinstance(value, str):
                            expected.append(("TEMPORAL_TIMEZONE_REQUIRED", "/temporal_window/" + field))
                        self._assert_interval(**values, expected=expected)

    def test_cli_returns_finite_structured_interval_results(self) -> None:
        cases = (
            ("2026-08-03T12:00:00.0000001Z", "2026-08-03T12:00:00.0000002Z", "PASS"),
            ("2026-08-03T12:00:00.0000002Z", "2026-08-03T12:00:00.0000001Z", "FAIL"),
            ("2026-08-03t12:00:00.000002z", "2026-08-03T12:00:00.000001Z", "FAIL"),
            ("2026-08-03T12:00:00", "2026-08-03T12:05:00Z", "FAIL"),
            ("2026-08-03T12:00:00Z", "2026-08-03T12:05:00", "FAIL"),
            ("9999-12-31T23:59:59-23:59", "9999-12-31T23:59:59-23:59", "PASS"),
        )
        for start, end, outcome in cases:
            with self.subTest(start=start, end=end):
                payload = self._interval_payload(start, end)
                data = json.dumps(payload, sort_keys=True).encode()
                with tempfile.TemporaryDirectory() as directory:
                    path = Path(directory) / "slice.json"
                    path.write_bytes(data)
                    result = subprocess.run([sys.executable, str(MODULE_PATH), str(path)],
                                            capture_output=True, text=True, timeout=10)
                    self.assertEqual(result.returncode, 0 if outcome == "PASS" else 1)
                    self.assertFalse(result.stderr)
                    self.assertEqual(json.loads(result.stdout)["outcome"], outcome)
                    self.assertEqual(path.read_bytes(), data)

    def test_fixture_inventory_is_exact(self) -> None:
        self.assertEqual(
            ["valid_baseline_slice.json", "valid_changed_slice.json"],
            sorted(path.name for path in VALID_ROOT.glob("*.json")),
        )
        self.assertEqual(
            [
                "expected_findings_manifest.json",
                "invalid_missing_evidence_bundle.json",
                "semantic_invalid_catalog_without_gate.json",
                "semantic_invalid_change_without_previous.json",
                "semantic_invalid_changed_without_support.json",
                "semantic_invalid_refs_not_canonical.json",
                "semantic_invalid_self_previous.json",
                "semantic_invalid_slice_id.json",
                "semantic_invalid_temporal_order.json",
            ],
            sorted(path.name for path in INVALID_ROOT.glob("*.json")),
        )

    def test_valid_fixtures_pass(self) -> None:
        for path in sorted(VALID_ROOT.glob("*.json")):
            with self.subTest(path=path.name):
                self.assertTrue(validator.validate_slice(path).ok)

    def test_invalid_fixtures_match_reviewed_codes(self) -> None:
        expected = load_json(MANIFEST_PATH)
        invalid_paths = sorted(
            path
            for path in INVALID_ROOT.glob("*.json")
            if path.name != MANIFEST_PATH.name
        )
        self.assertEqual(sorted(expected), [path.name for path in invalid_paths])
        for path in invalid_paths:
            with self.subTest(path=path.name):
                result = validator.validate_slice(path)
                actual = sorted({finding.code for finding in result.findings})
                self.assertEqual(expected[path.name], actual)

    def test_schema_and_semantic_negative_lanes_are_explicit(self) -> None:
        schema_invalid = INVALID_ROOT / "invalid_missing_evidence_bundle.json"
        schema_validator = validator._schema_validator()
        self.assertNotEqual(
            [],
            validator._schema_findings(schema_validator, load_json(schema_invalid)),
        )
        for path in sorted(INVALID_ROOT.glob("semantic_invalid_*.json")):
            with self.subTest(path=path.name):
                self.assertEqual(
                    [],
                    validator._schema_findings(schema_validator, load_json(path)),
                )

    def test_fixture_entrypoint_passes(self) -> None:
        stdout = io.StringIO()
        with contextlib.redirect_stdout(stdout):
            self.assertEqual(0, validator.validate_fixtures())
        self.assertIn(
            "CONFIRMED: 2 valid and 8 invalid TemporalSlice fixtures passed exact polarity.",
            stdout.getvalue(),
        )

    def test_duplicate_keys_fail_closed(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "duplicate.json"
            path.write_text(
                '{"object_type":"TemporalSlice","object_type":"other"}',
                encoding="utf-8",
            )
            result = validator.validate_slice(path)
            self.assertIn(
                "JSON_DUPLICATE_KEY",
                {finding.code for finding in result.findings},
            )
            self.assertTrue(result.error)

    def test_nonfinite_numbers_fail_closed(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "nonfinite.json"
            path.write_text('{"delta":NaN}', encoding="utf-8")
            result = validator.validate_slice(path)
            self.assertIn(
                "JSON_NONFINITE_NUMBER",
                {finding.code for finding in result.findings},
            )
            self.assertTrue(result.error)

    def test_cli_does_not_echo_candidate_values(self) -> None:
        marker = "UNIQUE_TEMPORAL_SLICE_ECHO_SENTINEL"
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "bad.json"
            path.write_text(json.dumps({"marker": marker}), encoding="utf-8")
            run = subprocess.run(
                [sys.executable, str(MODULE_PATH), str(path)],
                cwd=REPO_ROOT,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertNotEqual(0, run.returncode)
            self.assertNotIn(marker, run.stdout)
            self.assertNotIn(marker, run.stderr)

    def test_identity_is_deterministic(self) -> None:
        for path in sorted(VALID_ROOT.glob("*.json")):
            with self.subTest(path=path.name):
                candidate = load_json(path)
                expected = validator.canonical_slice_id(candidate)
                self.assertEqual(candidate["slice_id"], expected)
                self.assertEqual(expected, validator.canonical_slice_id(candidate))

    def test_validation_performs_no_network_access(self) -> None:
        with mock.patch.object(
            socket,
            "socket",
            side_effect=AssertionError("network access is forbidden"),
        ):
            for path in sorted(VALID_ROOT.glob("*.json")):
                with self.subTest(path=path.name):
                    self.assertTrue(validator.validate_slice(path).ok)


if __name__ == "__main__":
    unittest.main()
