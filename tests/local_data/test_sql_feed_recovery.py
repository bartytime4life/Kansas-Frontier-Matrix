"""Private daily feed recovery, using journal fixtures and disposable checkpoints."""

from contextlib import redirect_stdout
from datetime import datetime, timedelta, timezone
import io
import json
from pathlib import Path
import re
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

from tools.local_data import sql_feed_recovery as recovery, sql_feeds as core


NOW = datetime(2026, 11, 27, 18, tzinfo=timezone.utc)
EXPECTED_DEFAULTS = {
    "air-quality", "asos-5min", "captures", "census-acs", "census-decennial",
    "climdiv", "drought", "earthquakes", "fema", "ghcnd", "iem-wind",
    "kgs-oil-gas", "nass", "nwm", "nws-warnings", "prism", "usgs-daily",
    "usgs-groundwater", "water-quality",
}
OMITTED_DAILY_FEEDS = {
    "usgs-groundwater", "asos-5min", "nws-warnings", "fema", "kgs-oil-gas",
    "census-acs", "census-decennial",
}
EXPECTED_WEEKLY = {"storm-events", "tornadoes", "cdc-places", "eia-seds", "usgs-peaks"}


def event(feed, event_kind, at, **fields):
    return {"feed": feed, "event": event_kind, "at": at, **fields}


def journal(*entries):
    return io.BytesIO(b"systemd service message\n" + b"".join(json.dumps(row).encode() + b"\n" for row in entries))


class RecoveryReportTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(prefix="kfm-feed-recovery-")
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.db = self.root / "observations.sqlite"
        self.bulk = self.root / "bulk.sqlite"

    def make_database(self, path, *checkpoints):
        with sqlite3.connect(path) as db:
            db.executescript(core.SCHEMA)
            db.executemany("INSERT INTO kfm_feed_state VALUES (?, '{}', ?)", checkpoints)

    def report(self, entries, *selected):
        return recovery.report(entries, selected=selected, observations=self.db, bulk=self.bulk,
                               bulk_feeds=core.BULK_FEEDS, now=NOW)

    def test_report_distinguishes_run_receipts_from_checkpoints_and_never_creates_missing_db(self):
        self.make_database(self.db, ("ghcnd", "2026-11-27T11:00:00Z"), ("air-quality", "2026-11-26T13:00:00Z"))
        before = self.db.read_bytes()
        result = self.report(journal(
            event("ghcnd", "feed_done", "2026-11-27T12:00:00Z"),
            event("climdiv", "feed_done", "2026-11-25T12:00:00Z"),
            event("injected", "feed_done", "2026-11-27T12:00:00Z"),
            event("air-quality", "feed_done", "2026-11-27Z"),
            event("air-quality", "feed_done", "2026-11-28T12:00:00Z"),
        ), "ghcnd", "climdiv", "air-quality", "osm-kansas")
        rows = {row["feed"]: row for row in result["feeds"]}
        self.assertEqual(result["databases"], {"observations": "readable", "bulk": "missing"})
        self.assertEqual(rows["ghcnd"]["status"], "completed")
        self.assertEqual(rows["ghcnd"]["last_completed_at"], "2026-11-27T12:00:00Z")
        self.assertEqual(rows["ghcnd"]["last_sql_checkpoint_at"], "2026-11-27T11:00:00Z")
        self.assertEqual(rows["climdiv"]["status"], "overdue")
        self.assertEqual(rows["air-quality"]["status"], "missing-evidence")
        self.assertEqual(rows["air-quality"]["last_sql_checkpoint_at"], "2026-11-26T13:00:00Z")
        self.assertEqual(rows["osm-kansas"]["status"], "missing-evidence")
        self.assertFalse(self.bulk.exists())
        self.assertEqual(self.db.read_bytes(), before)

    def test_latest_overlapping_run_reports_start_even_if_older_attempt_finished_later(self):
        entries = journal(
            event("nwm", "feed_started", "2026-11-27T15:00:00Z", started_at="2026-11-27T15:00:00.001Z"),
            event("nwm", "feed_started", "2026-11-27T16:00:00Z", started_at="2026-11-27T16:00:00.002Z"),
            event("nwm", "feed_done", "2026-11-27T17:00:00Z", started_at="2026-11-27T15:00:00.001Z"),
            event("prism", "feed_started", "2026-11-27T04:00:00Z", started_at="2026-11-27T04:00:00.003Z"),
        )
        nwm, prism = self.report(entries, "nwm", "prism")["feeds"]
        self.assertEqual(nwm["status"], "in-progress")
        self.assertEqual(nwm["last_completed_at"], "2026-11-27T17:00:00Z")
        self.assertEqual(prism["status"], "missing-terminal-event")

    def test_failure_guidance_uses_only_reason_codes_and_uses_bulk_checkpoints(self):
        self.make_database(self.bulk, ("osm-kansas", "2026-11-27T03:00:00Z"))
        records = (
            event("osm-kansas", "feed_failed", "2026-11-27T04:00:00Z",
                  reason="HTTP_429 https://provider.example/?credential=private"),
            event("usgs-daily", "feed_failed", "2026-11-27T07:00:00Z",
                  reason="RAW_OBJECT_CHANGED /private/file"),
        )
        result = self.report(journal(*records), "usgs-daily", "osm-kansas")
        osm, usgs = result["feeds"]
        self.assertEqual(osm["last_sql_checkpoint_at"], "2026-11-27T03:00:00Z")
        self.assertEqual((osm["status"], osm["failure_code"]), ("retryable-failure", "HTTP_429"))
        self.assertEqual((usgs["status"], usgs["failure_code"]), ("review-required", "RAW_OBJECT_CHANGED"))
        self.assertNotIn("private", json.dumps(result))

    def test_persistent_holds_need_multiple_observations_and_reset_after_clear(self):
        dawn = event("captures", "feed_done", "2026-11-26T06:00:00Z",
                     held=3, held_reasons=["missing matching provenance receipt"])
        later = event("captures", "feed_done", "2026-11-27T15:00:00Z",
                      held=2, held_reasons=["file blockers", "unknown raw message"])
        cleared = event("captures", "feed_done", "2026-11-27T17:00:00Z", held=0, held_reasons=[])
        stalled = self.report(journal(dawn, later), "captures")["feeds"][0]["hold"]
        self.assertEqual(stalled["status"], "stalled")
        self.assertEqual(stalled["reason_codes"], ["CAPTURE_REVIEW_REQUIRED", "FILE_BLOCKERS"])
        self.assertEqual(self.report(journal(dawn), "captures")["feeds"][0]["hold"]["status"], "held-observation-stale")
        self.assertNotIn("hold", self.report(journal(dawn, later, cleared), "captures")["feeds"][0])

    def test_oversized_journal_fails_closed(self):
        with patch.object(recovery, "MAX_JOURNAL_LINE", 25):
            oversized = io.BytesIO(b"x" * 26 + b"\n")
            with self.assertRaisesRegex(ValueError, "JOURNAL_INPUT_LIMIT"):
                self.report(oversized, "captures")

    def test_cli_reads_explicit_feed_and_prints_a_report(self):
        stdout = io.StringIO()
        with patch("sys.stdin", io.TextIOWrapper(journal())), redirect_stdout(stdout):
            result = core.main(["--root", str(self.root), "--db", str(self.db),
                                "recovery-report", "--feed", "ghcnd"])
        self.assertEqual(result, 0)
        payload = json.loads(stdout.getvalue())
        self.assertEqual(payload["format"], "kfm-sql-feed-recovery-v1")
        self.assertEqual(payload["feeds"][0]["status"], "missing-evidence")

    def test_default_profile_covers_exact_primary_hourly_daily_set(self):
        self.assertEqual(set(recovery.DEFAULT_RECOVERY_FEEDS), EXPECTED_DEFAULTS)
        self.assertEqual(len(recovery.DEFAULT_RECOVERY_FEEDS), 19)
        self.assertEqual(recovery.DEFAULT_RECOVERY_FEEDS, tuple(sorted(EXPECTED_DEFAULTS)))
        self.assertEqual(recovery.DAILY_LAB_FEEDS, recovery.DEFAULT_RECOVERY_FEEDS)
        self.assertTrue(OMITTED_DAILY_FEEDS <= set(recovery.DEFAULT_RECOVERY_FEEDS))
        self.assertFalse(EXPECTED_WEEKLY & set(recovery.DEFAULT_RECOVERY_FEEDS))
        self.assertTrue(set(recovery.RECOVERY_CADENCE_HOURS) <= set(core.FEEDS))
        # Additional narrative/backfill schedules are not silently claimed by this profile.
        self.assertFalse({"archive-texts", "gbif", "loc-kansas", "census-acs-full",
                          "census-decennial-full", "newspaper-directory", "towers"}
                         & set(recovery.RECOVERY_CADENCE_HOURS))

    def test_reporting_cadences_match_runbook_primary_table_without_duplicates(self):
        path = Path(__file__).resolve().parents[2] / "docs/runbooks/sql-feeds.md"
        table = path.read_text(encoding="utf-8").split("The installed timers run at these local times:", 1)[1]
        table = table.split("\n\nNone runs during", 1)[0]
        cadences = {}
        for line in table.splitlines():
            match = re.fullmatch(r"\| `([^`]+)` \| ([^|]+) \|", line)
            if match is None:
                self.assertIn(line.strip(), {"", "| Feed | Runs |", "|---|---|"})
                continue
            feed, schedule = match.groups()
            self.assertNotIn(feed, cadences, "duplicate feed in primary schedule")
            if re.fullmatch(r"hourly at :[0-5][0-9]", schedule):
                cadence = 1
            elif re.fullmatch(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]", schedule):
                cadence = 24
            else:
                self.assertRegex(schedule, r"\A(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)days at (?:[01][0-9]|2[0-3]):[0-5][0-9]\Z")
                cadence = 168
            cadences[feed] = cadence
        self.assertEqual(cadences, recovery.RECOVERY_CADENCE_HOURS)
        self.assertEqual({feed for feed, hours in cadences.items() if hours <= 24}, EXPECTED_DEFAULTS)
        self.assertEqual({feed for feed, hours in cadences.items() if hours == 168}, EXPECTED_WEEKLY)

    def test_default_cli_reports_missing_evidence_without_ingestion_or_store_creation(self):
        absent = self.root / "uncreated-store"
        stdout = io.StringIO()
        with patch("sys.stdin", io.TextIOWrapper(journal())), redirect_stdout(stdout), \
                patch.object(core, "resolve", side_effect=AssertionError("handler resolved")), \
                patch.object(core, "http_fetch", side_effect=AssertionError("provider fetch")), \
                patch.object(core, "http_download", side_effect=AssertionError("provider download")), \
                patch.object(recovery.sqlite3, "connect", side_effect=AssertionError("database opened")):
            result = core.main(["--root", str(absent), "--db", str(absent / "missing.sqlite"), "recovery-report"])
        self.assertEqual(result, 0)
        payload = json.loads(stdout.getvalue())
        self.assertEqual([row["feed"] for row in payload["feeds"]], sorted(EXPECTED_DEFAULTS))
        self.assertTrue(all(row["status"] == "missing-evidence" for row in payload["feeds"]))
        self.assertFalse(absent.exists())

    def test_all_seven_omissions_retain_success_failure_and_missing_evidence(self):
        for feed in sorted(OMITTED_DAILY_FEEDS):
            for kind, expected in ((None, "missing-evidence"), ("feed_done", "completed"),
                                   ("feed_failed", "review-required")):
                with self.subTest(feed=feed, kind=kind):
                    records = () if kind is None else (
                        event(feed, kind, "2026-11-27T17:00:00Z",
                              reason="RAW_OBJECT_CHANGED /private/path?credential=secret"),)
                    row = self.report(journal(*records), feed)["feeds"][0]
                    self.assertEqual(row["status"], expected)
                    self.assertEqual((row["cadence_hours"], row["max_age_hours"], row["max_age_source"]),
                                     (24, 36, "runbook-cadence"))
                    self.assertNotIn("secret", json.dumps(row))
                    self.assertNotIn("/private", json.dumps(row))

    def test_exact_execution_age_boundaries_for_every_documented_cadence(self):
        for feed, cadence in recovery.RECOVERY_CADENCE_HOURS.items():
            hours = {1: 3, 24: 36, 168: 192}[cadence]
            for delta, expected in ((-1, "completed"), (0, "completed"), (1, "overdue")):
                with self.subTest(feed=feed, delta_microseconds=delta):
                    at = recovery.iso(NOW - timedelta(hours=hours, microseconds=delta))
                    row = self.report(journal(event(feed, "feed_done", at)), feed)["feeds"][0]
                    self.assertEqual((row["max_age_hours"], row["status"]), (hours, expected))

    def test_explicit_weekly_feeds_are_not_held_to_a_daily_interval(self):
        at = recovery.iso(NOW - timedelta(hours=48))
        records = [event(feed, "feed_done", at) for feed in sorted(EXPECTED_WEEKLY)]
        rows = self.report(journal(*records), *EXPECTED_WEEKLY)["feeds"]
        for row in rows:
            with self.subTest(feed=row["feed"]):
                self.assertEqual(row["status"], "completed")
                self.assertEqual((row["cadence_hours"], row["max_age_hours"]), (168, 192))

    def test_mixed_cadences_and_override_are_applied_per_row(self):
        selected = ("captures", "usgs-groundwater", "storm-events", "osm-kansas")
        at = recovery.iso(NOW - timedelta(hours=48))
        records = [event(feed, "feed_done", at) for feed in selected]
        rows = {row["feed"]: row for row in self.report(journal(*records), *selected)["feeds"]}
        for feed, limit, status in (("captures", 3, "overdue"), ("usgs-groundwater", 36, "overdue"),
                                    ("storm-events", 192, "completed"), ("osm-kansas", 36, "overdue")):
            self.assertEqual((rows[feed]["max_age_hours"], rows[feed]["status"]), (limit, status))
        self.assertIsNone(rows["osm-kansas"]["cadence_hours"])
        self.assertEqual(rows["osm-kansas"]["max_age_source"], "legacy-fallback")
        override = recovery.report(journal(*records), selected=selected, observations=None, bulk=None,
                                   bulk_feeds=core.BULK_FEEDS, now=NOW, max_age_hours=24)
        for row in override["feeds"]:
            self.assertEqual((row["max_age_hours"], row["max_age_source"], row["status"]),
                             (24, "explicit-override", "overdue"))

    def test_explicit_cli_selection_replaces_defaults_and_deduplicates(self):
        stdout = io.StringIO()
        with patch("sys.stdin", io.TextIOWrapper(journal())), redirect_stdout(stdout):
            result = core.main(["--root", str(self.root), "--db", str(self.db), "recovery-report",
                                "--feed", "usgs-groundwater", "--feed", "storm-events",
                                "--feed", "usgs-groundwater", "--max-age-hours", "192"])
        self.assertEqual(result, 0)
        rows = json.loads(stdout.getvalue())["feeds"]
        self.assertEqual([row["feed"] for row in rows], ["storm-events", "usgs-groundwater"])
        self.assertTrue(all(row["max_age_hours"] == 192 and row["max_age_source"] == "explicit-override"
                            for row in rows))

    def test_daily_not_due_completion_does_not_claim_checkpoint_progress_or_clear_capture_holds(self):
        old = "2020-01-01T00:00:00Z"
        self.make_database(self.db, ("census-decennial", old))
        before = self.db.read_bytes()
        result = self.report(journal(
            event("census-decennial", "feed_done", "2026-11-27T17:00:00Z", not_due=True),
            event("captures", "feed_done", "2026-11-27T17:00:00Z", held=2,
                  held_reasons=["missing matching provenance receipt", "file blockers"]),
        ), "census-decennial", "captures", "census-acs")
        rows = {row["feed"]: row for row in result["feeds"]}
        self.assertEqual(rows["census-decennial"]["status"], "completed")
        self.assertEqual(rows["census-decennial"]["last_sql_checkpoint_at"], old)
        self.assertEqual(rows["census-acs"]["status"], "missing-evidence")
        self.assertEqual(rows["captures"]["status"], "completed")
        self.assertEqual(rows["captures"]["hold"]["reason_codes"], ["FILE_BLOCKERS", "PROVENANCE_RECEIPT_MISSING"])
        self.assertEqual(rows["captures"]["hold"]["next_action"], "review-blockers-before-admission")
        self.assertEqual(self.db.read_bytes(), before)

    def test_daily_and_weekly_failures_and_inflight_attempts_keep_precedence(self):
        for feed in ("usgs-groundwater", "storm-events"):
            for record, expected in (
                    (event(feed, "feed_failed", "2026-11-27T17:00:00Z", reason="HTTP_429 private"), "retryable-failure"),
                    (event(feed, "feed_started", "2026-11-27T17:00:00Z"), "in-progress"),
                    (event(feed, "feed_started", "2026-11-27T09:00:00Z"), "missing-terminal-event")):
                with self.subTest(feed=feed, expected=expected):
                    row = self.report(journal(record), feed)["feeds"][0]
                    self.assertEqual(row["status"], expected)

    def test_journal_only_report_never_opens_sqlite(self):
        with patch.object(recovery.sqlite3, "connect", side_effect=AssertionError("database opened")):
            result = recovery.report(journal(), selected=recovery.DEFAULT_RECOVERY_FEEDS,
                                     observations=None, bulk=None, bulk_feeds=core.BULK_FEEDS, now=NOW)
        self.assertEqual(result["databases"], {"observations": "not-configured"})
        self.assertEqual(len(result["feeds"]), 19)

    def test_run_writes_correlated_evidence_for_handled_and_unexpected_errors(self):
        args = ["--root", str(self.root), "--db", str(self.db), "run", "ghcnd"]
        for error, code in ((core.FeedError("FETCH_FAILED provider"), "FETCH_FAILED provider"),
                            (RuntimeError("sensitive exception"), "UNEXPECTED_FEED_ERROR")):
            def fail(_):
                raise error

            stdout = io.StringIO()
            with patch.object(core, "resolve", return_value=fail), redirect_stdout(stdout):
                if isinstance(error, core.FeedError):
                    self.assertEqual(core.main(args), 1)
                else:
                    with self.assertRaises(RuntimeError):
                        core.main(args)
            start, failure = map(json.loads, stdout.getvalue().splitlines())
            self.assertEqual((start["event"], failure["event"]), ("feed_started", "feed_failed"))
            self.assertEqual(start["started_at"], failure["started_at"])
            self.assertEqual(failure["reason"], code)


if __name__ == "__main__":
    unittest.main()
