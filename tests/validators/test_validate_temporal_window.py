"""Focused no-network tests for the KFM TemporalWindow validator."""

from __future__ import annotations

import contextlib
import io
import json
import os
import socket
import subprocess
import sys
import tempfile
import unittest
import urllib.request
from decimal import Inexact, Rounded, localcontext
from pathlib import Path
from unittest import mock

from jsonschema import FormatChecker

from tools.validators.validate_temporal_window import (
    MAX_FILE_BYTES,
    FIXTURE_ROOT,
    main,
    run_fixture_profile,
    validate_candidate,
    validate_file,
)


ROOT = Path(__file__).resolve().parents[2]
VALID_UTC = FIXTURE_ROOT / "valid/valid_1.json"
VALID_EQUAL_OFFSETS = FIXTURE_ROOT / "valid/valid_2.json"
TIME_KINDS = ("observed", "published", "ingested", "effective", "corrected", "superseded")
REVERSED = (
    FIXTURE_ROOT
    / "semantic_invalid/invalid_1_reversed_interval.json"
)


class TemporalWindowValidatorTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary_directory.name)
        self.candidate_path = self.root / "candidate.json"

    def tearDown(self) -> None:
        self.temporary_directory.cleanup()

    def _fixture(self, path: Path) -> dict[str, object]:
        return json.loads(path.read_text(encoding="utf-8"))

    def _write(self, payload: object) -> Path:
        self.candidate_path.write_text(
            json.dumps(payload, indent=2) + "\n",
            encoding="utf-8",
        )
        return self.candidate_path

    def _finding_codes(self, path: Path) -> set[str]:
        return {finding.code for finding in validate_file(path).findings}

    def test_valid_fixtures_pass(self) -> None:
        for path in (VALID_UTC, VALID_EQUAL_OFFSETS):
            with self.subTest(path=path.name):
                result = validate_file(path)
                self.assertTrue(result.ok, result.findings)

    def test_schema_invalid_fixtures_fail_for_reviewed_constraints(self) -> None:
        expected = {
            "invalid_1_missing_time_kind.json": "SCHEMA_INVALID",
            "invalid_2_unknown_time_kind.json": "SCHEMA_INVALID",
            "invalid_3_extra_property.json": "SCHEMA_INVALID",
        }
        for name, code in expected.items():
            with self.subTest(name=name):
                self.assertIn(
                    code,
                    self._finding_codes(FIXTURE_ROOT / "invalid" / name),
                )

    def test_reversed_interval_fails_semantic_ordering(self) -> None:
        self.assertIn("TEMPORAL_ORDER_INVALID", self._finding_codes(REVERSED))

    def test_equal_instants_with_different_offsets_pass(self) -> None:
        result = validate_file(VALID_EQUAL_OFFSETS)
        self.assertTrue(result.ok, result.findings)

    def _assert_interval(self, start, end, kind="observed", *, invalid=False):
        payload = self._fixture(VALID_UTC)
        payload.update(start=start, end=end, time_kind=kind)
        original = json.dumps(payload, sort_keys=True)
        path = self._write(payload)
        before = path.read_bytes()
        direct = validate_candidate(payload)
        result = validate_file(path)
        expected = [("TEMPORAL_ORDER_INVALID", "/end")] if invalid else []
        self.assertEqual([(f.code, f.field) for f in result.findings], expected)
        self.assertEqual(direct, result)
        self.assertEqual(path.read_bytes(), before)
        self.assertEqual(json.dumps(payload, sort_keys=True), original)

    def test_every_time_kind_preserves_all_fractional_digits(self) -> None:
        for kind in TIME_KINDS:
            for digits in (6, 7, 9, 40):
                prefix = "2026-08-03T12:00:00." + "0" * (digits - 1)
                low, high = prefix + "1Z", prefix + "2Z"
                for start, end, invalid in (
                    (low, high, False), (high, high, False), (high, low, True)
                ):
                    with self.subTest(kind=kind, digits=digits, start=start, end=end):
                        self._assert_interval(start, end, kind, invalid=invalid)

    def test_lowercase_z_does_not_skip_interval_ordering(self) -> None:
        for kind in TIME_KINDS:
            for start_zone, end_zone in (("z", "z"), ("z", "Z"), ("Z", "z")):
                for left, right in ((1, 2), (1, 1), (2, 1)):
                    start = f"2026-08-03t12:00:00.00000{left}{start_zone}"
                    end = f"2026-08-03T12:00:00.00000{right}{end_zone}"
                    with self.subTest(kind=kind, start=start, end=end):
                        self._assert_interval(start, end, kind, invalid=left > right)

    def test_offsets_trailing_zeros_and_future_intervals_remain_valid(self) -> None:
        pairs = (
            ("2026-08-03T12:00:00.0000001Z", "2026-08-03T07:00:00.00000010-05:00"),
            ("2026-08-03T12:00:00.0000001Z", "2026-08-04T00:00:00.0000002+12:00"),
            ("2030-08-03t12:00:00.123456789z", "2030-08-03T11:00:00.1234567890-01:00"),
        )
        for kind in TIME_KINDS:
            for start, end in pairs:
                with self.subTest(kind=kind, start=start, end=end):
                    self._assert_interval(start, end, kind)

    def test_utc_year_boundaries_and_calendar_rollover_remain_finite(self) -> None:
        for clock, zone in (
            ("0001-01-01T00:00:00", "+23:59"),
            ("9999-12-31T23:59:59", "-23:59"),
        ):
            low, high = clock + ".0000001" + zone, clock + ".0000002" + zone
            for start, end, invalid in (
                (low, high, False), (high, high, False), (high, low, True)
            ):
                with self.subTest(start=start, end=end):
                    self._assert_interval(start, end, invalid=invalid)
        for start, end in (
            ("2024-02-29T23:59:59.9999999Z", "2024-03-01T00:00:00Z"),
            ("2026-08-03T23:59:59.9999999Z", "2026-08-04T00:00:00Z"),
        ):
            with self.subTest(start=start, end=end):
                self._assert_interval(start, end)

    def test_ordering_is_independent_of_decimal_context(self) -> None:
        low = "2026-08-03T12:00:00.1234567890123456789012345678901234567891Z"
        high = "2026-08-03T12:00:00.1234567890123456789012345678901234567892Z"
        with localcontext() as context:
            context.prec = 2
            context.traps[Inexact] = context.traps[Rounded] = True
            for kind in TIME_KINDS:
                with self.subTest(kind=kind):
                    self._assert_interval(high, low, kind, invalid=True)

    def test_malformed_endpoints_fail_without_optional_format_packages(self) -> None:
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
                        payload = self._fixture(VALID_UTC)
                        payload[field] = value
                        result = validate_file(self._write(payload))
                        self.assertIn(
                            ("SCHEMA_INVALID", "/" + field),
                            [(f.code, f.field) for f in result.findings],
                        )

    def test_naive_and_nonstring_endpoints_keep_existing_diagnostics(self) -> None:
        with mock.patch.dict(FormatChecker.checkers, {}, clear=True):
            for field in ("start", "end"):
                for value in ("2026-08-03T12:00:00", "2026-08-03T12:00:00.0000001"):
                    with self.subTest(field=field, value=value):
                        payload = self._fixture(VALID_UTC)
                        payload[field] = value
                        result = validate_file(self._write(payload))
                        self.assertEqual(
                            {f.code for f in result.findings},
                            {"SCHEMA_INVALID", "TEMPORAL_TIMEZONE_REQUIRED"},
                        )
                for value in (None, 3):
                    with self.subTest(field=field, value=value):
                        payload = self._fixture(VALID_UTC)
                        payload[field] = value
                        self.assertEqual(self._finding_codes(self._write(payload)), {"SCHEMA_INVALID"})

    def test_cli_returns_finite_structured_results_for_exact_boundaries(self) -> None:
        cases = (
            ("0001-01-01T00:00:00.0000001+23:59", "0001-01-01T00:00:00.0000001+23:59", []),
            ("9999-12-31T23:59:59.9999999-23:59", "9999-12-31T23:59:59.9999999-23:59", []),
            ("2026-08-03T12:00:00.0000002Z", "2026-08-03T12:00:00.0000001Z", ["TEMPORAL_ORDER_INVALID"]),
            ("2026-08-03T12:00:00.000002z", "2026-08-03T12:00:00.000001Z", ["TEMPORAL_ORDER_INVALID"]),
            ("2026-08-03t12:00:00.0000001z", "2026-08-03T07:00:00.00000010-05:00", []),
            ("synthetic-invalidZ", "2026-08-03T13:00:00Z", ["SCHEMA_INVALID"]),
        )
        for start, end, expected in cases:
            with self.subTest(start=start, end=end):
                payload = self._fixture(VALID_UTC)
                payload.update(start=start, end=end)
                path = self._write(payload)
                before = path.read_bytes()
                completed = subprocess.run(
                    [sys.executable, str(ROOT / "tools/validators/validate_temporal_window.py"), str(path)],
                    cwd=ROOT, capture_output=True, text=True, check=False, timeout=10,
                )
                self.assertEqual(completed.returncode, 1 if expected else 0, completed.stderr)
                report = json.loads(completed.stdout)
                self.assertEqual(report["outcome"], "FAIL" if expected else "PASS")
                self.assertEqual([f["code"] for f in report["findings"]], expected)
                self.assertNotIn(start, completed.stdout)
                self.assertNotIn("Traceback", completed.stderr)
                self.assertEqual(path.read_bytes(), before)

    def test_duplicate_json_member_is_rejected(self) -> None:
        self.candidate_path.write_text(
            '{"start":"2026-08-03T12:00:00Z",'
            '"start":"2026-08-03T13:00:00Z",'
            '"end":"2026-08-03T14:00:00Z",'
            '"time_kind":"observed"}\n',
            encoding="utf-8",
        )
        self.assertIn("DUPLICATE_KEY", self._finding_codes(self.candidate_path))

    def test_root_type_and_nonfinite_numbers_fail_closed(self) -> None:
        self._write([])
        self.assertIn("ROOT_TYPE", self._finding_codes(self.candidate_path))

        self.candidate_path.write_text(
            '{"start":"2026-08-03T12:00:00Z",'
            '"end":"2026-08-03T13:00:00Z",'
            '"time_kind":"observed","unexpected":NaN}\n',
            encoding="utf-8",
        )
        self.assertIn(
            "NONFINITE_NUMBER",
            self._finding_codes(self.candidate_path),
        )

    def test_oversized_and_symlink_inputs_fail_closed(self) -> None:
        oversized = self.root / "oversized.json"
        oversized.write_bytes(b" " * (MAX_FILE_BYTES + 1))
        self.assertIn("FILE_TOO_LARGE", self._finding_codes(oversized))

        target = self._write(self._fixture(VALID_UTC))
        linked = self.root / "linked.json"
        linked.symlink_to(target)
        self.assertIn("UNSAFE_FILE", self._finding_codes(linked))

    @unittest.skipUnless(hasattr(os, "mkfifo"), "FIFO inputs require POSIX")
    def test_fifo_input_fails_without_blocking(self) -> None:
        fifo = self.root / "candidate.fifo"
        os.mkfifo(fifo)
        completed = subprocess.run(
            [
                sys.executable,
                str(ROOT / "tools/validators/validate_temporal_window.py"),
                str(fifo),
            ],
            cwd=ROOT,
            check=False,
            capture_output=True,
            text=True,
            timeout=5,
        )
        self.assertEqual(completed.returncode, 1)
        self.assertIn("UNSAFE_FILE", completed.stdout)

    def test_validation_performs_no_network_io(self) -> None:
        def unexpected_network(*_args, **_kwargs):
            raise AssertionError("TemporalWindow validation attempted network access")

        with (
            mock.patch.object(socket.socket, "connect", unexpected_network),
            mock.patch.object(socket, "create_connection", unexpected_network),
            mock.patch.object(urllib.request, "urlopen", unexpected_network),
        ):
            self.assertTrue(validate_file(VALID_UTC).ok)
            self.assertEqual(run_fixture_profile(), 0)

    def test_cli_output_is_deterministic_and_does_not_echo_values(self) -> None:
        payload = self._fixture(VALID_UTC)
        payload["end"] = "1999-12-31T23:59:59Z"
        path = self._write(payload)

        outputs: list[str] = []
        for _ in range(2):
            stream = io.StringIO()
            with contextlib.redirect_stdout(stream):
                return_code = main([str(path)])
            self.assertEqual(return_code, 1)
            outputs.append(stream.getvalue())

        self.assertEqual(outputs[0], outputs[1])
        self.assertIn("TEMPORAL_ORDER_INVALID", outputs[0])
        self.assertNotIn("1999-12-31", outputs[0])

    def test_fixture_profile_is_non_vacuous_and_polarity_safe(self) -> None:
        stream = io.StringIO()
        with contextlib.redirect_stdout(stream):
            return_code = run_fixture_profile()
        self.assertEqual(return_code, 0)
        output = stream.getvalue()
        self.assertEqual(output.count('"outcome":"PASS"'), 2)
        self.assertEqual(output.count('"outcome":"EXPECTED_REJECTION"'), 5)

    def test_fixture_expected_error_mismatch_fails_profile(self) -> None:
        expected_path = (
            FIXTURE_ROOT
            / "semantic_invalid/invalid_1_reversed_interval.expected_error.txt"
        )
        original = expected_path.read_text(encoding="utf-8")
        try:
            expected_path.write_text("nonexistent_code\n", encoding="utf-8")
            with contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(run_fixture_profile(), 1)
        finally:
            expected_path.write_text(original, encoding="utf-8")


if __name__ == "__main__":
    unittest.main()
