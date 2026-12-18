"""Kansas river flow: yearly mean streamflow at every Kansas USGS stream gauge, water years 1896 onward.

Built with the county-history pipeline pattern on top of Kansas watersheds v1. For every stream
gauge in that release, it asks the USGS NWIS statistics service for annual statistics of daily mean
discharge (parameter 00060) by water year (October through September), with ``missingData=off`` so
that only complete years are returned. USGS computes these statistics from approved daily values.

It writes:

* ``gauge_annual_flow.csv``: one row per gauge and complete water year, with the mean flow in cubic
  feet per second and the number of daily values behind it;
* ``gauges.csv``: one row per gauge that has any complete year, with its county, drainage area,
  first and last complete year, the number of complete years, and the median of its yearly means
  over 1991-2020 where at least 20 of those years are complete.

Commands, as in ``kansas_county_history.py``:

  capture  Download the pinned NWIS answers (ten gauges per request, the service's limit) and check
           their SHA-256 digests (``--repin`` writes new pins instead; review them before committing).
           The digest skips the answer's ``# retrieved:`` line, which changes on every request.
  build    Turn the captured files into the processed dataset (standard library).
  verify   Re-check the committed dataset with the standard library only.

Usage::

    python pipelines/domains/hydrology/kansas_river_flow.py capture RAW_DIR
    python pipelines/domains/hydrology/kansas_river_flow.py build RAW_DIR
    python pipelines/domains/hydrology/kansas_river_flow.py verify
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import statistics
import sys
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DATASET_ID = "kansas-river-flow"
VERSION = "v1"
OUT_DIR = REPO_ROOT / "data/processed/hydrology" / DATASET_ID / VERSION
WATERSHEDS = REPO_ROOT / "data/processed/hydrology/kansas-watersheds/v1"
COUNTY_RELEASE = REPO_ROOT / "data/processed/settlements-infrastructure/kansas-county-history/v1"
GENERATOR = "pipelines/domains/hydrology/kansas_river_flow.py"
CAPTURE_MANIFEST = REPO_ROOT / "data/raw/hydrology" / DATASET_ID / "capture-manifest.json"
BATCH = 10  # the NWIS statistics service accepts at most ten sites per request
NORMALS = (1991, 2020)
NORMAL_MIN_YEARS = 20
STAT_URL = "https://waterservices.usgs.gov/nwis/stat/"
OUTPUT_FILES = ("gauge_annual_flow.csv", "gauges.csv", "validation_report.json")
FLOW_FIELDS = ("site_no", "water_year", "mean_cfs", "days")
GAUGE_FIELDS = ("site_no", "name", "county_fips", "county", "drainage_area_sqmi", "first_year", "last_year",
                "complete_years", "median_cfs_1991_2020")


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str:
    return sha256_bytes(path.read_bytes())


def answer_digest(data: bytes) -> str:
    """SHA-256 of an NWIS answer without its ``# retrieved:`` line, which carries the request time."""
    kept = b"".join(line for line in data.splitlines(keepends=True) if not line.startswith(b"# retrieved:"))
    return "sha256:" + sha256_bytes(kept)


def _watershed_gauges() -> list[dict]:
    with (WATERSHEDS / "gauges.csv").open(encoding="utf-8", newline="") as handle:
        return sorted(csv.DictReader(handle), key=lambda row: row["site_no"])


def batches() -> list[list[str]]:
    sites = [row["site_no"] for row in _watershed_gauges()]
    return [sites[i:i + BATCH] for i in range(0, len(sites), BATCH)]


def query_url(sites: list[str]) -> str:
    return (f"{STAT_URL}?format=rdb&sites={','.join(sites)}&statReportType=annual&statYearType=water"
            "&parameterCd=00060&missingData=off")


def raw_name(index: int) -> str:
    return f"nwis-annual-flow-{index:02d}.rdb"


