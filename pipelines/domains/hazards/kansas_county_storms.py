"""Kansas county storm history: NOAA Storm Events and FEMA disaster declarations by county.

The first hazards dataset built with the county-history pipeline pattern. It joins:

* every Kansas record in the NOAA NCEI Storm Events Database details files for 1950-2025,
  attributed to a current Kansas county; county records (``CZ_TYPE`` C) by county FIPS,
  and forecast-zone records (``CZ_TYPE`` Z) by zone name, because every Kansas public
  forecast zone is one county and carries that county's name;
* every Kansas row of the OpenFEMA Disaster Declarations Summaries (v2), which lists one
  row per declared county (or tribal area, or statewide).

Storm Events coverage changes over time, so counts are not comparable across eras:
1950-1954 holds tornadoes only; 1955-1995 holds tornadoes, thunderstorm wind and hail;
from 1996 the database holds all 48 event types. Damage is in nominal dollars as
reported, not adjusted for inflation, and blank damage means not reported, not zero.

Commands, as in ``kansas_county_history.py``:

  capture  Download the pinned source files and check their SHA-256 digests.
  build    Turn the captured files into the processed dataset (standard library).
  verify   Re-check the committed dataset with the standard library only.

Usage::

    python pipelines/domains/hazards/kansas_county_storms.py capture RAW_DIR
    python pipelines/domains/hazards/kansas_county_storms.py build RAW_DIR
    python pipelines/domains/hazards/kansas_county_storms.py verify
"""

from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import json
import re
import sys
import urllib.request
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DATASET_ID = "kansas-county-storms"
VERSION = "v1"
OUT_DIR = REPO_ROOT / "data/processed/hazards" / DATASET_ID / VERSION
COUNTY_RELEASE = REPO_ROOT / "data/processed/settlements-infrastructure/kansas-county-history/v1"
GENERATOR = "pipelines/domains/hazards/kansas_county_storms.py"
# The pinned file list: URL, file name and SHA-256 of every source file.
CAPTURE_MANIFEST = REPO_ROOT / "data/raw/hazards" / DATASET_ID / "capture-manifest.json"
FIRST_YEAR, LAST_YEAR = 1950, 2025
KANSAS_FIPS = "20"
NCEI_EVENT_URL = "https://www.ncei.noaa.gov/stormevents/eventdetails.jsp?id={}"
NOTABLE_PER_COUNTY = 5

# Event types grouped for county summaries. Every Storm Events type seen in Kansas is
# listed; build stops on a type it does not know, so a new type is a reviewed change.
GROUPS = {
    "tornado": ("Tornado",),
    "hail": ("Hail",),
    "thunderstorm_wind": ("Thunderstorm Wind",),
    "flood": ("Flash Flood", "Flood"),
    "winter": ("Winter Storm", "Winter Weather", "Heavy Snow", "Blizzard", "Ice Storm", "Sleet",
               "Extreme Cold/Wind Chill", "Cold/Wind Chill", "Frost/Freeze", "Freezing Fog"),
    "heat": ("Heat", "Excessive Heat"),
    "drought": ("Drought",),
    "high_wind": ("High Wind", "Strong Wind", "Dust Storm"),
    "wildfire": ("Wildfire",),
    "other": ("Heavy Rain", "Lightning", "Dense Fog", "Funnel Cloud", "Dust Devil"),
}
GROUP_OF = {event_type: group for group, types in GROUPS.items() for event_type in types}
# The years each group can appear in, from NCEI's published collection history.
ERA_NOTE = ("1950-1954 tornado only; 1955-1995 tornado, thunderstorm wind and hail only; "
            "1996 onward all event types")

OUTPUT_FILES = ("county_storm_summary.csv", "county_storm_by_decade.csv", "county_notable_events.csv",
                "fema_declarations.csv", "validation_report.json")
SUMMARY_FIELDS = (["fips", "county", "events", *[f"{g}_events" for g in GROUPS],
                   "deaths_direct", "deaths_indirect", "injuries_direct", "injuries_indirect",
                   "damage_property_usd", "damage_crops_usd", "strongest_tornado", "strongest_tornado_date",
                   "strongest_tornado_event_id", "deadliest_year", "fema_declarations", "fema_major_disasters",
                   "latest_fema_declaration", "latest_fema_date", "latest_fema_title"])
