"""Kansas county health insurance: how many people under 65 had no health insurance in every Kansas county, each year
from 2008 to 2024, from the U.S. Census Bureau's Small Area Health Insurance Estimates (SAHIE).

SAHIE are model-based estimates. The Census Bureau combines the American Community Survey with administrative records
(tax returns, SNAP and Medicaid/CHIP participation) and the population estimates to estimate, for every county,
how many people had health insurance coverage of any kind at the time of the survey and how many had none. Every figure comes with a 90% margin of error, and both are kept. In the 2008 to 2012 files the published percent
uninsured can differ from the published counts by up to about 0.7 points; both are kept as published.

Only people under 65 are covered: nearly everyone 65 or older has Medicare, so SAHIE do not estimate them. Three age
groups (under 65, under 19, 18 to 64) and three income groups (all incomes, at or below 200% of the poverty line, at or
below 138% of the poverty line, the Medicaid expansion line) are kept, for both sexes and all races. The Kansas
statewide figures are kept as county ``20000``.

Each year's file is ``sahie-YYYY-csv.zip`` from
``www2.census.gov/programs-surveys/sahie/datasets/time-series/estimates-acs/``. For 2013 the Census Bureau republished
the estimates in 2016 ("Updated"); the Kansas rows in the current file are that version only.

It writes:

* ``county_insurance_years.csv``: one row per county (and Kansas), year, age group and income group, with the number
  of people, the number uninsured and the percent uninsured, each with its margin of error;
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
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DATASET_ID = "kansas-county-health-insurance"
VERSION = "v1"
OUT_DIR = REPO_ROOT / "data/processed/settlements-infrastructure" / DATASET_ID / VERSION
COUNTY_RELEASE = REPO_ROOT / "data/processed/settlements-infrastructure/kansas-county-history/v1"
CAPTURE_MANIFEST = REPO_ROOT / "data/raw/settlements-infrastructure" / DATASET_ID / "capture-manifest.json"
OUTPUT_FILES = ("county_insurance_years.csv", "validation_report.json")
FIRST, LAST = 2008, 2024
BASE = "https://www2.census.gov/programs-surveys/sahie/datasets/time-series/estimates-acs"
SOURCES = tuple((f"sahie-{year}", f"{BASE}/sahie-{year}-csv.zip") for year in range(FIRST, LAST + 1))
STATE_FIPS = "20000"
AGES = {"0": "under_65", "4": "under_19", "1": "18_to_64"}
INCOMES = {"0": "all_incomes", "1": "at_or_below_200_pct_poverty", "3": "at_or_below_138_pct_poverty"}
FIELDS = ("county_fips", "county", "year", "age_group", "income_group",
          "people", "people_moe", "uninsured", "uninsured_moe", "percent_uninsured", "percent_uninsured_moe")
COUNTS = ("people", "people_moe", "uninsured", "uninsured_moe")
PERCENTS = ("percent_uninsured", "percent_uninsured_moe")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def _counties() -> dict[str, str]:
    """Today's 105 counties, FIPS to name, from county history v1, plus Kansas as 20000."""
    with (COUNTY_RELEASE / "county_versions.csv").open(encoding="utf-8", newline="") as handle:
        counties = {row["fips"]: row["name"].title().replace("Mcpherson", "McPherson")
                    for row in csv.DictReader(handle) if row["end_date"] == "2000-12-31"}
    return {STATE_FIPS: "Kansas", **counties}


def _pins() -> dict[str, dict]:
    return {pin["key"]: pin for pin in json.loads(CAPTURE_MANIFEST.read_text(encoding="utf-8"))["sources"]}