def capture(raw_dir: Path, repin: bool = False) -> None:
    pins = {} if repin else {p["key"]: p for p in json.loads(CAPTURE_MANIFEST.read_text(encoding="utf-8"))["sources"]}
    sources = []
    raw_dir.mkdir(parents=True, exist_ok=True)
    for index, sites in enumerate(batches()):
        key, target = f"nwis_annual_{index:02d}", raw_dir / raw_name(index)
        if not target.exists():
            request = urllib.request.Request(query_url(sites), headers={"User-Agent": "KFM river flow capture"})
            with urllib.request.urlopen(request, timeout=300) as response:  # noqa: S310 - fixed USGS https URL
                target.write_bytes(response.read())
        actual = answer_digest(target.read_bytes())
        if not repin and actual != pins[key]["sha256"]:
            raise SystemExit(f"{target.name}: {actual} does not match pinned {pins[key]['sha256']}. USGS adds each "
                             "newly approved water year and can revise approved data, so review the new answer "
                             "and re-pin with --repin.")
        sources.append({"key": key, "filename": raw_name(index), "url": query_url(sites), "sites": sites,
                        "title": f"USGS NWIS annual streamflow statistics, water years, gauges {sites[0]}-{sites[-1]}",
                        "publisher": "U.S. Geological Survey, National Water Information System",
                        "license": "Public domain (U.S. Government work)",
                        "bytes": target.stat().st_size, "sha256": actual})
        print(f"ok {raw_name(index)} {actual}")
    if repin:
        manifest = json.loads(CAPTURE_MANIFEST.read_text(encoding="utf-8")) if CAPTURE_MANIFEST.exists() else {}
        manifest["sources"] = sources
        CAPTURE_MANIFEST.parent.mkdir(parents=True, exist_ok=True)
        CAPTURE_MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def _check_raw(raw_dir: Path) -> list[dict]:
    pins = json.loads(CAPTURE_MANIFEST.read_text(encoding="utf-8"))["sources"]
    if [pin["sites"] for pin in pins] != batches():
        raise SystemExit("the pinned requests no longer match the gauges in Kansas watersheds v1; re-pin")
    for pin in pins:
        path = raw_dir / pin["filename"]
        if not path.exists() or answer_digest(path.read_bytes()) != pin["sha256"]:
            raise SystemExit(f"{path} is missing or differs from the pinned digest; run capture first")
    return pins


def parse_rdb(text: str) -> list[dict]:
    """Rows of an NWIS RDB answer: a header line, a column-format line, then tab-separated values."""
    lines = [line for line in text.splitlines() if line and not line.startswith("#")]
    if not lines:
        return []
    header = lines[0].split("\t")
    return [dict(zip(header, line.split("\t"))) for line in lines[2:]]


def _counties() -> dict[str, str]:
    with (COUNTY_RELEASE / "county_versions.csv").open(encoding="utf-8", newline="") as handle:
        return {row["fips"]: row["name"].title().replace("Mcpherson", "McPherson")
                for row in csv.DictReader(handle) if row["end_date"] == "2000-12-31"}


def _days(year: int) -> set[int]:
    """Days in water year ``year`` (October of year-1 through September of year)."""
    leap = year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)
    return {366 if leap else 365}


