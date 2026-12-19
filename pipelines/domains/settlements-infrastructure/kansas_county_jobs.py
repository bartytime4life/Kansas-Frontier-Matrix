"""Kansas county jobs by industry: business establishments, paid employees and annual payroll in every Kansas
county, by NAICS sector, each year from 1998 to 2023, from the U.S. Census Bureau's County Business Patterns.

County Business Patterns counts private employer establishments and the people on their payroll in the pay period
that includes March 12. It leaves out the self-employed, most government workers, private households, railroads and
most farm workers (crop and animal production), so it is a picture of paid private jobs, not of all work. Sector
codes follow NAICS, which the Census Bureau revised in 2002, 2007, 2012, 2017 and 2022; at the two-digit sector level
used here the sectors are comparable across those years, with the changes noted in the dataset card.

Nothing is filled in. Where the Census Bureau withheld a figure to protect a business, it stays blank:

* 1998-2017 files give a letter range (A = 0-19 employees ... M = 100,000 or more) where employees are withheld;
  the range is kept, decoded, beside the blank. Through 2016 every sector is published with its establishment count;
* from 2017 the Census Bureau leaves out sectors with too few establishments to publish, and from 2018 it stopped
  withholding cells and relies on the noise it adds to every figure. A sector missing from a 2017-2023 county is
  "not published", not zero. The noise flag (G under 2%, H 2-5%, J 5% or more; published from 2007) is kept.

Each year's file is ``cbpYYco.zip`` from ``www2.census.gov/programs-surveys/cbp/datasets/YYYY/``. The Kansas rows
for county 999 ("statewide", establishments with no fixed county) are left out, so the counties do not add up to the
Census Bureau's state totals.

It writes:

* ``county_sector_years.csv``: one row per county, year and published sector, and one ``total`` row per county and
  year, with establishments, employees (blank where withheld), the withheld range, annual payroll in thousands of
  dollars (blank where withheld) and the noise flag;
* ``sectors.csv``: the NAICS sector codes and names;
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
import zipfile
from collections import defaultdict
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DATASET_ID = "kansas-county-jobs"
VERSION = "v1"
OUT_DIR = REPO_ROOT / "data/processed/settlements-infrastructure" / DATASET_ID / VERSION
COUNTY_RELEASE = REPO_ROOT / "data/processed/settlements-infrastructure/kansas-county-history/v1"
CAPTURE_MANIFEST = REPO_ROOT / "data/raw/settlements-infrastructure" / DATASET_ID / "capture-manifest.json"
OUTPUT_FILES = ("county_sector_years.csv", "sectors.csv", "validation_report.json")
FIRST, LAST = 1998, 2023
ALL_SECTORS_THROUGH = 2016  # every sector row published, so sector establishments add up to the total
RANGES_THROUGH = 2017  # last year with withheld cells and letter ranges
BASE = "https://www2.census.gov/programs-surveys/cbp/datasets"
SOURCES = tuple((f"cbp{year}", f"{BASE}/{year}/cbp{str(year)[2:]}co.zip") for year in range(FIRST, LAST + 1))
SECTORS = {
    "11": "Agriculture, forestry, fishing and hunting", "21": "Mining, quarrying, and oil and gas extraction",
    "22": "Utilities", "23": "Construction", "31": "Manufacturing", "42": "Wholesale trade", "44": "Retail trade",
    "48": "Transportation and warehousing", "51": "Information", "52": "Finance and insurance",
    "53": "Real estate and rental and leasing", "54": "Professional, scientific, and technical services",
    "55": "Management of companies and enterprises", "56": "Administrative and support and waste management and remediation services",
    "61": "Educational services", "62": "Health care and social assistance", "71": "Arts, entertainment, and recreation",
    "72": "Accommodation and food services", "81": "Other services (except public administration)",
    "95": "Auxiliaries (except corporate, subsidiary, and regional managing offices)", "99": "Industries not classified",
}
RANGES = {"A": "0-19", "B": "20-99", "C": "100-249", "E": "250-499", "F": "500-999", "G": "1,000-2,499", "H": "2,500-4,999",
          "I": "5,000-9,999", "J": "10,000-24,999", "K": "25,000-49,999", "L": "50,000-99,999", "M": "100,000 or more"}
NOISE = ("G", "H", "J")
FIELDS = ("county_fips", "county", "year", "naics", "establishments", "employees", "employees_withheld_range",
          "annual_payroll_thousands", "noise_flag")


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
            request = urllib.request.Request(url, headers={"User-Agent": "KFM county jobs capture"})
            with urllib.request.urlopen(request, timeout=600) as response:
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
            "title": "U.S. Census Bureau County Business Patterns, county files 1998-2023",
            "publisher": "U.S. Census Bureau",
            "license": "Public domain (U.S. Government work)",
            "landing_page": "https://www.census.gov/programs-surveys/cbp.html",
            "sources": sources,
        }
        CAPTURE_MANIFEST.parent.mkdir(parents=True, exist_ok=True)
        CAPTURE_MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def read_year(path: Path, year: int, counties: dict[str, str]) -> list[dict]:
    """The Kansas county rows for the total and the two-digit sectors of one year's county file."""
    rows = []
    with zipfile.ZipFile(path) as archive:
        names = [name for name in archive.namelist() if name.lower().endswith(".txt")]
        if len(names) != 1:
            raise SystemExit(f"{path.name}: expected one text file, found {names}")
        with archive.open(names[0]) as raw:
            lines = io.TextIOWrapper(raw, encoding="latin-1", newline="")
            header = next(csv.reader([next(lines)]))
            keys = [key.lower() for key in header]
            kansas = (line for line in lines if line.startswith(('"20",', "20,")))
            for values in csv.reader(kansas):
                row = dict(zip(keys, values))
                if row["fipstate"] != "20" or row["fipscty"] == "999":
                    continue
                code = row["naics"]
                if code == "------":
                    naics = "total"
                elif code.endswith("----") and code[2:] == "----":
                    naics = code[:2]
                else:
                    continue
                fips = "20" + row["fipscty"]
                if fips not in counties:
                    raise SystemExit(f"{path.name}: unknown county {fips}")
                if naics != "total" and naics not in SECTORS:
                    raise SystemExit(f"{path.name}: unknown sector {code}")
                flag = (row.get("empflag") or "").strip()
                noise = (row.get("emp_nf") or "").strip()
                withheld = bool(flag) or noise == "D"
                if flag and flag not in RANGES:
                    raise SystemExit(f"{path.name}: unknown employment flag {flag!r}")
                if withheld and int(row["emp"]) != 0:
                    raise SystemExit(f"{path.name} {fips} {code}: withheld cell with employees {row['emp']}")
                rows.append({
                    "county_fips": fips, "county": counties[fips], "year": year, "naics": naics,
                    "establishments": int(row["est"]),
                    "employees": "" if withheld else int(row["emp"]),
                    "employees_withheld_range": RANGES.get(flag, "withheld" if withheld else ""),
                    "annual_payroll_thousands": "" if withheld else int(row["ap"]),
                    "noise_flag": noise if noise in NOISE else "",
                })
    return rows


