"""Build the small, read-only database of summaries the public website may ask for.

The pipeline PC refreshes aggregate products (road work, satellite fire detections, wells by county) and
a crime and justice snapshot on their own timers. This job reads their newest verified editions, keeps
only the reviewed fields named in PRODUCTS, works out a few plain findings, remembers how each headline
number changed, and replaces one SQLite file in a single rename. It downloads nothing and never writes to
its inputs. A source that is missing or malformed keeps its previous edition, marked stale.

    python3 -m tools.local_data.site_products --domain-root DIR --crime-db FILE --output FILE

Adding a product here does not publish it. The website reads only this file, through its own allowlisted
dataset, and a product stays out until its fields, terms and wording have been reviewed.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from contextlib import closing
from datetime import datetime, timezone
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import tempfile
import zlib
from typing import Any, Callable, NamedTuple

FORMAT = "kfm-site-products-v1"
MAX_PRODUCT_BYTES = 64 * 1024 * 1024
HISTORY_LIMIT = 1000
COUNTIES = (
    "Allen Anderson Atchison Barber Barton Bourbon Brown Butler Chase Chautauqua Cherokee Cheyenne Clark Clay "
    "Cloud Coffey Comanche Cowley Crawford Decatur Dickinson Doniphan Douglas Edwards Elk Ellis Ellsworth Finney "
    "Ford Franklin Geary Gove Graham Grant Gray Greeley Greenwood Hamilton Harper Harvey Haskell Hodgeman Jackson "
    "Jefferson Jewell Johnson Kearny Kingman Kiowa Labette Lane Leavenworth Lincoln Linn Logan Lyon McPherson Marion "
    "Marshall Meade Miami Mitchell Montgomery Morris Morton Nemaha Neosho Ness Norton Osage Osborne Ottawa Pawnee "
    "Phillips Pottawatomie Pratt Rawlins Reno Republic Rice Riley Rooks Rush Russell Saline Scott Sedgwick Seward "
    "Shawnee Sheridan Sherman Smith Stafford Stanton Stevens Sumner Thomas Trego Wabaunsee Wallace Washington "
    "Wichita Wilson Woodson Wyandotte"
).split()
COUNTY_BY_KEY = {name.lower(): name for name in COUNTIES}
COUNTY_BY_FIPS = {f"20{2 * i + 1:03d}": name for i, name in enumerate(COUNTIES)}


class ProductError(ValueError):
    """An input that cannot be shown as it stands."""


class Finding(NamedTuple):
    label: str
    value: float | int | str
    unit: str = ""
    note: str = ""
    # The period this number describes. Set it to keep the number in the product's history.
    period: str | None = None


class Edition(NamedTuple):
    rows: list[dict[str, Any]]
    findings: list[Finding]
    period: str
    retrieved_at: str
    identity: str
    stale: bool = False


class Product(NamedTuple):
    id: str
    title: str
    topic: str
    provider: str
    url: str
    cadence: str
    note: str
    columns: tuple[tuple[str, str], ...]
    source: str
    build: Callable[[Any], Edition]


def county(value: Any) -> str | None:
    """The county's usual spelling, or None when the source names no Kansas county."""
    key = re.sub(r"\s+county$", "", str(value or "").strip(), flags=re.I).lower()
    # The KBI writes "Mc Pherson".
    return COUNTY_BY_KEY.get(re.sub(r"^mc\s+", "mc", key))


def number(value: Any) -> float | int:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ProductError("NUMBER_EXPECTED")
    return value


def iso_date(value: Any) -> str:
    text = str(value or "")
    if re.fullmatch(r"\d{8}", text):
        text = f"{text[:4]}-{text[4:6]}-{text[6:]}"
    text = text[:10]
    try:
        datetime.strptime(text, "%Y-%m-%d")
    except ValueError as error:
        raise ProductError("DATE_EXPECTED") from error
    return text


def moment(value: Any) -> datetime:
    try:
        at = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError as error:
        raise ProductError("TIME_EXPECTED") from error
    if at.tzinfo is None:
        raise ProductError("TIME_EXPECTED")
    return at


def plain(value: Any) -> str:
    return str(value or "").replace("-", " ").replace("_", " ").strip()


# --- Aggregate products from the domain pipelines -------------------------------------------------


class DomainInput(NamedTuple):
    product: dict[str, Any]
    retrieved_at: str
    sha256: str
    stale: bool = False

    def edition(self, rows: list[dict[str, Any]], findings: list[Finding], period: str) -> Edition:
        return Edition(rows, findings, period, self.retrieved_at, self.sha256, self.stale)


