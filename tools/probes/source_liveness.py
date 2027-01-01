#!/usr/bin/env python3
"""Check the source sunset calendar and, optionally, every pinned capture URL.

Offline (default, no network): validates ``data/registry/source_lifecycle.yaml``,
confirms that every URL pinned in a ``data/raw/**/capture-manifest.json`` belongs
to a calendar entry, and warns about announced dates that fall within the
calendar's ``warn_days`` while the entry's action is still open. It also says
which yearly tables have a new year to look for (``yearly_tables``).

Live (``--live``): also sends a HEAD request (falling back to a one-byte GET) to
every pinned URL and reports any that no longer answer. A missing file is an
error only for an entry whose status says the file should still be there.

Released datasets never change because of this report. It tells maintainers
which future captures need a new version, and when.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import glob
import json
import sys
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Callable
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

import yaml

REPO_ROOT = Path(__file__).resolve().parents[2]
CALENDAR = Path("data/registry/source_lifecycle.yaml")
MANIFEST_GLOB = "data/raw/*/*/capture-manifest.json"
STATUSES = {"active", "rolling_edition", "superseded", "sunsetting", "retired", "watch"}
ACTION_STATUSES = {"none", "open", "done"}
DATE_FIELDS = ("degradation_starts", "sunset_date", "expected_change", "checked_on")
DATE_BASES = {"published", "usual", "none"}
YEARLY_FIELDS = ("table", "title", "last_year", "next_year", "look_on", "date_basis", "dates_page", "checked_on")
USER_AGENT = "kfm-source-liveness/1"


def _as_date(value: Any) -> date:
    if isinstance(value, date):
        return value
    return date.fromisoformat(str(value))


def load_calendar(root: Path) -> dict[str, Any]:
    with (root / CALENDAR).open(encoding="utf-8") as handle:
        return yaml.safe_load(handle)


def load_pins(root: Path) -> list[dict[str, str]]:
    pins = []
    for path in sorted(glob.glob(str(root / MANIFEST_GLOB))):
        rel = Path(path).relative_to(root).as_posix()
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        for source in data.get("sources", []):
            url = source.get("url")
            if url:
                pins.append({"manifest": rel, "key": str(source.get("key", "")), "url": url})
    return pins


def match_entry(url: str, entries: list[dict[str, Any]]) -> dict[str, Any] | None:
    """Longest url_prefix wins; otherwise the first prefix-free entry with the same host."""
    best = None
    for entry in entries:
        prefix = entry.get("url_prefix")
        if prefix and url.startswith(prefix) and (best is None or len(prefix) > len(best["url_prefix"])):
            best = entry
    if best:
        return best
    host = urlsplit(url).hostname
    for entry in entries:
        if entry.get("host") == host and not entry.get("url_prefix"):
            return entry
    return None


def check_yearly_tables(tables: list[dict[str, Any]], source_ids: set[str], today: date, errors: list[str], notes: list[str]) -> None:
    """A table whose day has come is a note, never a failure: the publisher may be late."""
    seen: set[str] = set()
    for row in tables:
        name = row.get("table", "<missing table>")
        missing = [field for field in YEARLY_FIELDS if field not in row]
        errors.extend(f"{name}: missing {field}" for field in missing)
        if name in seen:
            errors.append(f"{name}: listed twice in yearly_tables")
        seen.add(name)
        if missing:
            continue
        if row["next_year"] != row["last_year"] + 1:
            errors.append(f"{name}: next_year must follow last_year")
        if row["date_basis"] not in DATE_BASES:
            errors.append(f"{name}: unknown date_basis {row['date_basis']!r}")
        if "source" in row and row["source"] not in source_ids:
            errors.append(f"{name}: unknown source {row['source']!r}")
        try:
            look_on = _as_date(row["look_on"])
            _as_date(row["checked_on"])
        except ValueError:
            errors.append(f"{name}: look_on and checked_on must be YYYY-MM-DD dates")
            continue
        if look_on <= today:
            notes.append(f"{name}: look for {row['next_year']} now, see {row['dates_page']}")


def check_calendar(calendar: dict[str, Any], pins: list[dict[str, str]], root: Path, today: date) -> dict[str, list[str]]:
    errors: list[str] = []
    warnings: list[str] = []
    notes: list[str] = []
    entries = calendar.get("sources") or []
    warn_days = int(calendar.get("warn_days", 60))
    seen: set[str] = set()

    for entry in entries:
        eid = entry.get("id", "<missing id>")
        for field in ("id", "title", "status", "action_status", "checked_on"):
            if field not in entry:
                errors.append(f"{eid}: missing {field}")
        if eid in seen:
            errors.append(f"{eid}: duplicate id")
        seen.add(eid)
        status = entry.get("status")
        if status not in STATUSES:
            errors.append(f"{eid}: unknown status {status!r}")
        if entry.get("action_status") not in ACTION_STATUSES:
            errors.append(f"{eid}: unknown action_status {entry.get('action_status')!r}")
        dates: dict[str, date] = {}
        for field in DATE_FIELDS:
            if field in entry:
                try:
                    dates[field] = _as_date(entry[field])
                except ValueError:
                    errors.append(f"{eid}: {field} is not a YYYY-MM-DD date")
        if status == "sunsetting" and "sunset_date" not in entry:
            errors.append(f"{eid}: sunsetting entries need a sunset_date")
        if status in {"superseded", "sunsetting", "retired"} and not entry.get("replacement"):
            errors.append(f"{eid}: {status} entries need a replacement")
        for use in entry.get("used_by") or []:
            manifest = use.get("manifest")
            if manifest and not (root / manifest).is_file():
                errors.append(f"{eid}: used_by manifest not found: {manifest}")

        used = bool(entry.get("used_by"))
        for field in ("degradation_starts", "sunset_date", "expected_change"):
            when = dates.get(field)
            if not when or not used:
                continue
            days = (when - today).days
            label = field.replace("_", " ")
            if entry.get("action_status") == "open" and days <= warn_days:
                if days < 0:
                    warnings.append(f"{eid}: {label} {when} passed {-days} days ago and the action is still open")
                else:
                    warnings.append(f"{eid}: {label} {when} is in {days} days and the action is still open")
            elif 0 <= days <= warn_days:
                notes.append(f"{eid}: {label} {when} is in {days} days (action {entry.get('action_status')})")
        if "checked_on" in dates and (today - dates["checked_on"]).days > 180 and status != "retired":
            warnings.append(f"{eid}: last checked {dates['checked_on']}, more than 180 days ago")

    check_yearly_tables(calendar.get("yearly_tables") or [], seen, today, errors, notes)

    for pin in pins:
        entry = match_entry(pin["url"], entries)
        if entry is None:
            errors.append(f"{pin['manifest']} {pin['key']}: no calendar entry covers {urlsplit(pin['url']).hostname}")
        elif not any(use.get("manifest") == pin["manifest"] for use in entry.get("used_by") or []):
            errors.append(f"{entry['id']}: covers a pin in {pin['manifest']} but does not list it in used_by")
    return {"errors": errors, "warnings": warnings, "notes": notes}


def probe_url(url: str, timeout: int = 40) -> str:
    """Return the HTTP status as text, or the error class name."""
    def _open(method: str) -> str:
        headers = {"User-Agent": USER_AGENT}
        if method == "GET":
            headers["Range"] = "bytes=0-0"
        with urlopen(Request(url, method=method, headers=headers), timeout=timeout) as response:
            return str(response.status)
    try:
        return _open("HEAD")
    except HTTPError as exc:
        if exc.code not in (403, 405, 501):
            return str(exc.code)
    except (URLError, TimeoutError, OSError) as exc:
        return type(exc).__name__
    try:
        return _open("GET")
    except HTTPError as exc:
        return str(exc.code)
    except (URLError, TimeoutError, OSError) as exc:
        return type(exc).__name__


def _expected_gone(entry: dict[str, Any], today: date) -> bool:
    """A missing file is expected only once its lifecycle says it should be."""
    if entry.get("expected_gone") or entry.get("status") == "retired":
        return True
    if entry.get("status") == "sunsetting":
        starts = entry.get("degradation_starts") or entry.get("sunset_date")
        try:
            return starts is not None and today >= _as_date(starts)
        except ValueError:
            return False
    return False


def check_live(calendar: dict[str, Any], pins: list[dict[str, str]], probe: Callable[[str], str], workers: int = 6, today: date | None = None) -> dict[str, Any]:
    today = today or date.today()
    entries = calendar.get("sources") or []
    urls = sorted({pin["url"] for pin in pins})
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        results = dict(zip(urls, pool.map(probe, urls)))
    errors: list[str] = []
    notes: list[str] = []
    by_entry: dict[str, dict[str, int]] = {}
    for url, result in results.items():
        entry = match_entry(url, entries) or {"id": "<uncovered>", "status": "active"}
        tally = by_entry.setdefault(entry["id"], {"ok": 0, "gone": 0})
        if result in ("200", "206"):
            tally["ok"] += 1
            continue
        tally["gone"] += 1
        expected = _expected_gone(entry, today)
        message = f"{entry['id']}: {result} {url}"
        if expected:
            notes.append(message + " (expected)")
        elif entry.get("status") == "rolling_edition":
            errors.append(message + " (rolling edition moved on: update the calendar entry)")
        else:
            errors.append(message)
    return {"probed": len(urls), "by_entry": by_entry, "errors": errors, "notes": notes}


def main(argv: list[str] | None = None, probe: Callable[[str], str] = probe_url) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--root", type=Path, default=REPO_ROOT)
    parser.add_argument("--today", type=date.fromisoformat, default=date.today())
    parser.add_argument("--live", action="store_true", help="probe every pinned capture URL")
    parser.add_argument("--strict", action="store_true", help="fail on warnings too")
    parser.add_argument("--json", type=Path, help="write the full report here")
    args = parser.parse_args(argv)

    calendar = load_calendar(args.root)
    pins = load_pins(args.root)
    report: dict[str, Any] = {"today": args.today.isoformat(), "pins": len(pins)}
    report["calendar"] = check_calendar(calendar, pins, args.root, args.today)
    if args.live:
        report["live"] = check_live(calendar, pins, probe, today=args.today)

    errors = report["calendar"]["errors"] + report.get("live", {}).get("errors", [])
    warnings = report["calendar"]["warnings"]
    notes = report["calendar"]["notes"] + report.get("live", {}).get("notes", [])
    for label, items in (("ERROR", errors), ("WARN", warnings), ("NOTE", notes)):
        for item in items:
            print(f"{label} {item}")
    live = report.get("live")
    summary = f"source-liveness: {len(calendar.get('sources') or [])} calendar entries, {len(pins)} pins"
    if live:
        summary += f", {live['probed']} URLs probed"
    print(f"{summary}; {len(errors)} errors, {len(warnings)} warnings")
    if args.json:
        args.json.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    if errors or (args.strict and warnings):
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