def build(raw_dir: Path) -> None:
    pins = _check_raw(raw_dir)
    gauges = {row["site_no"]: row for row in _watershed_gauges()}
    counties = _counties()
    flows: dict[str, dict[int, tuple[float, int]]] = {}
    for pin in pins:
        requested = set(pin["sites"])
        for row in parse_rdb((raw_dir / pin["filename"]).read_text(encoding="utf-8")):
            site, year = row["site_no"], int(row["year_nu"])
            if row["agency_cd"] != "USGS" or row["parameter_cd"] != "00060":
                raise SystemExit(f"{pin['filename']}: unexpected row {row}")
            if site not in requested:
                raise SystemExit(f"{pin['filename']}: site {site} was not requested")
            days = int(row["count_nu"])
            if days not in _days(year):
                raise SystemExit(f"{site} water year {year}: {days} daily values is not a complete year")
            mean = float(row["mean_va"])
            if mean < 0:
                raise SystemExit(f"{site} water year {year}: negative mean flow {mean}")
            if year in flows.setdefault(site, {}):
                raise SystemExit(f"{site} water year {year} appears twice")
            flows[site][year] = (mean, days)

    flow_rows, gauge_rows = [], []
    for site in sorted(flows):
        years = flows[site]
        gauge = gauges[site]
        for year in sorted(years):
            mean, days = years[year]
            flow_rows.append({"site_no": site, "water_year": year, "mean_cfs": f"{mean:g}", "days": days})
        window = [years[y][0] for y in years if NORMALS[0] <= y <= NORMALS[1]]
        median = f"{statistics.median(window):g}" if len(window) >= NORMAL_MIN_YEARS else ""
        fips = gauge["county_fips"]
        gauge_rows.append({"site_no": site, "name": gauge["name"], "county_fips": fips, "county": counties.get(fips, ""),
                           "drainage_area_sqmi": gauge["drainage_area_sqmi"], "first_year": min(years),
                           "last_year": max(years), "complete_years": len(years), "median_cfs_1991_2020": median})

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for name, fields, rows in (("gauge_annual_flow.csv", FLOW_FIELDS, flow_rows), ("gauges.csv", GAUGE_FIELDS, gauge_rows)):
        with (OUT_DIR / name).open("w", encoding="utf-8", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=fields, lineterminator="\n")
            writer.writeheader()
            writer.writerows(rows)
    longest = max(gauge_rows, key=lambda row: (row["complete_years"], row["site_no"]))
    report = {
        "dataset_id": DATASET_ID,
        "version": VERSION,
        "gauges_requested": len(gauges),
        "gauges_with_complete_years": len(gauge_rows),
        "gauges_without_complete_years": sorted(set(gauges) - set(flows)),
        "gauge_years": len(flow_rows),
        "water_years": [min(r["water_year"] for r in flow_rows), max(r["water_year"] for r in flow_rows)],
        "gauges_with_1991_2020_median": sum(1 for row in gauge_rows if row["median_cfs_1991_2020"]),
        "counties_with_gauges": len({row["county_fips"] for row in gauge_rows if row["county_fips"]}),
        "longest_record": {k: longest[k] for k in ("site_no", "name", "county", "first_year", "last_year", "complete_years")},
        "normals_period": list(NORMALS),
        "normal_min_years": NORMAL_MIN_YEARS,
        "notes": [
            "A water year runs from October 1 of the year before through September 30; 2026 is October 2025 to September 2026.",
            "Only complete water years are included (NWIS missingData=off); USGS computes the statistics from approved daily values.",
            "Flow is the mean of the daily mean discharges, in cubic feet per second.",
            "The 1991-2020 median is given only where at least 20 of those water years are complete.",
            "Gauges and counties come from Kansas watersheds v1, which places each gauge by point-in-polygon.",
            "Upstream dams, reservoirs, irrigation and groundwater pumping change flow at many gauges; a trend is not only climate.",
        ],
    }
    (OUT_DIR / "validation_report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    sums = "".join(f"{sha256_file(OUT_DIR / name)}  {name}\n" for name in sorted(OUTPUT_FILES))
    (OUT_DIR / "sha256sums.txt").write_text(sums, encoding="utf-8")
    print(f"built {len(flow_rows)} gauge-years at {len(gauge_rows)} gauges")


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
        expected = f"{statistics.median(window):g}" if len(window) >= NORMAL_MIN_YEARS else ""
        if gauge["median_cfs_1991_2020"] != expected:
            problems.append(f"{gauge['site_no']}: 1991-2020 median does not match the flow rows")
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