def read_domain(root: Path, name: str) -> DomainInput:
    try:
        latest = json.loads((root / "latest" / f"{name}.json").read_text())
    except (OSError, ValueError) as error:
        raise ProductError("SOURCE_MISSING") from error
    # Smoke reports "empty" when the file was read and shows none over Kansas: that is an answer.
    attempt = latest.get("attempt") or {}
    receipt = attempt if attempt.get("state") in ("data", "empty") else latest.get("lastSuccess") or {}
    # "no_action" means the source was checked and had not changed. Any other state is a failed attempt.
    stale = attempt.get("state") not in ("data", "empty", "no_action")
    path, digest = receipt.get("productPath"), receipt.get("sha256")
    if not path or not digest or not receipt.get("finishedAt"):
        raise ProductError("SOURCE_MISSING")
    file = (root / path).resolve()
    if not file.is_relative_to(root.resolve()):
        raise ProductError("SOURCE_PATH_INVALID")
    try:
        if file.stat().st_size > MAX_PRODUCT_BYTES:
            raise ProductError("SOURCE_TOO_LARGE")
        content = file.read_bytes()
        with gzip.open(file) as stream:
            body = stream.read(MAX_PRODUCT_BYTES + 1)
    except (OSError, EOFError, zlib.error) as error:
        raise ProductError("SOURCE_MISSING") from error
    if len(body) > MAX_PRODUCT_BYTES:
        raise ProductError("SOURCE_TOO_LARGE")
    if digest not in (hashlib.sha256(content).hexdigest(), hashlib.sha256(body).hexdigest()):
        raise ProductError("SOURCE_CHECKSUM")
    try:
        product = json.loads(body)["product"]
    except (KeyError, TypeError, ValueError) as error:
        raise ProductError("SOURCE_SHAPE") from error
    if not isinstance(product, dict) or not isinstance(product.get("rows"), list):
        raise ProductError("SOURCE_SHAPE")
    return DomainInput(product, receipt["finishedAt"], digest, stale)


def fires(data: DomainInput) -> Edition:
    start, end = (iso_date(v) for v in data.product["metadata"]["source_date_range"])
    rows = [{
        "date": iso_date(r["acquisition_date"]), "time_utc": f"{r['acquisition_time_utc'][:2]}:{r['acquisition_time_utc'][2:]}",
        "latitude": round(number(r["latitude"]), 3), "longitude": round(number(r["longitude"]), 3),
        "power_mw": number(r["frp_mw"]), "confidence": r["confidence"],
        "seen": {"D": "Day", "N": "Night"}.get(r["daynight"]),
    } for r in data.product["rows"]]
    rows.sort(key=lambda r: (r["date"], r["time_utc"]), reverse=True)
    findings = [Finding("Heat detections in the file", len(rows), "detections",
                        "One fire can be detected several times. Farm burns, flares and hot roofs can count too.", end)]
    if rows:
        day, count = Counter(r["date"] for r in rows).most_common(1)[0]
        findings.append(Finding("Busiest day", day, "", f"{count} detections"))
        top = max(rows, key=lambda r: r["power_mw"])
        findings.append(Finding("Strongest detection", top["power_mw"], "MW", f"{top['date']} at {top['time_utc']} UTC"))
    return data.edition(rows, findings, f"{start} to {end}")


def smoke(data: DomainInput) -> Edition:
    day = iso_date(data.product["metadata"]["analysis_date"])
    count = len(data.product["rows"])
    # Shapes stay on the PC. The answer here is only whether analysts drew smoke over Kansas.
    return data.edition([{"date": day, "smoke_areas": count}],
                        [Finding("Smoke areas drawn over Kansas", count, "areas",
                                 "Smoke high in the air. It says nothing about air quality at the ground.", day)], day)


def road_events(data: DomainInput) -> Edition:
    updated = data.product["metadata"]["feed_updated_at"]
    now, day = moment(updated), iso_date(updated)
    events = [({
        "road": ", ".join(r["road_names"] or []) or None, "direction": plain(r["direction"]) or None,
        "type": plain(r["event_type"]), "impact": plain(r["vehicle_impact"]) or "not stated",
        "starts": iso_date(r["start_date"]), "ends": iso_date(r["end_date"]) if r.get("end_date") else None,
    }, moment(r["start_date"]), moment(r["end_date"]) if r.get("end_date") else None) for r in data.product["rows"]]
    events.sort(key=lambda e: (e[0]["impact"] != "all lanes closed", e[0]["road"] or "~", e[0]["starts"]))
    rows = [row for row, _, _ in events]
    # The table shows dates, but the counts use exact times.
    under_way = [row for row, starts, ends in events if starts <= now and (ends is None or ends > now)]
    closed = sum(r["impact"] == "all lanes closed" for r in under_way)
    findings = [
        Finding("Road events under way", len(under_way), "events",
                "Each direction of a road is its own event.", day),
        Finding("With all lanes closed", closed, "events", "", day),
        Finding("Still to start", sum(starts > now for _, starts, _ in events), "events"),
    ]
    roads = Counter(r["road"] for r in under_way if r["road"])
    if roads:
        road, count = roads.most_common(1)[0]
        findings.append(Finding("Road with the most events", road, "", f"{count} under way"))
    return data.edition(rows, findings, day)


