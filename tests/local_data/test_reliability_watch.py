"""The reliability watch says a problem once, says when it is fixed, and stays quiet otherwise."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
import os

import pytest

from tools.local_data import reliability_watch as rw

NOW = datetime(2026, 12, 29, 12, 0, tzinfo=timezone.utc)


class Desk:
    """Stands in for the desktop: collects what would be shown, and can be unavailable."""

    def __init__(self):
        self.shown, self.up = [], True

    def __call__(self, title, body, *, urgent):
        if self.up:
            self.shown.append((title, urgent))
        return self.up


@pytest.fixture
def desk():
    return Desk()


def turn(tmp_path, desk, minutes, **found):
    names = {"backups": {}, "feeds": {}, "live": {}, "drives": {}} | found
    sources = {name: (value if callable(value) else lambda value=value: value) for name, value in names.items()}
    return rw.watch({}, tmp_path, now=NOW + timedelta(minutes=minutes), send=desk, sources=sources)


def test_one_message_when_it_breaks_and_one_when_it_is_fixed(tmp_path, desk):
    broken = {"backup-failed:x": rw.problem("Backup of x failed", "why")}
    for minute in (0, 5, 10):
        turn(tmp_path, desk, minute, backups=broken)
    assert desk.shown == [("Backup of x failed", True)]
    turn(tmp_path, desk, 15)
    turn(tmp_path, desk, 20)
    assert desk.shown[1:] == [("Fixed: Backup of x failed", False)]
    turn(tmp_path, desk, 25, backups=broken)
    assert len(desk.shown) == 3
    assert [json.loads(line)["kind"] for line in (tmp_path / "sent.jsonl").read_text().splitlines()] == ["problem", "fixed", "problem"]


def test_a_short_outage_is_never_mentioned_and_a_long_one_after_its_wait(tmp_path, desk):
    down = rw.check_live({"answer_url": "s", "live_minutes": 10}, get=lambda url: {"cache": {"state": "stale"}})
    turn(tmp_path, desk, 0, live=down)
    turn(tmp_path, desk, 5, live=down)
    turn(tmp_path, desk, 9)
    assert desk.shown == []
    for minute in (20, 25, 30, 35):
        turn(tmp_path, desk, minute, live=down)
    assert [title for title, _ in desk.shown] == ["Live data has been unavailable for 10 minutes"]


def test_a_message_that_could_not_be_shown_is_tried_again(tmp_path, desk):
    broken, desk.up = {"feed:a": rw.problem("a", "")}, False
    assert turn(tmp_path, desk, 0, feeds=broken)["waiting"] == ["feed:a"]
    desk.up = True
    turn(tmp_path, desk, 5, feeds=broken)
    desk.up = False
    turn(tmp_path, desk, 10)
    desk.up = True
    turn(tmp_path, desk, 15)
    assert [title for title, _ in desk.shown] == ["a", "Fixed: a"]


def test_a_check_that_cannot_run_is_not_taken_as_fixed(tmp_path, desk):
    turn(tmp_path, desk, 0, drives={"drive:old": rw.problem("Errors", "", level=25)})

    def broken():
        raise OSError("no bus")

    turn(tmp_path, desk, 5, drives=broken)
    assert [title for title, _ in desk.shown] == ["Errors"]
    turn(tmp_path, desk, 70, drives=broken)
    assert desk.shown[-1][0] == "The drives check is not working"


def test_a_drive_is_mentioned_again_only_when_it_gets_worse(tmp_path, desk):
    config = {"drives": [{"name": "backup drive", "model": "OLD"}, {"name": "main drive", "model": "BIG"}]}
    listing = lambda bad: ("({objectpath '/org/freedesktop/UDisks2/drives/OLD_1': {'org.freedesktop.UDisks2.Drive.Ata': {"
                           f"'SmartFailing': <false>, 'SmartNumAttributesFailing': <0>, 'SmartNumBadSectors': <int64 {bad}>}}}}, "
                           "'/org/freedesktop/UDisks2/drives/BIG_2': {'org.freedesktop.UDisks2.Drive.Ata': {"
                           "'SmartFailing': <false>, 'SmartNumAttributesFailing': <0>, 'SmartNumBadSectors': <int64 0>}}}},)")
    for minute, bad in enumerate((25, 25, 26, 26)):
        turn(tmp_path, desk, minute, drives=rw.check_drives(config, rw.drive_health(listing(bad))))
    assert [title for title, _ in desk.shown] == ["The backup drive reports errors", "The backup drive reports errors (getting worse)"]
    assert set(rw.check_drives(config, {})) == {"drive-gone:backup drive", "drive-gone:main drive"}


def feed(trigger, exit_, ok, running=False):
    return {"f": {"trigger": trigger, "exit": exit_, "ok": ok, "running": running}}


def at(seconds):
    return datetime.fromtimestamp(seconds, timezone.utc)


def test_a_feed_is_reported_after_two_missed_runs_not_one():
    memory, hour, day = {}, 3600, 86400
    assert rw.check_feeds(feed(day, day + 60, True), memory, at(day + hour)) == {}
    # One failure, however often it is looked at, is one missed run.
    for later in (2, 3, 20):
        assert rw.check_feeds(feed(2 * day, 2 * day + 60, False), memory, at(2 * day + later * hour)) == {}
    # The second is judged once its own retries have had time to finish.
    assert rw.check_feeds(feed(3 * day, 3 * day + 60, False), memory, at(3 * day + 600)) == {}
    assert set(rw.check_feeds(feed(3 * day, 3 * day + 60, False), memory, at(3 * day + 2 * hour))) == {"feed:f"}
    assert rw.check_feeds(feed(3 * day, 3 * day + 3 * hour, True), memory, at(3 * day + 4 * hour)) == {}


def test_a_failure_put_right_by_a_retry_is_not_a_missed_run():
    memory, day = {}, 86400
    for n in range(1, 6):
        assert rw.check_feeds(feed(n * day, n * day + 60, False), memory, at(n * day + 600)) == {}
        assert rw.check_feeds(feed(n * day, n * day + 1200, True), memory, at(n * day + 1800)) == {}


def test_backup_age_failure_and_the_backup_drive(tmp_path):
    store = tmp_path / "store"
    (store / "hashes").mkdir(parents=True)
    status, receipt = tmp_path / "status.json", tmp_path / "files-latest.json"
    config = {"databases": [{"name": "records", "stem": "kfm", "store": str(store), "status": str(status)}],
              "jobs": [{"name": "files", "receipt": str(receipt), "max_age_hours": 26}]}
    found = rw.check_backups(config, NOW)
    assert set(found) == {"backup-age:records", "drive-backup:files"}

    good = store / "hashes" / "kfm-1.json"
    good.write_text('{"result": "ok"}')
    fresh = (NOW - timedelta(hours=5)).timestamp()
    os.utime(good, (fresh, fresh))
    receipt.write_text(json.dumps({"state": "complete", "finishedAt": (NOW - timedelta(hours=3)).isoformat()}))
    assert rw.check_backups(config, NOW) == {}

    status.write_text(json.dumps({"finished_at": NOW.isoformat(), "databases": {"kfm": {"state": "failed", "reason": "disk full"}}}))
    receipt.write_text(json.dumps({"state": "failed", "finishedAt": NOW.isoformat()}))
    assert set(rw.check_backups(config, NOW)) == {"backup-failed:records", "drive-backup:files"}
    # A failed night does not count as a backup: the last good one goes on ageing.
    assert "backup-age:records" in rw.check_backups(config, NOW + timedelta(hours=22))
    status.write_text(json.dumps({"finished_at": NOW.isoformat(), "databases": {"kfm": {"state": "complete"}}}))
    assert "backup-age:records" not in rw.check_backups(config, NOW + timedelta(hours=22))


def test_live_needs_a_current_answer():
    ask = lambda state: rw.check_live({"answer_url": "a"}, get=lambda url: {"cache": {"state": state}})
    assert ask("fresh") == ask("live") == {}
    assert "not getting answers" in ask("stale")["live"]["body"]

    def offline(url):
        raise OSError

    assert "internet" in rw.check_live({"answer_url": "a"}, get=offline)["live"]["body"]
    assert rw.check_live({}, get=offline) == {}
