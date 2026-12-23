"""Kansas county population estimates: every Kansas county's population each year from 1980 to 2025, and why it
changed from 2021 to 2025 (births, deaths and migration), from the U.S. Census Bureau's Population Estimates Program.

Built with the county-history pipeline pattern. County history v1 holds the census counts every ten years; this
release fills the years between them with the Census Bureau's own yearly estimates. Nothing is interpolated here:
every figure is one the Census Bureau published. The sources, one per decade, are:

* 1980s: ``e8089co.txt``, intercensal estimates for July 1, 1981-1989, beside the April 1, 1980 census count;
* 1990s: ``stch-icen1990.txt`` ... ``stch-icen1999.txt``, intercensal estimates for July 1 by age, sex, race and
  Hispanic origin, which the build adds up to county totals;
* 2000s: ``co-est00int-tot.csv``, intercensal estimates for July 1, 2000-2009;
* 2010s: ``cc-est2020int-agesex-20.csv``, intercensal estimates for July 1, 2010-2019 (YEAR codes 2-11);
* 2020s: ``co-est2025-alldata.csv`` (Vintage 2025), estimates for July 1, 2020-2025, and the components of change
  for each year from July 1 to July 1, 2021-2025.

Intercensal estimates were revised after the next census so that the decade runs smoothly into it; the 2020s are
postcensal and will be revised after 2030.

It writes:

* ``county_population_years.csv``: one row per county and year, 1980-2025;
* ``kansas_population_years.csv``: the statewide figure for each year;
* ``county_components_years.csv``: births, deaths, natural change, net international and domestic migration, and the
  Census Bureau's residual, per county and year, 2021-2025;
* ``validation_report.json`` and ``sha256sums.txt``.

Commands, as in ``kansas_county_income.py``: ``capture RAW_DIR [--repin]``, ``build RAW_DIR``, ``verify``.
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
from collections import defaultdict
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DATASET_ID = "kansas-county-population-estimates"
VERSION = "v1"
OUT_DIR = REPO_ROOT / "data/processed/settlements-infrastructure" / DATASET_ID / VERSION
COUNTY_RELEASE = REPO_ROOT / "data/processed/settlements-infrastructure/kansas-county-history/v1"
CAPTURE_MANIFEST = REPO_ROOT / "data/raw/settlements-infrastructure" / DATASET_ID / "capture-manifest.json"
OUTPUT_FILES = ("county_components_years.csv", "county_population_years.csv", "kansas_population_years.csv", "validation_report.json")
BASE = "https://www2.census.gov/programs-surveys/popest"
SOURCES = (
    ("e8089co", f"{BASE}/tables/1980-1990/counties/totals/e8089co.txt"),
    *((f"stch_icen{year}", f"{BASE}/tables/1990-2000/intercensal/st-co/stch-icen{year}.txt") for year in range(1990, 2000)),
    ("co_est00int_tot", f"{BASE}/datasets/2000-2010/intercensal/county/co-est00int-tot.csv"),
    ("cc_est2020int_agesex_20", f"{BASE}/datasets/2010-2020/intercensal/county/asrh/cc-est2020int-agesex-20.csv"),
    ("co_est2025_alldata", f"{BASE}/datasets/2020-2025/counties/totals/co-est2025-alldata.csv"),
)
FIRST, LAST = 1980, 2025
COMPONENT_YEARS = range(2021, 2026)
COMPONENTS = {"births": "BIRTHS", "deaths": "DEATHS", "natural_change": "NATURALCHG", "net_international_migration": "INTERNATIONALMIG",
              "net_domestic_migration": "DOMESTICMIG", "net_migration": "NETMIG", "residual": "RESIDUAL", "population_change": "NPOPCHG"}
POP_FIELDS = ("county_fips", "county", "year", "population", "basis")
STATE_FIELDS = ("year", "population", "basis")
COMPONENT_FIELDS = ("county_fips", "county", "year", *COMPONENTS)
BASIS = {1980: "census April 1", **{year: "intercensal estimate July 1" for year in range(1981, 2020)},
         **{year: "postcensal estimate July 1 (Vintage 2025)" for year in range(2020, 2026)}}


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
            request = urllib.request.Request(url, headers={"User-Agent": "KFM population estimates capture"})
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
            "title": "U.S. Census Bureau Population Estimates Program, county totals 1980-2025",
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


def read_1980s(path: Path) -> dict[str, dict[int, int]]:
    """FIPS to {year: population} for Kansas (20000) and its counties from the two-block 1980s text table."""
    out: dict[str, dict[int, int]] = defaultdict(dict)
    years: list[int] = []
    for line in path.read_text(encoding="latin-1").splitlines():
        if line.startswith("Code  Area Name"):
            years = [int(token) for token in line.split()[3:]]
        match = re.match(r"^(20\d{3}) ", line)
        if match and years:
            tokens = line.split()[-len(years):]
            if not all(token.isdigit() for token in tokens):
                raise SystemExit(f"e8089co.txt: {line[:40]!r} does not end in {len(years)} counts")
            out[match.group(1)].update(zip(years, map(int, tokens)))
    return out


def read_1990s(path: Path) -> tuple[int, dict[str, int]]:
    """(year, FIPS to population) summed over the age, sex, race and Hispanic-origin rows of one stch-icen file."""
    totals: dict[str, int] = defaultdict(int)
    year = None
    for line in path.read_text(encoding="latin-1").splitlines():
        parts = line.split()
        if len(parts) != 6:
            raise SystemExit(f"{path.name}: unexpected line {line!r}")
        if not parts[1].startswith("20"):
            continue
        year = 1900 + int(parts[0])
        totals[parts[1]] += int(parts[5])
    if year is None:
        raise SystemExit(f"{path.name}: no Kansas rows")
    totals["20000"] = sum(totals.values())
    return year, totals


def build(raw_dir: Path) -> None:
    counties = _counties()
    pins = _pins()
    for pin in pins.values():
        path = raw_dir / pin["filename"]
        if not path.exists() or "sha256:" + sha256_file(path) != pin["sha256"]:
            raise SystemExit(f"{path} is missing or differs from the pinned digest; run capture first")
    def file(key: str) -> Path:
        return raw_dir / pins[key]["filename"]

    population: dict[str, dict[int, int]] = defaultdict(dict)
    for fips, years in read_1980s(file("e8089co")).items():
        population[fips].update(years)
    for year in range(1990, 2000):
        got, totals = read_1990s(file(f"stch_icen{year}"))
        if got != year:
            raise SystemExit(f"stch-icen{year}.txt holds {got}")
        for fips, value in totals.items():
            population[fips][year] = value
    for row in _rows(file("co_est00int_tot")):
        if row["STATE"] == "20":
            fips = "20" + row["COUNTY"].zfill(3)
            for year in range(2000, 2010):
                population[fips][year] = int(row[f"POPESTIMATE{year}"])
    for row in _rows(file("cc_est2020int_agesex_20")):
        code = int(row["YEAR"])
        if 2 <= code <= 11:
            population["20" + row["COUNTY"].zfill(3)][2008 + code] = int(row["POPESTIMATE"])
    components = []
    for row in _rows(file("co_est2025_alldata")):
        if row["STATE"] != "20":
            continue
        fips = "20" + row["COUNTY"].zfill(3)
        for year in range(2020, 2026):
            population[fips][year] = int(row[f"POPESTIMATE{year}"])
        if fips != "20000":
            for year in COMPONENT_YEARS:
                components.append({"county_fips": fips, "county": counties[fips], "year": year,
                                   **{name: int(row[f"{column}{year}"]) for name, column in COMPONENTS.items()}})
    # The 2010s file has no state row; Kansas is the sum of its counties there, as the Census Bureau's state total is.
    population["20000"].update({year: sum(population[fips][year] for fips in counties) for year in range(2010, 2020)})

    if set(population) != {"20000", *counties}:
        raise SystemExit(f"unexpected areas: {sorted(set(population) ^ {'20000', *counties})}")
    years = range(FIRST, LAST + 1)
    county_rows = [{"county_fips": fips, "county": counties[fips], "year": year, "population": population[fips][year], "basis": BASIS[year]}
                   for fips in sorted(counties) for year in years]
    state_rows = [{"year": year, "population": population["20000"][year], "basis": BASIS[year]} for year in years]
    components.sort(key=lambda row: (row["county_fips"], row["year"]))

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for name, fields, rows in (("county_population_years.csv", POP_FIELDS, county_rows),
                               ("kansas_population_years.csv", STATE_FIELDS, state_rows),
                               ("county_components_years.csv", COMPONENT_FIELDS, components)):
        buffer = io.StringIO()
        writer = csv.DictWriter(buffer, fieldnames=fields, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
        (OUT_DIR / name).write_text(buffer.getvalue(), encoding="utf-8")
    report = {
        "dataset_id": DATASET_ID,
        "version": VERSION,
        "source_files": len(pins),
        "years": [FIRST, LAST],
        "component_years": [COMPONENT_YEARS[0], COMPONENT_YEARS[-1]],
        "county_rows": len(county_rows),
        "component_rows": len(components),
        "counties": len(counties),
        "kansas": {str(year): population["20000"][year] for year in (1980, 1990, 2000, 2010, 2020, 2025)},
        "notes": [
            "1980 is the April 1 census count; every other year is a July 1 estimate.",
            "1981-2019 are intercensal estimates, revised after the next census; 2020-2025 are Vintage 2025 postcensal estimates.",
            "The 1990s county totals are sums of the Census Bureau's age, sex, race and Hispanic-origin rows.",
            ("Components of change run from July 1 of the year before to July 1 of the year named; "
             "the residual is the part of the change the Census Bureau does not assign to births, deaths or migration."),
        ],
    }
    (OUT_DIR / "validation_report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    sums = "".join(f"{sha256_file(OUT_DIR / name)}  {name}\n" for name in sorted(OUTPUT_FILES))
    (OUT_DIR / "sha256sums.txt").write_text(sums, encoding="utf-8")
    print(f"built {len(county_rows)} county-years and {len(components)} component rows")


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

    def read(name: str) -> list[dict[str, str]]:
        with (out_dir / name).open(encoding="utf-8", newline="") as handle:
            return list(csv.DictReader(handle))

    rows, state, components = read("county_population_years.csv"), read("kansas_population_years.csv"), read("county_components_years.csv")
    years = list(range(FIRST, LAST + 1))
    keys = [(row["county_fips"], int(row["year"])) for row in rows]
    if keys != [(fips, year) for fips in sorted(counties) for year in years]:
        problems.append("county_population_years.csv must hold every county in every year, sorted, with no repeats")
    if [int(row["year"]) for row in state] != years:
        problems.append("kansas_population_years.csv must hold every year once")
    by_year: dict[int, int] = defaultdict(int)
    for row in rows:
        if counties.get(row["county_fips"]) != row["county"]:
            problems.append(f"{row['county_fips']}: county name does not match county history")
        if not row["population"].isdigit() or int(row["population"]) <= 0:
            problems.append(f"{row['county_fips']} {row['year']}: population is not a positive whole number")
            continue
        if row["basis"] != BASIS[int(row["year"])]:
            problems.append(f"{row['county_fips']} {row['year']}: basis label is wrong")
        by_year[int(row["year"])] += int(row["population"])
    for row in state:
        if by_year[int(row["year"])] != int(row["population"]):
            problems.append(f"{row['year']}: counties add up to {by_year[int(row['year'])]}, Kansas is {row['population']}")
    if len(components) != len(counties) * len(COMPONENT_YEARS):
        problems.append("county_components_years.csv must hold every county in every component year")
    for row in components:
        where = f"{row['county_fips']} {row['year']} components"
        value = {name: int(row[name]) for name in COMPONENTS}
        if value["births"] - value["deaths"] != value["natural_change"]:
            problems.append(f"{where}: births minus deaths is not natural change")
        if value["net_international_migration"] + value["net_domestic_migration"] != value["net_migration"]:
            problems.append(f"{where}: migration parts do not add up")
        if value["natural_change"] + value["net_migration"] + value["residual"] != value["population_change"]:
            problems.append(f"{where}: components do not add up to the change")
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
