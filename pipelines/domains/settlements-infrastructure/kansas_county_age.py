"""Kansas county age profiles: men and women in every five-year age group, for every Kansas county, each year from
1990 to 2025, from the U.S. Census Bureau's Population Estimates Program.

This is the age-and-sex companion to ``kansas_county_population_estimates.py``, and its verify checks that the age
groups add up to that release's county totals in every year. Nothing is interpolated: every count is one the Census
Bureau published. The sources, one per decade, are:

* 1990s: ``stch-icen1990.txt`` ... ``stch-icen1999.txt``, intercensal July 1 estimates by age group, sex, race and
  Hispanic origin. The build adds the race and origin rows together, and joins the "under 1" and "1-4" groups into
  "0-4" so that every decade has the same eighteen groups;
* 2000s: ``co-est00int-agesex-5yr.csv``, intercensal July 1 estimates for 2000-2009 by sex and five-year age group;
* 2010s: ``cc-est2020int-agesex-20.csv``, intercensal July 1 estimates for 2010-2019 (YEAR codes 2-11);
* 2020s: ``cc-est2025-agesex-20.csv`` (Vintage 2025), postcensal July 1 estimates for 2020-2025 (YEAR codes 2-7).

The two 2010-2025 files also publish each county's median age; it is carried as published for those years and left
blank before 2010, because a median worked out from five-year groups would be an interpolation.

It writes:

* ``county_age_sex_years.csv``: one row per county, year and age group, with men and women;
* ``kansas_age_sex_years.csv``: the same for the state, as the sum of its counties;
* ``county_age_summary_years.csv``: per county and year, the population and the people under 20, 20-64, 65 and
  older, and 85 and older (all exact sums of five-year groups), and the published median age from 2010;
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
from collections import defaultdict
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DATASET_ID = "kansas-county-age"
VERSION = "v1"
OUT_DIR = REPO_ROOT / "data/processed/settlements-infrastructure" / DATASET_ID / VERSION
COUNTY_RELEASE = REPO_ROOT / "data/processed/settlements-infrastructure/kansas-county-history/v1"
POPULATION_RELEASE = REPO_ROOT / "data/processed/settlements-infrastructure/kansas-county-population-estimates/v1"
CAPTURE_MANIFEST = REPO_ROOT / "data/raw/settlements-infrastructure" / DATASET_ID / "capture-manifest.json"
OUTPUT_FILES = ("county_age_sex_years.csv", "county_age_summary_years.csv", "kansas_age_sex_years.csv", "validation_report.json")
BASE = "https://www2.census.gov/programs-surveys/popest"
SOURCES = (
    *((f"stch_icen{year}", f"{BASE}/tables/1990-2000/intercensal/st-co/stch-icen{year}.txt") for year in range(1990, 2000)),
    ("co_est00int_agesex_5yr", f"{BASE}/datasets/2000-2010/intercensal/county/co-est00int-agesex-5yr.csv"),
    ("cc_est2020int_agesex_20", f"{BASE}/datasets/2010-2020/intercensal/county/asrh/cc-est2020int-agesex-20.csv"),
    ("cc_est2025_agesex_20", f"{BASE}/datasets/2020-2025/counties/asrh/cc-est2025-agesex-20.csv"),
)
FIRST, LAST = 1990, 2025
MEDIAN_FROM = 2010
AGE_GROUPS = ("0-4", "5-9", "10-14", "15-19", "20-24", "25-29", "30-34", "35-39", "40-44", "45-49", "50-54", "55-59",
              "60-64", "65-69", "70-74", "75-79", "80-84", "85+")
# Column stems in the 2010s and 2020s files, in AGE_GROUPS order.
STEMS = ("AGE04", "AGE59", "AGE1014", "AGE1519", "AGE2024", "AGE2529", "AGE3034", "AGE3539", "AGE4044", "AGE4549",
         "AGE5054", "AGE5559", "AGE6064", "AGE6569", "AGE7074", "AGE7579", "AGE8084", "AGE85PLUS")
SEX_FIELDS = ("county_fips", "county", "year", "age_group", "male", "female")
STATE_FIELDS = ("year", "age_group", "male", "female")
SUMMARY_FIELDS = ("county_fips", "county", "year", "population", "under_20", "age_20_64", "age_65_plus", "age_85_plus", "median_age")
BASIS = {**{year: "intercensal estimate July 1" for year in range(1990, 2020)},
         **{year: "postcensal estimate July 1 (Vintage 2025)" for year in range(2020, 2026)}}

Counts = dict[tuple[str, int], list[list[int]]]  # (FIPS, year) -> 18 groups of [male, female]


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
            request = urllib.request.Request(url, headers={"User-Agent": "KFM county age capture"})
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
            "title": "U.S. Census Bureau Population Estimates Program, county population by age and sex 1990-2025",
            "publisher": "U.S. Census Bureau",
            "license": "Public domain (U.S. Government work)",
            "landing_page": "https://www.census.gov/programs-surveys/popest.html",
            "sources": sources,
        }
        CAPTURE_MANIFEST.parent.mkdir(parents=True, exist_ok=True)
        CAPTURE_MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def _rows(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="latin-1", newline="") as handle:
        return list(csv.DictReader(handle))


def _empty() -> list[list[int]]:
    return [[0, 0] for _ in AGE_GROUPS]


def read_1990s(path: Path) -> tuple[int, Counts]:
    """(year, counts) for Kansas counties from one stch-icen file; "<1" and "1-4" become "0-4"."""
    counts: Counts = defaultdict(_empty)
    year = None
    for line in path.read_text(encoding="latin-1").splitlines():
        parts = line.split()
        if len(parts) != 6:
            raise SystemExit(f"{path.name}: unexpected line {line!r}")
        if not parts[1].startswith("20"):
            continue
        year = 1900 + int(parts[0])
        group, race_sex = int(parts[2]), int(parts[3])
        if not 0 <= group <= 18 or not 1 <= race_sex <= 8:
            raise SystemExit(f"{path.name}: unexpected codes in {line!r}")
        counts[(parts[1], year)][max(group - 1, 0)][0 if race_sex % 2 else 1] += int(parts[5])
    if year is None:
        raise SystemExit(f"{path.name}: no Kansas rows")
    return year, counts


def read_2000s(path: Path) -> Counts:
    counts: Counts = defaultdict(_empty)
    for row in _rows(path):
        if row["STATE"] != "20" or row["COUNTY"] == "000" or row["SEX"] == "0" or row["AGEGRP"] == "0":
            continue
        group, sex = int(row["AGEGRP"]) - 1, int(row["SEX"]) - 1
        for year in range(2000, 2010):
            counts[("20" + row["COUNTY"], year)][group][sex] = int(row[f"POPESTIMATE{year}"])
    return counts


def read_wide(path: Path, first_year: int, codes: range) -> tuple[Counts, dict[tuple[str, int], str]]:
    """Counts and published median ages from a cc-est agesex file; YEAR code c is July 1 of first_year + c - codes[0]."""
    counts: Counts = {}
    medians: dict[tuple[str, int], str] = {}
    for row in _rows(path):
        code = int(row["YEAR"])
        if row["STATE"] != "20" or code not in codes:
            continue
        key = ("20" + row["COUNTY"].zfill(3), first_year + code - codes[0])
        counts[key] = [[int(row[f"{stem}_MALE"]), int(row[f"{stem}_FEM"])] for stem in STEMS]
        if sum(map(sum, counts[key])) != int(row["POPESTIMATE"]):
            raise SystemExit(f"{path.name} {key}: age groups do not add up to POPESTIMATE")
        medians[key] = row["MEDIAN_AGE_TOT"]
    return counts, medians


def summarize(groups: list[list[int]]) -> dict[str, int]:
    totals = [male + female for male, female in groups]
    return {"population": sum(totals), "under_20": sum(totals[:4]), "age_20_64": sum(totals[4:13]),
            "age_65_plus": sum(totals[13:]), "age_85_plus": totals[17]}


def _write(name: str, fields: tuple[str, ...], rows: list[dict]) -> None:
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=fields, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    (OUT_DIR / name).write_text(buffer.getvalue(), encoding="utf-8")


def build(raw_dir: Path) -> None:
    counties = _counties()
    pins = _pins()
    for pin in pins.values():
        path = raw_dir / pin["filename"]
        if not path.exists() or "sha256:" + sha256_file(path) != pin["sha256"]:
            raise SystemExit(f"{path} is missing or differs from the pinned digest; run capture first")

    def file(key: str) -> Path:
        return raw_dir / pins[key]["filename"]

    counts: Counts = {}
    for year in range(1990, 2000):
        got, part = read_1990s(file(f"stch_icen{year}"))
        if got != year:
            raise SystemExit(f"stch-icen{year}.txt holds {got}")
        counts.update(part)
    counts.update(read_2000s(file("co_est00int_agesex_5yr")))
    part, medians = read_wide(file("cc_est2020int_agesex_20"), 2010, range(2, 12))
    counts.update(part)
    part, later = read_wide(file("cc_est2025_agesex_20"), 2020, range(2, 8))
    counts.update(part)
    medians.update(later)

    years = range(FIRST, LAST + 1)
    expected = {(fips, year) for fips in counties for year in years}
    if set(counts) != expected:
        raise SystemExit(f"unexpected county-years: {sorted(set(counts) ^ expected)[:5]}")
    sex_rows, summary_rows, state_rows = [], [], []
    for fips in sorted(counties):
        for year in years:
            groups = counts[(fips, year)]
            sex_rows += [{"county_fips": fips, "county": counties[fips], "year": year, "age_group": label, "male": male, "female": female}
                         for label, (male, female) in zip(AGE_GROUPS, groups)]
            summary_rows.append({"county_fips": fips, "county": counties[fips], "year": year, **summarize(groups),
                                 "median_age": medians[(fips, year)] if year >= MEDIAN_FROM else ""})
    for year in years:
        for index, label in enumerate(AGE_GROUPS):
            state_rows.append({"year": year, "age_group": label,
                               "male": sum(counts[(fips, year)][index][0] for fips in counties),
                               "female": sum(counts[(fips, year)][index][1] for fips in counties)})

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    _write("county_age_sex_years.csv", SEX_FIELDS, sex_rows)
    _write("kansas_age_sex_years.csv", STATE_FIELDS, state_rows)
    _write("county_age_summary_years.csv", SUMMARY_FIELDS, summary_rows)
    state_65 = {year: sum(row["male"] + row["female"] for row in state_rows if row["year"] == year and row["age_group"] in AGE_GROUPS[13:])
                for year in (1990, 2025)}
    report = {
        "dataset_id": DATASET_ID,
        "version": VERSION,
        "source_files": len(pins),
        "years": [FIRST, LAST],
        "median_age_years": [MEDIAN_FROM, LAST],
        "age_groups": list(AGE_GROUPS),
        "county_age_rows": len(sex_rows),
        "summary_rows": len(summary_rows),
        "counties": len(counties),
        "kansas_65_plus": {str(year): value for year, value in state_65.items()},
        "notes": [
            "Every year is a July 1 estimate: 1990-2019 intercensal, 2020-2025 Vintage 2025 postcensal.",
            "The 1990s counts are sums of the Census Bureau's race and Hispanic-origin rows; its '<1' and '1-4' groups are joined into '0-4'.",
            "Median age is the Census Bureau's published figure for 2010-2025 and is blank for 1990-2009; it is never computed here.",
            "Under 20, 20-64, 65 and older, and 85 and older are exact sums of five-year groups.",
        ],
    }
    (OUT_DIR / "validation_report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    sums = "".join(f"{sha256_file(OUT_DIR / name)}  {name}\n" for name in sorted(OUTPUT_FILES))
    (OUT_DIR / "sha256sums.txt").write_text(sums, encoding="utf-8")
    print(f"built {len(sex_rows)} county age rows and {len(summary_rows)} county-years")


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

    def read(path: Path) -> list[dict[str, str]]:
        with path.open(encoding="utf-8", newline="") as handle:
            return list(csv.DictReader(handle))

    sex_rows = read(out_dir / "county_age_sex_years.csv")
    state_rows = read(out_dir / "kansas_age_sex_years.csv")
    summary = read(out_dir / "county_age_summary_years.csv")
    totals = {(row["county_fips"], int(row["year"])): int(row["population"])
              for row in read(POPULATION_RELEASE / "county_population_years.csv")}
    years = list(range(FIRST, LAST + 1))
    if [(row["county_fips"], int(row["year"]), row["age_group"]) for row in sex_rows] != [
            (fips, year, label) for fips in sorted(counties) for year in years for label in AGE_GROUPS]:
        problems.append("county_age_sex_years.csv must hold every county, year and age group once, sorted")
        return problems
    if [(int(row["year"]), row["age_group"]) for row in state_rows] != [(year, label) for year in years for label in AGE_GROUPS]:
        problems.append("kansas_age_sex_years.csv must hold every year and age group once, sorted")
    groups: dict[tuple[str, int], list[list[int]]] = defaultdict(list)
    state_sum: dict[tuple[int, str], list[int]] = defaultdict(lambda: [0, 0])
    for row in sex_rows:
        if counties[row["county_fips"]] != row["county"]:
            problems.append(f"{row['county_fips']}: county name does not match county history")
        if not (row["male"].isdigit() and row["female"].isdigit()):
            problems.append(f"{row['county_fips']} {row['year']} {row['age_group']}: counts are not whole numbers")
            continue
        pair = [int(row["male"]), int(row["female"])]
        groups[(row["county_fips"], int(row["year"]))].append(pair)
        cell = state_sum[(int(row["year"]), row["age_group"])]
        cell[0] += pair[0]
        cell[1] += pair[1]
    for row in state_rows:
        if state_sum[(int(row["year"]), row["age_group"])] != [int(row["male"]), int(row["female"])]:
            problems.append(f"Kansas {row['year']} {row['age_group']}: is not the sum of its counties")
    if [(row["county_fips"], int(row["year"])) for row in summary] != [(fips, year) for fips in sorted(counties) for year in years]:
        problems.append("county_age_summary_years.csv must hold every county and year once, sorted")
    for row in summary:
        key = (row["county_fips"], int(row["year"]))
        where = f"{key[0]} {key[1]}"
        expected = summarize(groups[key])
        if {name: int(row[name]) for name in expected} != expected:
            problems.append(f"{where}: summary does not match the age groups")
        if expected["population"] != totals.get(key):
            problems.append(f"{where}: age groups add up to {expected['population']}, population estimates v1 has {totals.get(key)}")
        if key[1] >= MEDIAN_FROM:
            try:
                if not 15 <= float(row["median_age"]) <= 70:
                    problems.append(f"{where}: median age {row['median_age']} is out of range")
            except ValueError:
                problems.append(f"{where}: published median age is missing")
        elif row["median_age"]:
            problems.append(f"{where}: median age before {MEDIAN_FROM} must stay blank")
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
