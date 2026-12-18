"""Kansas county cattle: how many cattle, beef cows, milk cows and cattle on feed each Kansas county held on January 1
of each year, from USDA NASS county estimates.

Built with the county-history pipeline pattern. The source is one file: NASS Quick Stats' bulk animals and products
file (``qs.animals_products_YYYYMMDD.txt.gz``, tab-separated, every livestock statistic NASS publishes). NASS writes a
new file each day under a new name and removes the old one, so the pin below names one edition; a later capture is a
new version.

From the file the build keeps NASS *survey* estimates (not the five-yearly census), point-in-time inventories as of
January 1, for a Kansas county, with no domain breakdown, for:

* all cattle and calves (``CATTLE, INCL CALVES - INVENTORY``), 1975 onward;
* beef cows (``CATTLE, COWS, BEEF - INVENTORY``), 1975 onward;
* milk cows (``CATTLE, COWS, MILK - INVENTORY``), 1975 onward;
* cattle on feed (``CATTLE, ON FEED - INVENTORY``), 1975 to 2013, when NASS stopped publishing it by county.

It writes:

* ``county_cattle_years.csv``: one row per county and year with at least one figure, in head. A blank is a figure NASS
  did not publish for that county and year, or withheld so as not to disclose a single operation;
* ``validation_report.json`` and ``sha256sums.txt``.

NASS also publishes an "other (combined) counties" row for each crop-reporting district, holding counties it does
not show separately in a year. Those rows are not a county and are left out, so a county's missing year is a gap,
not a zero, and county rows need not add up to the state total.

Commands, as in ``kansas_county_crops.py``:

  capture  Download the bulk animals file and check its SHA-256 digest against the pin (``--repin`` writes a new pin
           instead; review it before committing).
  build    Turn the captured file into the processed dataset (standard library).
  verify   Re-check the committed dataset with the standard library only.

Usage::

    python pipelines/domains/agriculture/kansas_county_cattle.py capture RAW_DIR
    python pipelines/domains/agriculture/kansas_county_cattle.py build RAW_DIR
    python pipelines/domains/agriculture/kansas_county_cattle.py verify
"""

from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import io
import json
import sys
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DATASET_ID = "kansas-county-cattle"
VERSION = "v1"
OUT_DIR = REPO_ROOT / "data/processed/agriculture" / DATASET_ID / VERSION
COUNTY_RELEASE = REPO_ROOT / "data/processed/settlements-infrastructure/kansas-county-history/v1"
CAPTURE_MANIFEST = REPO_ROOT / "data/raw/agriculture" / DATASET_ID / "capture-manifest.json"
OUTPUT_FILES = ("county_cattle_years.csv", "validation_report.json")
FIELDS = ("county_fips", "county", "year", "all_cattle_head", "beef_cows_head", "milk_cows_head", "on_feed_head")
# NASS SHORT_DESC for each output column.
SERIES: dict[str, str] = {
    "all_cattle_head": "CATTLE, INCL CALVES - INVENTORY",
    "beef_cows_head": "CATTLE, COWS, BEEF - INVENTORY",
    "milk_cows_head": "CATTLE, COWS, MILK - INVENTORY",
    "on_feed_head": "CATTLE, ON FEED - INVENTORY",
}
COLUMN_OF = {desc: column for column, desc in SERIES.items()}
# Withheld or missing markers NASS uses in VALUE.
WITHHELD = {"(D)", "(NA)", "(X)", "(S)", "(Z)", "(L)", "(H)"}


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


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


def _pin() -> dict:
    return json.loads(CAPTURE_MANIFEST.read_text(encoding="utf-8"))["sources"][0]


def capture(raw_dir: Path, url: str | None = None, repin: bool = False) -> None:
    pin = None if repin else _pin()
    url = url or (pin["url"] if pin else None)
    if not url:
        raise SystemExit("give --url with --repin: the address of today's qs.animals_products_YYYYMMDD.txt.gz on the NASS datasets page")
    raw_dir.mkdir(parents=True, exist_ok=True)
    target = raw_dir / url.rsplit("/", 1)[1]
    if not target.exists():
        request = urllib.request.Request(url, headers={"User-Agent": "KFM cattle capture"})
        with urllib.request.urlopen(request, timeout=900) as response, target.open("wb") as handle:  # noqa: S310 - fixed NASS https URL
            while block := response.read(1 << 20):
                handle.write(block)
    actual = "sha256:" + sha256_file(target)
    if pin and actual != pin["sha256"]:
        raise SystemExit(f"{target.name}: {actual} does not match pinned {pin['sha256']}. NASS replaces the bulk file daily; "
                         "capture today's file with --repin --url and publish it as a new version.")
    print(f"ok {target.name} {actual}")
    if repin:
        manifest = json.loads(CAPTURE_MANIFEST.read_text(encoding="utf-8")) if CAPTURE_MANIFEST.exists() else {}
        manifest["sources"] = [{
            "key": "qs_animals_products", "filename": target.name, "url": url,
            "title": "USDA NASS Quick Stats bulk file, animals and products sector", "publisher": "USDA National Agricultural Statistics Service",
            "license": "Public domain (U.S. Government work)", "bytes": target.stat().st_size, "sha256": actual,
        }]
        CAPTURE_MANIFEST.parent.mkdir(parents=True, exist_ok=True)
        CAPTURE_MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def _number(text: str) -> str:
    """NASS VALUE to a plain number string: commas dropped, withheld markers blank."""
    text = text.strip()
    if text in WITHHELD or text == "":
        return ""
    value = text.replace(",", "")
    float(value)  # raises on anything unexpected
    return value