def drought_resilience(data: DomainInput) -> Edition:
    rows = [{
        "county": county(r["county"]), "drought_area_pct": number(r["area_d1_or_worse_pct"]),
        "severe_area_pct": number(r["area_d2_or_worse_pct"]), "drought_people_pct": number(r["population_d1_or_worse_pct"]),
        "resilience_score": round(number(r["community_resilience_score"]), 1), "resilience_rating": r["community_resilience_rating"],
    } for r in data.product["rows"]]
    if len(rows) != 105 or any(r["county"] is None for r in rows):
        raise ProductError("COUNTIES_INCOMPLETE")
    dates = {iso_date(r["map_date"]) for r in data.product["rows"]}
    if len(dates) != 1:
        raise ProductError("MIXED_EDITIONS")
    day = dates.pop()
    rows.sort(key=lambda r: (-r["drought_area_pct"], r["county"]))
    low = [r for r in rows if r["drought_area_pct"] >= 50 and "Low" in r["resilience_rating"]]
    findings = [
        Finding("Counties with any drought", sum(r["drought_area_pct"] > 0 for r in rows), "of 105", "Moderate drought (D1) or worse.", day),
        Finding("Counties with severe drought", sum(r["severe_area_pct"] > 0 for r in rows), "of 105", "Severe drought (D2) or worse.", day),
        Finding("Mostly in drought and rated low for resilience", len(low), "counties",
                "FEMA's rating is a general one. It does not measure recovery from this drought."),
    ]
    return data.edition(rows, findings, day)


def wells(data: DomainInput) -> Edition:
    rows, unplaced = [], 0
    for r in data.product["rows"]:
        name = county(r["county"])
        if name is None:
            unplaced += r["completionRecords"]
            continue
        rows.append({"county": name, "wells_recorded": number(r["completionRecords"]),
                     "median_depth_ft": r["medianCompletedDepthFt"], "deepest_ft": r["maximumCompletedDepthFt"]})
    if len(rows) < 100:
        raise ProductError("COUNTIES_INCOMPLETE")
    rows.sort(key=lambda r: -r["wells_recorded"])
    retrieved = iso_date(data.product["sourceReceipts"][0]["retrievedAt"])
    deep = max((r for r in rows if r["median_depth_ft"] is not None), key=lambda r: r["median_depth_ft"])
    note = f"{unplaced:,} more name no Kansas county." if unplaced else ""
    return data.edition(rows, [
        Finding("Water well records", sum(r["wells_recorded"] for r in rows), "records",
                ("Drillers' completion reports, not a count of wells in use. " + note).strip(), retrieved),
        Finding("County with the most", rows[0]["county"], "", f"{rows[0]['wells_recorded']:,} records"),
        Finding("Deepest typical well", deep["county"], "", f"half are deeper than {deep['median_depth_ft']:,.0f} ft"),
    ], f"Records retrieved {retrieved}")


def minerals(data: DomainInput) -> Edition:
    rows = [{"county": county(r["county"]), "mineral": r["sourcePrimaryCommodityList"] or "not stated",
             "records": number(r["sourceOccurrenceRecords"])} for r in data.product["rows"]]
    rows.sort(key=lambda r: (-r["records"], r["county"] or "~"))
    kinds: Counter[str] = Counter()
    for r in rows:
        kinds[r["mineral"]] += r["records"]
    top, count = kinds.most_common(1)[0]
    retrieved = iso_date(data.product["sourceReceipts"][0]["retrievedAt"])
    return data.edition(rows, [
        Finding("Mineral sites on record", sum(kinds.values()), "records", "A record is not proof of an active mine.", retrieved),
        Finding("Most common mineral", top, "", f"{count} records"),
        Finding("Counties with a record", len({r["county"] for r in rows if r["county"]}), "of 105"),
    ], f"Records retrieved {retrieved}")


def wetlands(data: DomainInput) -> Edition:
    area: defaultdict[str, float] = defaultdict(float)
    for r in data.product["rows"]:
        for kind, value in r["areaKm2ByWetlandType"].items():
            area[kind] += number(value)
    if not area:
        raise ProductError("SOURCE_SHAPE")
    total = sum(area.values())
    rows = [{"wetland_type": kind, "square_miles": round(value / 2.589988110336, 1), "share_pct": round(100 * value / total, 1)}
            for kind, value in sorted(area.items(), key=lambda item: -item[1])]
    changed = iso_date(data.product["tableLastChange"])
    return data.edition(rows, [
        Finding("Mapped wetlands and water", round(total / 2.589988110336), "square miles", "Lakes, ponds and rivers are included.", changed),
        Finding("Largest type", rows[0]["wetland_type"], "", f"{rows[0]['share_pct']}% of the mapped area"),
    ], f"Map updated {changed}")


def critical_habitat(data: DomainInput) -> Edition:
    merged: dict[tuple[str, str], dict[str, Any]] = {}
    for r in data.product["rows"]:
        merged[(r["commonName"], r["scientificName"])] = {
            "species": r["commonName"], "scientific_name": r["scientificName"],
            "status": r["speciesListingStatus"], "listed_on": iso_date(r["speciesListingDate"])}
    rows = sorted(merged.values(), key=lambda r: r["species"])
    checked = iso_date(data.retrieved_at)
    return data.edition(rows, [
        Finding("Species with critical habitat in Kansas", len(rows), "species", "", checked),
        Finding("Listed as endangered", sum(r["status"] == "Endangered" for r in rows), "species"),
    ], f"Checked {checked}")


