from datetime import datetime, timezone
from io import BytesIO
import json
import unittest

from tools.local_data.feed_board import inventory, render


class FeedBoardTest(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 27, 18, tzinfo=timezone.utc)
        self.timer = dict(Id="kfm-sql-feed-captures.timer", Triggers="kfm-sql-feed@captures.service",
                          ActiveState="active", NextElapseUSecRealtime="Sun 2026-12-27 13:25:00 CST")
        self.service = dict(Id=self.timer["Triggers"], ActiveState="inactive", Result="success")

    def result(self, **fields):
        event = dict(feed="captures", event="feed_done", at="2026-12-27T17:02:00Z")
        event.update(fields)
        return inventory([self.timer], [self.service], BytesIO(json.dumps(event).encode()), self.now)

    def test_queued_does_not_clear_failure(self):
        self.service.update(Job="123", ActiveState="failed", Result="exit-code")
        row = self.result(event="feed_failed", reason="PIPELINE_LOCK_BUSY")["feeds"][0]
        self.assertEqual((row["status"], row["last_failure"]), ("queued", "PIPELINE_LOCK_BUSY"))
        self.assertIsNone(row["last_completed_utc"])

    def test_untrusted_detail_does_not_leave_parser(self):
        self.timer["NextElapseUSecRealtime"] = "<script>UNTRUSTED_MARKER</script>"
        data = self.result(event="feed_failed", reason="DO_NOT_EXPORT private-value")
        for content in (render(data), json.dumps(data)):
            for token in ("UNTRUSTED_MARKER", "DO_NOT_EXPORT", "private-value"):
                self.assertNotIn(token, content)

    def test_success_insufficient_when_held_disabled_or_missing(self):
        self.assertFalse(self.result()["feeds"][0]["attention"])
        self.assertTrue(self.result(held=3)["feeds"][0]["attention"])
        self.timer["ActiveState"] = "inactive"
        self.assertTrue(self.result()["feeds"][0]["attention"])
        self.assertEqual(inventory([self.timer], [], BytesIO(), self.now)["feeds"][0]["status"], "service unknown")

    def test_mismatched_and_duplicate_targets_rejected(self):
        for timers in ([], [self.timer, self.timer], [dict(self.timer, Triggers="other.service")]):
            with self.assertRaises(ValueError):
                inventory(timers, [], BytesIO(), self.now)

    def test_disabled_timer_without_events_and_inactive_service(self):
        self.timer["ActiveState"] = "inactive"
        row = inventory([self.timer], [self.service], BytesIO(), self.now)["feeds"][0]
        self.assertFalse(row["active_timer"])
        self.assertEqual(row["status"], "missing-evidence")
        self.assertTrue(row["attention"])

    def test_runtime_failure_overrides_previous_completion(self):
        self.service.update(ActiveState="failed", Result="exit-code")
        row = self.result()["feeds"][0]
        self.assertEqual(row["status"], "failed")
        self.assertTrue(row["last_completed_utc"])
        self.assertTrue(row["attention"])

    def test_summary_and_filters_are_based_on_actual_results(self):
        self.service.update(Job="42", ActiveState="failed", Result="exit-code")
        page = render(self.result(event="feed_failed", reason="HTTP_403 denied"))
        self.assertIn('<b>1</b>Queued', page)
        self.assertIn('<b>0</b>Failed', page)
        self.assertIn('data-state="queued" data-review="yes"', page)
        self.assertNotIn("denied", page)
        self.assertIn("HTTP_403", page)

    def test_snapshot_refuses_unverified_storage_without_overwriting(self):
        import os
        from pathlib import Path
        import subprocess
        import tempfile
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            work = base / "pipeline/data/work"
            work.mkdir(parents=True)
            target = work / "KFM-Feed-Monitor.html"
            target.write_text("previous")
            guard = base / "check.py"
            for result in (1, 0):
                guard.write_text(f"raise SystemExit({result})")
                env = dict(os.environ, KFM_FEED_VOLUME=directory, KFM_FEED_ROOT=str(base / "pipeline"),
                           KFM_FEED_MOUNT_CHECK=str(guard))
                run = subprocess.run(["bash", "tools/local_data/feed_snapshot.sh"], env=env, capture_output=True)
                self.assertNotEqual(run.returncode, 0)
                self.assertEqual(target.read_text(), "previous")
                self.assertEqual(list(work.iterdir()), [target])

    def test_directory_weekly_window_requires_matching_installed_calendar(self):
        name = "newspaper-directory"
        self.timer.update(Id=f"kfm-sql-feed-{name}.timer", Triggers=f"kfm-sql-feed@{name}.service")
        self.service.update(Id=self.timer["Triggers"])
        self.assertEqual(self.result(feed=name, at="2026-12-24T23:20:00Z")["feeds"][0]["status"],
                         "cadence unverified")
        self.timer.update(TimersCalendar="{ OnCalendar=Thu *-*-* 17:15:00 America/Chicago ; next_elapse=... }")
        self.assertEqual(self.result(feed=name, at="2026-12-24T23:20:00Z")["feeds"][0]["status"], "completed")
        self.assertEqual(self.result(feed=name, at="2026-12-19T17:59:59Z")["feeds"][0]["status"], "overdue")

    def test_fcc_gate_is_separate_from_import(self):
        from tools.local_data.feed_board import FCC_TIMER, FCC_GATE
        self.timer.update(Id=FCC_TIMER, Triggers=FCC_GATE)
        self.service.update(Id="kfm-sql-feed@towers.service")
        event = json.dumps(dict(feed="towers", event="feed_done", at="2026-12-27T17:02:00Z")).encode()
        for state, label in (("failed", "failed"), ("activating", "running"), ("inactive", "idle")):
            gate = dict(Id=FCC_GATE, ActiveState=state, LoadState="loaded")
            row = inventory([self.timer], [self.service, gate], BytesIO(event), self.now)["feeds"][0]
            self.assertEqual(row["status"], "completed")
            self.assertIn("check · " + label, row["note"])
            self.assertEqual(row["attention"], label != "idle")
        self.assertIn("check · unknown", self.result(feed="towers")["feeds"][0]["note"])

    def test_fcc_rejects_ambiguous_or_incorrect_timer(self):
        from tools.local_data.feed_board import FCC_TIMER, FCC_GATE
        gate = dict(Id=FCC_TIMER, Triggers=FCC_GATE)
        direct = dict(Id="kfm-sql-feed-towers.timer", Triggers="kfm-sql-feed@towers.service")
        for timers in ([gate, direct], [direct, gate], [dict(gate, Triggers="unknown.service")]):
            with self.assertRaises(ValueError):
                inventory(timers, [], BytesIO(), self.now)

    def test_export_data_cannot_break_out_of_json(self):
        data = self.result()
        data["feeds"][0]["note"] = "</script><script>alert(1)</script>"
        html = render(data)
        self.assertNotIn("</script><script>alert", html)
        payload = html.split('id="snapshot">')[1].split("</script>")[0]
        self.assertEqual(json.loads(payload), data)