DECADE_FIELDS = ["fips", "county", "decade", "group", "events", "deaths", "injuries", "damage_property_usd"]
NOTABLE_FIELDS = ["fips", "county", "rank", "event_id", "episode_id", "date", "event_type", "magnitude",
                  "deaths", "injuries", "damage_property_usd", "damage_crops_usd", "source_url"]
FEMA_FIELDS = ["disaster_number", "declaration", "declaration_type", "declaration_date", "incident_type",
               "title", "incident_begin", "incident_end", "fips", "designated_area", "programs"]


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


CONTENT_DIGESTS = CAPTURE_MANIFEST.parent / "openfema-content-digests.json"
# OpenFEMA stamps every answer with its run time (metadata.rundate) and every row with
# the dataset's last refresh time (lastRefresh), so the file bytes change on each
# download even when no declaration changed. Those pins carry a content digest
# that leaves both stamps out.
OPENFEMA_VOLATILE_ROW_FIELDS = ("lastRefresh",)


def openfema_content_digest(path: Path) -> str:
    body = json.loads(path.read_text(encoding="utf-8"))
    rows = [{k: v for k, v in row.items() if k not in OPENFEMA_VOLATILE_ROW_FIELDS}
            for row in body["DisasterDeclarationsSummaries"]]
    canonical = json.dumps(rows, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return "sha256:" + hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _pin_matches(path: Path, pin: dict) -> tuple[bool, str]:
    """Compare a downloaded file with its pin; OpenFEMA pins compare content only."""
    if pin.get("content_sha256"):
        actual = openfema_content_digest(path)
        return actual == pin["content_sha256"], actual
    actual = "sha256:" + sha256_file(path)
    return actual == pin["sha256"], actual


def _pins() -> list[dict]:
    pins = json.loads(CAPTURE_MANIFEST.read_text(encoding="utf-8"))["sources"]
    if CONTENT_DIGESTS.exists():
        content = json.loads(CONTENT_DIGESTS.read_text(encoding="utf-8"))["content_sha256"]
        for pin in pins:
            if pin["key"] in content:
                pin["content_sha256"] = content[pin["key"]]
    return pins


def capture(raw_dir: Path) -> None:
    for pin in _pins():
        target = raw_dir / pin["filename"]
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.exists():
            with urllib.request.urlopen(pin["url"], timeout=900) as response:  # noqa: S310 - pinned https URLs
                target.write_bytes(response.read())
        matches, actual = _pin_matches(target, pin)
        if not matches:
            expected = pin.get("content_sha256") or pin["sha256"]
            raise SystemExit(f"{target.name}: {actual} does not match pinned {expected}. "
                             "NCEI reissues Storm Events files under new names and OpenFEMA stamps each "
                             "response with its run time, so review the new file and re-pin.")
        print(f"ok {pin['filename']} {actual}")


def _check_raw(raw_dir: Path) -> list[dict]:
    pins = _pins()
    for pin in pins:
        path = raw_dir / pin["filename"]
        if not path.exists() or not _pin_matches(path, pin)[0]:
            raise SystemExit(f"{path} is missing or differs from the pinned digest; run capture first")
    return pins


# --- parsing ----------------------------------------------------------------------------

DAMAGE = re.compile(r"(\d*\.?\d+|\d+\.)?([KMB]?)\Z")
DAMAGE_SCALE = {"": 1, "K": 1_000, "M": 1_000_000, "B": 1_000_000_000}


def parse_damage(value: str) -> int | None:
    """Whole nominal dollars from an NCEI damage string such as ``10.00K`` or ``.5K``.

    Blank, or a bare unit letter, means not reported (None), which is different from ``0``.
    The leading-dot forms (``.5K``) occur in about 750 Kansas rows from the 1990s.
    """
    text = value.strip().upper()
    match = DAMAGE.fullmatch(text)
    if match is None:
        raise ValueError(f"unreadable damage value {value!r}")
    if match.group(1) is None:
        return None
    try:
        amount = Decimal(match.group(1)) * DAMAGE_SCALE[match.group(2)]
    except InvalidOperation:
        raise ValueError(f"unreadable damage value {value!r}") from None
    return int(amount.quantize(Decimal(1), rounding=ROUND_HALF_UP))


def tornado_rank(scale: str) -> int:
    """F0-F5 and EF0-EF5 as 0-5; EFU (unknown) and blank as -1. The scales differ, but both
    run 0-5 and NCEI uses them in sequence (EF from February 2007)."""
    match = re.fullmatch(r"E?F([0-5])", scale)
    return int(match.group(1)) if match else -1


def _magnitude(row: dict) -> str:
    if row["EVENT_TYPE"] == "Tornado":
        return row["TOR_F_SCALE"]
    if row["MAGNITUDE"]:
        unit = {"Hail": " in"}.get(row["EVENT_TYPE"], " kt")
        return f"{Decimal(row['MAGNITUDE']).normalize():f}{unit}"
    return ""


def _counties() -> dict[str, str]:
    with (COUNTY_RELEASE / "county_versions.csv").open(encoding="utf-8", newline="") as handle:
        return {row["fips"]: row["name"].title().replace("Mcpherson", "McPherson")
                for row in csv.DictReader(handle) if row["end_date"] == "2000-12-31"}


def _read_storm_rows(path: Path) -> list[dict]:
    with gzip.open(path, "rt", encoding="latin-1", newline="") as handle:
        return [row for row in csv.DictReader(handle) if row["STATE_FIPS"] == KANSAS_FIPS]


def _write_csv(path: Path, fields: list[str], rows: list[dict]) -> None:
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


# --- build ------------------------------------------------------------------------------

def build(raw_dir: Path) -> None:
    pins = _check_raw(raw_dir)
    counties = _counties()
    by_name = {name.upper(): fips for fips, name in counties.items()}
    events: list[dict] = []
    unattributed: list[dict] = []
    years_seen: set[int] = set()
    zone_rows = 0
    unknown_types: set[str] = set()
    for pin in pins:
        if pin["key"].startswith("storm_events_"):
            for row in _read_storm_rows(raw_dir / pin["filename"]):
                year = int(row["YEAR"])
                years_seen.add(year)
                if row["EVENT_TYPE"] not in GROUP_OF:
                    unknown_types.add(row["EVENT_TYPE"])
                    continue
                if row["CZ_TYPE"] == "Z":
                    fips = by_name.get(row["CZ_NAME"].strip().upper(), "")
                    zone_rows += 1
                else:
                    fips = f"{KANSAS_FIPS}{int(row['CZ_FIPS']):03d}"
                    if fips not in counties or counties[fips].upper() != row["CZ_NAME"].strip().upper():
                        fips = ""
                record = {
                    "event_id": int(row["EVENT_ID"]),
                    "episode_id": row["EPISODE_ID"],
                    "year": year,
                    "date": f"{row['BEGIN_YEARMONTH'][:4]}-{row['BEGIN_YEARMONTH'][4:]}-{int(row['BEGIN_DAY']):02d}",
                    "event_type": row["EVENT_TYPE"],
                    "group": GROUP_OF[row["EVENT_TYPE"]],
                    "cz_type": row["CZ_TYPE"],
                    "cz_fips": row["CZ_FIPS"],
                    "cz_name": row["CZ_NAME"],
                    "fips": fips,
                    "deaths_direct": int(row["DEATHS_DIRECT"] or 0),
                    "deaths_indirect": int(row["DEATHS_INDIRECT"] or 0),
                    "injuries_direct": int(row["INJURIES_DIRECT"] or 0),
                    "injuries_indirect": int(row["INJURIES_INDIRECT"] or 0),
                    "damage_property": parse_damage(row["DAMAGE_PROPERTY"]),
                    "damage_crops": parse_damage(row["DAMAGE_CROPS"]),
                    "tor_f_scale": row["TOR_F_SCALE"],
                    "magnitude": _magnitude(row),
                }
                (events if fips else unattributed).append(record)
    if unknown_types:
        raise SystemExit(f"unmapped Storm Events types: {sorted(unknown_types)}; add them to GROUPS")
    if years_seen != set(range(FIRST_YEAR, LAST_YEAR + 1)):
        raise SystemExit(f"Storm Events years {min(years_seen)}-{max(years_seen)} with gaps; expected {FIRST_YEAR}-{LAST_YEAR}")
    ids = [e["event_id"] for e in events + unattributed]
    if len(ids) != len(set(ids)):
        raise SystemExit("an EVENT_ID appears twice across the details files")
    events.sort(key=lambda e: (e["fips"], e["date"], e["event_id"]))

    fema_rows = []
    for pin in pins:
        if pin["key"].startswith("openfema_"):
            body = json.loads((raw_dir / pin["filename"]).read_text(encoding="utf-8"))
            fema_rows.extend(body["DisasterDeclarationsSummaries"])
    if len({r["id"] for r in fema_rows}) != len(fema_rows):
        raise SystemExit("OpenFEMA pages overlap")
    declarations = []
    for r in fema_rows:
        if r["state"] != "KS":
            raise SystemExit(f"non-Kansas OpenFEMA row {r['femaDeclarationString']}")
        fips = KANSAS_FIPS + r["fipsCountyCode"]
        if r["fipsCountyCode"] != "000" and fips not in counties:
            raise SystemExit(f"{r['femaDeclarationString']}: unknown county code {fips}")
        programs = [name for name, flag in (("IH", "ihProgramDeclared"), ("IA", "iaProgramDeclared"),
                                            ("PA", "paProgramDeclared"), ("HM", "hmProgramDeclared")) if r[flag]]
        declarations.append({
            "disaster_number": r["disasterNumber"],
            "declaration": r["femaDeclarationString"],
            "declaration_type": r["declarationType"],
            "declaration_date": r["declarationDate"][:10],
            "incident_type": r["incidentType"],
            "title": r["declarationTitle"].strip(),
            "incident_begin": (r["incidentBeginDate"] or "")[:10],
            "incident_end": (r["incidentEndDate"] or "")[:10],
            "fips": fips if r["fipsCountyCode"] != "000" else "",
            "designated_area": r["designatedArea"],
            "programs": ",".join(programs),
        })
    declarations.sort(key=lambda d: (d["declaration_date"], d["disaster_number"], d["fips"], d["designated_area"]))
    # A county can appear twice in one declaration (an amendment adds a program); count it once.
    seen_pairs = set()
    unique_decl = []
    for d in declarations:
        key = (d["declaration"], d["fips"], d["designated_area"])
        if key not in seen_pairs:
            seen_pairs.add(key)
            unique_decl.append(d)
    declarations = unique_decl

    summary, decades, notable = _aggregate(counties, events, declarations)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    _write_csv(OUT_DIR / "county_storm_summary.csv", SUMMARY_FIELDS, summary)
    _write_csv(OUT_DIR / "county_storm_by_decade.csv", DECADE_FIELDS, decades)
    _write_csv(OUT_DIR / "county_notable_events.csv", NOTABLE_FIELDS, notable)
    _write_csv(OUT_DIR / "fema_declarations.csv", FEMA_FIELDS, declarations)
    report = {
        "dataset_id": DATASET_ID,
        "version": VERSION,
        "storm_events_years": [FIRST_YEAR, LAST_YEAR],
        "storm_events_coverage": ERA_NOTE,
        "storm_events_kansas_rows": len(events) + len(unattributed),
        "storm_events_attributed": len(events),
        "storm_events_from_forecast_zones": zone_rows,
        "storm_events_unattributed": len(unattributed),
        "unattributed_examples": [
            {k: e[k] for k in ("event_id", "date", "event_type", "cz_type", "cz_fips", "cz_name")}
            for e in unattributed[:12]],
        "counties": len(summary),
        "fema_declaration_rows": len(declarations),
        "fema_declarations": len({d["declaration"] for d in declarations}),
        "fema_rows_without_county": sum(not d["fips"] for d in declarations),
        "damage_note": "Nominal dollars as reported, not adjusted for inflation; blank damage counts as not reported.",
        "event_counting_note": ("Each Storm Events record is one event in one county or zone, so a tornado "
                                "that crosses three counties counts once in each."),
    }
    (OUT_DIR / "validation_report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    sums = "".join(f"{sha256_file(OUT_DIR / name)}  {name}\n" for name in sorted(OUTPUT_FILES))
    (OUT_DIR / "sha256sums.txt").write_text(sums, encoding="utf-8")
    print(json.dumps({k: report[k] for k in ("storm_events_attributed", "storm_events_unattributed",
                                             "fema_declarations", "fema_declaration_rows")}))


def _aggregate(counties: dict[str, str], events: list[dict], declarations: list[dict]):
    summary, decades, notable = [], [], []
    for fips in sorted(counties):
        name = counties[fips]
        mine = [e for e in events if e["fips"] == fips]
        row = {"fips": fips, "county": name, "events": len(mine)}
        for group in GROUPS:
            row[f"{group}_events"] = sum(e["group"] == group for e in mine)
        for key in ("deaths_direct", "deaths_indirect", "injuries_direct", "injuries_indirect"):
            row[key] = sum(e[key] for e in mine)
        row["damage_property_usd"] = sum(e["damage_property"] or 0 for e in mine)
        row["damage_crops_usd"] = sum(e["damage_crops"] or 0 for e in mine)
        tornadoes = [e for e in mine if e["event_type"] == "Tornado" and tornado_rank(e["tor_f_scale"]) >= 0]
        if tornadoes:
            top = max(tornadoes, key=lambda e: (tornado_rank(e["tor_f_scale"]), e["deaths_direct"] + e["deaths_indirect"],
                                                e["injuries_direct"] + e["injuries_indirect"], -e["event_id"]))
            row.update(strongest_tornado=top["tor_f_scale"], strongest_tornado_date=top["date"],
                       strongest_tornado_event_id=top["event_id"])
        else:
            row.update(strongest_tornado="", strongest_tornado_date="", strongest_tornado_event_id="")
        deaths_by_year: dict[int, int] = {}
        for e in mine:
            deaths_by_year[e["year"]] = deaths_by_year.get(e["year"], 0) + e["deaths_direct"] + e["deaths_indirect"]
        worst = max(deaths_by_year.items(), key=lambda kv: (kv[1], -kv[0]), default=(None, 0))
        row["deadliest_year"] = worst[0] if worst[1] > 0 else ""
        decls = [d for d in declarations if d["fips"] == fips]
        row["fema_declarations"] = len({d["declaration"] for d in decls})
        row["fema_major_disasters"] = len({d["declaration"] for d in decls if d["declaration_type"] == "DR"})
        if decls:
            last = decls[-1]
            row.update(latest_fema_declaration=last["declaration"], latest_fema_date=last["declaration_date"],
                       latest_fema_title=last["title"])
        else:
            row.update(latest_fema_declaration="", latest_fema_date="", latest_fema_title="")
        summary.append(row)

        buckets: dict[tuple[int, str], dict] = {}
        for e in mine:
            key = (e["year"] // 10 * 10, e["group"])
            b = buckets.setdefault(key, {"events": 0, "deaths": 0, "injuries": 0, "damage_property_usd": 0})
            b["events"] += 1
            b["deaths"] += e["deaths_direct"] + e["deaths_indirect"]
            b["injuries"] += e["injuries_direct"] + e["injuries_indirect"]
            b["damage_property_usd"] += e["damage_property"] or 0
        group_order = list(GROUPS)
        for (decade, group) in sorted(buckets, key=lambda k: (k[0], group_order.index(k[1]))):
            decades.append({"fips": fips, "county": name, "decade": decade, "group": group, **buckets[(decade, group)]})

        def weight(e):
            return (e["deaths_direct"] + e["deaths_indirect"], e["injuries_direct"] + e["injuries_indirect"],
                    (e["damage_property"] or 0) + (e["damage_crops"] or 0), -e["event_id"])
        ranked = sorted((e for e in mine if weight(e)[:3] != (0, 0, 0)), key=weight, reverse=True)
        for rank, e in enumerate(ranked[:NOTABLE_PER_COUNTY], start=1):
            notable.append({
                "fips": fips, "county": name, "rank": rank, "event_id": e["event_id"], "episode_id": e["episode_id"],
                "date": e["date"], "event_type": e["event_type"], "magnitude": e["magnitude"],
                "deaths": e["deaths_direct"] + e["deaths_indirect"],
                "injuries": e["injuries_direct"] + e["injuries_indirect"],
                "damage_property_usd": "" if e["damage_property"] is None else e["damage_property"],
                "damage_crops_usd": "" if e["damage_crops"] is None else e["damage_crops"],
                "source_url": NCEI_EVENT_URL.format(e["event_id"]),
            })
    return summary, decades, notable


# --- verify (standard library only) ------------------------------------------------------

def _read(out_dir: Path, name: str) -> list[dict]:
    with (out_dir / name).open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def verify(out_dir: Path = OUT_DIR) -> list[str]:
    """Return a list of problems with the committed dataset; empty means it passes."""
    problems: list[str] = []
    sums_path = out_dir / "sha256sums.txt"
    if not sums_path.exists():
        return [f"{sums_path} is missing"]
    listed = {}
    for line in sums_path.read_text(encoding="utf-8").splitlines():
        digest, name = line.split(maxsplit=1)
        listed[name] = digest
    if sorted(listed) != sorted(OUTPUT_FILES):
        problems.append(f"sha256sums.txt lists {sorted(listed)}, expected {sorted(OUTPUT_FILES)}")
    for name, digest in listed.items():
        path = out_dir / name
        if not path.exists() or sha256_file(path) != digest:
            problems.append(f"{name}: checksum mismatch")
    if problems:
        return problems

    report = json.loads((out_dir / "validation_report.json").read_text(encoding="utf-8"))
    summary = _read(out_dir, "county_storm_summary.csv")
    decades = _read(out_dir, "county_storm_by_decade.csv")
    notable = _read(out_dir, "county_notable_events.csv")
    fema = _read(out_dir, "fema_declarations.csv")
    counties = _counties()

    if [r["fips"] for r in summary] != sorted(counties):
        problems.append("county_storm_summary.csv must have one row per current Kansas county, in FIPS order")
    if sum(int(r["events"]) for r in summary) != report["storm_events_attributed"]:
        problems.append("summary event total disagrees with the validation report")
    if report["storm_events_attributed"] + report["storm_events_unattributed"] != report["storm_events_kansas_rows"]:
        problems.append("attributed plus unattributed events must equal the Kansas rows")
    totals: dict[tuple[str, str], int] = {}
    for d in decades:
        if d["group"] not in GROUPS:
            problems.append(f"{d['fips']} {d['decade']}: unknown group {d['group']!r}")
            continue
        decade = int(d["decade"])
        if not FIRST_YEAR <= decade <= LAST_YEAR or decade % 10:
            problems.append(f"{d['fips']}: decade {decade} out of range")
        if decade < 1990 and d["group"] not in {"tornado", "hail", "thunderstorm_wind"}:
            problems.append(f"{d['fips']} {decade}: {d['group']} predates its 1996 coverage")
        totals[(d["fips"], d["group"])] = totals.get((d["fips"], d["group"]), 0) + int(d["events"])
    for r in summary:
        group_sum = 0
        for group in GROUPS:
            n = int(r[f"{group}_events"])
            group_sum += n
            if n != totals.get((r["fips"], group), 0):
                problems.append(f"{r['fips']}: {group} events {n} disagree with the decade table")
        if group_sum != int(r["events"]):
            problems.append(f"{r['fips']}: event groups do not add up to the total")
        if r["strongest_tornado"] and tornado_rank(r["strongest_tornado"]) < 0:
            problems.append(f"{r['fips']}: strongest tornado {r['strongest_tornado']!r} is not an F/EF rating")
        if int(r["fema_major_disasters"]) > int(r["fema_declarations"]):
            problems.append(f"{r['fips']}: more major disasters than declarations")
    for n in notable:
        if n["fips"] not in counties or not 1 <= int(n["rank"]) <= NOTABLE_PER_COUNTY:
            problems.append(f"notable event {n['event_id']}: bad county or rank")
        if n["source_url"] != NCEI_EVENT_URL.format(n["event_id"]):
            problems.append(f"notable event {n['event_id']}: source link does not match the event id")
        if not FIRST_YEAR <= int(n["date"][:4]) <= LAST_YEAR:
            problems.append(f"notable event {n['event_id']}: date {n['date']} out of range")
    fema_counts: dict[str, set] = {}
    for f in fema:
        if f["fips"]:
            if f["fips"] not in counties:
                problems.append(f"{f['declaration']}: county {f['fips']} is not a current Kansas county")
            fema_counts.setdefault(f["fips"], set()).add(f["declaration"])
        if not re.fullmatch(r"(DR|EM|FM)-\d+-KS", f["declaration"]):
            problems.append(f"{f['declaration']}: malformed declaration id")
    for r in summary:
        if int(r["fema_declarations"]) != len(fema_counts.get(r["fips"], ())):
            problems.append(f"{r['fips']}: FEMA declaration count disagrees with fema_declarations.csv")
    if len(fema) != report["fema_declaration_rows"]:
        problems.append("fema_declarations.csv row count disagrees with the validation report")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest="command", required=True)
    for name in ("capture", "build"):
        cmd = sub.add_parser(name)
        cmd.add_argument("raw_dir", type=Path)
    sub.add_parser("verify")
    args = parser.parse_args(argv)
    if args.command == "capture":
        capture(args.raw_dir)
    elif args.command == "build":
        build(args.raw_dir)
    else:
        problems = verify()
        for problem in problems:
            print(problem, file=sys.stderr)
        if problems:
            return 1
        print(f"verified {OUT_DIR.relative_to(REPO_ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