def flood_zones(data: DomainInput) -> Edition:
    counts: defaultdict[str, list[int]] = defaultdict(lambda: [0, 0])
    for r in data.product["rows"]:
        if r.get("kind") == "kansas_study_zone_count":
            counts[r["DFIRM_ID"]][0] += r["feature_count"]
            counts[r["DFIRM_ID"]][1] += r["feature_count"] if r["SFHA_TF"] == "T" else 0
    if not counts:
        raise ProductError("SOURCE_SHAPE")
    # A countywide study is named for the county's code. The others cover one town or township.
    rows = [{"study": key, "county": COUNTY_BY_FIPS.get(key[:5]) if re.fullmatch(r"\d{5}C", key) else None, "mapped_areas": total, "high_risk_areas": high} for key, (total, high) in sorted(counts.items())]
    checked = iso_date(data.retrieved_at)
    return data.edition(rows, [
        Finding("Flood map studies in Kansas", len(rows), "studies", "A place with no study may still flood.", checked),
        Finding("Mapped high-risk areas", sum(r["high_risk_areas"] for r in rows), "areas",
                "Counts of shapes on FEMA's maps, not of floods.", checked),
    ], f"Checked {checked}")


def crossings(data: DomainInput) -> Edition:
    by_county: defaultdict[str, dict[str, int]] = defaultdict(lambda: {"public": 0, "private": 0, "not_stated": 0})
    for r in data.product["rows"]:
        name = county(r["county_name"])
        if name is None:
            raise ProductError("COUNTY_UNKNOWN")
        by_county[name][{"Public": "public", "Private": "private"}.get(r["crossing_type"], "not_stated")] += number(r["inventory_records"])
    rows = [{"county": name, **c} for name, c in by_county.items()]
    rows.sort(key=lambda r: (-r["public"], r["county"]))
    retrieved = iso_date(data.product["metadata"]["input"]["receipt"]["retrieved_at"])
    return data.edition(rows, [
        Finding("Rail crossing records", sum(r["public"] + r["private"] + r["not_stated"] for r in rows), "records",
                "Closed crossings stay in the inventory.", retrieved),
        Finding("County with the most public crossings", rows[0]["county"], "", f"{rows[0]['public']:,} records"),
    ], f"Records retrieved {retrieved}")


def animal_records(data: DomainInput) -> Edition:
    rows = [{"record_type": plain(r["basis_of_record"]).capitalize(), "records": number(r["occurrences"])} for r in data.product["rows"]]
    rows.sort(key=lambda r: -r["records"])
    total = sum(r["records"] for r in rows)
    checked = iso_date(data.retrieved_at)
    seen = next((r["records"] for r in rows if r["record_type"] == "Human observation"), 0)
    return data.edition(rows, [
        Finding("Animal records for Kansas", total, "records", "Records, not animals. Popular places and species are reported more.", checked),
        Finding("Reported by people", round(100 * seen / total) if total else 0, "%", "The rest are specimens, fossils and samples."),
    ], f"Checked {checked}")


# --- Crime and justice ----------------------------------------------------------------------------


def crime_edition(db: sqlite3.Connection, feed: str, rows: list[dict[str, Any]], findings: list[Finding], period: str) -> Edition:
    status = db.execute("SELECT last_success_at FROM feed_status WHERE feed=?", (feed,)).fetchone()
    releases = [r[0] for r in db.execute("SELECT id FROM source_releases WHERE feed=? AND selected=1 ORDER BY id", (feed,))]
    if not status or not status[0] or not releases or not rows:
        raise ProductError("SOURCE_MISSING")
    return Edition(rows, findings, period, status[0], hashlib.sha256("\n".join(releases).encode()).hexdigest())


def crime_index(db: sqlite3.Connection) -> Edition:
    rows, state = [], None
    for r in db.execute("SELECT * FROM kbi_crime_index ORDER BY geography_level DESC, geography_name"):
        coverage = json.loads(r["reporting_coverage"])
        row = {"county": "All of Kansas" if r["geography_level"] == "state" else county(r["geography_name"]),
               "crimes_reported": r["index_offenses"], "per_1000_people": r["index_rate_per_1000"],
               "violent": r["violent_offenses"], "property": r["property_offenses"],
               "agencies_not_reporting": coverage.get("nonreporting_agencies"),
               "agencies_with_gaps": coverage.get("incomplete_agencies_marked")}
        if row["county"] is None:
            raise ProductError("COUNTY_UNKNOWN")
        rows.append(row)
        state = r if r["geography_level"] == "state" else state
    if state is None or len(rows) != 106:
        raise ProductError("COUNTIES_INCOMPLETE")
    year = str(state["year"])
    coverage = json.loads(state["reporting_coverage"])
    return crime_edition(db, "kbi_crime_index", rows, [
        Finding("Reported crimes", state["index_offenses"], "", "Violent and property crimes in the KBI index.", year),
        Finding("For every 1,000 people", state["index_rate_per_1000"], "", "", year),
        Finding("Agencies that sent no reports", coverage["nonreporting_agencies"], f"of {coverage['listed_agencies']}",
                "Gaps in reporting make counties hard to compare."),
    ], year)


