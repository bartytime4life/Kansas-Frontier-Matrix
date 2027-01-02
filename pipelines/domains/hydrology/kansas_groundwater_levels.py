"""Kansas groundwater levels: winter depth to water at every Kansas well USGS holds, 1930s onward.

Built with the county-history pipeline pattern. For every Kansas county it asks the USGS Water Data API for the
field measurements of depth to water below land surface (parameter 72019), and it asks once for the Kansas well
locations. Most of these wells are measured once a year in winter, before irrigation pumping starts, by USGS and
by Kansas state agencies whose readings USGS stores.

A *winter* is December of the year before through March, so winter 1965 is December 1964 to March 1965. For each
well and winter the build keeps approved readings that the measurer marked static (not pumping, dry, or affected by
something in the well) and takes their median.

It writes:

* ``winter_levels.csv``: one row per well and winter: depth to water in feet below land surface and the number of
  static readings behind it;
* ``wells.csv``: one row per well with at least one winter: name, county, location, land-surface altitude, national
  aquifer code, well depth, first and last winter, number of winters, the mean winter depth over 1961-1970 where at
  least 3 of those winters were measured, and how far the water had fallen (+) or risen (-) from that by the last
  winter measured;
* ``validation_report.json`` and ``sha256sums.txt``.

Commands, as in ``kansas_county_history.py``:

  capture  Download each county's measurements and the well locations, write them as sorted CSV, and check their
           SHA-256 digests against the pins (``--repin`` writes new pins instead; review them before committing).
           The API pages through results in no fixed order, so the pin is taken on the sorted CSV, not the pages.
  build    Turn the captured files into the processed dataset (standard library).
  verify   Re-check the committed dataset with the standard library only.

Usage::

    python pipelines/domains/hydrology/kansas_groundwater_levels.py capture RAW_DIR
    python pipelines/domains/hydrology/kansas_groundwater_levels.py build RAW_DIR
    python pipelines/domains/hydrology/kansas_groundwater_levels.py verify
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import statistics
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DATASET_ID = "kansas-groundwater-levels"
VERSION = "v1"
OUT_DIR = REPO_ROOT / "data/processed/hydrology" / DATASET_ID / VERSION
COUNTY_RELEASE = REPO_ROOT / "data/processed/settlements-infrastructure/kansas-county-history/v1"
GENERATOR = "pipelines/domains/hydrology/kansas_groundwater_levels.py"
CAPTURE_MANIFEST = REPO_ROOT / "data/raw/hydrology" / DATASET_ID / "capture-manifest.json"
# Released v1 was captured from OGC API v0 (its manifest keeps those URLs and digests).
# New captures use v1, which USGS supports going forward. v1 returns the same rows but
# writes date-only readings as "1960-03-28" instead of "1960-03-28T12:00:00+00:00", so
# its bytes never match the v1 pins: a re-capture is a new dataset version (--repin).
API = "https://api.waterdata.usgs.gov/ogcapi/v1/collections/"
PARAMETER = "72019"  # depth to water level, feet below land surface
REFERENCE = (1961, 1970)
REFERENCE_MIN_WINTERS = 3
FULL_WINTER_WELLS = 1000  # a winter with at least this many wells measured counts as statewide coverage
WINTER_MONTHS = {12, 1, 2, 3}
OUTPUT_FILES = ("validation_report.json", "wells.csv", "winter_levels.csv")
MEASUREMENT_FIELDS = ("site_id", "time", "value", "unit", "approval", "qualifier", "reading_type", "agency")
LOCATION_FIELDS = ("site_id", "name", "county_code", "latitude", "longitude", "altitude_ft", "national_aquifer", "well_depth_ft")
LEVEL_FIELDS = ("site_id", "winter", "depth_ft", "readings")
WELL_FIELDS = ("site_id", "name", "county_fips", "county", "latitude", "longitude", "altitude_ft", "national_aquifer",
               "well_depth_ft", "first_winter", "last_winter", "winters", "reference_depth_ft_1961_1970", "change_ft")


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str:
    return sha256_bytes(path.read_bytes())


def _counties() -> dict[str, str]:
    """Today's 105 counties, FIPS to name, from county history v1."""
    with (COUNTY_RELEASE / "county_versions.csv").open(encoding="utf-8", newline="") as handle:
        return {row["fips"]: row["name"].title().replace("Mcpherson", "McPherson")
                for row in csv.DictReader(handle) if row["end_date"] == "2000-12-31"}