def capture(raw_dir: Path, repin: bool = False) -> None:
    raw_dir.mkdir(parents=True, exist_ok=True)
    pins = {} if repin else _pins()
    sources = []
    for key, url in SOURCES:
        target = raw_dir / url.rsplit("/", 1)[1]
        if not target.exists():
            request = urllib.request.Request(url, headers={"User-Agent": "KFM county health insurance capture"})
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
            "title": "U.S. Census Bureau Small Area Health Insurance Estimates (SAHIE), county and state files 2008-2024",
            "publisher": "U.S. Census Bureau",
            "license": "Public domain (U.S. Government work)",
            "landing_page": "https://www.census.gov/programs-surveys/sahie.html",
            "sources": sources,
        }
        CAPTURE_MANIFEST.parent.mkdir(parents=True, exist_ok=True)
        CAPTURE_MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def read_year(text: str, year: int, counties: dict[str, str]) -> list[dict]:
    """The Kansas rows of one year's SAHIE file, for the kept age and income groups."""
    lines = text.splitlines()
    starts = [i for i, line in enumerate(lines) if line.startswith("year,")]
    if len(starts) != 1:
        raise SystemExit(f"{year}: expected one header line starting with 'year,'")
    reader = csv.reader(lines[starts[0]:])
    header = [name.strip() for name in next(reader)]
    rows = []
    for values in reader:
        record = dict(zip(header, (value.strip() for value in values)))
        if record.get("statefips") != "20" or record["racecat"] != "0" or record["sexcat"] != "0":
            continue
        if record["agecat"] not in AGES or record["iprcat"] not in INCOMES:
            continue
        if record["year"] != str(year):
            raise SystemExit(f"{year}: a row says year {record['year']}")
        geo = {"40": "000", "50": record["countyfips"]}.get(record["geocat"])
        if geo is None or (record["geocat"] == "40") != (record["countyfips"] == "000"):
            raise SystemExit(f"{year}: unexpected geography {record['geocat']} {record['countyfips']}")
        fips = "20" + geo
        if fips not in counties:
            raise SystemExit(f"{year}: unknown county {fips}")
        name = record["county_name"].removesuffix(" County") if fips != STATE_FIPS else record["state_name"]
        if name.lower() != counties[fips].lower():
            raise SystemExit(f"{year}: {fips} is named {name!r}, county history has {counties[fips]!r}")
        rows.append({
            "county_fips": fips, "county": counties[fips], "year": year,
            "age_group": AGES[record["agecat"]], "income_group": INCOMES[record["iprcat"]],
            "people": int(record["NIPR"]), "people_moe": int(record["nipr_moe"]),
            "uninsured": int(record["NUI"]), "uninsured_moe": int(record["nui_moe"]),
            "percent_uninsured": record["PCTUI"], "percent_uninsured_moe": record["pctui_moe"],
        })
    keys = [_order(row) for row in rows]
    if len(set(keys)) != len(keys):
        raise SystemExit(f"{year}: a county, age and income group appears twice")
    if len(rows) != len(counties) * len(AGES) * len(INCOMES):
        raise SystemExit(f"{year}: {len(rows)} rows, expected {len(counties) * len(AGES) * len(INCOMES)}")
    return rows


def _order(row: dict) -> tuple:
    return (row["county_fips"], int(row["year"]), list(AGES.values()).index(row["age_group"]),
            list(INCOMES.values()).index(row["income_group"]))


