"""Royce-number crosswalk: one record per numbered cession area, joining

  * the Forest Service cession polygon and its attributes,
  * the Library of Congress plate the area is drawn on,
  * the Kappler page of each treaty, and
  * the treaty text,

on the Royce number and the instrument date. Every disagreement between the
sources is reported, never silently repaired.

Usage::

    python royce_crosswalk.py RECORDS.ndjson INSTRUMENTS.json OUT.json

``RECORDS`` holds Forest Service cession rows, one JSON object a line, either
bare or as ``{"values": {...}}``. ``INSTRUMENTS`` is the hand-read table of
treaties and acts (``kfm-land-instruments/v1``). Standard library only.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from internal_release import (
    BANNER,
    canonical,
    read_lines,
    require_internal,
    write_bytes,
)

FORMAT = "kfm-royce-crosswalk/v1"
INSTRUMENT_FORMAT = "kfm-land-instruments/v1"
SLOTS = range(1, 7)
# The HathiTrust scan of Kappler vol. 2 used by the Forest Service links numbers
# its images eight ahead of the printed pages.
KAPPLER_SCAN = "uc1.31210003349790"
KAPPLER_OFFSET = 8
EFFECTS = {
    "ceded", "ceded_in_trust", "reserved", "assigned", "recognized", "transferred", "promised",
    "claim_released", "allotment_provided", "sale_authorized", "terms_changed", "named",
}


def split(text: str | None) -> list[str]:
    return [part.strip() for part in (text or "").split(";") if part.strip()]


def kappler_page(url: str | None) -> int | None:
    """Printed Kappler page behind a HathiTrust link to the known scan."""
    if not url or KAPPLER_SCAN not in url:
        return None
    match = re.search(r"seq(?:=|%3D)(\d+)", url)
    return int(match.group(1)) - KAPPLER_OFFSET if match else None


def load_instruments(path: Path) -> list[dict]:
    document = require_internal(json.loads(path.read_text(encoding="utf-8")), str(path))
    if document.get("format") != INSTRUMENT_FORMAT:
        raise ValueError(f"{path} is not {INSTRUMENT_FORMAT}")
    instruments = document["instruments"]
    for identifier, count in Counter(item["id"] for item in instruments).items():
        if count > 1:
            raise ValueError(f"instrument {identifier} is listed {count} times")
    for item in instruments:
        for tract in item["tracts"]:
            unknown = set(tract["effects"]) - EFFECTS
            if unknown or not tract["effects"]:
                raise ValueError(f"{item['id']} area {tract['royce']}: bad effects {sorted(unknown)}")
    return instruments


def source_dates(row: dict) -> list[dict]:
    found = []
    for slot in SLOTS:
        date = row.get(f"cessdate{slot}")
        if date:
            found.append({
                "date": date,
                "royce_schedule_url": row.get(f"date{slot}link_royce_schedule"),
                "kappler_url": row.get(f"date{slot}link_kappler_treaty"),
            })
    return found


def build(rows: list[dict], instruments: list[dict], state: str = "KS") -> dict:
    tracts: dict[tuple[str, str], list[tuple[dict, dict]]] = {}
    for item in instruments:
        for tract in item["tracts"]:
            tracts.setdefault((tract["royce"], item["date"]), []).append((item, tract))
    used, issues, areas = set(), [], []
    for row in rows:
        if state not in split(row.get("state")):
            continue
        number, events = str(row["cessnum"]), []

        def issue(code: str, detail: str, date: str | None = None) -> None:
            issues.append({"royce": number, "date": date, "code": code, "detail": detail})

        for entry in source_dates(row):
            joined = tracts.get((number, entry["date"]), [])
            if not joined:
                issue("NO_INSTRUMENT", "the Forest Service lists this date but no instrument is joined to it", entry["date"])
            linked_page = kappler_page(entry["kappler_url"])
            pages = {item["kappler_page"] for item, _ in joined if item["kappler_page"]}
            if linked_page and pages and linked_page not in pages:
                issue("KAPPLER_PAGE_MISMATCH",
                      f"the Forest Service link opens page {linked_page}; the treaty is on page {min(pages)}", entry["date"])
            for item, tract in joined:
                used.add((number, entry["date"]))
                events.append({
                    "date": entry["date"], "instrument_id": item["id"], "instrument": item["title"], "kind": item["kind"],
                    "effects": tract["effects"], "nation": tract["nation"], "basis": tract.get("basis"),
                    "text_url": item["text_url"], "text_read": item["text_read"], "stat": item["stat"],
                    "kappler_page": item["kappler_page"], "royce_schedule_url": entry["royce_schedule_url"],
                    "kappler_url_as_published": entry["kappler_url"],
                })
        plates = [{"name": row.get(f"mapname{slot}"), "url": row.get(f"mapurl{slot}")}
                  for slot in SLOTS if row.get(f"mapname{slot}")]
        if not plates:
            issue("NO_PLATE", "no Library of Congress plate is listed")
        counties = [part[3:] for part in split(row.get("statecounty")) if part.startswith(f"{state}:")]
        areas.append({
            "royce": number, "nations_as_printed": split(row.get("schdtrb")),
            "present_day_nations_as_listed": split(row.get("presdaytrb")),
            "states": split(row.get("state")), "counties_as_listed": counties, "plates": plates,
            "events": sorted(events, key=lambda event: (event["date"], event["instrument_id"])),
        })
    for (number, date) in sorted(set(tracts) - used):
        issues.append({"royce": number, "date": date, "code": "NOT_IN_FOREST_SERVICE_ROWS",
                       "detail": "an instrument names this area and date but the Forest Service rows do not"})
    areas.sort(key=lambda area: int(area["royce"]))
    issues.sort(key=lambda item: (int(item["royce"]), item["date"] or "", item["code"]))
    return {"format": FORMAT, **BANNER, "areas": areas, "issues": issues,
            "issue_counts": dict(sorted(Counter(item["code"] for item in issues).items()))}


def outline_disagrees(listed: list[str], touched: list[str]) -> bool:
    """True when the source lists counties and the outline touches none of them, or touches no county at all."""
    return bool(listed) and not set(listed) & set(touched)


def outline_issues(areas: list[dict], outlines: Path, counties: Path) -> list[dict]:
    """Areas whose outline touches none of the counties the source lists for them.

    Needs ``shapely`` (operator tool). ``counties`` is the released county-history GeoJSON; the versions
    in force at its end are today's counties.
    """
    from shapely.geometry import shape

    features = json.loads(counties.read_text(encoding="utf-8"))["features"]
    last = max(feature["properties"]["end_date"] for feature in features)
    today: dict[str, object] = {}
    for feature in features:
        if feature["properties"]["end_date"] == last:
            today[feature["properties"]["name"].title().replace("Mcpherson", "McPherson")] = shape(feature["geometry"])
    drawn = {}
    for row in read_lines(outlines):
        values = row.get("values", row)
        geometry = values["geometry_geojson"]
        drawn[values["cessnum"]] = shape(json.loads(geometry) if isinstance(geometry, str) else geometry).buffer(0)
    issues = []
    for area in areas:
        listed = [name for name in area["counties_as_listed"] if name in today]
        touched = sorted(name for name, county in today.items()
                         if county.intersection(drawn[area["royce"]]).area > 0.01 * min(county.area, drawn[area["royce"]].area))
        if outline_disagrees(listed, touched):
            issues.append({"royce": area["royce"], "date": None, "code": "OUTLINE_COUNTY_MISMATCH",
                           "detail": f"the outline lies in {', '.join(touched) or 'no Kansas county of today'}; the source lists {', '.join(listed)}"})
    return issues


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("records", type=Path)
    parser.add_argument("instruments", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--outlines", type=Path, help="Forest Service outlines, to check against --counties")
    parser.add_argument("--counties", type=Path, help="county-history boundaries GeoJSON")
    args = parser.parse_args(argv)
    if bool(args.outlines) != bool(args.counties):
        parser.error("--outlines and --counties go together")
    rows = [row.get("values", row) for row in read_lines(args.records)]
    result = build(rows, load_instruments(args.instruments))
    if args.outlines:
        result["issues"] += outline_issues(result["areas"], args.outlines, args.counties)
        result["issue_counts"] = dict(sorted(Counter(item["code"] for item in result["issues"]).items()))
    write_bytes(args.out, canonical(result))
    print(f"{len(result['areas'])} areas, {sum(len(a['events']) for a in result['areas'])} joined events, "
          f"issues: {result['issue_counts'] or 'none'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