def fbi_monthly(db: sqlite3.Connection) -> Edition:
    source = list(db.execute("SELECT * FROM fbi_kansas_monthly ORDER BY series_month DESC, offense_group"))
    rows = [{"month": r["series_month"], "group": r["offense_group"], "offenses": r["reported_offenses"],
             "cleared": r["reported_clearances"], "per_100k_people": r["offenses_per_100000"],
             "population_covered_pct": r["population_coverage_percent"]} for r in source]
    findings = []
    by_key = {(r["group"], r["month"]): r for r in rows}
    for group in ("violent", "property"):
        # Agencies send reports late, so the newest months always look low. Use the newest month most of
        # the state has reported, and compare it only with a year-earlier month covered as well.
        full = [r for r in rows if r["group"] == group and r["per_100k_people"] is not None and (r["population_covered_pct"] or 0) >= 90]
        if not full:
            continue
        new = full[0]
        year, month = new["month"].split("-")
        old = by_key.get((group, f"{int(year) - 1}-{month}"))
        note = "Newest month with reports covering 90% of people."
        if old and old["per_100k_people"] and (old["population_covered_pct"] or 0) >= 90:
            change = 100 * (new["per_100k_people"] / old["per_100k_people"] - 1)
            note = f"{abs(change):.0f}% {'lower' if change < 0 else 'higher'} than a year earlier." if abs(change) >= 0.5 else "About the same as a year earlier."
        findings.append(Finding(f"{group.capitalize()} crimes per 100,000 people, {new['month']}", new["per_100k_people"], "", note, new["month"]))
    return crime_edition(db, "fbi_kansas_monthly", rows, findings, f"{rows[-1]['month']} to {rows[0]['month']}" if rows else "")


def court_outcomes(db: sqlite3.Connection) -> Edition:
    rows, state = [], {}
    for r in db.execute("SELECT * FROM kansas_criminal_dispositions ORDER BY fiscal_year DESC, scope DESC, district, case_type"):
        if r["scope"] == "statewide":
            state[(r["fiscal_year"], r["case_type"])] = r
        rows.append({"area": "All of Kansas" if r["scope"] == "statewide" else f"District {r['district']}",
                     "fiscal_year": r["fiscal_year"], "case_type": r["case_type"], "cases_closed": r["disposition_count"],
                     "guilty_pleas": r["guilty_pleas"], "dismissed": r["dismissals"],
                     "jury_trials": r["jury_trials"], "bench_trials": r["bench_trials"]})
    if not state:
        raise ProductError("SOURCE_MISSING")
    year = max(y for y, _ in state)
    findings = []
    for kind in ("felony", "misdemeanor"):
        now, before = state.get((year, kind)), state.get((year - 1, kind))
        if not now:
            continue
        note = ""
        if before and before["disposition_count"]:
            change = 100 * (now["disposition_count"] / before["disposition_count"] - 1)
            note = f"{abs(change):.0f}% {'fewer' if change < 0 else 'more'} than the year before."
        findings.append(Finding(f"{kind.capitalize()} cases closed", now["disposition_count"], "cases", note, str(year)))
    felony = state.get((year, "felony"))
    if felony and felony["disposition_count"]:
        trials = felony["jury_trials"] + felony["bench_trials"]
        findings.append(Finding("Felony cases that went to trial", round(100 * trials / felony["disposition_count"], 1), "%"))
    return crime_edition(db, "kansas_criminal_dispositions", rows, findings, f"Fiscal year {year}")


CUSTODY = {"adult_population_total": "Adults in custody", "in_kdoc_facilities": "In state prisons",
           "in_non_kdoc_facilities": "Held elsewhere", "parole_total": "On parole, all",
           "parole_in_state_caseload": "On parole in Kansas", "parole_out_of_state_caseload": "On parole in other states",
           "parole_absconder_warrants": "Parole warrants out"}


def corrections(db: sqlite3.Connection) -> Edition:
    source = list(db.execute("SELECT * FROM kdoc_population ORDER BY snapshot_date DESC, custody_measure"))
    if not source:
        raise ProductError("SOURCE_MISSING")
    if any(r["custody_measure"] not in CUSTODY for r in source):
        raise ProductError("MEASURE_UNKNOWN")
    rows = [{"date": r["snapshot_date"], "measure": CUSTODY[r["custody_measure"]], "people": r["count"]} for r in source]
    day, first = rows[0]["date"], rows[-1]["date"]
    findings = []
    for measure in ("Adults in custody", "On parole, all"):
        series = {r["date"]: r["people"] for r in rows if r["measure"] == measure}
        if day in series and first in series:
            change = series[day] - series[first]
            note = f"{abs(change)} {'fewer' if change < 0 else 'more'} than on {first}." if change else f"Same as on {first}."
            findings.append(Finding(measure, series[day], "people", note, day))
    return crime_edition(db, "kdoc_population", rows, findings, f"{first} to {day}")


def jails(db: sqlite3.Connection) -> Edition:
    rows = [{"year": r["year"], "held_at_midyear": r["confined_midyear"], "average_daily": r["average_daily_population"],
             "admissions": r["annual_admissions"], "per_100k_people": r["incarceration_rate_per_100000"]}
            for r in db.execute("SELECT * FROM bjs_kansas_jails ORDER BY year DESC")]
    if not rows:
        raise ProductError("SOURCE_MISSING")
    new = rows[0]
    return crime_edition(db, "bjs_kansas_jails", rows, [
        Finding("People in local jails at midyear", new["held_at_midyear"], "people", "", str(new["year"])),
        Finding("Jail admissions in the year", new["admissions"], "admissions", "One person can be booked more than once.", str(new["year"])),
    ], str(new["year"]))