def build(raw_dir: Path) -> None:
    pin = _pin()
    path = raw_dir / pin["filename"]
    if not path.exists() or "sha256:" + sha256_file(path) != pin["sha256"]:
        raise SystemExit(f"{path} is missing or differs from the pinned digest; run capture first")
    counties = _counties()
    table: dict[tuple[str, int], dict[str, str]] = {}
    combined = withheld = kept = 0
    with gzip.open(path, "rt", encoding="utf-8", newline="") as handle:
        reader = csv.reader(handle, delimiter="\t", quoting=csv.QUOTE_NONE)
        header = next(reader)
        col = {name: i for i, name in enumerate(header)}
        for row in reader:
            if row[col["STATE_FIPS_CODE"]] != "20" or row[col["AGG_LEVEL_DESC"]] != "COUNTY":
                continue
            column = COLUMN_OF.get(row[col["SHORT_DESC"]])
            if (column is None or row[col["SOURCE_DESC"]] != "SURVEY" or row[col["FREQ_DESC"]] != "POINT IN TIME"
                    or row[col["REFERENCE_PERIOD_DESC"]] != "FIRST OF JAN" or row[col["DOMAIN_DESC"]] != "TOTAL"):
                continue
            if row[col["COUNTY_CODE"]] == "998" or not row[col["COUNTY_ANSI"]]:
                combined += 1
                continue
            fips = "20" + row[col["COUNTY_ANSI"]]
            if fips not in counties:
                raise SystemExit(f"unknown Kansas county code {row[col['COUNTY_ANSI']]} ({row[col['COUNTY_NAME']]})")
            value = _number(row[col["VALUE"]])
            if value == "":
                withheld += 1
                continue
            key = (fips, int(row[col["YEAR"]]))
            cell = table.setdefault(key, {})
            if column in cell and cell[column] != value:
                raise SystemExit(f"{key} {column}: two different values")
            cell[column] = value
            kept += 1

    rows = [{"county_fips": fips, "county": counties[fips], "year": year, **{f: cells.get(f, "") for f in FIELDS[3:]}}
            for (fips, year), cells in sorted(table.items())]
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=FIELDS, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    (OUT_DIR / "county_cattle_years.csv").write_text(buffer.getvalue(), encoding="utf-8")

    per_series = {}
    for column, desc in SERIES.items():
        have = [row for row in rows if row[column]]
        per_series[column] = {
            "nass_series": desc,
            "county_years": len(have),
            "years": [min(row["year"] for row in have), max(row["year"] for row in have)],
            "counties": len({row["county_fips"] for row in have}),
        }
    report = {
        "dataset_id": DATASET_ID,
        "version": VERSION,
        "source_file": pin["filename"],
        "rows": len(rows),
        "years": [min(row["year"] for row in rows), max(row["year"] for row in rows)],
        "values_kept": kept,
        "values_withheld_or_missing": withheld,
        "combined_county_rows_left_out": combined,
        "counties": len({row["county_fips"] for row in rows}),
        "series": per_series,
        "notes": [
            "NASS survey county estimates of inventory on January 1; the five-yearly Census of Agriculture is not used.",
            "All cattle includes calves, cows, heifers, steers and bulls; beef cows and milk cows are part of it, and cattle on feed overlap it.",
            "A blank cell is a figure NASS did not publish for that county and year, or withheld to avoid disclosing a single operation.",
            "Rows NASS publishes for 'other (combined) counties' in a crop-reporting district are left out: they are not a county.",
            "Cattle on feed by county stops in 2013, and 1999 to 2008 publish only some counties; a gap is not a zero.",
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
    report = json.loads((out_dir / "validation_report.json").read_text(encoding="utf-8"))
    with (out_dir / "county_cattle_years.csv").open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    counties = _counties()
    if len(rows) != report["rows"]:
        problems.append("row count disagrees with the validation report")
    keys = [(row["county_fips"], int(row["year"])) for row in rows]
    if keys != sorted(keys) or len(set(keys)) != len(keys):
        problems.append("county_cattle_years.csv must be sorted by county and year, with no repeats")
    for row in rows:
        where = f"{row['county_fips']} {row['year']}"
        if counties.get(row["county_fips"]) != row["county"]:
            problems.append(f"{where}: county name does not match county history")
        values = [row[field] for field in FIELDS[3:]]
        if not any(values):
            problems.append(f"{where}: no figures")
        for field, value in zip(FIELDS[3:], values):
            if value and (not value.isdigit()):
                problems.append(f"{where}: {field} is not a whole head count")
        total = row["all_cattle_head"]
        cows = sum(int(row[f]) for f in ("beef_cows_head", "milk_cows_head") if row[f])
        if total and cows > int(total):
            problems.append(f"{where}: more cows than cattle")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest="command", required=True)
    cap = sub.add_parser("capture")
    cap.add_argument("raw_dir", type=Path)
    cap.add_argument("--repin", action="store_true")
    cap.add_argument("--url")
    bld = sub.add_parser("build")
    bld.add_argument("raw_dir", type=Path)
    sub.add_parser("verify")
    args = parser.parse_args(argv)
    if args.command == "capture":
        capture(args.raw_dir, url=args.url, repin=args.repin)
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
