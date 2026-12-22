"""Kansas river flow: yearly mean streamflow at every Kansas USGS stream gauge, water years 1896 onward.

Built with the county-history pipeline pattern on top of Kansas watersheds v1. For every stream
gauge in that release, it asks the USGS Water Data statistics API for the mean of the daily mean
discharge (parameter 00060, statistic 00003) of each water year (October through September), and
keeps only complete years: the interval must run October 1 to September 30 with a value for every
day. USGS computes these statistics from approved daily values.

The committed v1 release was captured from the older NWIS statistics service
(waterservices.usgs.gov/nwis/stat), which USGS shuts down on February 22, 2027. v1 stays as it was
released and ``verify`` still checks it. ``capture`` and ``build`` use the replacement API, so they
prepare the next version in a directory of your choice and never touch v1. ``compare`` shows what
that next version would change.

It writes:

* ``gauge_annual_flow.csv``: one row per gauge and complete water year, with the mean flow in cubic
  feet per second and the number of daily values behind it;
* ``gauges.csv``: one row per gauge that has any complete year, with its county, drainage area,
  first and last complete year, the number of complete years, and the median of its yearly means
  over 1991-2020 where at least 20 of those years are complete.

Commands:

  capture  Download the statistics (25 gauges per request) and write their SHA-256 digests to
           ``capture-manifest.json`` beside them. A digest covers the values used, sorted, not the
           bytes of the answer. Answers already in the directory are reused.
  build    Check the captured files against that manifest and build the dataset (standard library).
  compare  List the gauge-years a built dataset adds, drops or changes against the committed v1.
  verify   Check a dataset, the committed v1 by default, with the standard library only.

Usage::

    python pipelines/domains/hydrology/kansas_river_flow.py capture RAW_DIR
    python pipelines/domains/hydrology/kansas_river_flow.py build RAW_DIR OUT_DIR
    python pipelines/domains/hydrology/kansas_river_flow.py compare OUT_DIR
    python pipelines/domains/hydrology/kansas_river_flow.py verify [OUT_DIR]
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import statistics
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DATASET_ID = "kansas-river-flow"
VERSION = "v1"  # the committed release
NEXT_VERSION = "v2"  # what capture and build prepare
OUT_DIR = REPO_ROOT / "data/processed/hydrology" / DATASET_ID / VERSION
WATERSHEDS = REPO_ROOT / "data/processed/hydrology/kansas-watersheds/v1"
COUNTY_RELEASE = REPO_ROOT / "data/processed/settlements-infrastructure/kansas-county-history/v1"
GENERATOR = "pipelines/domains/hydrology/kansas_river_flow.py"
CAPTURE_MANIFEST = "capture-manifest.json"
RELEASED_RAW_DIR = REPO_ROOT / "data/raw/hydrology" / DATASET_ID  # holds the capture manifest v1 was released with
BATCH = 25
NORMALS = (1991, 2020)
NORMAL_MIN_YEARS = 20
STAT_URL = "https://api.waterdata.usgs.gov/statistics/v0/observationIntervals"
OUTPUT_FILES = ("gauge_annual_flow.csv", "gauges.csv", "validation_report.json")
FLOW_FIELDS = ("site_no", "water_year", "mean_cfs", "days")
GAUGE_FIELDS = ("site_no", "name", "county_fips", "county", "drainage_area_sqmi", "first_year", "last_year",
                "complete_years", "median_cfs_1991_2020")


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str:
    return sha256_bytes(path.read_bytes())


def _watershed_gauges() -> list[dict]:
    with (WATERSHEDS / "gauges.csv").open(encoding="utf-8", newline="") as handle:
        return sorted(csv.DictReader(handle), key=lambda row: row["site_no"])


def batches() -> list[list[str]]:
    sites = [row["site_no"] for row in _watershed_gauges()]
    return [sites[i:i + BATCH] for i in range(0, len(sites), BATCH)]


def query_url(sites: list[str], next_token: str | None = None) -> str:
    params = [("monitoring_location_id", f"USGS-{site}") for site in sites]
    params += [("parameter_code", "00060"), ("computation_type", "arithmetic_mean"), ("interval_type", "WY"),
               ("approval_status", "approved"), ("page_size", "10000")]
    if next_token:
        params.append(("next_token", next_token))
    return f"{STAT_URL}?{urllib.parse.urlencode(params)}"


def raw_name(index: int) -> str:
    return f"usgs-annual-flow-{index:02d}.json"


def _get(url: str) -> dict:
    request = urllib.request.Request(url, headers={"User-Agent": "KFM river flow capture"})
    for attempt in range(6):
        try:
            with urllib.request.urlopen(request, timeout=300) as response:  # noqa: S310 - fixed USGS https URL
                return json.load(response)
        except urllib.error.HTTPError as error:
            if error.code not in (429, 500, 502, 503, 504) or attempt == 5:
                raise
            time.sleep(10 * (attempt + 1))
    raise AssertionError("unreachable")


def _fetch(sites: list[str]) -> dict:
    """Every page of one request, joined into one feature collection."""
    features, token, seen = [], None, set()
    while True:
        page = _get(query_url(sites, token))
        features += page["features"]
        token = page.get("next")
        time.sleep(1.5)  # the API rate-limits callers without a key
        if not token:
            return {"type": "FeatureCollection", "features": features}
        if token in seen:
            raise SystemExit("the statistics API repeated a page token")
        seen.add(token)


def parse_intervals(answer: dict) -> list[dict]:
    """The water-year means of daily mean discharge in one statistics API answer, sorted."""
    rows = []
    for feature in answer["features"]:
        agency, _, site = feature["properties"]["monitoring_location_id"].partition("-")
        for series in feature["properties"]["data"]:
            if series["parent_statistic_id"] != "00003":
                continue  # statistics of another daily series, such as the daily maximum
            if agency != "USGS" or series["parameter_code"] != "00060" or series["unit_of_measure"] != "ft^3/s":
                raise SystemExit(f"{agency}-{site}: unexpected series {series['parameter_code']} in {series['unit_of_measure']}")
            for value in series["values"]:
                if (value["interval_type"], value["computation"], value["approval_status"]) != ("water_year", "arithmetic_mean", "approved"):
                    raise SystemExit(f"{site}: unexpected statistic {value}")
                rows.append({"site_no": site, "series": series["parent_time_series_id"], "start": value["start_date"],
                             "end": value["end_date"], "mean": value["value"], "days": value["sample_count"]})
    return sorted(rows, key=lambda row: (row["site_no"], row["series"], row["start"], row["end"]))


def answer_digest(answer: dict) -> str:
    """SHA-256 of the values this pipeline uses, so page breaks and computation ids do not change it."""
    return "sha256:" + sha256_bytes(json.dumps(parse_intervals(answer), sort_keys=True, separators=(",", ":")).encode())


def capture(raw_dir: Path) -> None:
    if raw_dir.resolve() == RELEASED_RAW_DIR.resolve():
        raise SystemExit("that directory holds the released v1 capture manifest; capture into another directory")
    sources = []
    raw_dir.mkdir(parents=True, exist_ok=True)
    for index, sites in enumerate(batches()):
        target = raw_dir / raw_name(index)
        if not target.exists():
            target.write_text(json.dumps(_fetch(sites)) + "\n", encoding="utf-8")
        actual = answer_digest(json.loads(target.read_text(encoding="utf-8")))
        sources.append({"key": f"usgs_annual_{index:02d}", "filename": raw_name(index), "url": query_url(sites), "sites": sites,
                        "title": f"USGS Water Data statistics API, water-year mean discharge, gauges {sites[0]}-{sites[-1]}",
                        "publisher": "U.S. Geological Survey", "license": "Public domain (U.S. Government work)",
                        "bytes": target.stat().st_size, "sha256": actual})
        print(f"ok {raw_name(index)} {actual}")
    manifest = {"object_type": "SourceCaptureManifest", "dataset_id": DATASET_ID, "version": NEXT_VERSION, "sources": sources}
    (raw_dir / CAPTURE_MANIFEST).write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def _check_raw(raw_dir: Path) -> list[tuple[dict, dict]]:
    """Each manifest entry with its answer, after checking the answer's digest."""
    manifest = raw_dir / CAPTURE_MANIFEST
    if not manifest.exists():
        raise SystemExit(f"{manifest} is missing; run capture first")
    pins = json.loads(manifest.read_text(encoding="utf-8"))["sources"]
    if [pin["sites"] for pin in pins] != batches():
        raise SystemExit("the captured requests do not match the gauges in Kansas watersheds v1; run capture again")
    checked = []
    for pin in pins:
        path = raw_dir / pin["filename"]
        answer = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
        if answer is None or answer_digest(answer) != pin["sha256"]:
            raise SystemExit(f"{path} is missing or differs from its digest; run capture again")
        checked.append((pin, answer))
    return checked


