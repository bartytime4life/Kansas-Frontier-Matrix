"""Kansas county building permits: new privately owned housing units authorized by building permits in every Kansas
county that reports them, each year from 1990 to 2025, from the U.S. Census Bureau's Building Permits Survey.

The Building Permits Survey asks every place that issues building permits how many new housing units it authorized,
in buildings of one unit, two units, three or four units, and five or more units, and what they were valued at. The
annual county files add the permit places in each county. Two sets of columns come in each file:

* the survey's estimates, which include the Census Bureau's imputation for permit offices that did not answer;
* the "reported" figures, from the permit offices that answered for the whole year.

Both are kept. The estimates are the main figures; the reported ones show how much of each figure was imputed.

What it does not cover: places that do not issue permits. Much of rural Kansas has no permit office, so a county's
figure counts only the homes authorized in its permit places, and a county is absent from a year when it had none
reporting. An absent county-year is "no permit data", never zero. A permit is an authorization: some homes are built
a year later, and a few never. Values are the construction cost on the permit, in dollars of that year, not adjusted
for inflation, and leave out land.

Each year's file is ``coYYYYa.txt`` from ``www2.census.gov/econ/bps/County/``.

It writes:

* ``county_permit_years.csv``: one row per county and year present in the source, with buildings and units for
  each building size, total units, total value, and the reported-only total units and value;
* ``validation_report.json`` and ``sha256sums.txt``.

Commands, as in ``kansas_county_population_estimates.py``: ``capture RAW_DIR [--repin]``, ``build RAW_DIR``,
``verify``.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import sys
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DATASET_ID = "kansas-county-housing-permits"
VERSION = "v1"
OUT_DIR = REPO_ROOT / "data/processed/settlements-infrastructure" / DATASET_ID / VERSION
COUNTY_RELEASE = REPO_ROOT / "data/processed/settlements-infrastructure/kansas-county-history/v1"
CAPTURE_MANIFEST = REPO_ROOT / "data/raw/settlements-infrastructure" / DATASET_ID / "capture-manifest.json"
OUTPUT_FILES = ("county_permit_years.csv", "validation_report.json")
FIRST, LAST = 1990, 2025
BASE = "https://www2.census.gov/econ/bps/County"
SOURCES = tuple((f"co{year}a", f"{BASE}/co{year}a.txt") for year in range(FIRST, LAST + 1))
SIZES = ("1", "2", "3_4", "5_plus")
FIELDS = ("county_fips", "county", "year",
          *(f"{kind}_{size}" for size in SIZES for kind in ("buildings", "units")),
          "units_total", "value_dollars", "reported_units_total", "reported_value_dollars")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def _counties() -> dict[str, str]:
    """Today's 105 counties, FIPS to name, from county history v1."""
    with (COUNTY_RELEASE / "county_versions.csv").open(encoding="utf-8", newline="") as handle:
        return {row["fips"]: row["name"].title().replace("Mcpherson", "McPherson")
                for row in csv.DictReader(handle) if row["end_date"] == "2000-12-31"}


def _pins() -> dict[str, dict]:
    return {pin["key"]: pin for pin in json.loads(CAPTURE_MANIFEST.read_text(encoding="utf-8"))["sources"]}


def capture(raw_dir: Path, repin: bool = False) -> None:
    raw_dir.mkdir(parents=True, exist_ok=True)
    pins = {} if repin else _pins()
    sources = []
    for key, url in SOURCES:
        target = raw_dir / url.rsplit("/", 1)[1]
        if not target.exists():
            request = urllib.request.Request(url, headers={"User-Agent": "KFM county housing permits capture"})
            with urllib.request.urlopen(request, timeout=300) as response:
                target.write_bytes(response.read())
        actual = "sha256:" + sha256_file(target)
        if not repin and actual != pins[key]["sha256"]:
            raise SystemExit(f"{target.name}: {actual} does not match pinned {pins[key]['sha256']}; "
                             "the Census Bureau replaced the file, so capture with --repin and publish a new version")
        sources.append({"key": key, "filename": target.name, "url": url, "bytes": target.stat().st_size, "sha256": actual})
        print(f"ok {target.name} {actual}")
    if repin:
        manifest = {
            "dataset_id": DATASET_ID,
            "title": "U.S. Census Bureau Building Permits Survey, annual county files 1990-2025",
            "publisher": "U.S. Census Bureau",
            "license": "Public domain (U.S. Government work)",
            "landing_page": "https://www.census.gov/construction/bps/",
            "sources": sources,
        }
        CAPTURE_MANIFEST.parent.mkdir(parents=True, exist_ok=True)
        CAPTURE_MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def read_year(path: Path, year: int, counties: dict[str, str]) -> list[dict]:
    """The Kansas county rows of one year's annual county file."""
    rows = []
    for line in path.read_text(encoding="latin-1").splitlines():
        values = [value.strip() for value in line.split(",")]
        if len(values) < 30 or values[1] != "20":
            continue
        date = values[0]
        if date not in (str(year), f"{str(year)[2:]}99"):
            raise SystemExit(f"{path.name}: date {date!r} is not the annual figure for {year}")
        fips = "20" + values[2]
        if fips not in counties:
            raise SystemExit(f"{path.name}: unknown county {fips}")
        if values[5].removesuffix(" County").lower() != counties[fips].lower():
            raise SystemExit(f"{path.name}: {fips} is named {values[5]!r}, county history has {counties[fips]!r}")
        numbers = [int(value) for value in values[6:30]]
        estimate, reported = numbers[:12], numbers[12:]
        row: dict = {"county_fips": fips, "county": counties[fips], "year": year}
        for i, size in enumerate(SIZES):
            row[f"buildings_{size}"], row[f"units_{size}"] = estimate[3 * i], estimate[3 * i + 1]
        row["units_total"] = sum(estimate[3 * i + 1] for i in range(4))
        row["value_dollars"] = sum(estimate[3 * i + 2] for i in range(4))
        row["reported_units_total"] = sum(reported[3 * i + 1] for i in range(4))
        row["reported_value_dollars"] = sum(reported[3 * i + 2] for i in range(4))
        rows.append(row)
    if len({row["county_fips"] for row in rows}) != len(rows):
        raise SystemExit(f"{path.name}: a county appears twice")
    return rows


