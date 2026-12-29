"""Only a busy lock earns a retry, a limited number of times."""
from __future__ import annotations

import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from tools.local_data import sql_feed_retry as retry

FAILED = {"SERVICE_RESULT": "exit-code", "INVOCATION_ID": "a" * 32}


def line(event: str, feed: str = "nwm", **extra) -> str:
    return json.dumps({"event": event, "feed": feed, **extra})


class RetryTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.state = Path(temp.name) / "state"
        self.started = []
        self.journal = line("feed_failed", reason="PIPELINE_LOCK_BUSY")
        self.code = 0

    def run_command(self, *args):
        if args[0] == "journalctl":
            return subprocess.CompletedProcess(args, 0, "not json\n" + self.journal, "")
        self.started.append(args)
        return subprocess.CompletedProcess(args, self.code, "", "refused")

    def after(self, env=FAILED, feed="nwm"):
        return retry.after_run(feed, env, self.state, self.run_command)

    def test_a_busy_lock_is_retried_up_to_the_limit(self):
        for number in range(1, retry.LIMIT + 1):
            self.assertIn(f"retry {number} of", self.after())
        self.assertIn("giving up", self.after())
        self.assertEqual(len(self.started), retry.LIMIT)
        self.assertEqual(self.started[0][-1], "kfm-sql-feed@nwm.service")
        self.assertIn("retry 1 of", self.after(), "the next scheduled run starts a new count")

    def test_success_clears_the_count(self):
        self.after()
        self.assertEqual(self.after({"SERVICE_RESULT": "success", "INVOCATION_ID": "a" * 32}), "no retry needed")
        self.assertIn("retry 1 of", self.after())

    def test_other_failures_are_left_alone(self):
        for journal in (line("feed_failed", reason="HTTP_429"), line("feed_failed", feed="other", reason="PIPELINE_LOCK_BUSY"),
                        line("spatial_index_failed", reason="PIPELINE_LOCK_BUSY"), ""):
            with self.subTest(journal=journal):
                self.journal = journal
                self.assertEqual(self.after(), "no retry needed")
        self.journal = line("feed_failed", reason="PIPELINE_LOCK_BUSY")
        self.assertEqual(self.after({"SERVICE_RESULT": "timeout", "INVOCATION_ID": "a" * 32}), "no retry needed")
        self.assertEqual(self.started, [])

    def test_a_retry_that_cannot_be_scheduled_is_not_counted(self):
        self.code = 1
        self.assertIn("could not schedule", self.after())
        self.assertFalse((self.state / "nwm.count").exists())

    def test_an_odd_feed_name_is_refused(self):
        self.assertEqual(self.after(feed="../x"), "invalid feed name")


if __name__ == "__main__":
    unittest.main()