def _counties() -> dict[str, str]:
    with (COUNTY_RELEASE / "county_versions.csv").open(encoding="utf-8", newline="") as handle:
        return {row["fips"]: row["name"].title().replace("Mcpherson", "McPherson")
                for row in csv.DictReader(handle) if row["end_date"] == "2000-12-31"}


def _days(year: int) -> set[int]:
    """Days in water year ``year`` (October of year-1 through September of year)."""
    leap = year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)
    return {366 if leap else 365}


def _refuse_release(out_dir: Path) -> None:
    if out_dir.resolve() == OUT_DIR.resolve():
        raise SystemExit("v1 is released and stays as it is; build into another directory")


def build(raw_dir: Path, out_dir: Path) -> None:
    _refuse_release(out_dir)
    answers = _check_raw(raw_dir)
    gauges = {row["site_no"]: row for row in _watershed_gauges()}
    counties = _counties()
    flows: dict[str, dict[int, tuple[float, int]]] = {}
    for pin, answer in answers:
        requested = set(pin["sites"])
        for row in parse_intervals(answer):
            site, year, days = row["site_no"], int(row["end"][:4]), row["days"]
            if site not in requested:
                raise SystemExit(f"{pin['filename']}: site {site} was not requested")
            if (row["start"], row["end"]) != (f"{year - 1}-10-01", f"{year}-09-30") or days not in _days(year):
                continue  # not a complete water year
            mean = float(f"{float(row['mean']):.10g}")  # as written, so verify gets the same median from the file
            if mean < 0:
                raise SystemExit(f"{site} water year {year}: negative mean flow {mean}")
            if year in flows.setdefault(site, {}):
                raise SystemExit(f"{site} water year {year} appears twice")
            flows[site][year] = (mean, days)

    flow_rows, gauge_rows = [], []
    for site in sorted(site for site in flows if flows[site]):
        years = flows[site]
        gauge = gauges[site]
        for year in sorted(years):
            mean, days = years[year]
            flow_rows.append({"site_no": site, "water_year": year, "mean_cfs": f"{mean:.10g}", "days": days})
        window = [years[y][0] for y in years if NORMALS[0] <= y <= NORMALS[1]]
        median = f"{statistics.median(window):.10g}" if len(window) >= NORMAL_MIN_YEARS else ""
        fips = gauge["county_fips"]
        gauge_rows.append({"site_no": site, "name": gauge["name"], "county_fips": fips, "county": counties.get(fips, ""),
                           "drainage_area_sqmi": gauge["drainage_area_sqmi"], "first_year": min(years),
                           "last_year": max(years), "complete_years": len(years), "median_cfs_1991_2020": median})

    out_dir.mkdir(parents=True, exist_ok=True)
    for name, fields, rows in (("gauge_annual_flow.csv", FLOW_FIELDS, flow_rows), ("gauges.csv", GAUGE_FIELDS, gauge_rows)):
        with (out_dir / name).open("w", encoding="utf-8", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=fields, lineterminator="\n")
            writer.writeheader()
            writer.writerows(rows)
    longest = max(gauge_rows, key=lambda row: (row["complete_years"], row["site_no"]))
    report = {
        "dataset_id": DATASET_ID,
        "version": NEXT_VERSION,
        "gauges_requested": len(gauges),
        "gauges_with_complete_years": len(gauge_rows),
        "gauges_without_complete_years": sorted(set(gauges) - {row["site_no"] for row in gauge_rows}),
        "gauge_years": len(flow_rows),
        "water_years": [min(r["water_year"] for r in flow_rows), max(r["water_year"] for r in flow_rows)],
        "gauges_with_1991_2020_median": sum(1 for row in gauge_rows if row["median_cfs_1991_2020"]),
        "counties_with_gauges": len({row["county_fips"] for row in gauge_rows if row["county_fips"]}),
        "longest_record": {k: longest[k] for k in ("site_no", "name", "county", "first_year", "last_year", "complete_years")},
        "normals_period": list(NORMALS),
        "normal_min_years": NORMAL_MIN_YEARS,
        "notes": [
            "A water year runs from October 1 of the year before through September 30; 2026 is October 2025 to September 2026.",
            "Only complete water years are included (October 1 to September 30 with a value for every day); USGS computes the statistics from approved daily values.",
            "Flow is the mean of the daily mean discharges, in cubic feet per second.",
            "The 1991-2020 median is given only where at least 20 of those water years are complete.",
            "Gauges and counties come from Kansas watersheds v1, which places each gauge by point-in-polygon.",
            "Upstream dams, reservoirs, irrigation and groundwater pumping change flow at many gauges; a trend is not only climate.",
        ],
    }
    (out_dir / "validation_report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    sums = "".join(f"{sha256_file(out_dir / name)}  {name}\n" for name in sorted(OUTPUT_FILES))
    (out_dir / "sha256sums.txt").write_text(sums, encoding="utf-8")
    print(f"built {len(flow_rows)} gauge-years at {len(gauge_rows)} gauges")


def compare(out_dir: Path) -> dict:
    """What a built dataset would add, drop or change against the committed release, by gauge-year."""
    def read(directory: Path) -> dict[tuple[str, int], float]:
        with (directory / "gauge_annual_flow.csv").open(encoding="utf-8", newline="") as handle:
            return {(row["site_no"], int(row["water_year"])): float(row["mean_cfs"]) for row in csv.DictReader(handle)}

    def by_gauge(keys: set[tuple[str, int]]) -> dict[str, list[int]]:
        return {site: sorted(year for s, year in keys if s == site) for site in sorted({site for site, _ in keys})}

    old, new = read(OUT_DIR), read(out_dir)
    shared = old.keys() & new.keys()
    # The older service rounded to about three figures, so only a larger difference is a revision.
    changed = {key for key in shared if abs(new[key] - old[key]) > max(0.005 * old[key], 0.0015)}
    return {"shared": len(shared), "added": by_gauge(new.keys() - old.keys()), "dropped": by_gauge(old.keys() - new.keys()),
            "changed": [{"site_no": site, "water_year": year, VERSION: old[site, year], NEXT_VERSION: new[site, year]}
                        for site, year in sorted(changed)]}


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
    with (out_dir / "gauge_annual_flow.csv").open(encoding="utf-8", newline="") as handle:
        flows = list(csv.DictReader(handle))
    with (out_dir / "gauges.csv").open(encoding="utf-8", newline="") as handle:
        gauges = list(csv.DictReader(handle))
    watershed_sites = {row["site_no"]: row for row in _watershed_gauges()}
    median_format = "g" if report["version"] == "v1" else ".10g"  # v1 wrote six significant digits
    counties = _counties()
    if len(flows) != report["gauge_years"] or len(gauges) != report["gauges_with_complete_years"]:
        problems.append("row counts disagree with the validation report")
    keys = [(row["site_no"], int(row["water_year"])) for row in flows]
    if keys != sorted(keys) or len(set(keys)) != len(keys):
        problems.append("gauge_annual_flow.csv must be sorted by gauge and year, with no repeats")
    by_site: dict[str, list[dict]] = {}
    for row in flows:
        by_site.setdefault(row["site_no"], []).append(row)
        if int(row["days"]) not in _days(int(row["water_year"])) or float(row["mean_cfs"]) < 0:
            problems.append(f"{row['site_no']} {row['water_year']}: incomplete year or negative flow")
    if [g["site_no"] for g in gauges] != sorted(by_site):
        problems.append("gauges.csv must list exactly the gauges that have flow rows, in order")
    for gauge in gauges:
        rows = by_site.get(gauge["site_no"], [])
        source = watershed_sites.get(gauge["site_no"])
        if not source or source["county_fips"] != gauge["county_fips"]:
            problems.append(f"{gauge['site_no']}: not the gauge or county in Kansas watersheds v1")
        if gauge["county_fips"] and gauge["county"] != counties.get(gauge["county_fips"]):
            problems.append(f"{gauge['site_no']}: county name does not match county history")
        years = [int(row["water_year"]) for row in rows]
        if rows and (int(gauge["first_year"]), int(gauge["last_year"]), int(gauge["complete_years"])) != (min(years), max(years), len(years)):
            problems.append(f"{gauge['site_no']}: first, last or count of years disagrees with the flow rows")
        window = [float(row["mean_cfs"]) for row in rows if NORMALS[0] <= int(row["water_year"]) <= NORMALS[1]]
        expected = format(statistics.median(window), median_format) if len(window) >= NORMAL_MIN_YEARS else ""
        if gauge["median_cfs_1991_2020"] != expected:
            problems.append(f"{gauge['site_no']}: 1991-2020 median does not match the flow rows")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("capture").add_argument("raw_dir", type=Path)
    bld = sub.add_parser("build")
    bld.add_argument("raw_dir", type=Path)
    bld.add_argument("out_dir", type=Path)
    sub.add_parser("compare").add_argument("out_dir", type=Path)
    sub.add_parser("verify").add_argument("out_dir", type=Path, nargs="?", default=OUT_DIR)
    args = parser.parse_args(argv)
    if args.command == "capture":
        capture(args.raw_dir)
    elif args.command == "build":
        build(args.raw_dir, args.out_dir)
    elif args.command == "compare":
        print(json.dumps(compare(args.out_dir), indent=2))
    else:
        problems = verify(args.out_dir)
        for problem in problems:
            print(problem, file=sys.stderr)
        if problems:
            return 1
        print(f"verified {args.out_dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