PRODUCTS: tuple[Product, ...] = (
    Product("road-events", "Road work and closures", "Travel", "Kansas Department of Transportation",
            "https://www.kandrive.gov/", "hourly", "Check KanDrive before you travel. This copy can be hours old.",
            (("road", "Road"), ("direction", "Direction"), ("type", "Type"), ("impact", "Impact"), ("starts", "Starts"), ("ends", "Ends")),
            "roads-rail-trade.wzdx-v4", road_events),
    Product("fire-detections", "Fires seen from space this week", "Weather and hazards", "NASA FIRMS, NOAA-20 VIIRS",
            "https://firms.modaps.eosdis.nasa.gov/", "hourly", "Satellites detect heat, not confirmed fires. Do not use this for safety decisions.",
            (("date", "Date"), ("time_utc", "Time (UTC)"), ("latitude", "Latitude"), ("longitude", "Longitude"),
             ("power_mw", "Heat (MW)"), ("confidence", "Confidence"), ("seen", "Seen")),
            "hazards.nasa-firms", fires),
    Product("smoke", "Smoke overhead", "Weather and hazards", "NOAA Hazard Mapping System",
            "https://www.ospo.noaa.gov/products/land/hms.html", "hourly", "Analysts draw smoke from satellite pictures. Clouds can hide it.",
            (("date", "Date"), ("smoke_areas", "Smoke areas")), "hazards.noaa-hms-smoke", smoke),
    Product("drought-resilience", "Drought and county resilience", "Weather and hazards", "U.S. Drought Monitor and FEMA National Risk Index",
            "https://droughtmonitor.unl.edu/", "daily",
            "The U.S. Drought Monitor is jointly produced by the National Drought Mitigation Center at the University of Nebraska-Lincoln, "
            "the United States Department of Agriculture, and the National Oceanic and Atmospheric Administration.",
            (("county", "County"), ("drought_area_pct", "Land in drought (%)"), ("severe_area_pct", "Land in severe drought (%)"),
             ("drought_people_pct", "People in drought (%)"), ("resilience_score", "Resilience score"), ("resilience_rating", "Resilience rating")),
            "hazards.exposure-resilience-rollup", drought_resilience),
    Product("flood-studies", "Flood maps", "Weather and hazards", "FEMA National Flood Hazard Layer",
            "https://msc.fema.gov/", "daily", "For one address, use FEMA's Flood Map Service Center.",
            (("study", "Study"), ("county", "Countywide for"), ("mapped_areas", "Mapped areas"), ("high_risk_areas", "High-risk areas")), "hazards.fema-nfhl", flood_zones),
    Product("crime-index", "Reported crime by county", "Crime and justice", "Kansas Bureau of Investigation",
            "https://www.kbi.ks.gov/information-center/statistics/crime-statistics-by-year/", "daily",
            "Only crimes reported to police and sent on to the KBI. Counties with missing reports look lower than they are.",
            (("county", "County"), ("crimes_reported", "Crimes reported"), ("per_1000_people", "Per 1,000 people"), ("violent", "Violent"),
             ("property", "Property"), ("agencies_not_reporting", "Agencies not reporting"), ("agencies_with_gaps", "Agencies with gaps")),
            "crime", crime_index),
    Product("crime-monthly", "Crime month by month", "Crime and justice", "FBI Crime Data Explorer",
            "https://cde.ucr.cjis.gov/LATEST/webapp/", "daily", "The newest months are incomplete because agencies report late. Check the share of people covered.",
            (("month", "Month"), ("group", "Group"), ("offenses", "Offenses"), ("cleared", "Cleared"),
             ("per_100k_people", "Per 100,000 people"), ("population_covered_pct", "People covered (%)")), "crime", fbi_monthly),
    Product("court-outcomes", "How criminal cases ended", "Crime and justice", "Kansas Judicial Branch",
            "https://www.kscourts.gov/Cases-Decisions/Case-Statistics", "daily", "Counts of cases, not people. Fiscal years end June 30.",
            (("area", "Area"), ("fiscal_year", "Fiscal year"), ("case_type", "Case type"), ("cases_closed", "Cases closed"),
             ("guilty_pleas", "Guilty pleas"), ("dismissed", "Dismissed"), ("jury_trials", "Jury trials"), ("bench_trials", "Bench trials")),
            "crime", court_outcomes),
    Product("corrections", "Prison and parole counts", "Crime and justice", "Kansas Department of Corrections",
            "https://www.doc.ks.gov/publications/publications/population-report", "daily", "Statewide counts on each report date.",
            (("date", "Date"), ("measure", "Measure"), ("people", "People")), "crime", corrections),
    Product("jails", "Local jails", "Crime and justice", "Bureau of Justice Statistics",
            "https://bjs.ojp.gov/library/publications/jail-inmates-2024-statistical-tables", "daily", "Statewide figures from the federal jail census.",
            (("year", "Year"), ("held_at_midyear", "Held at midyear"), ("average_daily", "Average each day"),
             ("admissions", "Admissions"), ("per_100k_people", "Per 100,000 people")), "crime", jails),
    Product("water-wells", "Water wells by county", "Land and water", "Kansas Geological Survey, WWC5 records",
            "https://www.kgs.ku.edu/Magellan/WaterWell/index.html", "daily", "Depths are as drillers reported them.",
            (("county", "County"), ("wells_recorded", "Well records"), ("median_depth_ft", "Middle depth (ft)"), ("deepest_ft", "Deepest (ft)")),
            "geology.boreholes", wells),
    Product("wetlands", "Wetlands and water", "Land and water", "U.S. Fish and Wildlife Service, National Wetlands Inventory",
            "https://www.fws.gov/program/national-wetlands-inventory", "daily", "Mapped from aerial photos of different years. Not a legal boundary.",
            (("wetland_type", "Type"), ("square_miles", "Square miles"), ("share_pct", "Share (%)")), "habitat.nwi-wetlands", wetlands),
    Product("minerals", "Mineral sites", "Land and water", "U.S. Geological Survey, Mineral Resources Data System",
            "https://mrdata.usgs.gov/mrds/", "daily", "USGS no longer updates this list.",
            (("county", "County"), ("mineral", "Mineral"), ("records", "Records")), "geology.mineral-occurrences", minerals),
    Product("critical-habitat", "Critical habitat", "Wildlife", "U.S. Fish and Wildlife Service",
            "https://ecos.fws.gov/ecp/report/critical-habitat", "daily", "Names only. This page does not show where the animals are.",
            (("species", "Species"), ("scientific_name", "Scientific name"), ("status", "Status"), ("listed_on", "Listed on")),
            "habitat.critical-habitat", critical_habitat),
    Product("animal-records", "Animal records", "Wildlife", "GBIF.org",
            "https://www.gbif.org/occurrence/search?country=US&gadm_gid=USA.17_1&taxon_key=1", "daily", "Totals from GBIF's public index for Kansas.",
            (("record_type", "Record type"), ("records", "Records")), "fauna.refresh", animal_records),
    Product("rail-crossings", "Rail crossings by county", "Travel", "Federal Railroad Administration",
            "https://data.transportation.gov/Railroads/Crossing-Inventory-Data-Form-71-Current/m2f8-22s6", "daily", "From the national crossing inventory.",
            (("county", "County"), ("public", "Public"), ("private", "Private"), ("not_stated", "Not stated")), "roads-rail-trade.fra-gcis", crossings),
)

