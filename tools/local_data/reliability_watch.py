"""Tell the PC's owner once when backups, feeds, the live connection or a drive need attention, and once when fixed.

Run from a timer every few minutes. Every check reads receipts, service states and drive health that
already exist; none opens a database, except for one small read of a feed's own record when its alert is first sent. What is wrong is compared with what was wrong last time, so an
incident produces one desktop notification when it starts, one more only if it gets worse, and one
when it ends. A notification that could not be shown is tried again on the next run.

Config (JSON): answer_url, live_minutes, databases: [{name, stem, store, status}],
jobs: [{name, receipt, max_age_hours}], drives: [{name, model}], timers: [extra timer units],
feed_state_db: the database holding kfm_feed_state, for the date of a failing feed's data.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timedelta, timezone
import fcntl
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import tempfile
import urllib.request

UTC = timezone.utc
BACKUP_AGE = timedelta(hours=26)
# A failed run may still be retrying itself for the lock; judge it after that.
RETRY_ROOM = 90 * 60
FEED_TIMERS = "kfm-sql-feed-*.timer"


def run(*args: str, timeout: int = 30) -> str:
    return subprocess.run(args, capture_output=True, text=True, timeout=timeout, check=True,
                          env={**os.environ, "LC_ALL": "C"}).stdout


def read_json(path: Path):
    return json.loads(Path(path).read_text())


def write_json(path: Path, data) -> None:
    with tempfile.NamedTemporaryFile("w", dir=path.parent, delete=False) as handle:
        json.dump(data, handle, indent=2)
        handle.flush()
        os.fsync(handle.fileno())
    os.replace(handle.name, path)


def when(value: str) -> datetime:
    moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return moment if moment.tzinfo else moment.replace(tzinfo=UTC)


def problem(title: str, body: str, *, level: int = 0, after: int = 0) -> dict:
    """`level` rising means it got worse; `after` seconds must pass before it is worth a message."""
    return {"title": title, "body": body, "level": level, "after": after}


# In place of a problem: this one thing could not be judged, so an open report of it stays open.
UNKNOWN = None


# --- Backups ---------------------------------------------------------------------------------------

def last_good_copy(database: dict) -> datetime | None:
    """When the newest solid-state copy that passed a check was taken. The time is the copy's own, from its name:
    checking an old copy again does not make it a new backup."""
    moments = []
    for folder in ("hashes", "checks"):
        for path in (Path(database["store"]) / folder).glob(database["stem"] + "-*.json"):
            taken = re.search(r"-(\d{8}T\d{6})Z-", path.name)
            try:
                if taken and read_json(path)["result"] == "ok":
                    moments.append(datetime.strptime(taken.group(1), "%Y%m%dT%H%M%S").replace(tzinfo=UTC))
            except (OSError, ValueError, KeyError):
                continue
    return max(moments, default=None)


def check_backups(config: dict, now: datetime) -> dict:
    found = {}
    for database in config.get("databases", []):
        name = database["name"]
        good = last_good_copy(database)
        if good is None or now - good > BACKUP_AGE:
            age = "none was found" if good is None else f"the last was {hours(now - good)} ago"
            found["backup-age:" + name] = problem(f"No good backup of {name} in the last day", f"{age[0].upper()}{age[1:]}.")
        try:
            entry = read_json(database["status"])["databases"][database["stem"]]
            if entry["state"] != "complete":
                found["backup-failed:" + name] = problem(f"Last night's backup of {name} failed", str(entry.get("reason", "No reason recorded"))[:200])
        except (OSError, ValueError, KeyError):
            found["backup-failed:" + name] = UNKNOWN
    for job in config.get("jobs", []):
        name = job["name"]
        try:
            record = read_json(job["receipt"])
        except (OSError, ValueError):
            found["drive-backup:" + name] = problem(f"Backup drive: no record for {name}", "The drive may be unplugged or unreadable.", after=1800)
            continue
        if record.get("state") == "failed":
            found["drive-backup:" + name] = problem(f"Backup drive: the {name} backup failed", "The copy on the solid-state drive is checked separately.")
        elif record.get("state") == "complete" and now - when(record["finishedAt"]) > timedelta(hours=job["max_age_hours"]):
            found["drive-backup:" + name] = problem(f"Backup drive: the {name} backup is late", f"The last one finished {hours(now - when(record['finishedAt']))} ago.")
    return found


def hours(span: timedelta) -> str:
    n = round(span.total_seconds() / 3600)
    return f"{n} hours" if n < 72 else f"{round(n / 24)} days"


# --- Feeds -----------------------------------------------------------------------------------------

def unit_records(names: list[str]) -> list[dict]:
    if not names:
        return []
    raw = run("systemctl", "--user", "show", "--timestamp=unix",
              "--property=Id,Unit,ActiveState,Result,LastTriggerUSec,ExecMainExitTimestamp", *names)
    return [dict(line.split("=", 1) for line in block.splitlines() if "=" in line) for block in raw.strip().split("\n\n")]


def feed_states(extra: list[str]) -> dict:
    """Every installed feed schedule, running or not. Disabling a timer is how a feed is retired on purpose."""
    listed = run("systemctl", "--user", "list-unit-files", "--state=enabled,enabled-runtime", "--no-legend", FEED_TIMERS)
    active = run("systemctl", "--user", "list-units", "--type=timer", "--state=active", "--plain", "--no-legend", FEED_TIMERS)
    names = {line.split()[0] for line in (listed + active).splitlines() if line.strip()}
    timers = unit_records(sorted(names | set(extra)))
    services = {s["Id"]: s for s in unit_records([t["Unit"] for t in timers if t.get("Unit")])}
    stamp = lambda text: int(text[1:]) if re.fullmatch(r"@\d+", text or "") else 0
    states = {}
    for timer in timers:
        service = services.get(timer.get("Unit", ""), {})
        name = re.sub(r"^kfm-(sql-feed-)?|\.timer$", "", timer["Id"])
        states[name] = {"trigger": stamp(timer.get("LastTriggerUSec")), "exit": stamp(service.get("ExecMainExitTimestamp")),
                        "ok": service.get("Result") == "success", "running": service.get("ActiveState") in {"active", "activating"},
                        "scheduled": timer.get("ActiveState") == "active", "unit": timer.get("Unit", "")}
    return states


CAUSES = [   # what the reason a feed logged says about its source, most specific first
    (r"_LOCK_BUSY", "this PC was busy", "Another job was using the database each time it tried."),
    (r"HTTP_40[13]\b|HTTP_429|RATE_LIMITED|BLOCKED", "its source is refusing us", "The site that publishes this data is turning our requests away."),
    (r"_SHORT\b|_EMPTIED|_SHRANK|_SHIFTED|_EMPTY\b", "its source's list is incomplete", "The site that publishes this data is sending too little of it."),
    (r"HTTP_404|HTTP_5\d\d|PAGE_FAILED|FETCH_FAILED|UNAVAILABLE", "its source is not working", "The site that publishes this data did not supply it."),
]


def last_reason(unit: str) -> str:
    """The reason the feed's last failed run logged, or nothing."""
    for line in reversed(run("journalctl", "--user", "-u", unit, "-n", "60", "-o", "cat", "--no-pager").splitlines()):
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if isinstance(event, dict) and event.get("event") in {"feed_failed", "feed_done"}:
            return str(event.get("reason", ""))
    return ""


