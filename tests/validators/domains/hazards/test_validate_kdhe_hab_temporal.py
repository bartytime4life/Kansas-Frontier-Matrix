from __future__ import annotations

import contextlib
import copy
import io
import json
import socket
import subprocess
import sys
import tempfile
import unittest
import urllib.request
from datetime import datetime, timedelta, timezone
from decimal import localcontext
from pathlib import Path
from unittest import mock

from tools.validators.domains.hazards import validate_kdhe_hab_temporal as MODULE
from tools.validators.domains.hazards.validate_kdhe_hab_temporal import (
    FIXTURES,
    ROOT,
    main as validate_main,
    run_fixture_suite,
    validate_document,
    validate_file,
)


def _unexpected_network(*_args, **_kwargs):
    raise AssertionError("KDHE HAB temporal validation attempted network access")


class KdheHabTemporalValidatorTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.watch = json.loads(
            (FIXTURES / "valid" / "valid_watch.json").read_text(encoding="utf-8")
        )

    def setUp(self) -> None:
        self.temporary_directory = tempfile.TemporaryDirectory(dir=ROOT)
        self.path = Path(self.temporary_directory.name) / "candidate.json"

    def tearDown(self) -> None:
        self.temporary_directory.cleanup()

    def _candidate(self) -> dict[str, object]:
        return copy.deepcopy(self.watch)

    def test_committed_fixture_polarity_passes(self) -> None:
        ok, payload = run_fixture_suite()
        self.assertTrue(ok, payload)
        self.assertEqual(payload["outcome"], "PASS")
        self.assertGreater(payload["valid_fixtures"], 0)
        self.assertGreater(payload["invalid_fixtures"], 0)
        self.assertEqual(payload["authority"], "NONE")

    def test_observation_times_are_monotonic(self) -> None:
        cases = {
            "first_after_last": (
                "first_observed_at",
                "2026-07-24T17:00:00Z",
                "/first_observed_at",
            ),
            "last_after_retrieval": (
                "last_observed_at",
                "2026-07-24T17:00:00Z",
                "/last_observed_at",
            ),
        }
        for _, (field, value, expected_path) in cases.items():
            with self.subTest(field=field):
                candidate = self._candidate()
                candidate[field] = value
                result = validate_document(candidate)
                self.assertEqual(result.outcome, "DENY")
                self.assertEqual(
                    {(finding.code, finding.path) for finding in result.findings},
                    {("KDHE_HAB_OBSERVATION_TIME_ORDER_INVALID", expected_path)},
                )

    def test_source_update_cannot_follow_retrieval(self) -> None:
        candidate = self._candidate()
        candidate["source_updated_at"] = "2026-07-24T17:00:00Z"
        result = validate_document(candidate)
        self.assertEqual(result.outcome, "DENY")
        self.assertIn(
            "KDHE_HAB_SOURCE_TIME_AFTER_RETRIEVAL",
            {finding.code for finding in result.findings},
        )

    def test_unknown_timestamp_offsets_are_denied(self) -> None:
        unknown_values = {
            "source_updated_at": "2026-07-25T17:00:00-00:00",
            "retrieved_at": "2026-07-23T12:00:00-00:00",
            "first_observed_at": "2026-07-25T17:00:00-00:00",
            "last_observed_at": "2026-07-25T17:00:00-00:00",
        }
        for field, value in unknown_values.items():
            with self.subTest(field=field):
                candidate = self._candidate()
                candidate[field] = value
                result = validate_document(candidate)
                self.assertEqual(result.outcome, "DENY")
                self.assertEqual(
                    {(finding.code, finding.path) for finding in result.findings},
                    {("KDHE_HAB_TIMESTAMP_UNKNOWN_OFFSET", f"/{field}")},
                )

    def test_current_snapshot_exceeding_budget_is_denied(self) -> None:
        candidate = self._candidate()
        candidate["retrieved_at"] = "2026-07-25T16:00:01Z"
        candidate["last_observed_at"] = "2026-07-25T16:00:01Z"
        result = validate_document(candidate)
        self.assertEqual(result.outcome, "DENY")
        self.assertIn(
            "KDHE_HAB_FRESHNESS_BUDGET_EXCEEDED",
            {finding.code for finding in result.findings},
        )

    def test_explicit_evaluation_time_enforces_expiration_boundary(self) -> None:
        candidate = self._candidate()
        exact_boundary = datetime.fromisoformat("2026-07-25T15:00:00+00:00")
        expired = datetime.fromisoformat("2026-07-25T15:00:01+00:00")

        self.assertEqual(
            validate_document(candidate, as_of=exact_boundary).outcome,
            "PASS",
        )
        result = validate_document(candidate, as_of=expired)
        self.assertEqual(result.outcome, "DENY")
        self.assertIn(
            "KDHE_HAB_EXPIRED_AT_EVALUATION_TIME",
            {finding.code for finding in result.findings},
        )

    def test_evaluation_time_cannot_precede_retrieval(self) -> None:
        candidate = self._candidate()
        result = validate_document(
            candidate,
            as_of=datetime.fromisoformat("2026-07-24T15:59:59+00:00"),
        )
        self.assertEqual(result.outcome, "DENY")
        self.assertIn(
            "KDHE_HAB_EVALUATION_TIME_BEFORE_RETRIEVAL",
            {finding.code for finding in result.findings},
        )

    def test_pre_retrieval_evaluation_does_not_claim_expiration(self) -> None:
        candidate = self._candidate()
        candidate["last_observed_at"] = "2026-07-26T15:00:00Z"
        candidate["retrieved_at"] = "2026-07-26T15:00:00Z"
        result = validate_document(
            candidate,
            as_of=datetime.fromisoformat("2026-07-25T15:00:01+00:00"),
        )
        codes = {finding.code for finding in result.findings}
        self.assertEqual(result.outcome, "DENY")
        self.assertIn("KDHE_HAB_EVALUATION_TIME_BEFORE_RETRIEVAL", codes)
        self.assertNotIn("KDHE_HAB_EXPIRED_AT_EVALUATION_TIME", codes)

    def test_naive_evaluation_time_returns_finite_error(self) -> None:
        result = validate_document(
            self._candidate(),
            as_of=datetime.fromisoformat("2026-07-25T15:00:00"),
        )
        self.assertEqual(result.outcome, "ERROR")
        self.assertEqual(
            {finding.code for finding in result.findings},
            {"KDHE_HAB_EVALUATION_TIME_INVALID"},
        )

    def test_subsecond_programmatic_evaluation_returns_finite_error(self) -> None:
        result = validate_document(
            self._candidate(),
            as_of=datetime.fromisoformat("2026-07-25T15:00:00.500+00:00"),
        )
        self.assertEqual(result.outcome, "ERROR")
        self.assertEqual(
            {finding.code for finding in result.findings},
            {"KDHE_HAB_EVALUATION_TIME_INVALID"},
        )

    def test_cli_as_of_is_deterministic_and_rejects_invalid_combinations(self) -> None:
        self.path.write_text(json.dumps(self._candidate()) + "\n", encoding="utf-8")
        stream = io.StringIO()
        with contextlib.redirect_stdout(stream):
            self.assertEqual(
                validate_main(["--as-of", "2026-07-25T16:00:01+01:00", str(self.path)]),
                1,
            )
        payload = json.loads(stream.getvalue())
        self.assertEqual(payload["target"], self.path.relative_to(ROOT).as_posix())
        self.assertEqual(
            payload["evaluation"],
            {
                "basis": "explicit_as_of",
                "evaluated_at": "2026-07-25T15:00:01Z",
            },
        )
        self.assertIn(
            "KDHE_HAB_EXPIRED_AT_EVALUATION_TIME",
            {finding["code"] for finding in payload["findings"]},
        )

        with contextlib.redirect_stderr(io.StringIO()):
            invalid_times = (
                "not-a-time",
                "2026-07-25T15:00:01.500Z",
                "2026-W30-6T15:00:01Z",
                "2026-07-25T15:00:01+0100",
                "2026-07-25 15:00:01Z",
                "2026-07-25T15:00:01-00:00",
                "2026-07-25T15:00:01+00:60",
                "2026-07-25T15:00:01+24:00",
            )
            for value in invalid_times:
                with self.subTest(value=value):
                    with self.assertRaises(SystemExit) as invalid_time:
                        validate_main(["--as-of", value, str(self.path)])
                    self.assertEqual(invalid_time.exception.code, 2)
            with self.assertRaises(SystemExit) as fixture_combination:
                validate_main(["--fixtures", "--as-of", "2026-07-25T15:00:01Z"])
            self.assertEqual(fixture_combination.exception.code, 2)

    def test_active_state_must_be_current(self) -> None:
        candidate = self._candidate()
        candidate["freshness_status"] = "stale"
        result = validate_document(candidate)
        self.assertEqual(result.outcome, "DENY")
        self.assertIn(
            "KDHE_HAB_ACTIVE_STATE_NOT_CURRENT",
            {finding.code for finding in result.findings},
        )

    def test_explicit_stale_source_remains_fail_closed_and_valid(self) -> None:
        stale = json.loads(
            (FIXTURES / "valid" / "valid_stale_source.json").read_text(encoding="utf-8")
        )
        self.assertEqual(validate_document(stale).outcome, "PASS")

    def test_validation_is_no_network_and_diagnostics_do_not_echo_values(self) -> None:
        candidate = self._candidate()
        with (
            mock.patch.object(socket.socket, "connect", _unexpected_network),
            mock.patch.object(socket, "create_connection", _unexpected_network),
            mock.patch.object(urllib.request, "urlopen", _unexpected_network),
        ):
            self.assertEqual(validate_document(candidate).outcome, "PASS")

        marker = "synthetic-sensitive-marker-must-not-echo"
        candidate["evidence_refs"] = [marker]
        candidate["retrieved_at"] = "2026-07-25T16:00:01Z"
        candidate["last_observed_at"] = "2026-07-25T16:00:01Z"
        self.path.write_text(json.dumps(candidate) + "\n", encoding="utf-8")
        stream = io.StringIO()
        with contextlib.redirect_stdout(stream):
            self.assertEqual(validate_main([str(self.path)]), 1)
        payload = json.loads(stream.getvalue())
        self.assertNotIn(marker, stream.getvalue())
        self.assertEqual(
            payload["evaluation"],
            {"basis": "retrieval_relative", "evaluated_at": None},
        )
        self.assertIn(
            "KDHE_HAB_FRESHNESS_BUDGET_EXCEEDED",
            {finding["code"] for finding in payload["findings"]},
        )

    def test_bounded_loader_returns_error_for_duplicate_and_malformed_json(self) -> None:
        self.path.write_text('{"source_id":"a","source_id":"b"}\n', encoding="utf-8")
        self.assertEqual(validate_file(self.path).outcome, "ERROR")
        self.path.write_text("{not-json}\n", encoding="utf-8")
        self.assertEqual(validate_file(self.path).outcome, "ERROR")

    def test_file_loader_rejects_paths_outside_repository(self) -> None:
        marker = "synthetic-sensitive-external-path-must-not-echo"
        stream = io.StringIO()
        with tempfile.TemporaryDirectory(prefix=marker) as outside_directory:
            outside_path = Path(outside_directory) / "candidate.json"
            outside_path.write_text(
                json.dumps(self._candidate()) + "\n",
                encoding="utf-8",
            )
            result = validate_file(outside_path)
            with contextlib.redirect_stdout(stream):
                self.assertEqual(validate_main([str(outside_path)]), 2)

        self.assertEqual(result.outcome, "ERROR")
        self.assertEqual(
            {(finding.code, finding.path) for finding in result.findings},
            {("KDHE_HAB_INPUT_OUTSIDE_REPOSITORY", "/")},
        )
        payload = json.loads(stream.getvalue())
        self.assertEqual(payload["target"], "<outside-repository>")
        self.assertNotIn(marker, stream.getvalue())

    def test_ancestor_symlink_loop_returns_finite_error(self) -> None:
        with tempfile.TemporaryDirectory(dir=ROOT) as temporary_directory:
            loop = Path(temporary_directory) / "loop"
            loop.symlink_to(loop)
            result = validate_file(loop / "candidate.json")

        self.assertEqual(result.outcome, "ERROR")
        self.assertEqual(
            {(finding.code, finding.path) for finding in result.findings},
            {("KDHE_HAB_INPUT_SYMLINK_DENIED", "/")},
        )

    def test_repository_local_ancestor_symlink_is_denied(self) -> None:
        with tempfile.TemporaryDirectory(dir=ROOT) as temporary_directory:
            root = Path(temporary_directory)
            target = root / "target"
            target.mkdir()
            (target / "candidate.json").write_text(
                json.dumps(self._candidate()),
                encoding="utf-8",
            )
            alias = root / "alias"
            alias.symlink_to(target, target_is_directory=True)
            result = validate_file(alias / "candidate.json")

        self.assertEqual(result.outcome, "ERROR")
        self.assertEqual(
            {(finding.code, finding.path) for finding in result.findings},
            {("KDHE_HAB_INPUT_SYMLINK_DENIED", "/")},
        )

    def test_schema_invalid_types_return_finite_deny_results(self) -> None:
        invalid_state = self._candidate()
        invalid_state["normalized_state"] = ["WATCH"]
        self.assertEqual(validate_document(invalid_state).outcome, "DENY")

        invalid_budget = self._candidate()
        invalid_budget["freshness_budget_hours"] = 10**1000
        self.assertEqual(validate_document(invalid_budget).outcome, "DENY")

    def _clock_candidate(self, zone="Z"):
        candidate = self._candidate()
        candidate.update(source_updated_at="2026-08-07T00:00:00" + zone,
                         first_observed_at="2026-08-07T00:00:00" + zone,
                         last_observed_at="2026-08-07T00:00:00" + zone,
                         retrieved_at="2026-08-07T00:00:01" + zone, freshness_budget_hours=1)
        return candidate

    def _stamp(self, digits, rank, zone="Z", hours=0):
        clock = (datetime(2026, 8, 7) + timedelta(hours=hours)).isoformat(timespec="seconds")
        return clock + "." + "0" * (digits - 1) + str(rank) + zone

    def _assert_findings(self, candidate, findings, *, as_of=None, outcome=None):
        original = copy.deepcopy(candidate)
        result = validate_document(candidate, as_of=as_of)
        self.assertEqual(outcome or ("DENY" if findings else "PASS"), result.outcome)
        self.assertEqual(sorted(findings), [(f.code, f.path) for f in result.findings])
        self.assertEqual(original, candidate)

    def test_exact_observation_and_source_order_across_rfc3339_spellings(self):
        for group in ("first", "last", "source"):
            for digits in (6, 7, 9, 40):
                for zone in ("Z", "z", "+00:00", "+01:00"):
                    for rank in (1, 2, 3):
                        with self.subTest(group=group, digits=digits, zone=zone, rank=rank), localcontext() as context:
                            context.prec = 6
                            candidate = self._clock_candidate(zone)
                            left, right = self._stamp(digits, 2, zone), self._stamp(digits, rank, zone)
                            findings = []
                            if group == "first":
                                candidate.update(first_observed_at=right, last_observed_at=left)
                                if rank > 2:
                                    findings = [("KDHE_HAB_OBSERVATION_TIME_ORDER_INVALID", "/first_observed_at")]
                            elif group == "last":
                                candidate.update(last_observed_at=left, retrieved_at=right)
                                if rank < 2:
                                    findings = [("KDHE_HAB_OBSERVATION_TIME_ORDER_INVALID", "/last_observed_at")]
                            else:
                                candidate.update(source_updated_at=left, retrieved_at=right)
                                if rank < 2:
                                    findings = [("KDHE_HAB_SOURCE_TIME_AFTER_RETRIEVAL", "/source_updated_at")]
                            self._assert_findings(candidate, findings)

    def test_exact_freshness_budget_includes_the_deadline(self):
        for budget in (1, 24, 48):
            for digits in (6, 7, 9, 40):
                for zone in ("Z", "z", "+00:00", "+01:00"):
                    for rank in (1, 2, 3):
                        with self.subTest(budget=budget, digits=digits, zone=zone, rank=rank), localcontext() as context:
                            context.prec = 6
                            candidate = self._clock_candidate(zone)
                            candidate.update(source_updated_at=self._stamp(digits, 2, zone),
                                retrieved_at=self._stamp(digits, rank, zone, budget), freshness_budget_hours=budget)
                            findings = [("KDHE_HAB_FRESHNESS_BUDGET_EXCEEDED", "/freshness_status")] if rank > 2 else []
                            self._assert_findings(candidate, findings)

    def test_whole_second_evaluation_cannot_precede_fractional_retrieval(self):
        for digits in (6, 7, 9, 40):
            for zone in ("Z", "z", "+00:00", "+01:00"):
                for rank in (0, 1):
                    with self.subTest(digits=digits, zone=zone, rank=rank):
                        candidate = self._clock_candidate(zone)
                        candidate["retrieved_at"] = self._stamp(digits, rank, zone)
                        as_of = datetime.fromisoformat("2026-08-07T00:00:00" + ("+01:00" if zone == "+01:00" else "+00:00"))
                        findings = [("KDHE_HAB_EVALUATION_TIME_BEFORE_RETRIEVAL", "/retrieved_at")] if rank else []
                        self._assert_findings(candidate, findings, as_of=as_of)

    def test_invalid_clock_shapes_are_denied_without_optional_checkers(self):
        invalid = ("not-a-time", "2026-08-07T00:00:00", "2026-08-07 00:00:00Z",
                   "2026-08-07T24:00:00Z", "9999-12-31T24:00:00Z", "2026-08-07T23:59:60Z",
                   "2026-02-29T00:00:00Z", "0000-01-01T00:00:00Z", "2026-08-07T00:00:00+24:00",
                   "2026-08-07T00:00:00+00:60", "2026-08-07T00:00:00,0Z", "2026-W32-5T00:00:00Z",
                   "2026-08-07T00:00Z", "2026-08-07T00:00:00Z\n")
        for optional in (True, False):
            checkers = MODULE.FormatChecker.checkers.copy() if optional else {}
            with mock.patch.dict(MODULE.FormatChecker.checkers, checkers, clear=True):
                for field in MODULE.TEMPORAL_FIELDS:
                    for value in invalid:
                        with self.subTest(optional=optional, field=field, value=value):
                            candidate = self._clock_candidate()
                            candidate[field] = value
                            self._assert_findings(candidate, [("KDHE_HAB_SCHEMA_INVALID", "/" + field)])

    def test_utc_conversion_overflow_is_finite_for_api_and_cli(self):
        self.path.write_text(json.dumps(self._candidate()))
        original = self.path.read_bytes()
        for value in ("0001-01-01T00:00:00+23:59", "9999-12-31T23:59:59-23:59"):
            with self.subTest(value=value):
                self._assert_findings(self._candidate(), [("KDHE_HAB_EVALUATION_TIME_INVALID", "/")],
                                      as_of=datetime.fromisoformat(value), outcome="ERROR")
                result = subprocess.run([sys.executable, str(Path(MODULE.__file__)), "--as-of", value, str(self.path)],
                                        capture_output=True, text=True, timeout=15)
                self.assertEqual(2, result.returncode)
                self.assertEqual("", result.stdout)
                self.assertIn("representable in UTC", result.stderr)
                self.assertNotIn("Traceback", result.stderr)
                self.assertNotIn(value, result.stderr)
                self.assertEqual(original, self.path.read_bytes())

    def test_programmatic_offsets_keep_whole_second_utc_semantics(self):
        for offset in (timedelta(seconds=1), timedelta(microseconds=500000)):
            with self.subTest(offset=offset):
                as_of = datetime(2026, 7, 24, 16, tzinfo=timezone(offset)) + offset
                self._assert_findings(self._candidate(), [], as_of=as_of)

    def test_snapshot_calendar_edges_and_raw_spelling_remain_valid(self):
        for value in ("0001-01-01T00:00:00.0000001+23:59", "9999-12-31T23:59:59.0000001-23:59",
                      "2026-08-07t00:00:00.1000000000000000000000000000000000000000z"):
            with self.subTest(value=value):
                candidate = self._clock_candidate()
                for field in MODULE.TEMPORAL_FIELDS:
                    candidate[field] = value
                self._assert_findings(candidate, [])
        candidate = self._clock_candidate()
        candidate.update(source_updated_at="2026-08-07T00:00:00.1Z", first_observed_at="2026-08-07T00:00:00.1Z",
                         last_observed_at="2026-08-07T01:00:00.1000000000000000000000+01:00",
                         retrieved_at="2026-08-07T00:00:00.1Z")
        self._assert_findings(candidate, [])

    def test_unknown_offset_does_not_hide_independent_exact_order_findings(self):
        candidate = self._clock_candidate()
        candidate.update(source_updated_at=self._stamp(40, 3, "-00:00"),
                         last_observed_at=self._stamp(40, 2), retrieved_at=self._stamp(40, 1))
        self._assert_findings(candidate, [("KDHE_HAB_TIMESTAMP_UNKNOWN_OFFSET", "/source_updated_at"),
                                          ("KDHE_HAB_OBSERVATION_TIME_ORDER_INVALID", "/last_observed_at")])


if __name__ == "__main__":
    unittest.main()
