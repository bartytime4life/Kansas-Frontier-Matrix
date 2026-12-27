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