def data_date(database: str | None, name: str) -> str | None:
    """The day the feed last confirmed its data: its check date, or the oldest of its lists' dates."""
    if not database:
        return None
    db = sqlite3.connect(f"{Path(database).as_uri()}?mode=ro", uri=True, timeout=2)
    try:
        row = db.execute("SELECT state_json FROM kfm_feed_state WHERE feed=?", (name,)).fetchone()
    finally:
        db.close()
    state = json.loads(row[0]) if row else {}
    days = [state["checked"]] if state.get("checked") else [v for v in state.values() if isinstance(v, str)]
    return min((d for d in days if re.fullmatch(r"\d{4}-\d\d-\d\d", d)), default=None)


def explain_feed(name: str, unit: str, database: str | None, reason=last_reason, dated=data_date) -> tuple[str, str]:
    """An alert's title and body: whether the source or this PC is at fault, and how old the data in use is."""
    title, body, day = f"The {name} feed has missed two runs", "", None
    try:
        why = reason(unit)
        cause = next(((short, long) for pattern, short, long in CAUSES if re.search(pattern, why)), None)
        if cause:
            title, body = f"The {name} feed can't update: {cause[0]}", cause[1] + " "
    except (OSError, subprocess.SubprocessError):
        pass
    try:
        day = dated(database, name)
    except (OSError, ValueError, sqlite3.Error):
        pass
    if day:
        when_ = datetime.strptime(day, "%Y-%m-%d")
        return title, f"{body}The data from {when_:%B} {when_.day}, {when_.year} stays in use until it works again."
    return title, body + "Its last good data stays in use until it works again."