def build(raw_dir: Path) -> None:
    counties = _counties()
    pins = _pins()
    for pin in pins.values():
        path = raw_dir / pin["filename"]
        if not path.exists() or "sha256:" + sha256_file(path) != pin["sha256"]:
            raise SystemExit(f"{path} is missing or differs from the pinned digest; run capture first")
    rows: list[dict] = []
    for year in range(FIRST, LAST + 1):
        with zipfile.ZipFile(raw_dir / pins[f"sahie-{year}"]["filename"]) as archive:
            (member,) = archive.namelist()
            rows += read_year(archive.read(member).decode("latin-1"), year, counties)
    rows.sort(key=_order)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=FIELDS, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    (OUT_DIR / "county_insurance_years.csv").write_text(buffer.getvalue(), encoding="utf-8")
    headline = {row["year"]: row for row in rows if row["county_fips"] == STATE_FIPS
                and row["age_group"] == "under_65" and row["income_group"] == "all_incomes"}
    report = {
        "dataset_id": DATASET_ID,
        "version": VERSION,
        "source_files": len(pins),
        "years": [FIRST, LAST],
        "rows": len(rows),
        "counties": len(counties) - 1,
        "age_groups": list(AGES.values()),
        "income_groups": list(INCOMES.values()),
        "kansas_under_65_percent_uninsured": {str(year): row["percent_uninsured"] for year, row in sorted(headline.items())},
        "notes": [
            "SAHIE are model-based estimates from the American Community Survey, administrative records and population estimates; each figure has a 90% margin of error.",
            "People 65 and older are not estimated. County 20000 is Kansas as a whole.",
            "Insured means covered by any health insurance at the time of the survey; the Indian Health Service alone does not count as coverage.",
            "For 2008-2012 the Census Bureau's published percent can differ from uninsured / people by up to about 0.7 points, because the files were made that way; both are kept as published. From 2013 they agree to rounding.",
        ],
    }
    (OUT_DIR / "validation_report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    sums = "".join(f"{sha256_file(OUT_DIR / name)}  {name}\n" for name in sorted(OUTPUT_FILES))
    (OUT_DIR / "sha256sums.txt").write_text(sums, encoding="utf-8")
    print(f"built {len(rows)} rows")


def _decimal(value: str) -> bool:
    whole, _, tenth = value.partition(".")
    return whole.isdigit() and len(tenth) == 1 and tenth.isdigit()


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
    with (out_dir / "county_insurance_years.csv").open(encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        if tuple(reader.fieldnames or ()) != FIELDS:
            return ["county_insurance_years.csv has unexpected columns"]
        rows = list(reader)
    keys = [_order(row) for row in rows]
    if keys != sorted(keys) or len(set(keys)) != len(keys):
        problems.append("county_insurance_years.csv must be sorted with no repeated county, year and group")
    expected = {(fips, str(year), age, income) for fips in counties for year in range(FIRST, LAST + 1)
                for age in AGES.values() for income in INCOMES.values()}
    actual = {(row["county_fips"], row["year"], row["age_group"], row["income_group"]) for row in rows}
    if actual != expected:
        problems.append(f"county, year and group rows differ from the expected set: {len(expected - actual)} missing, "
                        f"{len(actual - expected)} unexpected")
    by_key = {}
    for row in rows:
        where = f"{row['county_fips']} {row['year']} {row['age_group']} {row['income_group']}"
        if counties.get(row["county_fips"]) != row["county"]:
            problems.append(f"{where}: county name does not match county history")
        if not all(row[field].isdigit() for field in COUNTS) or not all(_decimal(row[field]) for field in PERCENTS):
            problems.append(f"{where}: counts must be whole numbers and percents have one decimal")
            continue
        people, uninsured = int(row["people"]), int(row["uninsured"])
        if not 0 < people or not 0 <= uninsured <= people:
            problems.append(f"{where}: uninsured must be between 0 and the number of people")
        elif abs(100 * uninsured / people - float(row["percent_uninsured"])) > (0.051 if int(row["year"]) >= 2013 else 1.0):
            problems.append(f"{where}: percent uninsured does not match the counts")
        by_key[(row["county_fips"], row["year"], row["age_group"], row["income_group"])] = (people, uninsured)
    for (fips, year, age, income), (people, uninsured) in by_key.items():
        if income != "all_incomes":
            whole = by_key.get((fips, year, age, "all_incomes"))
            if whole and (people > whole[0] or uninsured > whole[1]):
                problems.append(f"{fips} {year} {age} {income}: an income group is larger than all incomes")
        if income == "at_or_below_138_pct_poverty":
            wider = by_key.get((fips, year, age, "at_or_below_200_pct_poverty"))
            if wider and people > wider[0]:
                problems.append(f"{fips} {year} {age}: more people at or below 138% than at or below 200% of poverty")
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
