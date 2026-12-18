"""Kansas county crops: planted and harvested acres, production and yield of the four big Kansas field crops, by county
and year, from USDA NASS county estimates.

Built with the county-history pipeline pattern. The source is one file: NASS Quick Stats' bulk crops file
(``qs.crops_YYYYMMDD.txt.gz``, tab-separated, every crop statistic NASS publishes). NASS writes a new file each day
under a new name and removes the old one, so the pin below names one edition; a later capture is a new version.

From the file the build keeps NASS *survey* estimates (not the five-yearly census) that are annual, for the whole
year, for a Kansas county, with no domain breakdown, for:

* winter wheat (``WHEAT, WINTER``), 1926 onward;
* corn for grain (``CORN, GRAIN``; planted acres are ``CORN``, all purposes), 1958 onward;
* grain sorghum (``SORGHUM, GRAIN``; planted acres are ``SORGHUM``, all purposes), 1940 onward;
* soybeans (``SOYBEANS``), 1940 onward.

and, where NASS published them, the irrigated harvested acres and yield of each.

It writes:

* ``county_crop_years.csv``: one row per county, crop and year with at least one figure: planted acres, harvested
  acres, production (bushels), yield (bushels per acre), irrigated harvested acres and irrigated yield. A blank is a
  figure NASS did not publish for that county and year;
* ``validation_report.json`` and ``sha256sums.txt``.

NASS also publishes an "other (combined) counties" row for each crop-reporting district, holding counties it does
not show separately in a year. Those rows are not a county and are left out, so a county's missing year is a gap,
not a zero, and county rows need not add up to the state total.

Commands, as in ``kansas_county_history.py``:

  capture  Download the bulk crops file and check its SHA-256 digest against the pin (``--repin`` writes a new pin
           instead; review it before committing).
  build    Turn the captured file into the processed dataset (standard library).
  verify   Re-check the committed dataset with the standard library only.

Usage::

    python pipelines/domains/agriculture/kansas_county_crops.py capture RAW_DIR
    python pipelines/domains/agriculture/kansas_county_crops.py build RAW_DIR
    python pipelines/domains/agriculture/kansas_county_crops.py verify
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
DATASET_ID = "kansas-county-crops"
VERSION = "v1"
OUT_DIR = REPO_ROOT / "data/processed/agriculture" / DATASET_ID / VERSION
COUNTY_RELEASE = REPO_ROOT / "data/processed/settlements-infrastructure/kansas-county-history/v1"
CAPTURE_MANIFEST = REPO_ROOT / "data/raw/agriculture" / DATASET_ID / "capture-manifest.json"
OUTPUT_FILES = ("county_crop_years.csv", "validation_report.json")
FIELDS = ("county_fips", "county", "crop", "year", "planted_acres", "harvested_acres", "production_bu", "yield_bu_per_acre",
          "irrigated_harvested_acres", "irrigated_yield_bu_per_acre")
CROPS = ("winter_wheat", "corn", "sorghum", "soybeans")
# NASS SHORT_DESC for each output column, per crop.
SERIES: dict[str, dict[str, str]] = {
    "winter_wheat": {
        "planted_acres": "WHEAT, WINTER - ACRES PLANTED",
        "harvested_acres": "WHEAT, WINTER - ACRES HARVESTED",
        "production_bu": "WHEAT, WINTER - PRODUCTION, MEASURED IN BU",
        "yield_bu_per_acre": "WHEAT, WINTER - YIELD, MEASURED IN BU / ACRE",
        "irrigated_harvested_acres": "WHEAT, WINTER, IRRIGATED - ACRES HARVESTED",
        "irrigated_yield_bu_per_acre": "WHEAT, WINTER, IRRIGATED - YIELD, MEASURED IN BU / ACRE",
    },
    "corn": {
        "planted_acres": "CORN - ACRES PLANTED",
        "harvested_acres": "CORN, GRAIN - ACRES HARVESTED",
        "production_bu": "CORN, GRAIN - PRODUCTION, MEASURED IN BU",
        "yield_bu_per_acre": "CORN, GRAIN - YIELD, MEASURED IN BU / ACRE",
        "irrigated_harvested_acres": "CORN, GRAIN, IRRIGATED - ACRES HARVESTED",
        "irrigated_yield_bu_per_acre": "CORN, GRAIN, IRRIGATED - YIELD, MEASURED IN BU / ACRE",
    },
    "sorghum": {
        "planted_acres": "SORGHUM - ACRES PLANTED",
        "harvested_acres": "SORGHUM, GRAIN - ACRES HARVESTED",
        "production_bu": "SORGHUM, GRAIN - PRODUCTION, MEASURED IN BU",
        "yield_bu_per_acre": "SORGHUM, GRAIN - YIELD, MEASURED IN BU / ACRE",
        "irrigated_harvested_acres": "SORGHUM, GRAIN, IRRIGATED - ACRES HARVESTED",
        "irrigated_yield_bu_per_acre": "SORGHUM, GRAIN, IRRIGATED - YIELD, MEASURED IN BU / ACRE",
    },
    "soybeans": {
        "planted_acres": "SOYBEANS - ACRES PLANTED",
        "harvested_acres": "SOYBEANS - ACRES HARVESTED",
        "production_bu": "SOYBEANS - PRODUCTION, MEASURED IN BU",
        "yield_bu_per_acre": "SOYBEANS - YIELD, MEASURED IN BU / ACRE",
        "irrigated_harvested_acres": "SOYBEANS, IRRIGATED - ACRES HARVESTED",
        "irrigated_yield_bu_per_acre": "SOYBEANS, IRRIGATED - YIELD, MEASURED IN BU / ACRE",
    },
}
COLUMN_OF = {desc: (crop, column) for crop, columns in SERIES.items() for column, desc in columns.items()}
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
        raise SystemExit("give --url with --repin: the address of today's qs.crops_YYYYMMDD.txt.gz on the NASS datasets page")
    raw_dir.mkdir(parents=True, exist_ok=True)
    target = raw_dir / url.rsplit("/", 1)[1]
    if not target.exists():
        request = urllib.request.Request(url, headers={"User-Agent": "KFM crops capture"})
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
            "key": "qs_crops", "filename": target.name, "url": url,
            "title": "USDA NASS Quick Stats bulk file, crops sector", "publisher": "USDA National Agricultural Statistics Service",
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
    table: dict[tuple[str, str, int], dict[str, str]] = {}
    combined = withheld = kept = 0
    with gzip.open(path, "rt", encoding="utf-8", newline="") as handle:
        reader = csv.reader(handle, delimiter="\t", quoting=csv.QUOTE_NONE)
        header = next(reader)
        col = {name: i for i, name in enumerate(header)}
        for row in reader:
            if row[col["STATE_FIPS_CODE"]] != "20" or row[col["AGG_LEVEL_DESC"]] != "COUNTY":
                continue
            target = COLUMN_OF.get(row[col["SHORT_DESC"]])
            if (target is None or row[col["SOURCE_DESC"]] != "SURVEY" or row[col["FREQ_DESC"]] != "ANNUAL"
                    or row[col["REFERENCE_PERIOD_DESC"]] != "YEAR" or row[col["DOMAIN_DESC"]] != "TOTAL"):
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
            crop, column = target
            key = (fips, crop, int(row[col["YEAR"]]))
            cell = table.setdefault(key, {})
            if column in cell and cell[column] != value:
                raise SystemExit(f"{key} {column}: two different values")
            cell[column] = value
            kept += 1

    rows = [{"county_fips": fips, "county": counties[fips], "crop": crop, "year": year, **{f: cells.get(f, "") for f in FIELDS[4:]}}
            for (fips, crop, year), cells in sorted(table.items(), key=lambda item: (item[0][0], CROPS.index(item[0][1]), item[0][2]))]
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=FIELDS, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    (OUT_DIR / "county_crop_years.csv").write_text(buffer.getvalue(), encoding="utf-8")

    per_crop = {}
    for crop in CROPS:
        mine = [row for row in rows if row["crop"] == crop]
        harvested = [row for row in mine if row["harvested_acres"]]
        irrigated = [row["year"] for row in mine if row["irrigated_harvested_acres"]]
        per_crop[crop] = {
            "rows": len(mine),
            "years": [min(row["year"] for row in mine), max(row["year"] for row in mine)],
            "counties": len({row["county_fips"] for row in mine}),
            "county_years_with_harvest": len(harvested),
            "irrigated_years": [min(irrigated), max(irrigated)] if irrigated else None,
            "nass_series": SERIES[crop],
        }
    report = {
        "dataset_id": DATASET_ID,
        "version": VERSION,
        "source_file": pin["filename"],
        "rows": len(rows),
        "values_kept": kept,
        "values_withheld_or_missing": withheld,
        "combined_county_rows_left_out": combined,
        "counties": len({row["county_fips"] for row in rows}),
        "crops": per_crop,
        "notes": [
            "NASS survey county estimates, annual, whole year, no domain breakdown; the five-yearly Census of Agriculture is not used.",
            "Planted acres for corn and sorghum are all purposes (grain and silage); harvested acres, production and yield are for grain.",
            "A blank cell is a figure NASS did not publish for that county and year, or withheld to avoid disclosing a single operation.",
            "Rows NASS publishes for 'other (combined) counties' in a crop-reporting district are left out: they are not a county.",
            "In recent years NASS publishes fewer counties separately, so later gaps grow; a gap is not a zero.",
            "Irrigated figures stop when NASS stopped publishing county irrigated estimates (about 2009 to 2019, by crop).",
        ],
    }
    (OUT_DIR / "validation_report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    sums = "".join(f"{sha256_file(OUT_DIR / name)}  {name}\n" for name in sorted(OUTPUT_FILES))
    (OUT_DIR / "sha256sums.txt").write_text(sums, encoding="utf-8")
    print(f"built {len(rows)} county-crop-years")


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
    with (out_dir / "county_crop_years.csv").open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    counties = _counties()
    if len(rows) != report["rows"]:
        problems.append("row count disagrees with the validation report")
    keys = [(row["county_fips"], CROPS.index(row["crop"]) if row["crop"] in CROPS else -1, int(row["year"])) for row in rows]
    if keys != sorted(keys) or len(set(keys)) != len(keys) or any(key[1] < 0 for key in keys):
        problems.append("county_crop_years.csv must be sorted by county, crop and year, with known crops and no repeats")
    for row in rows:
        where = f"{row['county_fips']} {row['crop']} {row['year']}"
        if counties.get(row["county_fips"]) != row["county"]:
            problems.append(f"{where}: county name does not match county history")
        values = [row[field] for field in FIELDS[4:]]
        if not any(values):
            problems.append(f"{where}: no figures")
        for field, value in zip(FIELDS[4:], values):
            if value and float(value) < 0:
                problems.append(f"{where}: negative {field}")
        planted, harvested = row["planted_acres"], row["harvested_acres"]
        if row["crop"] in ("winter_wheat", "soybeans") and planted and harvested and float(harvested) > float(planted) * 1.05:
            problems.append(f"{where}: harvested acres exceed planted acres")
        if row["irrigated_harvested_acres"] and harvested and float(row["irrigated_harvested_acres"]) > float(harvested) * 1.05:
            problems.append(f"{where}: irrigated acres exceed harvested acres")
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