def check_feeds(states: dict, memory: dict, now: datetime, explain=None) -> dict:
    """Two scheduled runs in a row without a success, counting a run only once it can no longer succeed."""
    found = {}
    for name, s in states.items():
        m = memory.setdefault(name, {"trigger": s["trigger"], "good": 0, "missed": 0})
        if s["ok"] and not s["running"] and s["exit"] > m["good"]:
            m.update(good=s["exit"], missed=0, reported=False)
        if s["trigger"] > m["trigger"]:
            if m["good"] < m["trigger"]:
                m["missed"] += 1
            m["trigger"] = s["trigger"]
        failed = (s["trigger"] and m["good"] < s["trigger"] and not s["running"] and not s["ok"]
                  and now.timestamp() - s["trigger"] > RETRY_ROOM)
        # Once reported, only a run that worked ends it: a retry in progress is not a fix.
        if m["missed"] + bool(failed) >= 2 or m.get("reported"):
            m["reported"] = True
            found["feed:" + name] = problem(f"The {name} feed has missed two runs", "Its last good data stays in use until it works again.")
            if explain:
                found["feed:" + name]["explain"] = lambda name=name, unit=s.get("unit", ""): explain(name, unit)
        if not s.get("scheduled", True):
            found["feed-off:" + name] = problem(f"The {name} feed's schedule has stopped", "It will not run again until its timer is started.", after=1800)
    for name in set(memory) - set(states):
        del memory[name]
    return found


# --- Live connection -------------------------------------------------------------------------------

def fetch(url: str):
    request = urllib.request.Request(url, headers={"User-Agent": "reliability-watch"})
    with urllib.request.urlopen(request, timeout=30) as reply:
        return json.loads(reply.read(8 * 1024 * 1024))


def check_live(config: dict, get=fetch) -> dict:
    """Ask the site one small question this PC answers. The site marks its answer stale as soon as it loses the PC,
    and within its 15-minute cache if the PC is connected but not answering."""
    if not config.get("answer_url"):
        return {}
    after = 60 * config.get("live_minutes", 10)
    try:
        # "live" was fetched for this request, "fresh" within the last 15 minutes with the PC still connected.
        if get(config["answer_url"]).get("cache", {}).get("state") in {"live", "fresh"}:
            return {}
        body = "The site is up, but it is not getting answers from this PC."
    except (OSError, ValueError):
        body = "The site did not answer. The site, this PC's internet or its data connection is down."
    return {"live": problem(f"Live data has been unavailable for {after // 60} minutes", body, after=after)}


# --- Drives ----------------------------------------------------------------------------------------

HEALTH = {"SmartFailing": r"<(true|false)>", "SmartNumBadSectors": r"<int64 (-?\d+)>", "SmartNumAttributesFailing": r"<(?:int32 )?(-?\d+)>"}


def drive_health(text: str) -> dict:
    """Bad sectors and failing attributes for each drive in udisks' own listing, which needs no root."""
    drives = {}
    for block in re.split(r"(?=objectpath '/org/freedesktop/UDisks2/drives/|'/org/freedesktop/UDisks2/drives/)", text):
        name = re.match(r"(?:objectpath )?'/org/freedesktop/UDisks2/drives/([^']+)'", block)
        values = {key: m.group(1) for key, pattern in HEALTH.items() if (m := re.search(f"'{key}': {pattern}", block))}
        if name and not values and "'org.freedesktop.UDisks2.Drive':" in block:
            drives.setdefault(name.group(1), None)   # connected, but its health cannot be read
        elif name and values:
            drives[name.group(1)] = {"failing": values.get("SmartFailing") == "true",
                                     "bad": max(0, int(values.get("SmartNumBadSectors", 0))),
                                     "attributes": max(0, int(values.get("SmartNumAttributesFailing", 0)))}
    return drives


def udisks_listing() -> str:
    return run("gdbus", "call", "--system", "--dest", "org.freedesktop.UDisks2", "--object-path", "/org/freedesktop/UDisks2",
               "--method", "org.freedesktop.DBus.ObjectManager.GetManagedObjects")


