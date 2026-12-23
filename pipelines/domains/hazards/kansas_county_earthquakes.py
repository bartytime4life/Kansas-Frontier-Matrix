"""Kansas county earthquake catalog: USGS ComCat earthquakes 1973-2025, by current Kansas county.

Phase 4's geology delivery, kept next to the other hazards data because the repository's
earthquake code already lives in the hazards domain. It joins:

* every event of type ``earthquake`` that the USGS ANSS Comprehensive Earthquake Catalog
  (ComCat) returns for a rectangle around Kansas, one FDSN query per calendar year,
  1973-2025, in CSV format;
* the current (post-1893) county polygons from the county history v1 release
  (Newberry Atlas of Historical County Boundaries), which assign each epicenter to the
  county it falls in. Epicenters outside every Kansas county are counted and left out.

ComCat is not equally complete in every year. Before about 2014 few small Kansas
earthquakes were located. From 2014 the Kansas Geological Survey and partner networks
(``ismpkansas``, ``ks``) recorded many more small events, mostly in Harper and Sumner
counties during the induced-seismicity rise, so counts are not comparable across eras.
Times are UTC as ComCat gives them, so an evening event can carry the next day's date.

Commands, as in ``kansas_county_storms.py``:

  capture  Download one ComCat CSV per year and check it against the pinned SHA-256
           (``--repin`` writes new pins instead; review them before committing).
  build    Turn the captured files into the processed dataset (standard library).
  verify   Re-check the committed dataset with the standard library only.

Usage::

    python pipelines/domains/hazards/kansas_county_earthquakes.py capture RAW_DIR
    python pipelines/domains/hazards/kansas_county_earthquakes.py build RAW_DIR
    python pipelines/domains/hazards/kansas_county_earthquakes.py verify
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import urllib.request
from datetime import date
from decimal import Decimal
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DATASET_ID = "kansas-county-earthquakes"
VERSION = "v1"
OUT_DIR = REPO_ROOT / "data/processed/hazards" / DATASET_ID / VERSION
COUNTY_RELEASE = REPO_ROOT / "data/processed/settlements-infrastructure/kansas-county-history/v1"
GENERATOR = "pipelines/domains/hazards/kansas_county_earthquakes.py"
CAPTURE_MANIFEST = REPO_ROOT / "data/raw/hazards" / DATASET_ID / "capture-manifest.json"

FIRST_YEAR = 1973
LAST_YEAR = 2025
# west, south, east, north: the same context rectangle as connectors/usgs/src/usgs/earthquake.py
BOUNDS = (-102.1, 36.9, -94.5, 40.1)
QUERY_LIMIT = 20000
QUERY_URL = ("https://earthquake.usgs.gov/fdsnws/event/1/query?format=csv"
             "&starttime={year}-01-01&endtime={next}-01-01"
             "&minlatitude={s}&maxlatitude={n}&minlongitude={w}&maxlongitude={e}"
             "&orderby=time-asc&limit={limit}")
EVENT_URL = "https://earthquake.usgs.gov/earthquakes/eventpage/{}"
MAGNITUDE_STEPS = (("m2_5_plus", Decimal("2.5")), ("m3_plus", Decimal("3")), ("m4_plus", Decimal("4")))
MODERN_ERA = 2014

OUTPUT_FILES = ("county_earthquake_summary.csv", "county_earthquakes.csv", "county_earthquakes_by_year.csv",
                "validation_report.json")
SUMMARY_FIELDS = ["fips", "county", "earthquakes", *[name for name, _ in MAGNITUDE_STEPS],
                  f"earthquakes_before_{MODERN_ERA}", f"earthquakes_{MODERN_ERA}_on", "first_year", "last_year",
                  "largest_magnitude", "largest_magnitude_type", "largest_date", "largest_event_id", "largest_place"]
EVENT_FIELDS = ["event_id", "time_utc", "date_utc", "fips", "county", "latitude", "longitude", "depth_km",
                "magnitude", "magnitude_type", "network", "review_status", "place", "source_url"]
YEAR_FIELDS = ["fips", "county", "year", "earthquakes", "largest_magnitude"]
EVENT_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:-]{0,127}\Z")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def query_url(year: int) -> str:
    w, s, e, n = BOUNDS
    return QUERY_URL.format(year=year, next=year + 1, s=s, n=n, w=w, e=e, limit=QUERY_LIMIT)


def raw_name(year: int) -> str:
    return f"comcat/kansas_{year}.csv"


# --- capture ----------------------------------------------------------------------------

def capture(raw_dir: Path, repin: bool = False) -> None:
    pins = {} if repin else {p["key"]: p for p in json.loads(CAPTURE_MANIFEST.read_text(encoding="utf-8"))["sources"]}
    sources = []
    for year in range(FIRST_YEAR, LAST_YEAR + 1):
        key = f"comcat_{year}"
        target = raw_dir / raw_name(year)
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.exists():
            request = urllib.request.Request(query_url(year), headers={"User-Agent": "KFM county earthquake capture"})
            with urllib.request.urlopen(request, timeout=300) as response:  # noqa: S310 - fixed USGS https URL
                target.write_bytes(response.read())
        actual = "sha256:" + sha256_file(target)
        if not repin and actual != pins[key]["sha256"]:
            raise SystemExit(f"{target.name}: {actual} does not match pinned {pins[key]['sha256']}. ComCat "
                             "revises events and reissues answers, so review the new file and re-pin with --repin.")
        sources.append({"key": key, "filename": raw_name(year), "url": query_url(year),
                        "title": f"USGS ComCat earthquakes around Kansas, {year} (FDSN event query, CSV)",
                        "publisher": "U.S. Geological Survey, Earthquake Hazards Program",
                        "license": "Public domain (U.S. Government work)",
                        "bytes": target.stat().st_size, "sha256": actual})
        print(f"ok {raw_name(year)} {actual}")
    if repin:
        manifest = json.loads(CAPTURE_MANIFEST.read_text(encoding="utf-8")) if CAPTURE_MANIFEST.exists() else {}
        manifest["sources"] = sources
        CAPTURE_MANIFEST.parent.mkdir(parents=True, exist_ok=True)
        CAPTURE_MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def _check_raw(raw_dir: Path) -> list[dict]:
    pins = json.loads(CAPTURE_MANIFEST.read_text(encoding="utf-8"))["sources"]
    for pin in pins:
        path = raw_dir / pin["filename"]
        if not path.exists() or "sha256:" + sha256_file(path) != pin["sha256"]:
            raise SystemExit(f"{path} is missing or differs from the pinned digest; run capture first")
    return pins


# --- geometry ---------------------------------------------------------------------------

def _counties() -> dict[str, str]:
    with (COUNTY_RELEASE / "county_versions.csv").open(encoding="utf-8", newline="") as handle:
        return {row["fips"]: row["name"].title().replace("Mcpherson", "McPherson")
                for row in csv.DictReader(handle) if row["end_date"] == "2000-12-31"}


def _county_polygons() -> list[tuple[str, tuple[float, float, float, float], list[list[list[float]]]]]:
    geo = json.loads((COUNTY_RELEASE / "county_boundaries.geojson").read_text(encoding="utf-8"))
    shapes = []
    for feature in geo["features"]:
        props, geom = feature["properties"], feature["geometry"]
        if props["end_date"] != "2000-12-31":
            continue
        polygons = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
        rings = [ring for polygon in polygons for ring in polygon]
        xs = [pt[0] for ring in rings for pt in ring]
        ys = [pt[1] for ring in rings for pt in ring]
        shapes.append((props["fips"], (min(xs), min(ys), max(xs), max(ys)), rings))
    return shapes


def _inside(lon: float, lat: float, rings: list[list[list[float]]]) -> bool:
    """Even-odd ray casting over every ring, so holes are excluded."""
    inside = False
    for ring in rings:
        j = len(ring) - 1
        for i in range(len(ring)):
            xi, yi = ring[i][0], ring[i][1]
            xj, yj = ring[j][0], ring[j][1]
            if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / (yj - yi) + xi:
                inside = not inside
            j = i
    return inside


def county_of(lon: float, lat: float, shapes) -> str | None:
    hits = [fips for fips, (x0, y0, x1, y1), rings in shapes
            if x0 <= lon <= x1 and y0 <= lat <= y1 and _inside(lon, lat, rings)]
    return hits[0] if len(hits) == 1 else None


# --- build ------------------------------------------------------------------------------

def _write_csv(path: Path, fields: list[str], rows: list[dict]) -> None:
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def _mag(value: str) -> Decimal | None:
    return Decimal(value) if value not in ("", None) else None


def build(raw_dir: Path) -> None:
    pins = _check_raw(raw_dir)
    counties = _counties()
    shapes = _county_polygons()
    if sorted(fips for fips, _, _ in shapes) != sorted(counties):
        raise SystemExit("county polygons and county list disagree")

    seen: set[str] = set()
    events: list[dict] = []
    stats = {"rows": 0, "non_earthquake_rows": 0, "duplicate_ids": 0, "outside_kansas": 0, "deleted": 0}
    non_earthquake: dict[str, int] = {}
    for pin in pins:
        year = int(pin["key"].rsplit("_", 1)[1])
        with (raw_dir / pin["filename"]).open(encoding="utf-8", newline="") as handle:
            rows = list(csv.DictReader(handle))
        if len(rows) >= QUERY_LIMIT:
            raise SystemExit(f"{pin['filename']}: {len(rows)} rows reaches the query limit and may be truncated")
        for row in rows:
            stats["rows"] += 1
            if not row["time"].startswith(str(year)):
                raise SystemExit(f"{row['id']}: time {row['time']} is outside {year}")
            if row.get("status") == "deleted":
                stats["deleted"] += 1
                continue
            if row["type"] != "earthquake":
                stats["non_earthquake_rows"] += 1
                non_earthquake[row["type"]] = non_earthquake.get(row["type"], 0) + 1
                continue
            if not EVENT_ID.fullmatch(row["id"]):
                raise SystemExit(f"malformed event id {row['id']!r}")
            if row["id"] in seen:
                stats["duplicate_ids"] += 1
                continue
            seen.add(row["id"])
            lon, lat = float(row["longitude"]), float(row["latitude"])
            fips = county_of(lon, lat, shapes)
            if fips is None:
                stats["outside_kansas"] += 1
                continue
            mag = _mag(row["mag"])
            events.append({
                "event_id": row["id"], "time_utc": row["time"], "date_utc": row["time"][:10], "fips": fips,
                "county": counties[fips], "latitude": row["latitude"], "longitude": row["longitude"],
                "depth_km": row["depth"], "magnitude": "" if mag is None else f"{mag.normalize():f}",
                "magnitude_type": row["magType"], "network": row["net"], "review_status": row["status"],
                "place": row["place"], "source_url": EVENT_URL.format(row["id"])})
    events.sort(key=lambda e: (e["time_utc"], e["event_id"]))

    summary, by_year = _aggregate(counties, events)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    _write_csv(OUT_DIR / "county_earthquake_summary.csv", SUMMARY_FIELDS, summary)
    _write_csv(OUT_DIR / "county_earthquakes.csv", EVENT_FIELDS, events)
    _write_csv(OUT_DIR / "county_earthquakes_by_year.csv", YEAR_FIELDS, by_year)
    report = {
        "dataset_id": DATASET_ID, "version": VERSION, "generator": GENERATOR,
        "years": [FIRST_YEAR, LAST_YEAR], "bounds_west_south_east_north": list(BOUNDS),
        "comcat_rows": stats["rows"], "deleted_rows": stats["deleted"],
        "non_earthquake_rows": stats["non_earthquake_rows"], "non_earthquake_types": dict(sorted(non_earthquake.items())),
        "duplicate_event_ids": stats["duplicate_ids"], "earthquakes_outside_kansas": stats["outside_kansas"],
        "earthquakes_in_kansas": len(events), "counties": len(counties),
        "counties_with_earthquakes": sum(1 for r in summary if int(r["earthquakes"])),
        "sources": [{"key": p["key"], "sha256": p["sha256"]} for p in pins],
        "county_boundaries": {"path": "data/processed/settlements-infrastructure/kansas-county-history/v1/"
                              "county_boundaries.geojson",
                              "sha256": "sha256:" + sha256_file(COUNTY_RELEASE / "county_boundaries.geojson")},
        "checks": ["every captured year is below the query limit", "every event time falls in its query year",
                   "event ids are unique", "every kept epicenter is inside exactly one current Kansas county",
                   "county totals equal the event table and the year table"],
    }
    (OUT_DIR / "validation_report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    (OUT_DIR / "sha256sums.txt").write_text(
        "".join(f"{sha256_file(OUT_DIR / name)}  {name}\n" for name in OUTPUT_FILES), encoding="utf-8")
    print(f"{len(events)} Kansas earthquakes in {report['counties_with_earthquakes']} counties; "
          f"{stats['outside_kansas']} outside Kansas left out")


def _aggregate(counties: dict[str, str], events: list[dict]) -> tuple[list[dict], list[dict]]:
    per: dict[str, list[dict]] = {fips: [] for fips in counties}
    for e in events:
        per[e["fips"]].append(e)
    summary, by_year = [], []
    for fips in sorted(counties):
        rows = per[fips]
        row = {"fips": fips, "county": counties[fips], "earthquakes": len(rows)}
        for name, floor in MAGNITUDE_STEPS:
            row[name] = sum(1 for e in rows if e["magnitude"] and Decimal(e["magnitude"]) >= floor)
        row[f"earthquakes_before_{MODERN_ERA}"] = sum(1 for e in rows if int(e["date_utc"][:4]) < MODERN_ERA)
        row[f"earthquakes_{MODERN_ERA}_on"] = len(rows) - row[f"earthquakes_before_{MODERN_ERA}"]
        row["first_year"] = rows[0]["date_utc"][:4] if rows else ""
        row["last_year"] = rows[-1]["date_utc"][:4] if rows else ""
        rated = [e for e in rows if e["magnitude"]]
        # Largest by magnitude; ties go to the earliest event.
        largest = max(rated, key=lambda e: (Decimal(e["magnitude"]), [-ord(c) for c in e["time_utc"]]),
                      default=None)
        row["largest_magnitude"] = largest["magnitude"] if largest else ""
        row["largest_magnitude_type"] = largest["magnitude_type"] if largest else ""
        row["largest_date"] = largest["date_utc"] if largest else ""
        row["largest_event_id"] = largest["event_id"] if largest else ""
        row["largest_place"] = largest["place"] if largest else ""
        summary.append(row)
        years: dict[int, list[dict]] = {}
        for e in rows:
            years.setdefault(int(e["date_utc"][:4]), []).append(e)
        for year in sorted(years):
            mags = [Decimal(e["magnitude"]) for e in years[year] if e["magnitude"]]
            by_year.append({"fips": fips, "county": counties[fips], "year": year, "earthquakes": len(years[year]),
                            "largest_magnitude": f"{max(mags).normalize():f}" if mags else ""})
    return summary, by_year


# --- verify (standard library only) ------------------------------------------------------

def _read(out_dir: Path, name: str) -> list[dict]:
    with (out_dir / name).open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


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
    summary = _read(out_dir, "county_earthquake_summary.csv")
    events = _read(out_dir, "county_earthquakes.csv")
    years = _read(out_dir, "county_earthquakes_by_year.csv")
    counties = _counties()

    if [r["fips"] for r in summary] != sorted(counties):
        problems.append("county_earthquake_summary.csv must have one row per current Kansas county, in FIPS order")
    if len(events) != report["earthquakes_in_kansas"]:
        problems.append("event table row count disagrees with the validation report")
    if len({e["event_id"] for e in events}) != len(events):
        problems.append("event ids are not unique")
    per: dict[str, list[dict]] = {}
    for e in events:
        if e["fips"] not in counties or e["county"] != counties[e["fips"]]:
            problems.append(f"{e['event_id']}: bad county {e['fips']} {e['county']!r}")
            continue
        if not EVENT_ID.fullmatch(e["event_id"]) or e["source_url"] != EVENT_URL.format(e["event_id"]):
            problems.append(f"{e['event_id']}: malformed id or source link")
        year = int(e["date_utc"][:4])
        if not FIRST_YEAR <= year <= LAST_YEAR or e["time_utc"][:10] != e["date_utc"]:
            problems.append(f"{e['event_id']}: date {e['date_utc']} out of range or inconsistent")
        date.fromisoformat(e["date_utc"])
        w, s, east, n = BOUNDS
        if not (w <= float(e["longitude"]) <= east and s <= float(e["latitude"]) <= n):
            problems.append(f"{e['event_id']}: epicenter outside the query rectangle")
        per.setdefault(e["fips"], []).append(e)
    if [e["time_utc"] for e in events] != sorted(e["time_utc"] for e in events):
        problems.append("county_earthquakes.csv is not in time order")
    year_totals: dict[str, int] = {}
    for y in years:
        year_totals[y["fips"]] = year_totals.get(y["fips"], 0) + int(y["earthquakes"])
    for r in summary:
        rows = per.get(r["fips"], [])
        if int(r["earthquakes"]) != len(rows) or year_totals.get(r["fips"], 0) != len(rows):
            problems.append(f"{r['fips']}: earthquake count disagrees with the event or year table")
        for name, floor in MAGNITUDE_STEPS:
            if int(r[name]) != sum(1 for e in rows if e["magnitude"] and Decimal(e["magnitude"]) >= floor):
                problems.append(f"{r['fips']}: {name} disagrees with the event table")
        if int(r[f"earthquakes_before_{MODERN_ERA}"]) + int(r[f"earthquakes_{MODERN_ERA}_on"]) != len(rows):
            problems.append(f"{r['fips']}: era counts do not add up")
        if r["largest_event_id"]:
            match = [e for e in rows if e["event_id"] == r["largest_event_id"]]
            top = max((Decimal(e["magnitude"]) for e in rows if e["magnitude"]), default=None)
            if not match or match[0]["magnitude"] != r["largest_magnitude"] or Decimal(r["largest_magnitude"]) != top:
                problems.append(f"{r['fips']}: largest earthquake is not the largest in the event table")
    if sum(int(r["earthquakes"]) for r in summary) != report["earthquakes_in_kansas"]:
        problems.append("county totals disagree with the validation report")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest="command", required=True)
    cap = sub.add_parser("capture")
    cap.add_argument("raw_dir", type=Path)
    cap.add_argument("--repin", action="store_true", help="write new pins instead of checking them")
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
            print(problem)
        print("verify: " + ("FAIL" if problems else "PASS"))
        return 1 if problems else 0
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