def _get(url: str) -> dict:
    for attempt in range(6):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "KFM groundwater capture"})
            with urllib.request.urlopen(request, timeout=300) as response:  # noqa: S310 - fixed USGS https URL
                return json.load(response)
        except urllib.error.HTTPError as error:
            if error.code not in (429, 500, 502, 503, 504) or attempt == 5:
                raise
            time.sleep(10 * (attempt + 1))
    raise SystemExit(f"could not fetch {url}")


def _pages(collection: str, params: dict) -> list[dict]:
    url = API + collection + "/items?" + urllib.parse.urlencode(params)
    rows: list[dict] = []
    while url:
        page = _get(url)
        rows.extend(feature["properties"] | {"_geometry": feature.get("geometry")} for feature in page["features"])
        url = next((link["href"] for link in page["links"] if link["rel"] == "next"), None) if page["features"] else None
        time.sleep(1.5)  # the API rate-limits callers without a key
    return rows


def _csv_text(fields: tuple[str, ...], rows: list[dict]) -> str:
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=fields, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    return buffer.getvalue()


def _qualifier(value) -> str:
    return "|".join(value) if isinstance(value, list) else (value or "")


def measurement_query(county_name: str) -> dict:
    return {"f": "json", "state_name": "Kansas", "county_name": county_name, "parameter_code": PARAMETER, "limit": 10000,
            "skipGeometry": "true", "properties": "monitoring_location_id,time,value,unit_of_measure,approval_status,qualifier,reading_type,measuring_agency"}


LOCATION_QUERY = {"f": "json", "state_name": "Kansas", "site_type_code": "GW", "limit": 10000}


def _fetch_measurements(county_name: str) -> str:
    rows = [{"site_id": row["monitoring_location_id"], "time": row["time"], "value": row["value"] or "",
             "unit": row["unit_of_measure"] or "", "approval": row["approval_status"] or "", "qualifier": _qualifier(row["qualifier"]),
             "reading_type": row["reading_type"] or "", "agency": row["measuring_agency"] or ""}
            for row in _pages("field-measurements", measurement_query(county_name))]
    rows.sort(key=lambda row: tuple(row[field] for field in MEASUREMENT_FIELDS))
    return _csv_text(MEASUREMENT_FIELDS, rows)


def _fetch_locations() -> str:
    rows = []
    for row in _pages("monitoring-locations", LOCATION_QUERY):
        point = (row.get("_geometry") or {}).get("coordinates") or ["", ""]
        number = lambda value: "" if value is None else f"{value:g}"
        rows.append({"site_id": row["id"], "name": row["monitoring_location_name"] or "", "county_code": row["county_code"] or "",
                     "latitude": f"{point[1]:.6f}" if point[1] != "" else "", "longitude": f"{point[0]:.6f}" if point[0] != "" else "",
                     "altitude_ft": number(row["altitude"]), "national_aquifer": row["national_aquifer_code"] or "",
                     "well_depth_ft": number(row["well_constructed_depth"])})
    rows.sort(key=lambda row: row["site_id"])
    return _csv_text(LOCATION_FIELDS, rows)


