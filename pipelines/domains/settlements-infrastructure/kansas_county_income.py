"""Kansas county income and poverty: each Kansas county's median household income and share of people in poverty,
by year, from the U.S. Census Bureau's Small Area Income and Poverty Estimates (SAIPE).

Built with the county-history pipeline pattern. SAIPE publishes one fixed-width text file per state and year
(``est93-ks.dat`` ... ``est25-ks.txt``). Kansas county files exist for 1993, 1995 and every year from 1997; SAIPE made
no county estimates for 1994 or 1996, and the 1989 county release is not in the same archive. Each file has a
Kansas row (county code 000) and one row per county with:

* people of all ages in poverty: count and percent, each with a 90% confidence interval;
* people under 18 in poverty: count and percent, with intervals;
* related children 5 to 17 in families in poverty: count and percent, with intervals;
* median household income in dollars of that year (not adjusted for inflation), with its 90% interval.

These are model estimates, not counts: SAIPE combines survey data (the CPS before 2005, the American Community Survey
from 2005), tax records and program data. The build keeps the intervals beside every estimate so that a reader can
see how uncertain a small county's figure is.

Version 2 adds 2025, which the Census Bureau published on December 10, 2026. Version 1 ends at 2024 and stays as it
was released (ADR-0052). ``verify`` also checks that every row of version 1 is in version 2 unchanged, apart from any
change listed in ``REVISIONS``. The code that built version 1 is in git history.

It writes:

* ``county_income_years.csv``: one row per county and year;
* ``kansas_income_years.csv``: the Kansas statewide row for each year;
* ``validation_report.json`` and ``sha256sums.txt``.

Commands, as in ``kansas_county_history.py``:

  capture  Download the pinned files and check each SHA-256 digest (``--repin`` writes new pins instead; review them
           before committing).
  build    Turn the captured files into the processed dataset (standard library).
  verify   Re-check the committed dataset with the standard library only.

Usage::

    python pipelines/domains/settlements-infrastructure/kansas_county_income.py capture RAW_DIR
    python pipelines/domains/settlements-infrastructure/kansas_county_income.py build RAW_DIR
    python pipelines/domains/settlements-infrastructure/kansas_county_income.py verify
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import re
import sys
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DATASET_ID = "kansas-county-income"
VERSION = "v2"
DATASET_DIR = REPO_ROOT / "data/processed/settlements-infrastructure" / DATASET_ID
OUT_DIR = DATASET_DIR / VERSION
FIRST_DIR = DATASET_DIR / "v1"
COUNTY_RELEASE = REPO_ROOT / "data/processed/settlements-infrastructure/kansas-county-history/v1"
CAPTURE_MANIFEST = REPO_ROOT / "data/raw/settlements-infrastructure" / DATASET_ID / "capture-manifest-v2.json"
OUTPUT_FILES = ("county_income_years.csv", "kansas_income_years.csv", "validation_report.json")
BASE_URL = "https://www2.census.gov/programs-surveys/saipe/datasets"
YEARS = (1993, 1995, *range(1997, 2026))
ADDED_YEARS = (2025,)  # years that version 1 does not have
# Figures the Census Bureau changed after version 1, as (county_fips or "20000", year, column): (old, new).
REVISIONS: dict[tuple[str, int, str], tuple[str, str]] = {}
# Output columns, in the order SAIPE writes the first 23 numbers of each row (after state and county codes).
VALUES = (
    "poverty_all_ages", "poverty_all_ages_lo", "poverty_all_ages_hi",
    "poverty_all_ages_pct", "poverty_all_ages_pct_lo", "poverty_all_ages_pct_hi",
    "poverty_under_18", "poverty_under_18_lo", "poverty_under_18_hi",
    "poverty_under_18_pct", "poverty_under_18_pct_lo", "poverty_under_18_pct_hi",
    "poverty_5_17", "poverty_5_17_lo", "poverty_5_17_hi",
    "poverty_5_17_pct", "poverty_5_17_pct_lo", "poverty_5_17_pct_hi",
    "median_household_income", "median_household_income_lo", "median_household_income_hi",
)
FIELDS = ("county_fips", "county", "year", *VALUES)
STATE_FIELDS = ("year", *VALUES)
NUMBER = re.compile(r"-?\d+(\.\d+)?")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def file_name(year: int) -> str:
    return f"est{year % 100:02d}-ks.{'dat' if year < 2004 else 'txt'}"


def url_for(year: int) -> str:
    return f"{BASE_URL}/{year}/{year}-state-and-county/{file_name(year)}"


def _counties() -> dict[str, str]:
    """Today's 105 counties, FIPS to name, from county history v1."""
    with (COUNTY_RELEASE / "county_versions.csv").open(encoding="utf-8", newline="") as handle:
        return {row["fips"]: row["name"].title().replace("Mcpherson", "McPherson")
                for row in csv.DictReader(handle) if row["end_date"] == "2000-12-31"}


