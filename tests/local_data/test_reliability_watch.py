"""The reliability watch says a problem once, says when it is fixed, and stays quiet otherwise."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
import os
import sqlite3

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
    gone = rw.check_drives(config, {})
    assert {key for key, p in gone.items() if p} == {"drive-gone:backup drive", "drive-gone:main drive"}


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
    assert {key for key, p in found.items() if p} == {"backup-age:records", "drive-backup:files"}

    good = store / "hashes" / "kfm-20261229T070000Z-ab.json"   # taken five hours before NOW
    good.write_text('{"result": "ok"}')
    receipt.write_text(json.dumps({"state": "complete", "finishedAt": (NOW - timedelta(hours=3)).isoformat()}))
    assert not any(rw.check_backups(config, NOW).values())

    status.write_text(json.dumps({"finished_at": NOW.isoformat(), "databases": {"kfm": {"state": "failed", "reason": "disk full"}}}))
    receipt.write_text(json.dumps({"state": "failed", "finishedAt": NOW.isoformat()}))
    assert set(rw.check_backups(config, NOW)) == {"backup-failed:records", "drive-backup:files"}
    # A failed night does not count as a backup: the last good one goes on ageing.
    assert "backup-age:records" in rw.check_backups(config, NOW + timedelta(hours=22))
    # Checking the same old copy again later does not make it newer, and a copy that failed its check does not count.
    os.utime(good, ((NOW + timedelta(hours=21)).timestamp(),) * 2)
    (store / "hashes" / "kfm-20261230T070000Z-cd.json").write_text('{"result": "bad"}')
    assert "backup-age:records" in rw.check_backups(config, NOW + timedelta(hours=22))
    (store / "checks").mkdir()
    (store / "checks" / "kfm-20261230T070000Z-cd.json").write_text('{"result": "ok"}')
    assert "backup-age:records" not in rw.check_backups(config, NOW + timedelta(hours=22))


def test_a_failed_backup_is_not_fixed_by_losing_its_record(tmp_path, desk):
    status = tmp_path / "status.json"
    config = {"databases": [{"name": "records", "stem": "kfm", "store": str(tmp_path), "status": str(status)}]}
    only_failure = lambda: {k: v for k, v in rw.check_backups(config, NOW).items() if k.startswith("backup-failed")}
    record = lambda state: status.write_text(json.dumps({"databases": {"kfm": {"state": state}}}))
    record("failed")
    turn(tmp_path / "s", desk, 0, backups=only_failure)
    status.write_text("{")
    turn(tmp_path / "s", desk, 5, backups=only_failure)
    status.unlink()
    turn(tmp_path / "s", desk, 10, backups=only_failure)
    assert len(desk.shown) == 1
    record("complete")
    turn(tmp_path / "s", desk, 15, backups=only_failure)
    assert desk.shown[1:] == [("Fixed: Last night's backup of records failed", False)]


def test_a_reported_feed_stays_reported_until_a_run_works():
    memory, hour, day = {}, 3600, 86400
    rw.check_feeds(feed(day, day + 60, False), memory, at(day + 2 * hour))
    assert rw.check_feeds(feed(2 * day, 2 * day + 60, False), memory, at(2 * day + 2 * hour))
    # Started by hand, with no new scheduled run: still open while it runs and when it fails again.
    assert rw.check_feeds(feed(2 * day, 2 * day + 60, False, running=True), memory, at(2 * day + 3 * hour))
    assert rw.check_feeds(feed(2 * day, 2 * day + 4 * hour, False), memory, at(2 * day + 4 * hour))
    assert rw.check_feeds(feed(2 * day, 2 * day + 5 * hour, True), memory, at(2 * day + 5 * hour)) == {}


def test_a_stopped_schedule_is_found_and_a_disabled_one_is_not(monkeypatch):
    def systemctl(*args, **kwargs):
        if "list-unit-files" in args:
            return "kfm-sql-feed-a.timer enabled enabled\nkfm-sql-feed-b.timer enabled enabled\n"
        if "list-units" in args:
            return "kfm-sql-feed-a.timer loaded active waiting A\n"
        return "\n\n".join(f"Id={n}\nUnit={n.replace('.timer', '.service')}\nActiveState={'inactive' if n.endswith('b.timer') else 'active'}\nLastTriggerUSec=@100"
                           if n.endswith(".timer") else f"Id={n}\nActiveState=inactive\nResult=success\nExecMainExitTimestamp=@160"
                           for n in args if n.startswith("kfm-"))

    monkeypatch.setattr(rw, "run", systemctl)
    states = rw.feed_states([])
    assert set(states) == {"a", "b"}
    assert set(rw.check_feeds(states, {}, at(200))) == {"feed-off:b"}


def test_a_drive_without_readable_health_is_not_called_disconnected(tmp_path, desk):
    config = {"drives": [{"name": "backup drive", "model": "OLD"}]}
    listing = lambda health: ("({objectpath '/org/freedesktop/UDisks2/block_devices/sda': {'org.freedesktop.UDisks2.Block': {'Drive': "
                              "<objectpath '/org/freedesktop/UDisks2/drives/OLD_1'>}}, '/org/freedesktop/UDisks2/drives/OLD_1': "
                              "{'org.freedesktop.UDisks2.Drive': {'Model': <'OLD'>}" + health + "}},)")
    bad = ", 'org.freedesktop.UDisks2.Drive.Ata': {'SmartFailing': <false>, 'SmartNumBadSectors': <int64 25>}"
    check = lambda text: rw.check_drives(config, rw.drive_health(text))
    assert set(check(listing(""))) == {"drive:backup drive", "drive-health:backup drive"}
    turn(tmp_path, desk, 0, drives=check(listing(bad)))
    # Neither losing its readings nor unplugging it means its bad sectors were fixed.
    turn(tmp_path, desk, 5, drives=check(listing("")))
    turn(tmp_path, desk, 40, drives=check(listing("")))
    turn(tmp_path, desk, 45, drives=check("({},)"))
    turn(tmp_path, desk, 80, drives=check("({},)"))
    turn(tmp_path, desk, 85, drives=check(listing(bad)))
    assert [title for title, _ in desk.shown] == [
        "The backup drive reports errors", "The backup drive's health cannot be read", "Fixed: The backup drive's health cannot be read",
        "The backup drive is not connected", "Fixed: The backup drive is not connected"]


def test_live_needs_a_current_answer():
    ask = lambda state: rw.check_live({"answer_url": "a"}, get=lambda url: {"cache": {"state": state}})
    assert ask("fresh") == ask("live") == {}
    assert "not getting answers" in ask("stale")["live"]["body"]

    def offline(url):
        raise OSError

    assert "internet" in rw.check_live({"answer_url": "a"}, get=offline)["live"]["body"]
    assert rw.check_live({}, get=offline) == {}


def test_a_feed_alert_says_whose_fault_it_is_and_how_old_the_data_is_once(tmp_path, desk):
    asked, bodies = [], []

    def explain():
        asked.append(1)
        return "The f feed can't update: its source is refusing us", "The data from December 1, 2026 stays in use."

    def show(title, body, *, urgent):
        bodies.append(body)
        return desk(title, body, urgent=urgent)

    for minute in (0, 5, 10):
        found = {"feed:f": {**rw.problem("The f feed has missed two runs", ""), "explain": explain}}
        turn(tmp_path, show, minute, feeds=found)
    turn(tmp_path, show, 15)
    title = "The f feed can't update: its source is refusing us"
    assert desk.shown == [(title, True), ("Fixed: " + title, False)]
    assert (len(asked), bodies[0]) == (1, "The data from December 1, 2026 stays in use.")


@pytest.mark.parametrize("reason, says", [
    ("POST_OFFICES_RATE_LIMITED https://x", "refusing us"), ("HTTP_403 https://x", "refusing us"),
    ("NPS_LAYER_SHORT pois 0 of 213", "list is incomplete"), ("LOC_PAGE_FAILED HTTP_404 6 records", "not working"),
    ("PIPELINE_LOCK_BUSY", "this PC was busy"), ("SOMETHING_ELSE", "has missed two runs"), ("", "has missed two runs")])
def test_each_reason_is_put_in_plain_words(reason, says):
    title, body = rw.explain_feed("f", "f.service", "db", reason=lambda unit: reason, dated=lambda db, name: "2026-12-01")
    assert says in title
    assert body.endswith("The data from December 1, 2026 stays in use until it works again.")


def test_the_data_date_is_the_check_date_or_the_oldest_list(tmp_path):
    path = tmp_path / "state.sqlite"
    db = sqlite3.connect(path)
    db.execute("CREATE TABLE kfm_feed_state (feed TEXT PRIMARY KEY, state_json TEXT, updated_at TEXT)")
    db.executemany("INSERT INTO kfm_feed_state VALUES (?,?,'')", [
        ("one", '{"checked":"2026-12-01","refused":"2026-11-01","rows":3}'), ("lists", '{"pois":"2026-12-02","trails":"2026-12-05","n":1}')])
    db.commit()
    db.close()
    assert [rw.data_date(str(path), name) for name in ("one", "lists", "absent")] == ["2026-12-01", "2026-12-02", None]
    assert rw.data_date(None, "one") is None
    title, body = rw.explain_feed("one", "u", str(tmp_path / "missing.sqlite"), reason=lambda unit: "HTTP_403")
    assert body.endswith("Its last good data stays in use until it works again.")


def test_the_last_logged_reason_is_read_from_the_feeds_own_journal(monkeypatch):
    lines = ['{"event": "feed_failed", "reason": "HTTP_500 old"}', "Starting...", '{"event": "feed_failed", "reason": "HTTP_403 new"}', "Failed."]
    monkeypatch.setattr(rw, "run", lambda *args, **kw: "\n".join(lines))
    assert rw.last_reason("f.service") == "HTTP_403 new"