def sources() -> list[dict]:
    """Every capture request, in pinned order: the well locations, then one per county by FIPS."""
    items = [{"key": "locations", "filename": "kansas-wells.csv", "collection": "monitoring-locations", "query": LOCATION_QUERY}]
    for fips, name in sorted(_counties().items()):
        items.append({"key": f"measurements_{fips}", "filename": f"measurements-{fips}.csv", "collection": "field-measurements",
                      "query": measurement_query(f"{name} County")})
    return items


def capture(raw_dir: Path, repin: bool = False) -> None:
    pins = {} if repin else {p["key"]: p for p in json.loads(CAPTURE_MANIFEST.read_text(encoding="utf-8"))["sources"]}
    out = []
    raw_dir.mkdir(parents=True, exist_ok=True)
    for item in sources():
        target = raw_dir / item["filename"]
        if not target.exists():
            text = _fetch_locations() if item["key"] == "locations" else _fetch_measurements(item["query"]["county_name"])
            target.write_text(text, encoding="utf-8")
        actual = "sha256:" + sha256_file(target)
        if not repin and actual != pins[item["key"]]["sha256"]:
            raise SystemExit(f"{target.name}: {actual} does not match pinned {pins[item['key']]['sha256']}. USGS adds and "
                             "revises measurements, and API v1 formats times differently from the v0 capture, so "
                             "review the new answer and re-pin with --repin as a new version.")
        out.append({**item, "url": API + item["collection"] + "/items?" + urllib.parse.urlencode(item["query"]),
                    "title": "USGS Water Data API, " + ("Kansas well locations" if item["key"] == "locations"
                                                        else f"depth-to-water field measurements, {item['query']['county_name']}"),
                    "publisher": "U.S. Geological Survey", "license": "Public domain (U.S. Government work)",
                    "bytes": target.stat().st_size, "sha256": actual})
        print(f"ok {target.name} {actual}")
    if repin:
        manifest = json.loads(CAPTURE_MANIFEST.read_text(encoding="utf-8")) if CAPTURE_MANIFEST.exists() else {}
        manifest["sources"] = out
        CAPTURE_MANIFEST.parent.mkdir(parents=True, exist_ok=True)
        CAPTURE_MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def _check_raw(raw_dir: Path) -> list[dict]:
    pins = json.loads(CAPTURE_MANIFEST.read_text(encoding="utf-8"))["sources"]
    if [pin["key"] for pin in pins] != [item["key"] for item in sources()]:
        raise SystemExit("the pinned requests no longer match the counties in county history v1; re-pin")
    for pin in pins:
        path = raw_dir / pin["filename"]
        if not path.exists() or "sha256:" + sha256_file(path) != pin["sha256"]:
            raise SystemExit(f"{path} is missing or differs from the pinned digest; run capture first")
    return pins


def winter_of(timestamp: str) -> int | None:
    """Winter year of a reading: December counts toward the next year; April to November is not winter."""
    year, month = int(timestamp[:4]), int(timestamp[5:7])
    if month not in WINTER_MONTHS:
        return None
    return year + 1 if month == 12 else year


def _number(value: float) -> str:
    text = f"{round(value, 2):.2f}".rstrip("0").rstrip(".")
    return "0" if text == "-0" else text