SCHEMA = """
CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE products(
 position INTEGER NOT NULL, id TEXT PRIMARY KEY, title TEXT NOT NULL, topic TEXT NOT NULL, provider TEXT NOT NULL,
 url TEXT NOT NULL, cadence TEXT NOT NULL, note TEXT NOT NULL, columns_json TEXT NOT NULL, period TEXT NOT NULL,
 retrieved_at TEXT NOT NULL, edition TEXT NOT NULL, row_count INTEGER NOT NULL, stale INTEGER NOT NULL
) WITHOUT ROWID;
CREATE TABLE product_rows(product_id TEXT NOT NULL, position INTEGER NOT NULL, county TEXT, row_json TEXT NOT NULL,
 PRIMARY KEY(product_id, position)) WITHOUT ROWID;
CREATE INDEX product_rows_county ON product_rows(product_id, county, position);
CREATE TABLE findings(product_id TEXT NOT NULL, position INTEGER NOT NULL, label TEXT NOT NULL, value_json TEXT NOT NULL,
 unit TEXT NOT NULL, note TEXT NOT NULL, PRIMARY KEY(product_id, position)) WITHOUT ROWID;
CREATE TABLE history(product_id TEXT NOT NULL, label TEXT NOT NULL, period TEXT NOT NULL, value REAL NOT NULL,
 PRIMARY KEY(product_id, label, period)) WITHOUT ROWID;
"""
TABLES = ("products", "product_rows", "findings", "history")


def open_readonly(path: Path) -> sqlite3.Connection:
    db = sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True, timeout=30)
    db.row_factory = sqlite3.Row
    return db


def write_edition(db: sqlite3.Connection, position: int, product: Product, edition: Edition) -> None:
    keys = [key for key, _ in product.columns]
    for row in edition.rows:
        if list(row) != keys:
            raise ProductError("COLUMNS_MISMATCH")
    db.execute("INSERT INTO products VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)", (
        position, product.id, product.title, product.topic, product.provider, product.url, product.cadence, product.note,
        json.dumps([{"key": k, "label": v} for k, v in product.columns]), edition.period, edition.retrieved_at,
        edition.identity, len(edition.rows), int(edition.stale)))
    db.executemany("INSERT INTO product_rows VALUES(?,?,?,?)", (
        (product.id, i, row.get("county"), json.dumps(row, separators=(",", ":"), allow_nan=False)) for i, row in enumerate(edition.rows)))
    db.executemany("INSERT INTO findings VALUES(?,?,?,?,?,?)", (
        (product.id, i, f.label, json.dumps(f.value, allow_nan=False), f.unit, f.note) for i, f in enumerate(edition.findings)))
    for f in edition.findings:
        if f.period and isinstance(f.value, (int, float)):
            # Labels that name their month would start a new line each month, so drop that part.
            label = re.sub(r", \d{4}-\d{2}$", "", f.label)
            db.execute("INSERT OR REPLACE INTO history VALUES(?,?,?,?)", (product.id, label, f.period, f.value))