def _pins() -> list[dict]:
    return json.loads(CAPTURE_MANIFEST.read_text(encoding="utf-8"))["sources"]


def capture(raw_dir: Path, repin: bool = False) -> None:
    raw_dir.mkdir(parents=True, exist_ok=True)
    pins = {} if repin else {pin["year"]: pin for pin in _pins()}
    sources = []
    for year in YEARS:
        target = raw_dir / file_name(year)
        if not target.exists():
            request = urllib.request.Request(url_for(year), headers={"User-Agent": "KFM SAIPE capture"})
            with urllib.request.urlopen(request, timeout=120) as response:
                target.write_bytes(response.read())
        actual = "sha256:" + sha256_file(target)
        if not repin and actual != pins[year]["sha256"]:
            raise SystemExit(f"{target.name}: {actual} does not match pinned {pins[year]['sha256']}; "
                             "the Census Bureau revised the file, so capture with --repin and publish a new version")
        sources.append({"key": f"saipe_{year}", "year": year, "filename": target.name, "url": url_for(year),
                        "bytes": target.stat().st_size, "sha256": actual})
        print(f"ok {target.name} {actual}")
    if repin:
        manifest = {
            "dataset_id": DATASET_ID,
            "title": "U.S. Census Bureau Small Area Income and Poverty Estimates, Kansas state and county files",
            "publisher": "U.S. Census Bureau",
            "license": "Public domain (U.S. Government work)",
            "landing_page": "https://www.census.gov/programs-surveys/saipe.html",
            "sources": sources,
        }
        CAPTURE_MANIFEST.parent.mkdir(parents=True, exist_ok=True)
        CAPTURE_MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def parse_line(line: str) -> tuple[str, list[str]]:
    """One SAIPE row to (five-digit FIPS, the 21 values after state and county codes)."""
    tokens = line.split()
    numbers = []
    for token in tokens:
        if not NUMBER.fullmatch(token):
            break
        numbers.append(token)
    if len(numbers) < 23:
        raise ValueError(f"expected at least 23 numbers, found {len(numbers)}: {line[:60]!r}")
    state, county = int(numbers[0]), int(numbers[1])
    return f"{state:02d}{county:03d}", numbers[2:23]