def build(raw_dir: Path) -> None:
    pins = _check_raw(raw_dir)
    counties = _counties()
    with (raw_dir / "kansas-wells.csv").open(encoding="utf-8", newline="") as handle:
        locations = {row["site_id"]: row for row in csv.DictReader(handle)}
    readings: dict[str, dict[int, list[float]]] = {}
    seen = kept = 0
    other_sites: set[str] = set()
    for pin in pins[1:]:
        with (raw_dir / pin["filename"]).open(encoding="utf-8", newline="") as handle:
            for row in csv.DictReader(handle):
                seen += 1
                if row["unit"] != "ft":
                    raise SystemExit(f"{row['site_id']} {row['time']}: unexpected unit {row['unit']}")
                if row["site_id"] not in locations:
                    other_sites.add(row["site_id"])  # test holes and other site types, not wells
                    continue
                winter = winter_of(row["time"])
                if winter is None or row["approval"] != "Approved" or row["qualifier"] != "Static" or row["value"] == "":
                    continue
                kept += 1
                readings.setdefault(row["site_id"], {}).setdefault(winter, []).append(float(row["value"]))

    level_rows, well_rows = [], []
    for site in sorted(readings):
        location = locations[site]
        # Round first, so the reference and change are computed from the published depths.
        winters = {winter: float(_number(statistics.median(values))) for winter, values in readings[site].items()}
        for winter in sorted(winters):
            level_rows.append({"site_id": site, "winter": winter, "depth_ft": _number(winters[winter]), "readings": len(readings[site][winter])})
        window = [depth for winter, depth in winters.items() if REFERENCE[0] <= winter <= REFERENCE[1]]
        reference = statistics.fmean(window) if len(window) >= REFERENCE_MIN_WINTERS else None
        last = max(winters)
        fips = f"20{location['county_code']}" if location["county_code"] else ""
        well_rows.append({
            "site_id": site, "name": location["name"], "county_fips": fips if fips in counties else "", "county": counties.get(fips, ""),
            "latitude": location["latitude"], "longitude": location["longitude"], "altitude_ft": location["altitude_ft"],
            "national_aquifer": location["national_aquifer"], "well_depth_ft": location["well_depth_ft"],
            "first_winter": min(winters), "last_winter": last, "winters": len(winters),
            "reference_depth_ft_1961_1970": "" if reference is None else _number(reference),
            "change_ft": "" if reference is None or last <= REFERENCE[1] else _number(winters[last] - reference),
        })

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for name, fields, rows in (("winter_levels.csv", LEVEL_FIELDS, level_rows), ("wells.csv", WELL_FIELDS, well_rows)):
        (OUT_DIR / name).write_text(_csv_text(fields, rows), encoding="utf-8")
    per_winter: dict[int, int] = {}
    for row in level_rows:
        per_winter[row["winter"]] = per_winter.get(row["winter"], 0) + 1
    full = [winter for winter, count in per_winter.items() if count >= FULL_WINTER_WELLS]
    with_reference = [row for row in well_rows if row["reference_depth_ft_1961_1970"]]
    changes = [float(row["change_ft"]) for row in with_reference if row["change_ft"]]
    report = {
        "dataset_id": DATASET_ID,
        "version": VERSION,
        "parameter_code": PARAMETER,
        "readings_captured": seen,
        "sites_not_wells": len(other_sites),
        "static_approved_winter_readings": kept,
        "wells": len(well_rows),
        "well_winters": len(level_rows),
        "winters": [min(per_winter), max(per_winter)],
        "full_coverage_winters": [min(full), max(full)],
        "full_coverage_min_wells": FULL_WINTER_WELLS,
        "wells_per_winter": {str(winter): per_winter[winter] for winter in sorted(per_winter)},
        "reference_period": list(REFERENCE),
        "reference_min_winters": REFERENCE_MIN_WINTERS,
        "wells_with_reference": len(with_reference),
        "wells_with_change": len(changes),
        "median_change_ft": _number(statistics.median(changes)) if changes else None,
        "counties_with_wells": len({row["county_fips"] for row in well_rows if row["county_fips"]}),
        "notes": [
            "Depth to water is in feet below land surface; a larger number means the water table is lower.",
            "A winter is December of the year before through March; most Kansas wells are measured once each winter, before irrigation pumping.",
            "Only approved readings marked static are used; readings taken while pumping, in a dry well or with something in the well are left out.",
            "change_ft is the last winter's depth minus the 1961-1970 mean: positive means the water fell, negative that it rose.",
            "After winter 2016 few Kansas wells reach USGS; the state's annual network is published by the Kansas Geological Survey instead.",
            "The county is the one USGS lists for the well.",
            "Sites USGS does not type as a well (site type GW), such as test holes, are left out.",
        ],
    }
    (OUT_DIR / "validation_report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    sums = "".join(f"{sha256_file(OUT_DIR / name)}  {name}\n" for name in sorted(OUTPUT_FILES))
    (OUT_DIR / "sha256sums.txt").write_text(sums, encoding="utf-8")
    print(f"built {len(level_rows)} well-winters at {len(well_rows)} wells")


def verify(out_dir: Path = OUT_DIR) -> list[str]:
    """Return a list of problems with the committed dataset; empty means it passes."""
    problems: list[str] = []
    sums_path = out_dir / "sha256sums.txt"
    if not sums_path.exists():
        return [f"{sums_path} is missing"]
    listed = dict(reversed(line.split(maxsplit=1)) for line in sums_path.read_text(encoding="utf-8").splitlines())
    if sorted(listed) != sorted(OUTPUT_FILES):
        problems.append(f"sha256sums.txt lists {sorted(listed)}, expected {sorted(OUTPUT_FILES)}")
    for name, digest in listed.items():
        path = out_dir / name
        if not path.exists() or sha256_file(path) != digest:
            problems.append(f"{name}: checksum mismatch")
    if problems:
        return problems

    report = json.loads((out_dir / "validation_report.json").read_text(encoding="utf-8"))
    with (out_dir / "winter_levels.csv").open(encoding="utf-8", newline="") as handle:
        levels = list(csv.DictReader(handle))
    with (out_dir / "wells.csv").open(encoding="utf-8", newline="") as handle:
        wells = list(csv.DictReader(handle))
    counties = _counties()
    if len(levels) != report["well_winters"] or len(wells) != report["wells"]:
        problems.append("row counts disagree with the validation report")
    keys = [(row["site_id"], int(row["winter"])) for row in levels]
    if keys != sorted(keys) or len(set(keys)) != len(keys):
        problems.append("winter_levels.csv must be sorted by well and winter, with no repeats")
    by_site: dict[str, dict[int, float]] = {}
    for row in levels:
        by_site.setdefault(row["site_id"], {})[int(row["winter"])] = float(row["depth_ft"])
        if int(row["readings"]) < 1:
            problems.append(f"{row['site_id']} {row['winter']}: no readings")
    if [row["site_id"] for row in wells] != sorted(by_site):
        problems.append("wells.csv must list exactly the wells that have winter rows, in order")
    for well in wells:
        winters = by_site.get(well["site_id"], {})
        if not winters:
            continue
        if (int(well["first_winter"]), int(well["last_winter"]), int(well["winters"])) != (min(winters), max(winters), len(winters)):
            problems.append(f"{well['site_id']}: first, last or count of winters disagrees with the winter rows")
        if well["county_fips"] and well["county"] != counties.get(well["county_fips"]):
            problems.append(f"{well['site_id']}: county name does not match county history")
        window = [depth for winter, depth in winters.items() if REFERENCE[0] <= winter <= REFERENCE[1]]
        reference = statistics.fmean(window) if len(window) >= REFERENCE_MIN_WINTERS else None
        if well["reference_depth_ft_1961_1970"] != ("" if reference is None else _number(reference)):
            problems.append(f"{well['site_id']}: 1961-1970 reference does not match the winter rows")
        last = max(winters)
        expected = "" if reference is None or last <= REFERENCE[1] else _number(winters[last] - reference)
        if well["change_ft"] != expected:
            problems.append(f"{well['site_id']}: change does not match the winter rows")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest="command", required=True)
    cap = sub.add_parser("capture")
    cap.add_argument("raw_dir", type=Path)
    cap.add_argument("--repin", action="store_true")
    bld = sub.add_parser("build")
    bld.add_argument("raw_dir", type=Path)
    sub.add_parser("verify")
    args = parser.parse_args(argv)
    if args.command == "capture":
        capture(args.raw_dir, repin=args.repin)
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