def carry(db: sqlite3.Connection, product: Product, position: int) -> bool:
    """Copy the previous edition of one product, marked stale. False when there is none."""
    if not db.execute("SELECT 1 FROM previous.products WHERE id=?", (product.id,)).fetchone():
        return False
    db.execute("INSERT INTO products SELECT * FROM previous.products WHERE id=?", (product.id,))
    db.execute("UPDATE products SET stale=1, position=? WHERE id=?", (position, product.id))
    for table in ("product_rows", "findings"):
        db.execute(f"INSERT INTO {table} SELECT * FROM previous.{table} WHERE product_id=?", (product.id,))
    return True


def valid_previous(path: Path) -> bool:
    if not path.is_file():
        return False
    try:
        with closing(open_readonly(path)) as db:
            row = db.execute("SELECT value FROM meta WHERE key='format'").fetchone()
            for table in TABLES:
                db.execute(f"SELECT 1 FROM {table} LIMIT 1").fetchone()
            return bool(row) and row[0] == FORMAT
    except sqlite3.Error:
        return False


def build(domain_root: Path, crime_db: Path, output: Path, now: datetime | None = None,
          products: tuple[Product, ...] = PRODUCTS) -> dict[str, Any]:
    """Write one new file and move it into place. Returns what happened to each product."""
    now = now or datetime.now(timezone.utc)
    if output.exists() and not valid_previous(output):
        raise ProductError("OUTPUT_NOT_A_PRODUCTS_FILE")
    handle, name = tempfile.mkstemp(prefix=".site-products-", suffix=".sqlite", dir=output.parent)
    os.close(handle)
    scratch = Path(name)
    report: dict[str, Any] = {"at": now.isoformat(timespec="seconds"), "updated": [], "stale": {}, "missing": {}}
    read = 0
    crime: sqlite3.Connection | None = None
    try:
        with closing(sqlite3.connect(scratch, isolation_level=None)) as db:
            db.executescript("PRAGMA journal_mode=DELETE;" + SCHEMA)
            previous = output.exists()
            if previous:
                db.execute("ATTACH DATABASE ? AS previous", (str(output),))
            db.execute("BEGIN")
            if previous:
                db.execute("INSERT INTO history SELECT * FROM previous.history")
            for position, product in enumerate(products):
                try:
                    if product.source == "crime":
                        if crime is None:
                            if not crime_db.is_file():
                                raise ProductError("SOURCE_MISSING")
                            crime = open_readonly(crime_db)
                        edition = product.build(crime)
                    else:
                        edition = product.build(read_domain(domain_root, product.source))
                    db.execute("SAVEPOINT one")
                    try:
                        write_edition(db, position, product, edition)
                    except (ProductError, sqlite3.Error, ValueError):
                        db.execute("ROLLBACK TO one")
                        raise
                    finally:
                        db.execute("RELEASE one")
                    read += 1
                    if edition.stale:
                        report["stale"][product.id] = "SOURCE_ATTEMPT_FAILED"
                    else:
                        report["updated"].append(product.id)
                except (ProductError, sqlite3.Error, KeyError, TypeError, ValueError, IndexError, AttributeError) as error:
                    code = str(error) if isinstance(error, ProductError) else "SOURCE_SHAPE"
                    kept = previous and carry(db, product, position)
                    report["stale" if kept else "missing"][product.id] = code
            db.execute("""DELETE FROM history WHERE (product_id,label,period) IN (SELECT product_id,label,period FROM
                (SELECT *, ROW_NUMBER() OVER (PARTITION BY product_id,label ORDER BY period DESC) AS n FROM history) WHERE n>?)""", (HISTORY_LIMIT,))
            db.executemany("INSERT INTO meta VALUES(?,?)", (("format", FORMAT), ("built_at", report["at"])))
            db.execute("COMMIT")
            if previous:
                db.execute("DETACH DATABASE previous")
            if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise ProductError("OUTPUT_DAMAGED")
        if not read:
            raise ProductError("NOTHING_UPDATED")
        os.chmod(scratch, 0o600)
        with scratch.open("rb") as stream:
            os.fsync(stream.fileno())
        os.replace(scratch, output)
    finally:
        if crime is not None:
            crime.close()
        scratch.unlink(missing_ok=True)
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--domain-root", type=Path, required=True, help="the domain pipelines' work folder")
    parser.add_argument("--crime-db", type=Path, required=True, help="the sealed crime and justice snapshot")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args(argv)
    try:
        report = build(args.domain_root, args.crime_db, args.output)
    except ProductError as error:
        print(json.dumps({"error": str(error)}), file=sys.stderr)
        return 1
    print(json.dumps(report))
    # The file is in place either way. A non-zero exit makes the timer show that a source needs a look.
    return 2 if report["stale"] or report["missing"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