def _order(row: dict) -> tuple:
    return (row["county_fips"], int(row["year"]))


def build(raw_dir: Path) -> None:
    counties = _counties()
    pins = _pins()
    for pin in pins.values():
        path = raw_dir / pin["filename"]
        if not path.exists() or "sha256:" + sha256_file(path) != pin["sha256"]:
            raise SystemExit(f"{path} is missing or differs from the pinned digest; run capture first")
    rows: list[dict] = []
    for year in range(FIRST, LAST + 1):
        rows += read_year(raw_dir / pins[f"co{year}a"]["filename"], year, counties)
    rows.sort(key=_order)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=FIELDS, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    (OUT_DIR / "county_permit_years.csv").write_text(buffer.getvalue(), encoding="utf-8")
    per_year = {year: [row for row in rows if row["year"] == year] for year in range(FIRST, LAST + 1)}
    report = {
        "dataset_id": DATASET_ID,
        "version": VERSION,
        "source_files": len(pins),
        "years": [FIRST, LAST],
        "rows": len(rows),
        "counties": len(counties),
        "counties_never_reporting": sorted(set(counties) - {row["county_fips"] for row in rows}),
        "counties_reporting": {str(year): len(items) for year, items in per_year.items()},
        "units_in_reporting_counties": {str(year): sum(row["units_total"] for row in items) for year, items in per_year.items()},
        "imputed_share_of_units_percent": round(
            100 * (1 - sum(row["reported_units_total"] for row in rows) / sum(row["units_total"] for row in rows)), 2),
        "notes": [
            "Units are new privately owned housing units authorized by building permits, as the Census Bureau estimates them, including imputation for permit offices that did not answer; reported_* columns hold the reported figures alone.",
            "Only places that issue building permits are covered. A county with no reporting permit place in a year has no row: no permit data, not zero.",
            "Values are the construction cost on the permits, in dollars of each year, not adjusted for inflation, without land.",
        ],
    }
    (OUT_DIR / "validation_report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    sums = "".join(f"{sha256_file(OUT_DIR / name)}  {name}\n" for name in sorted(OUTPUT_FILES))
    (OUT_DIR / "sha256sums.txt").write_text(sums, encoding="utf-8")
    print(f"built {len(rows)} county-years")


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
    counties = _counties()
    with (out_dir / "county_permit_years.csv").open(encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        if tuple(reader.fieldnames or ()) != FIELDS:
            return ["county_permit_years.csv has unexpected columns"]
        rows = list(reader)
    if [_order(row) for row in rows] != sorted(_order(row) for row in rows) or len({_order(row) for row in rows}) != len(rows):
        problems.append("county_permit_years.csv must be sorted with no repeated county and year")
    for row in rows:
        where = f"{row['county_fips']} {row['year']}"
        if counties.get(row["county_fips"]) != row["county"]:
            problems.append(f"{where}: county name does not match county history")
        if not FIRST <= int(row["year"]) <= LAST:
            problems.append(f"{where}: year outside {FIRST}-{LAST}")
        if not all(row[field].isdigit() for field in FIELDS[3:]):
            problems.append(f"{where}: counts and values must be whole numbers")
            continue
        n = {field: int(row[field]) for field in FIELDS[3:]}
        if n["units_total"] != sum(n[f"units_{size}"] for size in SIZES):
            problems.append(f"{where}: units by building size do not add up to the total")
        if n["units_1"] != n["buildings_1"]:
            problems.append(f"{where}: one-unit buildings and units differ")
        if n["units_2"] != 2 * n["buildings_2"]:
            problems.append(f"{where}: two-unit buildings do not hold two units each")
        if not 3 * n["buildings_3_4"] <= n["units_3_4"] <= 4 * n["buildings_3_4"]:
            problems.append(f"{where}: three- and four-unit buildings hold the wrong number of units")
        if n["units_5_plus"] < 5 * n["buildings_5_plus"]:
            problems.append(f"{where}: five-or-more-unit buildings hold fewer than five units each")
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
