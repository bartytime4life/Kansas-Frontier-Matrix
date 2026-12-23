"""Deterministic no-network tests for TemporalAuthorityEnvelope validation."""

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

from tools.validators.validate_temporal_authority_envelope import (
    FIXTURE_ROOT,
    MAX_FILE_BYTES,
    MAX_SCHEMA_FINDINGS,
    main,
    validate_envelope,
)

ROOT = Path(__file__).resolve().parents[2]
VALID = sorted((FIXTURE_ROOT / "valid").glob("*.json"))
INVALID = sorted((FIXTURE_ROOT / "invalid").glob("*.json"))
SEMANTIC_INVALID = sorted((FIXTURE_ROOT / "semantic_invalid").glob("*.json"))
OBSERVED = FIXTURE_ROOT / "valid" / "valid_1_observed_condition.json"
REGULATORY = FIXTURE_ROOT / "valid" / "valid_2_future_effective_regulatory.json"
ORDERING_RULES = (
    ("valid_from", "valid_to", "TEMPORAL_ORDER_INVALID", "valid_to"),
    ("issued_at", "retrieved_at", "SOURCE_TIME_AFTER_RETRIEVAL", "issued_at"),
    ("observed_at", "retrieved_at", "SOURCE_TIME_AFTER_RETRIEVAL", "observed_at"),
    ("corrected_at", "retrieved_at", "SOURCE_TIME_AFTER_RETRIEVAL", "corrected_at"),
    ("superseded_at", "retrieved_at", "SOURCE_TIME_AFTER_RETRIEVAL", "superseded_at"),
    ("issued_at", "corrected_at", "CORRECTION_BEFORE_ISSUANCE", "corrected_at"),
    ("issued_at", "superseded_at", "SUPERSESSION_BEFORE_ISSUANCE", "superseded_at"),
)


def _unexpected_network(*_args, **_kwargs):
    raise AssertionError("TemporalAuthorityEnvelope validation attempted network access")


class TemporalAuthorityEnvelopeTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary_directory.name)
        self.path = self.root / "envelope.json"

    def tearDown(self) -> None:
        self.temporary_directory.cleanup()

    def _fixture(self, path: Path = OBSERVED) -> dict[str, object]:
        return json.loads(path.read_text(encoding="utf-8"))

    def _write(self, payload: dict[str, object]) -> Path:
        self.path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        return self.path

    def assertCode(self, path: Path, code: str) -> None:
        result = validate_envelope(path)
        self.assertIn(code, {finding.code for finding in result.findings})

    def test_all_valid_fixtures_pass(self) -> None:
        self.assertEqual(len(VALID), 4)
        for path in VALID:
            with self.subTest(path=path.name):
                result = validate_envelope(path)
                self.assertTrue(result.ok, result.findings)

    def test_schema_and_semantic_negative_fixtures_match_sidecars(self) -> None:
        self.assertEqual(len(INVALID), 7)
        self.assertEqual(len(SEMANTIC_INVALID), 7)
        for path in (*INVALID, *SEMANTIC_INVALID):
            with self.subTest(path=path.name):
                expected = {
                    line.strip()
                    for line in path.with_suffix(".expected_findings.txt")
                    .read_text(encoding="utf-8")
                    .splitlines()
                    if line.strip()
                }
                result = validate_envelope(path)
                actual = {finding.code for finding in result.findings}
                self.assertFalse(result.ok)
                self.assertEqual(actual, expected)

    def test_future_effective_regulatory_record_is_not_rejected(self) -> None:
        result = validate_envelope(REGULATORY)
        self.assertTrue(result.ok, result.findings)

    def test_source_role_reference_must_bind_to_declared_descriptor(self) -> None:
        payload = self._fixture()
        payload["source"]["source_role_ref"] = "src:synthetic:other-feed#/source_role"
        self.assertCode(self._write(payload), "SOURCE_ROLE_REF_UNBOUND")

    def test_timezone_naive_time_is_rejected_even_if_format_checker_drifts(self) -> None:
        payload = self._fixture()
        payload["time"]["retrieved_at"] = "2026-08-03T12:05:00"
        self.assertCode(self._write(payload), "TEMPORAL_TIMEZONE_REQUIRED")

    def test_temporal_and_lineage_semantics_fail_closed(self) -> None:
        cases = (
            (
                lambda value: value["time"].update(
                    valid_from="2026-08-04T00:00:00Z",
                    valid_to="2026-08-03T00:00:00Z",
                ),
                "TEMPORAL_ORDER_INVALID",
            ),
            (
                lambda value: value["time"].update(
                    observed_at="2026-08-03T12:10:00Z"
                ),
                "SOURCE_TIME_AFTER_RETRIEVAL",
            ),
            (
                lambda value: value["identity"].update(
                    revision_id=value["identity"]["object_id"]
                ),
                "REVISION_ID_COLLAPSE",
            ),
            (
                lambda value: value["lineage"].update(
                    supersedes=[value["identity"]["revision_id"]]
                ),
                "SELF_LINEAGE_REFERENCE",
            ),
        )
        for mutate, code in cases:
            with self.subTest(code=code):
                payload = self._fixture()
                mutate(payload)
                self.assertCode(self._write(payload), code)

    def _with_clocks(self, **clocks: str) -> dict[str, object]:
        payload = self._fixture()
        payload["time"]["retrieved_at"] = "2026-08-03T12:06:00Z"
        if "valid_from" in clocks or "valid_to" in clocks:
            payload["time"].update(
                valid_from="2026-08-03T12:05:00Z",
                valid_to="2026-08-03T12:05:00Z",
            )
        payload["time"].update(clocks)
        if "corrected_at" in clocks:
            payload["lineage"]["correction_refs"] = ["correction:synthetic:precision"]
        if "superseded_at" in clocks:
            payload["lineage"]["superseded_by"] = ["revision:synthetic:next"]
        return payload

    def test_all_seven_ordering_rules_preserve_fractional_precision(self) -> None:
        for digits in (6, 7, 9, 40):
            prefix = "2026-08-03T12:05:00." + "0" * (digits - 1)
            low, high = prefix + "1Z", prefix + "2Z"
            for left, right, code, field in ORDERING_RULES:
                for earlier, later, invalid in (
                    (low, high, False), (high, high, False), (high, low, True)
                ):
                    with self.subTest(digits=digits, rule=code, field=field, invalid=invalid,
                                      earlier=earlier, later=later):
                        path = self._write(self._with_clocks(**{left: earlier, right: later}))
                        before = path.read_bytes()
                        result = validate_envelope(path)
                        expected = [(code, "/time/" + field)] if invalid else []
                        self.assertEqual([(f.code, f.field) for f in result.findings], expected)
                        self.assertEqual(path.read_bytes(), before)

    def test_offsets_equality_and_trailing_zeros_compare_as_instants(self) -> None:
        pairs = (
            ("2026-08-03T12:05:00.0000001Z", "2026-08-03T07:05:00.00000010-05:00"),
            ("2026-08-03t12:05:00.123456789Z", "2026-08-03T12:05:00.1234567890+00:00"),
            ("2026-08-03T12:05:00.0000001Z", "2026-08-04T00:05:00.0000002+12:00"),
            ("2026-08-03T12:05:00.0000001Z", "2026-08-03T11:05:00.0000002-01:00"),
        )
        for earlier, later in pairs:
            for left, right, _, _ in ORDERING_RULES:
                with self.subTest(left=left, right=right, earlier=earlier, later=later):
                    result = validate_envelope(self._write(self._with_clocks(**{left: earlier, right: later})))
                    self.assertTrue(result.ok, result.findings)

    def test_precision_does_not_depend_on_decimal_context(self) -> None:
        low = "2026-08-03T12:05:00.1234567890123456789012345678901234567891Z"
        high = "2026-08-03T12:05:00.1234567890123456789012345678901234567892Z"
        with localcontext() as context:
            context.prec = 2
            context.traps[Inexact] = context.traps[Rounded] = True
            for left, right, code, field in ORDERING_RULES:
                with self.subTest(left=left, right=right):
                    result = validate_envelope(self._write(self._with_clocks(**{left: high, right: low})))
                    self.assertEqual([(f.code, f.field) for f in result.findings], [(code, "/time/" + field)])

    def test_calendar_and_utc_year_boundaries_remain_finite(self) -> None:
        pairs = (
            ("0001-01-01T00:00:00.0000001+23:59", "0001-01-01T00:00:00.0000002+23:59"),
            ("9999-12-31T23:59:59.9999998-23:59", "9999-12-31T23:59:59.9999999-23:59"),
            ("2024-02-29T23:59:59.9999999Z", "2024-03-01T00:00:00Z"),
            ("2026-08-02T23:59:59.9999999Z", "2026-08-03T00:00:00Z"),
        )
        for earlier, later in pairs:
            with self.subTest(earlier=earlier, later=later):
                result = validate_envelope(self._write(self._with_clocks(observed_at=earlier, retrieved_at=later)))
                self.assertTrue(result.ok, result.findings)

    def test_malformed_clocks_fail_without_optional_format_checkers(self) -> None:
        malformed = (
            "2026-08-03 12:05:00Z", "20260803T120500Z",
            "2026-08-03T12:05:00,1Z", "2026-08-03T12:05:00+0000",
            "2026-08-03T12:05:00+00:00:00", "2026-02-30T12:05:00Z",
            "2026-08-03T12:05:00+00:60", "2026-08-03T12:05:60Z",
            "2026-08-03T12:05:00z", "synthetic-invalidZ",
            "2026-08-03T24:00:00Z", "2026-08-03T24:00:00.0000000+00:00",
        )
        with mock.patch.dict(FormatChecker.checkers, {}, clear=True):
            for field in self._fixture()["time"]:
                for value in malformed:
                    with self.subTest(field=field, value=value):
                        path = self._write(self._with_clocks(**{field: value}))
                        before = path.read_bytes()
                        result = validate_envelope(path)
                        self.assertIn(("SCHEMA", "/time/" + field), [(f.code, f.field) for f in result.findings])
                        self.assertEqual(path.read_bytes(), before)

    def test_local_format_check_preserves_nulls_future_times_and_naive_diagnostic(self) -> None:
        with mock.patch.dict(FormatChecker.checkers, {}, clear=True):
            for path in VALID:
                with self.subTest(path=path.name):
                    result = validate_envelope(path)
                    self.assertTrue(result.ok, result.findings)
            for value in ("2026-08-03T12:05:00", "2026-08-03T12:05:00.0000001"):
                with self.subTest(value=value):
                    result = validate_envelope(self._write(self._with_clocks(retrieved_at=value)))
                    self.assertEqual({f.code for f in result.findings}, {"SCHEMA", "TEMPORAL_TIMEZONE_REQUIRED"})

    def test_cli_rejects_precise_inversion_with_existing_finite_diagnostic(self) -> None:
        path = self._write(self._with_clocks(
            corrected_at="2026-08-03T12:05:00.0000002Z",
            retrieved_at="2026-08-03T12:05:00.0000001Z",
        ))
        before = path.read_bytes()
        completed = subprocess.run(
            [sys.executable, str(ROOT / "tools/validators/validate_temporal_authority_envelope.py"), str(path)],
            cwd=ROOT, capture_output=True, text=True, check=False, timeout=10,
        )
        self.assertEqual(completed.returncode, 1, completed.stderr)
        report = json.loads(completed.stdout)
        self.assertEqual(report["outcome"], "FAIL")
        self.assertEqual(report["findings"], [{"code": "SOURCE_TIME_AFTER_RETRIEVAL", "field": "/time/corrected_at"}])
        self.assertNotIn("0000002", completed.stdout)
        self.assertEqual(path.read_bytes(), before)

    def test_duplicate_keys_nonfinite_numbers_and_nesting_are_rejected(self) -> None:
        text = OBSERVED.read_text(encoding="utf-8")
        duplicate = text.replace(
            '  "schema_version": "1.0.0",',
            '  "schema_version": "1.0.0",\n  "schema_version": "1.0.0",',
            1,
        )
        self.path.write_text(duplicate, encoding="utf-8")
        self.assertCode(self.path, "DUPLICATE_KEY")

        self.path.write_text('{"value": NaN}\n', encoding="utf-8")
        self.assertCode(self.path, "NONFINITE_NUMBER")

        nested = "[" * 100 + "0" + "]" * 100
        self.path.write_text('{"nested":' + nested + "}\n", encoding="utf-8")
        self.assertCode(self.path, "JSON_COMPLEXITY_LIMIT")

    def test_schema_diagnostics_are_bounded(self) -> None:
        payload = self._fixture()
        payload["lineage"]["supersedes"] = [0 for _ in range(MAX_SCHEMA_FINDINGS + 50)]
        result = validate_envelope(self._write(payload))
        self.assertIn(
            "SCHEMA_FINDINGS_TRUNCATED",
            {finding.code for finding in result.findings},
        )
        self.assertLessEqual(len(result.findings), MAX_SCHEMA_FINDINGS + 1)

    def test_oversized_and_symbolic_link_inputs_fail_closed(self) -> None:
        oversized = self.root / "oversized.json"
        oversized.write_bytes(b" " * (MAX_FILE_BYTES + 1))
        self.assertCode(oversized, "FILE_TOO_LARGE")

        target = self._write(self._fixture())
        linked = self.root / "linked.json"
        linked.symlink_to(target)
        self.assertCode(linked, "UNSAFE_FILE")

    @unittest.skipUnless(hasattr(os, "mkfifo"), "FIFO inputs require POSIX")
    def test_fifo_input_fails_without_blocking(self) -> None:
        fifo = self.root / "envelope.fifo"
        os.mkfifo(fifo)
        completed = subprocess.run(
            [
                sys.executable,
                str(ROOT / "tools/validators/validate_temporal_authority_envelope.py"),
                str(fifo),
            ],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
            timeout=10,
        )
        self.assertEqual(completed.returncode, 1)
        self.assertIn("UNSAFE_FILE", completed.stdout)

    def test_validation_performs_no_network_io(self) -> None:
        with (
            mock.patch.object(socket.socket, "connect", _unexpected_network),
            mock.patch.object(socket, "create_connection", _unexpected_network),
            mock.patch.object(urllib.request, "urlopen", _unexpected_network),
        ):
            result = validate_envelope(OBSERVED)
        self.assertTrue(result.ok, result.findings)

    def test_cli_output_is_deterministic_and_does_not_echo_values(self) -> None:
        payload = self._fixture()
        secret_marker = "synthetic-sensitive-marker"
        payload["source"]["authority_scope"] = secret_marker
        payload["governance"]["public_use_allowed"] = True
        path = self._write(payload)
        outputs = []
        for _ in range(2):
            stream = io.StringIO()
            with contextlib.redirect_stdout(stream):
                code = main([str(path)])
            self.assertEqual(code, 1)
            outputs.append(stream.getvalue())
        self.assertEqual(outputs[0], outputs[1])
        self.assertNotIn(secret_marker, outputs[0])

    def test_fixture_cli_passes(self) -> None:
        stream = io.StringIO()
        with contextlib.redirect_stdout(stream):
            code = main(["--fixtures"])
        self.assertEqual(code, 0, stream.getvalue())
        self.assertNotIn("FIXTURE_POLARITY_ERROR", stream.getvalue())


if __name__ == "__main__":
    unittest.main()