def check_drives(config: dict, health: dict) -> dict:
    found = {}
    for drive in config.get("drives", []):
        name = drive["name"]
        states = [h for key, h in health.items() if drive["model"] in key]
        state = next((h for h in states if h), None)
        if state is None:
            found["drive:" + name] = UNKNOWN
            if states:
                found["drive-health:" + name] = problem(f"The {name}'s health cannot be read", "It is connected, but reports nothing about its condition.", after=1800)
            else:
                found["drive-gone:" + name] = problem(f"The {name} is not connected", "Its health cannot be read.", after=1800)
        elif state["failing"] or state["attributes"] or state["bad"]:
            what = "It reports that it is failing." if state["failing"] else f"It reports {state['bad']} bad sectors."
            found["drive:" + name] = problem(f"The {name} reports errors", what + " Do not rely on it alone.",
                                             level=state["bad"] + 100000 * (state["failing"] or state["attributes"] > 0))
    return found


# --- Incidents -------------------------------------------------------------------------------------

def notify(title: str, body: str, *, urgent: bool) -> bool:
    try:
        return subprocess.run(["notify-send", "--app-name=KFM", "--urgency=" + ("critical" if urgent else "normal"), title, body],
                              timeout=10, check=False, capture_output=True).returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def settle(found: dict, incidents: dict, unknown: set[str], now: datetime, send=notify) -> list[dict]:
    """Bring the incident list in line with what was found. `unknown` holds the kinds and the
    single incidents that could not be checked, so stay as they are."""
    sent = []

    def tell(key, kind, title, body):
        if not send(title, body, urgent=kind != "fixed"):
            return False
        sent.append({"at": now.isoformat(), "key": key, "kind": kind, "title": title, "body": body})
        return True

    for key, p in found.items():
        entry = incidents.setdefault(key, {"since": now.isoformat(), "told": None})
        entry.pop("clear", None)
        if entry["told"] is None and "explain" in p:   # looked up once, when it is about to be told
            p["title"], p["body"] = p["explain"]()
        if entry["told"] is None or "explain" not in p:
            entry["title"] = p["title"]
        waited = (now - when(entry["since"])).total_seconds()
        if entry["told"] is None:
            if waited >= p["after"] and tell(key, "problem", p["title"], p["body"]):
                entry["told"] = p["level"]
        elif p["level"] > entry["told"] and tell(key, "worse", p["title"] + " (getting worse)", p["body"]):
            entry["told"] = p["level"]
    for key in list(incidents):
        if key in found or key in unknown or key.split(":")[0] in unknown:
            continue
        if incidents[key]["told"] is None or tell(key, "fixed", "Fixed: " + incidents[key]["title"], "No action needed."):
            del incidents[key]
    return sent


def watch(config: dict, state: Path, *, now: datetime | None = None, send=notify, sources: dict | None = None) -> dict:
    now = now or datetime.now(UTC)
    state.mkdir(mode=0o700, parents=True, exist_ok=True)
    book = state / "incidents.json"
    held = read_json(book) if book.exists() else {"incidents": {}, "feeds": {}}
    sources = sources or {
        "backups": lambda: check_backups(config, now),
        "feeds": lambda: check_feeds(feed_states(config.get("timers", [])), held["feeds"], now,
                                     lambda name, unit: explain_feed(name, unit, config.get("feed_state_db"))),
        "live": lambda: check_live(config),
        "drives": lambda: check_drives(config, drive_health(udisks_listing())),
    }
    kinds = {"backups": {"backup-age", "backup-failed", "drive-backup"}, "feeds": {"feed", "feed-off"}, "live": {"live"}, "drives": {"drive", "drive-gone", "drive-health"}}
    found, unknown, errors = {}, set(), {}
    for name, check in sources.items():
        try:
            found.update(check())
        except (OSError, ValueError, KeyError, subprocess.SubprocessError) as error:
            unknown |= kinds[name]
            errors[name] = f"{type(error).__name__}: {error}"[:200]
            found["check:" + name] = problem(f"The {name} check is not working", errors[name], after=3600)
    unknown |= {key for key, p in found.items() if p is UNKNOWN}
    found = {key: p for key, p in found.items() if p is not UNKNOWN}
    sent = settle(found, held["incidents"], unknown, now, send)
    held.update(checked_at=now.isoformat(), errors=errors)
    write_json(book, held)
    if sent:
        with (state / "sent.jsonl").open("a") as log:
            log.writelines(json.dumps(line) + "\n" for line in sent)
    return {"checked_at": now.isoformat(), "open": sorted(k for k, v in held["incidents"].items() if v["told"] is not None),
            "waiting": sorted(k for k, v in held["incidents"].items() if v["told"] is None), "sent": [s["title"] for s in sent], "errors": errors}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--state", type=Path, required=True)
    args = parser.parse_args(argv)
    args.state.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (args.state / "lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        print(json.dumps(watch(read_json(args.config), args.state)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