def _order(row: dict) -> tuple:
    return (row["county_fips"], int(row["year"]), "" if row["naics"] == "total" else row["naics"])


def build(raw_dir: Path) -> None:
    counties = _counties()
    pins = _pins()
    for pin in pins.values():
        path = raw_dir / pin["filename"]
        if not path.exists() or "sha256:" + sha256_file(path) != pin["sha256"]:
            raise SystemExit(f"{path} is missing or differs from the pinned digest; run capture first")
    rows: list[dict] = []
    for year in range(FIRST, LAST + 1):
        rows += read_year(raw_dir / pins[f"cbp{year}"]["filename"], year, counties)
    rows.sort(key=_order)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=FIELDS, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    (OUT_DIR / "county_sector_years.csv").write_text(buffer.getvalue(), encoding="utf-8")
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(("naics", "sector"))
    writer.writerows(SECTORS.items())
    (OUT_DIR / "sectors.csv").write_text(buffer.getvalue(), encoding="utf-8")
    totals = {(row["county_fips"], row["year"]): row for row in rows if row["naics"] == "total"}
    report = {
        "dataset_id": DATASET_ID,
        "version": VERSION,
        "source_files": len(pins),
        "years": [FIRST, LAST],
        "withheld_range_years": [FIRST, RANGES_THROUGH],
        "all_sectors_through": ALL_SECTORS_THROUGH,
        "rows": len(rows),
        "counties": len(counties),
        "withheld_rows": sum(1 for row in rows if row["employees"] == ""),
        "withheld_county_totals": sum(1 for row in totals.values() if row["employees"] == ""),
        "employees_in_counties_with_a_published_total": {
            str(year): sum(int(totals[(fips, year)]["employees"]) for fips in counties if totals[(fips, year)]["employees"] != "")
            for year in (FIRST, 2008, 2019, LAST)},
        "notes": [
            "Employees are those on the payroll in the pay period including March 12; annual payroll is in thousands of dollars, not adjusted for inflation.",
            "County Business Patterns leaves out the self-employed, most government workers, private households, railroads and most farm workers.",
            "1998-2017: withheld employees and payroll are blank, with the Census Bureau's letter range decoded in employees_withheld_range.",
            "2017-2023: sectors too small to publish are left out, so a missing sector is not zero; from 2018 figures carry noise instead of being withheld.",
            "Kansas rows for county 999 (statewide, no fixed county) are left out, so the counties do not add up to the state.",
        ],
    }
    (OUT_DIR / "validation_report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    sums = "".join(f"{sha256_file(OUT_DIR / name)}  {name}\n" for name in sorted(OUTPUT_FILES))
    (OUT_DIR / "sha256sums.txt").write_text(sums, encoding="utf-8")
    print(f"built {len(rows)} rows")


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
    with (out_dir / "county_sector_years.csv").open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    with (out_dir / "sectors.csv").open(encoding="utf-8", newline="") as handle:
        if {row["naics"]: row["sector"] for row in csv.DictReader(handle)} != SECTORS:
            problems.append("sectors.csv does not match the NAICS sector list")
    if [_order(row) for row in rows] != sorted(_order(row) for row in rows) or len({_order(row) for row in rows}) != len(rows):
        problems.append("county_sector_years.csv must be sorted with no repeated county, year and sector")
    years = range(FIRST, LAST + 1)
    if {(row["county_fips"], int(row["year"])) for row in rows if row["naics"] == "total"} != {(fips, year) for fips in counties for year in years}:
        problems.append("every county needs a total row in every year")
    sector_est: dict[tuple[str, int], int] = defaultdict(int)
    total_est: dict[tuple[str, int], int] = {}
    for row in rows:
        year, where = int(row["year"]), f"{row['county_fips']} {row['year']} {row['naics']}"
        if counties.get(row["county_fips"]) != row["county"]:
            problems.append(f"{where}: county name does not match county history")
        if row["naics"] != "total" and row["naics"] not in SECTORS:
            problems.append(f"{where}: unknown sector")
        if not row["establishments"].isdigit():
            problems.append(f"{where}: establishments is not a whole number")
            continue
        withheld = row["employees"] == ""
        if withheld != (row["annual_payroll_thousands"] == "") or withheld != bool(row["employees_withheld_range"]):
            problems.append(f"{where}: employees, payroll and the withheld range disagree")
        if row["employees_withheld_range"] and row["employees_withheld_range"] not in (*RANGES.values(), "withheld"):
            problems.append(f"{where}: unknown withheld range")
        if row["employees_withheld_range"] in RANGES.values() and year > RANGES_THROUGH:
            problems.append(f"{where}: letter ranges are only published to {RANGES_THROUGH}")
        if row["noise_flag"] and (row["noise_flag"] not in NOISE or year < 2007):
            problems.append(f"{where}: noise flag {row['noise_flag']!r} is not valid for {year}")
        key = (row["county_fips"], year)
        if row["naics"] == "total":
            total_est[key] = int(row["establishments"])
        else:
            sector_est[key] += int(row["establishments"])
    for key, total in total_est.items():
        published = sector_est.get(key, 0)
        if key[1] <= ALL_SECTORS_THROUGH and published != total:
            problems.append(f"{key}: sector establishments add up to {published}, the total is {total}")
        if published > total:
            problems.append(f"{key}: sector establishments ({published}) exceed the total ({total})")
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
