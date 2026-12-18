"""Kansas county farm profile: Census of Agriculture county figures from the Kansas Statistical Abstract.

The first agriculture dataset built with the county-history pipeline pattern. It joins two
Kansas Statistical Abstract tables, compiled by the University of Kansas Institute for Policy &
Social Research from USDA NASS Census of Agriculture figures:

* ``16ag6``: farms, land in farms, harvested acres and the market value of crops and of
  livestock sold, for every county in 2022, with its NASS crop-reporting district;
* ``16ag5``: approximate land area and the percent of it in farms, census years 2002-2022.

This is a snapshot, not crop history. Year-by-year county crop acreage and yields come from
NASS Quick Stats and are planned as v2.

Commands, as in ``kansas_county_history.py``:

  capture  Download the pinned source files and check their SHA-256 digests.
  build    Turn the captured files into the processed dataset. Needs ``xlrd``.
  verify   Re-check the committed dataset with the standard library only.

Usage::

    python pipelines/domains/agriculture/kansas_county_farms.py capture RAW_DIR
    python pipelines/domains/agriculture/kansas_county_farms.py build RAW_DIR
    python pipelines/domains/agriculture/kansas_county_farms.py verify
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import sys
import urllib.request
from dataclasses import dataclass
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DATASET_ID = "kansas-county-farms"
VERSION = "v1"
OUT_DIR = REPO_ROOT / "data/processed/agriculture" / DATASET_ID / VERSION
COUNTY_RELEASE = REPO_ROOT / "data/processed/settlements-infrastructure/kansas-county-history/v1"
GENERATOR = "pipelines/domains/agriculture/kansas_county_farms.py"
CENSUS_YEARS = (2002, 2007, 2012, 2017, 2022)
DISTRICTS = ("Northwest", "West Central", "Southwest", "North Central", "Central", "South Central",
             "Northeast", "East Central", "Southeast")


@dataclass(frozen=True)
class Source:
    key: str
    url: str
    sha256: str
    title: str
    publisher: str
    license: str


PUBLISHER = ("Institute for Policy & Social Research, University of Kansas; data from the USDA National "
             "Agricultural Statistics Service, Census of Agriculture")
LICENSE = "USDA NASS figures are public domain; table compilation by KU IPSR"
SOURCES = (
    Source(
        key="ksah_16ag6",
        url="https://ksdata.ku.edu/ksdata/ksah/ag/16ag6.xls",
        sha256="aef739426b2aa11741931fa532729ab32f656ce24ee0661f2d2c8889bb47fa09",
        title="Selected Farm, Crop, and Livestock Information for Kansas, by District and County, 2022 (Kansas Statistical Abstract)",
        publisher=PUBLISHER,
        license=LICENSE,
    ),
    Source(
        key="ksah_16ag5",
        url="https://ksdata.ku.edu/ksdata/ksah/ag/16ag5.xls",
        sha256="42a47e5cf6eadd4bbb08f2109477fe7e507f297999c8e946d48ad1cd14cea27e",
        title="Land Area and Percent in Farms for Kansas, by County, 2002-2022 (Kansas Statistical Abstract)",
        publisher=PUBLISHER,
        license=LICENSE,
    ),
)
SOURCE_BY_KEY = {source.key: source for source in SOURCES}

OUTPUT_FILES = ("county_farms.csv", "validation_report.json")
FIELDS = (["fips", "county", "district", "farms_2022", "land_in_farms_acres_2022", "harvested_acres_2022",
           "crop_sales_thousand_usd_2022", "livestock_sales_thousand_usd_2022", "land_area_acres"]
          + [f"percent_in_farms_{year}" for year in CENSUS_YEARS])
WITHHELD_NOTE = "A blank sales value was withheld by NASS to avoid disclosing individual operations."


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 16), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _source_path(raw_dir: Path, source: Source) -> Path:
    return raw_dir / Path(source.url).name


def capture(raw_dir: Path) -> None:
    raw_dir.mkdir(parents=True, exist_ok=True)
    for source in SOURCES:
        target = _source_path(raw_dir, source)
        if not target.exists():
            with urllib.request.urlopen(source.url, timeout=300) as response:  # noqa: S310 - pinned https URLs
                target.write_bytes(response.read())
        actual = sha256_file(target)
        if actual != source.sha256:
            raise SystemExit(f"{target.name}: sha256 {actual} does not match pinned {source.sha256}. "
                             "KU IPSR updates the Statistical Abstract each year; review the new table before re-pinning.")
        print(f"ok {target.name} sha256:{actual}")


def _check_raw(raw_dir: Path) -> None:
    for source in SOURCES:
        path = _source_path(raw_dir, source)
        if not path.exists() or sha256_file(path) != source.sha256:
            raise SystemExit(f"{path} is missing or differs from the pinned digest; run capture first")


def _counties() -> dict[str, str]:
    with (COUNTY_RELEASE / "county_versions.csv").open(encoding="utf-8", newline="") as handle:
        return {row["fips"]: row["name"].title().replace("Mcpherson", "McPherson")
                for row in csv.DictReader(handle) if row["end_date"] == "2000-12-31"}


def _whole(value) -> int | str:
    """A whole number from a spreadsheet cell; ``-`` (withheld by NASS) becomes blank."""
    if isinstance(value, str):
        if value.strip() == "-":
            return ""
        raise SystemExit(f"unexpected cell text {value!r}")
    if value != int(value):
        raise SystemExit(f"expected a whole number, got {value!r}")
    return int(value)


def build(raw_dir: Path) -> None:
    import xlrd  # operator dependency

    _check_raw(raw_dir)
    counties = _counties()
    by_name = {name.upper(): fips for fips, name in counties.items()}

    sheet = xlrd.open_workbook(str(_source_path(raw_dir, SOURCE_BY_KEY["ksah_16ag6"]))).sheet_by_index(0)
    rows: dict[str, dict] = {}
    district = ""
    district_totals = []
    state_total = None
    for r in range(4, sheet.nrows):
        label = str(sheet.cell_value(r, 0)).strip()
        values = sheet.row_values(r)[1:6]
        if not label:
            continue
        if label.endswith(" District"):
            district = label[: -len(" District")]
            if district not in DISTRICTS:
                raise SystemExit(f"unknown district {district!r}")
        elif label == "District Total":
            district_totals.append((district, [_whole(v) for v in values]))
        elif label == "State Total":
            state_total = [_whole(v) for v in values]
        elif label.startswith(("Source", "Single", "1 ", "2 ")):
            continue
        else:
            fips = by_name.get(label.upper())
            if not fips:
                raise SystemExit(f"16ag6: {label!r} is not a current Kansas county")
            farms, land, harvested, crops, livestock = (_whole(v) for v in values)
            rows[fips] = {"fips": fips, "county": counties[fips], "district": district, "farms_2022": farms,
                          "land_in_farms_acres_2022": land, "harvested_acres_2022": harvested,
                          "crop_sales_thousand_usd_2022": crops, "livestock_sales_thousand_usd_2022": livestock}

    sheet = xlrd.open_workbook(str(_source_path(raw_dir, SOURCE_BY_KEY["ksah_16ag5"]))).sheet_by_index(0)
    years = [int(sheet.cell_value(4, c)) for c in range(3, 8)]
    if tuple(years) != CENSUS_YEARS:
        raise SystemExit(f"16ag5: unexpected census years {years}")
    seen = set()
    kansas_row = None
    for r in range(6, sheet.nrows):
        label = str(sheet.cell_value(r, 0)).strip()
        if not label or label.startswith(("Source", "1 ", "2 ")):
            continue
        if label == "Kansas":
            kansas_row = sheet.row_values(r)
            continue
        fips = by_name.get(label.upper())
        if not fips or fips not in rows:
            raise SystemExit(f"16ag5: {label!r} is not a county in 16ag6")
        values = sheet.row_values(r)
        rows[fips]["land_area_acres"] = _whole(values[1])
        for year, value in zip(CENSUS_YEARS, values[3:8]):
            rows[fips][f"percent_in_farms_{year}"] = f"{value:.1f}"
        seen.add(fips)
    if seen != set(counties) or set(rows) != set(counties):
        raise SystemExit("both tables must cover exactly the 105 current counties")

    # The tables' own totals must agree with the county rows (withheld values count as zero).
    def column_sum(fipses, key):
        return sum(rows[f][key] or 0 for f in fipses)
    keys = FIELDS[3:8]
    checks = {}
    for name, totals in district_totals:
        members = [f for f in rows if rows[f]["district"] == name]
        for key, total in zip(keys, totals):
            if key.endswith("sales_thousand_usd_2022") and any(rows[f][key] == "" for f in members):
                continue  # a withheld county makes the published total larger than the visible sum
            if column_sum(members, key) != total:
                raise SystemExit(f"{name} district {key}: counties sum to {column_sum(members, key)}, table says {total}")
        checks[name] = len(members)
    for key, total in zip(keys[:3], state_total[:3]):
        if column_sum(rows, key) != total:
            raise SystemExit(f"state {key}: counties sum to {column_sum(rows, key)}, table says {total}")

    out = [rows[f] for f in sorted(rows)]
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with (OUT_DIR / "county_farms.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=FIELDS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(out)
    report = {
        "dataset_id": DATASET_ID,
        "version": VERSION,
        "counties": len(out),
        "census_year": 2022,
        "percent_in_farms_years": list(CENSUS_YEARS),
        "state_totals_2022": dict(zip(keys, state_total)),
        "kansas_percent_in_farms": {str(y): round(v, 1) for y, v in zip(CENSUS_YEARS, kansas_row[3:8])},
        "districts": checks,
        "withheld": [{"fips": r["fips"], "county": r["county"], "fields": [k for k in keys if r[k] == ""]}
                     for r in out if any(r[k] == "" for k in keys)],
        "notes": [
            WITHHELD_NOTE,
            "Percent in farms can exceed 100 because NASS counts every acre of an operation in its principal county.",
            "Land area is the table's approximate 2022 figure.",
            "Sales are the market value of agricultural products sold, in thousands of nominal dollars.",
            "District and state totals were checked against the county rows; totals of withheld columns were skipped.",
        ],
    }
    (OUT_DIR / "validation_report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    sums = "".join(f"{sha256_file(OUT_DIR / name)}  {name}\n" for name in sorted(OUTPUT_FILES))
    (OUT_DIR / "sha256sums.txt").write_text(sums, encoding="utf-8")
    print(f"built {len(out)} counties; withheld {len(report['withheld'])}")


def verify(out_dir: Path = OUT_DIR) -> list[str]:
    """Return a list of problems with the committed dataset; empty means it passes."""
    problems: list[str] = []
    sums_path = out_dir / "sha256sums.txt"
    if not sums_path.exists():
        return [f"{sums_path} is missing"]
    listed = {}
    for line in sums_path.read_text(encoding="utf-8").splitlines():
        digest, name = line.split(maxsplit=1)
        listed[name] = digest
    if sorted(listed) != sorted(OUTPUT_FILES):
        problems.append(f"sha256sums.txt lists {sorted(listed)}, expected {sorted(OUTPUT_FILES)}")
    for name, digest in listed.items():
        path = out_dir / name
        if not path.exists() or sha256_file(path) != digest:
            problems.append(f"{name}: checksum mismatch")
    if problems:
        return problems

    report = json.loads((out_dir / "validation_report.json").read_text(encoding="utf-8"))
    with (out_dir / "county_farms.csv").open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    counties = _counties()
    if [r["fips"] for r in rows] != sorted(counties):
        problems.append("county_farms.csv must have one row per current Kansas county, in FIPS order")
    totals = report["state_totals_2022"]
    for key in ("farms_2022", "land_in_farms_acres_2022", "harvested_acres_2022"):
        if sum(int(r[key]) for r in rows) != totals[key]:
            problems.append(f"{key}: county rows do not add up to the state total")
    withheld = {w["fips"] for w in report["withheld"]}
    for r in rows:
        if r["county"] != counties.get(r["fips"]):
            problems.append(f"{r['fips']}: county name {r['county']!r} does not match county history")
        if r["district"] not in DISTRICTS:
            problems.append(f"{r['fips']}: unknown district {r['district']!r}")
        if int(r["harvested_acres_2022"]) > int(r["land_in_farms_acres_2022"]):
            problems.append(f"{r['fips']}: more acres harvested than in farms")
        blank = [k for k in ("crop_sales_thousand_usd_2022", "livestock_sales_thousand_usd_2022") if r[k] == ""]
        if bool(blank) != (r["fips"] in withheld):
            problems.append(f"{r['fips']}: withheld values disagree with the validation report")
        for year in CENSUS_YEARS:
            if not 0 <= float(r[f"percent_in_farms_{year}"]) <= 150:
                problems.append(f"{r['fips']}: percent in farms {year} out of range")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest="command", required=True)
    for name in ("capture", "build"):
        cmd = sub.add_parser(name)
        cmd.add_argument("raw_dir", type=Path)
    sub.add_parser("verify")
    args = parser.parse_args(argv)
    if args.command == "capture":
        capture(args.raw_dir)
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