def build(raw_dir: Path) -> None:
    counties = _counties()
    county_rows, state_rows = [], []
    for pin in _pins():
        path = raw_dir / pin["filename"]
        if not path.exists() or "sha256:" + sha256_file(path) != pin["sha256"]:
            raise SystemExit(f"{path} is missing or differs from the pinned digest; run capture first")
        seen = set()
        for line in path.read_text(encoding="latin-1").splitlines():
            if not line.strip():
                continue
            fips, values = parse_line(line)
            if fips in seen:
                raise SystemExit(f"{path.name}: {fips} appears twice")
            seen.add(fips)
            record = dict(zip(VALUES, values))
            if fips == "20000":
                state_rows.append({"year": pin["year"], **record})
            elif fips in counties:
                county_rows.append({"county_fips": fips, "county": counties[fips], "year": pin["year"], **record})
            else:
                raise SystemExit(f"{path.name}: unknown Kansas county {fips}")
        if seen != {"20000", *counties}:
            raise SystemExit(f"{path.name}: expected Kansas and its 105 counties")
    county_rows.sort(key=lambda row: (row["county_fips"], row["year"]))
    state_rows.sort(key=lambda row: row["year"])

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for name, fields, rows in (("county_income_years.csv", FIELDS, county_rows),
                               ("kansas_income_years.csv", STATE_FIELDS, state_rows)):
        buffer = io.StringIO()
        writer = csv.DictWriter(buffer, fieldnames=fields, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
        (OUT_DIR / name).write_text(buffer.getvalue(), encoding="utf-8")

    years = [row["year"] for row in state_rows]
    report = {
        "dataset_id": DATASET_ID,
        "version": VERSION,
        "changes_from_v1": "Adds 2025. Every row for 1993 to 2024 is the same.",
        "source_files": len(_pins()),
        "years": years,
        "missing_years": [year for year in range(min(years), max(years) + 1) if year not in years],
        "county_rows": len(county_rows),
        "counties": len({row["county_fips"] for row in county_rows}),
        "notes": [
            "SAIPE values are model-based estimates with 90% confidence intervals (columns ending _lo and _hi), not counts.",
            "Median household income is in dollars of each estimate year, not adjusted for inflation.",
            "SAIPE made no county estimates for 1994 or 1996; those years are gaps, not zeros.",
            ("From 2005 the estimates use the American Community Survey instead of the Current Population Survey, "
             "so a change across 2004-2005 partly reflects the method."),
        ],
    }
    (OUT_DIR / "validation_report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    sums = "".join(f"{sha256_file(OUT_DIR / name)}  {name}\n" for name in sorted(OUTPUT_FILES))
    (OUT_DIR / "sha256sums.txt").write_text(sums, encoding="utf-8")
    problems = verify() + verify_against_first()
    if problems:
        raise SystemExit("\n".join(problems))
    print(f"built {len(county_rows)} county-years for {len(years)} years")


def _check_interval(where: str, row: dict, field: str, problems: list[str]) -> None:
    value, low, high = (float(row[field + suffix]) for suffix in ("", "_lo", "_hi"))
    if not low <= value <= high:
        problems.append(f"{where}: {field} {value} is outside its interval {low}-{high}")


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
    with (out_dir / "county_income_years.csv").open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    with (out_dir / "kansas_income_years.csv").open(encoding="utf-8", newline="") as handle:
        state = list(csv.DictReader(handle))
    counties = _counties()
    years = report["years"]
    if [int(row["year"]) for row in state] != years:
        problems.append("kansas_income_years.csv years disagree with the validation report")
    if len(rows) != report["county_rows"] or len(rows) != len(years) * len(counties):
        problems.append("expected one row for each of the 105 counties in every year")
    keys = [(row["county_fips"], int(row["year"])) for row in rows]
    if keys != sorted(keys) or len(set(keys)) != len(keys):
        problems.append("county_income_years.csv must be sorted by county and year, with no repeats")
    for row in [*rows, *state]:
        where = f"{row.get('county_fips', '20000')} {row['year']}"
        if "county" in row and counties.get(row["county_fips"]) != row["county"]:
            problems.append(f"{where}: county name does not match county history")
        for field in VALUES[::3]:
            _check_interval(where, row, field, problems)
        for field in ("poverty_all_ages_pct", "poverty_under_18_pct", "poverty_5_17_pct"):
            if not 0 <= float(row[field]) <= 100:
                problems.append(f"{where}: {field} is not a percentage")
        if not row["median_household_income"].isdigit():
            problems.append(f"{where}: median household income is not whole dollars")
    return problems


def _table(path: Path) -> dict[tuple[str, int], dict]:
    with path.open(encoding="utf-8", newline="") as handle:
        return {(row.get("county_fips", "20000"), int(row["year"])): row for row in csv.DictReader(handle)}


def verify_against_first(first_dir: Path = FIRST_DIR, out_dir: Path = OUT_DIR) -> list[str]:
    """Version 2 adds ``ADDED_YEARS``. Any older figure that differs from version 1 must be listed in ``REVISIONS``."""
    problems, found = [], {}
    for name in ("county_income_years.csv", "kansas_income_years.csv"):
        first, second = _table(first_dir / name), _table(out_dir / name)
        if sorted({year for _, year in set(second) - set(first)}) != sorted(ADDED_YEARS) or set(first) - set(second):
            problems.append(f"{name}: the rows added to version 1 are not exactly {ADDED_YEARS}")
        for (fips, year), row in first.items():
            for field, old in row.items():
                new = second.get((fips, year), {}).get(field)
                if new is not None and new != old:
                    found[(fips, year, field)] = (old, new)
    for key in sorted(set(found) | set(REVISIONS)):
        if found.get(key) != REVISIONS.get(key):
            problems.append(f"{key[0]} {key[1]} {key[2]}: version 1 to 2 gives {found.get(key)}, listed {REVISIONS.get(key)}")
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
        problems = verify() + verify_against_first()
        for problem in problems:
            print(problem, file=sys.stderr)
        if problems:
            return 1
        print(f"verified {OUT_DIR.relative_to(REPO_ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
