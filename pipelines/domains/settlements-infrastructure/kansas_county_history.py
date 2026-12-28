"""Kansas county history: boundaries 1854-2000 and census population 1860-2020.

The first KFM dataset taken from captured sources to a release candidate. It has
three commands:

  capture  Download the pinned source files and check their SHA-256 digests.
  build    Turn the captured files into the processed dataset, its checksums and
           a validation report. Needs ``pyshp`` and ``xlrd`` (operator tools,
           not CI dependencies).
  verify   Re-check the committed dataset with the standard library only. CI runs
           this through tests/pipelines/domains/settlements-infrastructure/.

Usage::

    python pipelines/domains/settlements-infrastructure/kansas_county_history.py capture RAW_DIR
    python pipelines/domains/settlements-infrastructure/kansas_county_history.py build RAW_DIR
    python pipelines/domains/settlements-infrastructure/kansas_county_history.py verify

Version 2 has the same lines and numbers as version 1 and corrects the terms of the
boundaries. The archive still holds an old CC BY-NC-SA deed, but the library's download
page says to ignore it: the atlas may be reused for any lawful purpose. Version 1 stays
as it was released (ADR-0052), and ``verify`` also checks that nothing but the version
and the terms differs from it. The code that built version 1 is in git history.

Raw source bytes are not committed. ``capture`` reproduces them, and the digests
in ``SOURCES`` refuse anything that differs from what was reviewed.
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
from dataclasses import dataclass
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DATASET_ID = "kansas-county-history"
VERSION = "v2"
DATASET_DIR = REPO_ROOT / "data/processed/settlements-infrastructure" / DATASET_ID
OUT_DIR = DATASET_DIR / VERSION
FIRST_DIR = DATASET_DIR / "v1"
GENERATOR = "pipelines/domains/settlements-infrastructure/kansas_county_history.py"
COORD_DECIMALS = 6  # about 0.1 m; the source is compiled at 1:100,000
DECADES = tuple(range(1860, 2030, 10))


@dataclass(frozen=True)
class Source:
    key: str
    url: str
    sha256: str
    title: str
    publisher: str
    license: str
    terms_url: str | None = None  # where the current terms are stated


SOURCES = (
    Source(
        key="ahcb_ks",
        url="https://publications.newberry.org/ahcb/downloads/gis/KS_AtlasHCB.zip",
        sha256="a233b4b3bcf3f3d7a52a4c18de76017f0d4f1f421086f95312df4c59a0aa5f02",
        title="Atlas of Historical County Boundaries: Kansas (shapefile, chronology)",
        publisher="Dr. William M. Scholl Center for American History and Culture, The Newberry Library",
        license="CC0 1.0: free for any lawful purpose, commercial or non-commercial; please credit the Newberry Library",
        terms_url="https://publications.newberry.org/ahcb/downloads/states.html",
    ),
    Source(
        key="ksah_2pop16",
        url="https://ksdata.ku.edu/ksdata/ksah/population/2pop16.xls",
        sha256="33a9e968bda97c416502debfbd0895bc4d9b808f70776c9cce65a4af2b191110",
        title="Population in Kansas, by County, 1860-1970 (Kansas Statistical Abstract)",
        publisher="Institute for Policy & Social Research, University of Kansas; data from the U.S. Census Bureau",
        license="U.S. Census counts are public domain; table compilation by KU IPSR",
    ),
    Source(
        key="ksah_2pop12",
        url="https://ksdata.ku.edu/ksdata/ksah/population/2pop12.xls",
        sha256="479e0186c719da55859a0ad5e6df979bad3c6d9792d41b888624773982c0cc62",
        title="Population and Population Change in Kansas, by County, 1980-2020 (Kansas Statistical Abstract)",
        publisher="Institute for Policy & Social Research, University of Kansas; data from the U.S. Census Bureau",
        license="U.S. Census counts are public domain; table compilation by KU IPSR",
    ),
)
SOURCE_BY_KEY = {source.key: source for source in SOURCES}

OUTPUT_FILES = (
    "county_population.csv",
    "county_versions.csv",
    "county_boundaries.geojson",
    "validation_report.json",
)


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
            with urllib.request.urlopen(source.url, timeout=120) as response:  # noqa: S310 - pinned https URLs
                target.write_bytes(response.read())
        actual = sha256_file(target)
        if actual != source.sha256:
            raise SystemExit(f"{target.name}: sha256 {actual} does not match pinned {source.sha256}")
        print(f"ok {target.name} sha256:{actual}")


def _check_raw(raw_dir: Path) -> None:
    for source in SOURCES:
        path = _source_path(raw_dir, source)
        if not path.exists() or sha256_file(path) != source.sha256:
            raise SystemExit(f"{path} is missing or differs from the pinned digest; run capture first")


def _read_population(raw_dir: Path) -> dict[str, dict[int, int | None]]:
    import xlrd  # operator dependency

    table: dict[str, dict[int, int | None]] = {}
    for key in ("ksah_2pop16", "ksah_2pop12"):
        sheet = xlrd.open_workbook(str(_source_path(raw_dir, SOURCE_BY_KEY[key]))).sheet_by_index(0)
        header = [str(sheet.cell_value(2, col)).strip().split(".")[0] for col in range(sheet.ncols)]
        year_cols = {col: int(text) for col, text in enumerate(header) if text.isdigit() and len(text) == 4}
        for row in range(4, sheet.nrows):
            name = str(sheet.cell_value(row, 0)).strip()
            if not name or name.startswith(("Source", "Single")):
                continue
            values = table.setdefault(name, {})
            for col, year in year_cols.items():
                cell = sheet.cell_value(row, col)
                values[year] = int(cell) if isinstance(cell, float) else None
    return table


def _county_key(name: str) -> str:
    return "".join(ch for ch in name.upper() if ch.isalpha())


def _round_coords(value):
    if isinstance(value, (list, tuple)):
        if value and isinstance(value[0], (int, float)):
            return [round(float(v), COORD_DECIMALS) for v in value]
        return [_round_coords(v) for v in value]
    return value


def build(raw_dir: Path) -> None:
    import shapefile  # operator dependency (pyshp)

    _check_raw(raw_dir)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    with zipfile.ZipFile(_source_path(raw_dir, SOURCE_BY_KEY["ahcb_ks"])) as archive:
        stem = "KS_AtlasHCB/KS_Historical_Counties/KS_Historical_Counties"
        reader = shapefile.Reader(
            shp=io.BytesIO(archive.read(stem + ".shp")),
            shx=io.BytesIO(archive.read(stem + ".shx")),
            dbf=io.BytesIO(archive.read(stem + ".dbf")),
            encodingErrors="replace",
        )
        shapes = reader.shapeRecords()

    versions = []
    features = []
    for item in shapes:
        rec = item.record.as_dict()
        if rec["STATE"] != "KS":
            continue  # Missouri and Texas districts that once covered Kansas stay out of this dataset
        row = {
            "version_id": f"{rec['ID']}_v{int(rec['VERSION'])}",
            "county_id": rec["ID"],
            "name": rec["NAME"].strip(),
            "fips": rec["FIPS"].strip(),
            "version": int(rec["VERSION"]),
            "start_date": rec["START_DATE"].isoformat(),
            "end_date": rec["END_DATE"].isoformat(),
            "area_sqmi": rec["AREA_SQMI"],
            "change": " ".join(str(rec["CHANGE"]).split()),
            "citation": " ".join(str(rec["CITATION"]).split()),
        }
        versions.append(row)
        geometry = item.shape.__geo_interface__
        features.append({
            "type": "Feature",
            "properties": {key: row[key] for key in ("version_id", "county_id", "name", "fips", "version", "start_date", "end_date", "area_sqmi")},
            "geometry": {"type": geometry["type"], "coordinates": _round_coords(geometry["coordinates"])},
        })
    versions.sort(key=lambda r: (r["county_id"], r["version"]))
    features.sort(key=lambda f: (f["properties"]["county_id"], f["properties"]["version"]))

    current = {row["county_id"]: row for row in versions if row["end_date"] == "2000-12-31"}
    fips_by_key = {_county_key(row["name"]): row["fips"] for row in current.values()}
    created_by_fips = {}
    for row in versions:
        if row["fips"] in {c["fips"] for c in current.values()}:
            created_by_fips.setdefault(row["fips"], row["start_date"])
            created_by_fips[row["fips"]] = min(created_by_fips[row["fips"]], row["start_date"])

    population = _read_population(raw_dir)
    pop_rows = []
    unmatched = []
    for name, values in sorted(population.items()):
        if name == "Kansas":
            continue
        fips = fips_by_key.get(_county_key(name))
        if fips is None:
            unmatched.append(name)
            continue
        for year in DECADES:
            pop_rows.append({
                "fips": fips,
                "county": name,
                "year": year,
                "population": "" if values.get(year) is None else values[year],
                "source": "ksah_2pop16" if year <= 1970 else "ksah_2pop12",
            })
    if unmatched:
        raise SystemExit(f"population counties without an AHCB match: {unmatched}")

    _write_csv(OUT_DIR / "county_population.csv", ["fips", "county", "year", "population", "source"], pop_rows)
    _write_csv(OUT_DIR / "county_versions.csv", list(versions[0].keys()), versions)
    geojson = {
        "type": "FeatureCollection",
        "name": "kansas_county_boundaries_1854_2000",
        "crs_note": "Coordinates are NAD83 geographic degrees as published (EPSG:4269), rounded to 6 decimals; treat as WGS84-equivalent only at map scale.",
        "license": SOURCE_BY_KEY["ahcb_ks"].license,
        "license_url": SOURCE_BY_KEY["ahcb_ks"].terms_url,
        "attribution": SOURCE_BY_KEY["ahcb_ks"].publisher,
        "features": features,
    }
    (OUT_DIR / "county_boundaries.geojson").write_text(json.dumps(geojson, separators=(",", ":"), sort_keys=True) + "\n", encoding="utf-8")

    state_totals = {year: population["Kansas"][year] for year in DECADES}
    report = {
        "dataset": DATASET_ID,
        "version": VERSION,
        "generator": GENERATOR,
        "sources": [{"key": s.key, "url": s.url, "sha256": "sha256:" + s.sha256, "license": s.license,
                     **({"terms_url": s.terms_url} if s.terms_url else {})} for s in SOURCES],
        "changes_from_v1": "Only the terms of the county boundaries. Every line, date and number is the same.",
        "state_totals_from_source": state_totals,
        "created_by_fips": dict(sorted(created_by_fips.items())),
        "manual_spot_checks": [
            {"county": "Allen", "year": 1900, "value": 19507, "against": "1900 Census Bulletin 24, Table 2 (scanned)", "result": "match"},
            {"county": "Anderson", "year": 1890, "value": 14203, "against": "1900 Census Bulletin 24, Table 2 (scanned)", "result": "match"},
            {"county": "Sedgwick", "year": 2020, "value": population["Sedgwick"][2020], "against": "2020 Census PL 94-171 as cited by KSAH", "result": "not independently re-read"},
        ],
        "known_limits": [
            "Population is tabulated by the census for each county as it existed at that census; boundaries changed between censuses, so per-county trends before about 1890 compare different areas.",
            "A blank population means the source marks the county as not available, usually because it was not yet organized.",
            "Boundaries end at 2000-12-31, the atlas's cutoff. Kansas county boundaries have not changed since, but that is asserted from the atlas chronology, not re-measured.",
            "Missouri and Texas districts that covered parts of Kansas before 1854 are left out.",
        ],
    }
    (OUT_DIR / "validation_report.json").write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    _write_checksums()
    problems = verify() + verify_same_as_first()
    if problems:
        raise SystemExit("\n".join(problems))
    print(f"built {OUT_DIR.relative_to(REPO_ROOT)}")


def _write_csv(path: Path, fields: list[str], rows: list[dict]) -> None:
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def _write_checksums() -> None:
    lines = [f"{sha256_file(OUT_DIR / name)}  {name}" for name in OUTPUT_FILES]
    (OUT_DIR / "sha256sums.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")


def verify(out_dir: Path = OUT_DIR) -> list[str]:
    """Return a list of problems with the committed dataset; empty means it passes."""
    problems: list[str] = []
    sums_path = out_dir / "sha256sums.txt"
    if not sums_path.exists():
        return [f"{sums_path} is missing"]
    listed = {}
    for line in sums_path.read_text(encoding="utf-8").splitlines():
        digest, name = line.split("  ", 1)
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
    with (out_dir / "county_population.csv").open(encoding="utf-8", newline="") as handle:
        pop = list(csv.DictReader(handle))
    with (out_dir / "county_versions.csv").open(encoding="utf-8", newline="") as handle:
        versions = list(csv.DictReader(handle))
    boundaries = json.loads((out_dir / "county_boundaries.geojson").read_text(encoding="utf-8"))

    fips = {row["fips"] for row in pop}
    if len(fips) != 105:
        problems.append(f"population covers {len(fips)} counties, expected 105")
    for year in DECADES:
        rows = [row for row in pop if int(row["year"]) == year]
        if len(rows) != 105:
            problems.append(f"{year}: {len(rows)} county rows, expected 105")
        total = sum(int(row["population"]) for row in rows if row["population"])
        expected = report["state_totals_from_source"][str(year)]
        if total != expected:
            problems.append(f"{year}: counties sum to {total}, source state total is {expected}")

    current = [row for row in versions if row["end_date"] == "2000-12-31"]
    if len({row["fips"] for row in current}) != 105:
        problems.append(f"{len(current)} boundary versions are current at 2000-12-31, expected 105 distinct FIPS")
    if fips != {row["fips"] for row in current}:
        problems.append("population FIPS codes differ from the current boundary FIPS codes")
    for row in versions:
        if row["start_date"] > row["end_date"]:
            problems.append(f"{row['version_id']}: start_date after end_date")
    feature_ids = [f["properties"]["version_id"] for f in boundaries["features"]]
    if feature_ids != [row["version_id"] for row in versions]:
        problems.append("boundary features and county_versions.csv rows differ")
    for feature in boundaries["features"]:
        if feature["geometry"]["type"] not in {"Polygon", "MultiPolygon"}:
            problems.append(f"{feature['properties']['version_id']}: geometry is {feature['geometry']['type']}")
    return problems


def verify_same_as_first(first_dir: Path = FIRST_DIR, out_dir: Path = OUT_DIR) -> list[str]:
    """Version 2 corrects the terms only: every line, date and number must equal version 1."""
    problems = [f"{name}: differs from version 1" for name in ("county_population.csv", "county_versions.csv")
                if (first_dir / name).read_bytes() != (out_dir / name).read_bytes()]
    first, second = (json.loads((folder / "county_boundaries.geojson").read_text(encoding="utf-8")) for folder in (first_dir, out_dir))
    for key in sorted((set(first) | set(second)) - {"license", "license_url"}):
        if first.get(key) != second.get(key):
            problems.append(f"county_boundaries.geojson: {key} differs from version 1")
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
        problems = verify() + verify_same_as_first()
        for problem in problems:
            print(problem, file=sys.stderr)
        if problems:
            return 1
        print("verified", OUT_DIR.relative_to(REPO_ROOT))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
