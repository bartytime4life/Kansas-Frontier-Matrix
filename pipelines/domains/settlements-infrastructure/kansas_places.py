"""Kansas places: a gazetteer of counted towns, historical towns and forts.

The second KFM dataset built by the county-history pipeline pattern. It joins:

* every Kansas place the census counted from 1900 to 2020, as tabulated by KU's
  Kansas Statistical Abstract (city names and decennial counts);
* the Census Bureau's 2020 Gazetteer, for each place's GEOID, GNIS ID, type and
  internal point;
* the USGS Geographic Names Information System (GNIS), for places that no longer
  exist and for historical forts, army air fields and towns.

Each place gets a county by point-in-polygon against the current boundaries in
the committed county-history release, so the two releases agree by construction.

Commands, as in ``kansas_county_history.py``:

  capture  Download the pinned source files and check their SHA-256 digests.
  build    Turn the captured files into the processed dataset. Needs ``xlrd``.
  verify   Re-check the committed dataset with the standard library only.

Usage::

    python pipelines/domains/settlements-infrastructure/kansas_places.py capture RAW_DIR
    python pipelines/domains/settlements-infrastructure/kansas_places.py build RAW_DIR
    python pipelines/domains/settlements-infrastructure/kansas_places.py verify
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
import zipfile
from dataclasses import dataclass
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DATASET_ID = "kansas-places"
VERSION = "v1"
OUT_DIR = REPO_ROOT / "data/processed/settlements-infrastructure" / DATASET_ID / VERSION
COUNTY_RELEASE = REPO_ROOT / "data/processed/settlements-infrastructure/kansas-county-history/v1"
GENERATOR = "pipelines/domains/settlements-infrastructure/kansas_places.py"
DECADES = tuple(range(1900, 2030, 10))
LPF_CONTEXT = "https://raw.githubusercontent.com/LinkedPasts/linked-places/master/linkedplaces-context-v1.1.jsonld"
ID_PREFIX = "https://kansasfrontiermatrix.com/id/place/"
# Linked Places v1.3 requires fclasses (GeoNames feature classes). Incorporated
# cities are both populated places and municipalities; forts are sites.
FCLASSES = {"city": ["P", "A"], "CDP": ["P"], "historical town": ["P"], "military post": ["S"]}


@dataclass(frozen=True)
class Source:
    key: str
    url: str
    sha256: str
    title: str
    publisher: str
    license: str


SOURCES = (
    Source(
        key="ksah_2pop33",
        url="https://ksdata.ku.edu/ksdata/ksah/population/2pop33.xls",
        sha256="3f8b8f9ab7314729dc59284b16839de0ec02cd77cd7f3dd2da77b19bf92423b2",
        title="Population of Cities in Kansas, 1900-2020 (Kansas Statistical Abstract)",
        publisher="Institute for Policy & Social Research, University of Kansas; data from the U.S. Census Bureau",
        license="U.S. Census counts are public domain; table compilation by KU IPSR",
    ),
    Source(
        key="census_gaz_place_2020",
        url="https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2020_Gazetteer/2020_gaz_place_20.txt",
        sha256="570fa13b1661aeec66df73c1985a0ee4299c5310420c1abed349793efeef9d26",
        title="2020 Census Gazetteer Files: Places, Kansas",
        publisher="U.S. Census Bureau",
        license="Public domain (U.S. Government work)",
    ),
    Source(
        key="gnis_populated_places",
        url="https://prd-tnm.s3.amazonaws.com/StagedProducts/GeographicNames/Topical/PopulatedPlaces_National_Text.zip",
        sha256="31c835c0512e4f1079f5ae6218aefa948743c61832dc5a21c656c9d2b71e9599",
        title="GNIS Populated Places, national file (edition of 2026-11-02)",
        publisher="U.S. Geological Survey, Geographic Names Information System",
        license="Public domain (U.S. Government work)",
    ),
    Source(
        key="gnis_historical_features",
        url="https://prd-tnm.s3.amazonaws.com/StagedProducts/GeographicNames/Topical/HistoricalFeatures_National_Text.zip",
        sha256="5d76ec1da049efa8aea9b4cfa3561c75b7db674602257b539c7bc4b84fd3c0ff",
        title="GNIS Historical Features, national file (edition of 2026-11-02)",
        publisher="U.S. Geological Survey, Geographic Names Information System",
        license="Public domain (U.S. Government work)",
    ),
)
SOURCE_BY_KEY = {source.key: source for source in SOURCES}

# KSAH names that are not in the 2020 Gazetteer, reviewed by hand against GNIS.
# Only one-to-one, same-name GNIS populated places are linked. A name that could
# mean more than one place stays unlocated rather than guessed.
GNIS_CROSSWALK = {
    "Countryside": "478932",  # merged into Mission, Johnson County, 2003
    "Doniphan": "473282",
    "Freeport": "470290",
    "Treece": "469375",  # dissolved 2012; GNIS lists it as Treece (historical)
}
GAZETTEER_ALIASES = {"Vasser": "Vassar"}  # KSAH misspelling of the 2020 CDP
# Footnote 2 says this row is the former Camp Whiteside CDP, not today's Fort Riley CDP.
UNLOCATED = {"Fort Riley": "KSAH footnote 2: Camp Whiteside CDP, 1970-2000; not the 2020 Fort Riley CDP",
             "Fort Riley North": "2000-2020 CDP with no same-name 2020 Gazetteer or GNIS entry",
             "Camp Forsyth": "1970-1990 CDP with no GNIS entry",
             "El Paso": "counted 1910-1930; several Kansas places used this name",
             "Holmdel Gardens": "1950-1960 count with no GNIS entry"}
KSAH_FOOTNOTES = {"1": "Census Designated Place", "2": "Camp Whiteside CDP", "3": "formerly West Plains"}
HISTORICAL_CLASSES = {"Populated Place": "historical town", "Military": "military post"}

OUTPUT_FILES = ("places.csv", "place_population.csv", "places.lpf.geojson", "validation_report.json")
PLACE_FIELDS = ["place_id", "name", "kind", "status", "county_fips", "county", "latitude", "longitude",
                "location_source", "census_geoid", "gnis_id", "first_counted", "last_counted", "note"]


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
                             "GNIS republishes its national files; review the new edition before re-pinning.")
        print(f"ok {target.name} sha256:{actual}")


def _check_raw(raw_dir: Path) -> None:
    for source in SOURCES:
        path = _source_path(raw_dir, source)
        if not path.exists() or sha256_file(path) != source.sha256:
            raise SystemExit(f"{path} is missing or differs from the pinned digest; run capture first")


def _split_footnote(raw: str) -> tuple[str, str]:
    name = " ".join(raw.split())
    if name and name[-1].isdigit() and name[-1] in KSAH_FOOTNOTES:
        return name[:-1].rstrip(), name[-1]
    return name, ""


def _read_ksah(raw_dir: Path) -> list[dict]:
    import xlrd  # operator dependency

    sheet = xlrd.open_workbook(str(_source_path(raw_dir, SOURCE_BY_KEY["ksah_2pop33"]))).sheet_by_index(0)
    header = [str(sheet.cell_value(2, col)).split(".")[0] for col in range(sheet.ncols)]
    year_cols = {col: int(text) for col, text in enumerate(header) if text.isdigit()}
    if tuple(sorted(year_cols.values())) != DECADES:
        raise SystemExit(f"unexpected KSAH year columns {sorted(year_cols.values())}")
    rows = []
    for row in range(4, sheet.nrows):
        raw = str(sheet.cell_value(row, 0)).strip()
        if not raw or raw.startswith(("Source", "Single")) or re.match(r"^\d ", raw):
            continue
        name, footnote = _split_footnote(raw)
        counts = {}
        for col, year in year_cols.items():
            cell = sheet.cell_value(row, col)
            counts[year] = int(cell) if isinstance(cell, float) else None
        rows.append({"name": name, "footnote": footnote, "counts": counts})
    return rows


def _read_gazetteer(raw_dir: Path) -> dict[str, dict]:
    places = {}
    text = _source_path(raw_dir, SOURCE_BY_KEY["census_gaz_place_2020"]).read_text(encoding="utf-8")
    reader = csv.reader(io.StringIO(text), delimiter="\t")
    header = [h.strip() for h in next(reader)]
    for values in reader:
        row = dict(zip(header, (v.strip() for v in values)))
        if row.get("USPS") != "KS":
            continue
        name = re.sub(r" (city|CDP)$", "", row["NAME"])
        if name in places:
            raise SystemExit(f"duplicate 2020 Gazetteer name {name}")
        places[name] = row
    return places


def _read_gnis(raw_dir: Path, key: str) -> list[dict]:
    with zipfile.ZipFile(_source_path(raw_dir, SOURCE_BY_KEY[key])) as archive:
        member = next(name for name in archive.namelist() if name.endswith(".txt"))
        text = archive.read(member).decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(text), delimiter="|")
    return [row for row in reader if row["state_name"] == "Kansas"]


# --- county assignment ------------------------------------------------------------

def _load_counties() -> list[tuple[str, str, list]]:
    with (COUNTY_RELEASE / "county_versions.csv").open(encoding="utf-8", newline="") as handle:
        current = {row["version_id"] for row in csv.DictReader(handle) if row["end_date"] == "2000-12-31"}
    boundaries = json.loads((COUNTY_RELEASE / "county_boundaries.geojson").read_text(encoding="utf-8"))
    counties = []
    for feature in boundaries["features"]:
        props = feature["properties"]
        if props["version_id"] in current:
            geometry = feature["geometry"]
            polygons = [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]
            counties.append((props["fips"], props["name"].title().replace("Mcpherson", "McPherson"), polygons))
    return counties


def _in_ring(x: float, y: float, ring: list) -> bool:
    inside = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


def _county_at(counties, lon: float, lat: float) -> tuple[str, str] | None:
    for fips, name, polygons in counties:
        for polygon in polygons:
            if _in_ring(lon, lat, polygon[0]) and not any(_in_ring(lon, lat, hole) for hole in polygon[1:]):
                return fips, name
    return None


# --- build --------------------------------------------------------------------------

def build(raw_dir: Path) -> None:
    _check_raw(raw_dir)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    counties = _load_counties()
    ksah = _read_ksah(raw_dir)
    gazetteer = _read_gazetteer(raw_dir)
    gnis_pp = {row["feature_id"]: row for row in _read_gnis(raw_dir, "gnis_populated_places")}
    gnis_hist = _read_gnis(raw_dir, "gnis_historical_features")

    places, population, county_disagreements = [], [], []

    def locate(lat: float, lon: float, gnis_county: str | None, place_id: str):
        hit = _county_at(counties, lon, lat)
        if hit is None:
            raise SystemExit(f"{place_id}: point {lat},{lon} falls in no Kansas county")
        if gnis_county and gnis_county != hit[1]:
            county_disagreements.append({"place_id": place_id, "gnis_county": gnis_county, "point_in_county": hit[1]})
        return hit

    for row in ksah:
        name, footnote, counts = row["name"], row["footnote"], row["counts"]
        counted = [year for year in DECADES if counts[year] is not None]
        status = "current" if counts[2020] is not None else "not counted in 2020"
        record = {"name": name, "first_counted": counted[0], "last_counted": counted[-1],
                  "note": f"KSAH footnote {footnote}: {KSAH_FOOTNOTES[footnote]}" if footnote else ""}
        gaz = None if name in UNLOCATED else gazetteer.get(GAZETTEER_ALIASES.get(name, name))
        if gaz:
            gnis_id = str(int(gaz["ANSICODE"]))
            lat, lon = float(gaz["INTPTLAT"]), float(gaz["INTPTLONG"])
            record.update(kind="CDP" if gaz["LSAD"] == "57" else "city", census_geoid=gaz["GEOID"], gnis_id=gnis_id,
                          location_source="census_gaz_place_2020", latitude=lat, longitude=lon, status=status)
            gnis_county = gnis_pp.get(gnis_id, {}).get("county_name")
        elif name in GNIS_CROSSWALK:
            gnis_id = GNIS_CROSSWALK[name]
            source_row = gnis_pp[gnis_id]
            lat, lon = float(source_row["prim_lat_dec"]), float(source_row["prim_long_dec"])
            record.update(kind="CDP" if footnote == "1" else "city", census_geoid="", gnis_id=gnis_id,
                          location_source="gnis_populated_places", latitude=lat, longitude=lon, status=status)
            gnis_county = source_row["county_name"]
        else:
            gnis_id, gnis_county = "", None
            record.update(kind="CDP" if footnote in {"1", "2"} else "city", census_geoid="", gnis_id="",
                          location_source="", latitude="", longitude="", status=status)
            record["note"] = "; ".join(filter(None, [record["note"], "Location not matched: " + UNLOCATED.get(name, "no same-name source")]))
        record["place_id"] = f"gnis:{gnis_id}" if gnis_id else "ksah:" + re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
        if record["latitude"] != "":
            record["county_fips"], record["county"] = locate(record["latitude"], record["longitude"], gnis_county, record["place_id"])
        else:
            record["county_fips"], record["county"] = "", ""
        places.append(record)
        for year in DECADES:
            if counts[year] is not None:
                population.append({"place_id": record["place_id"], "name": name, "year": year, "population": counts[year]})

    linked = {place["gnis_id"] for place in places if place["gnis_id"]}
    for row in gnis_hist:
        kind = HISTORICAL_CLASSES.get(row["feature_class"])
        if kind is None or row["feature_id"] in linked:
            continue
        lat, lon = float(row["prim_lat_dec"]), float(row["prim_long_dec"])
        place_id = f"gnis:{row['feature_id']}"
        fips, county = locate(lat, lon, row["county_name"], place_id)
        places.append({"place_id": place_id, "name": row["feature_name"].replace(" (historical)", ""), "kind": kind,
                       "status": "historical", "county_fips": fips, "county": county, "latitude": lat, "longitude": lon,
                       "location_source": "gnis_historical_features", "census_geoid": "", "gnis_id": row["feature_id"],
                       "first_counted": "", "last_counted": "", "note": "GNIS marks this feature historical; GNIS gives no dates"})

    places.sort(key=lambda p: (p["name"].lower(), p["place_id"]))
    population.sort(key=lambda p: (p["name"].lower(), p["place_id"], p["year"]))
    ids = [p["place_id"] for p in places]
    if len(ids) != len(set(ids)):
        raise SystemExit("duplicate place_id")
    for place in places:
        for key in ("latitude", "longitude"):
            if place[key] != "":
                place[key] = round(place[key], 6)

    _write_csv(OUT_DIR / "places.csv", PLACE_FIELDS, places)
    _write_csv(OUT_DIR / "place_population.csv", ["place_id", "name", "year", "population"], population)
    (OUT_DIR / "places.lpf.geojson").write_text(json.dumps(_linked_places(places), ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n", encoding="utf-8")

    totals = {str(year): sum(r["counts"][year] for r in ksah if r["counts"][year] is not None) for year in DECADES}
    report = {
        "dataset": DATASET_ID,
        "version": VERSION,
        "generator": GENERATOR,
        "sources": [{"key": s.key, "url": s.url, "sha256": "sha256:" + s.sha256, "license": s.license} for s in SOURCES],
        "ksah_rows": len(ksah),
        "ksah_population_totals": totals,
        "located": {source: sum(1 for p in places if p["location_source"] == source)
                    for source in ("census_gaz_place_2020", "gnis_populated_places", "gnis_historical_features", "")},
        "county_disagreements": county_disagreements,
        "gnis_crosswalk": GNIS_CROSSWALK,
        "unlocated": UNLOCATED,
        "known_limits": [
            "first_counted and last_counted are the first and last decades with a count in the KSAH table. They are not founding or dissolution dates. The table has counts for only 28 places in 1900, so most places start in 1910 or later.",
            "A census count is for the place as bounded at that census; annexations change what a count covers.",
            "Points are the Census 2020 internal point or the GNIS primary point, not a town plat or boundary.",
            "GNIS historical features carry no dates. Forts and army air fields are listed without their years of use.",
            "Missions, stage stations and post offices are not yet included; GNIS lists none of them as historical features in Kansas.",
            "County comes from point-in-polygon against the county-history v1 boundaries current at 2000-12-31.",
        ],
    }
    (OUT_DIR / "validation_report.json").write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    _write_checksums()
    problems = verify()
    if problems:
        raise SystemExit("\n".join(problems))
    print(f"built {OUT_DIR.relative_to(REPO_ROOT)}: {len(places)} places, {len(population)} counts")


def _linked_places(places: list[dict]) -> dict:
    features = []
    for place in places:
        citation = {"label": SOURCE_BY_KEY[place["location_source"] or "ksah_2pop33"].title}
        feature = {
            "@id": ID_PREFIX + place["place_id"].replace(":", "-"),
            "type": "Feature",
            "properties": {"title": place["name"], "ccodes": ["US"], "fclasses": FCLASSES[place["kind"]], "kfm_kind": place["kind"], "kfm_status": place["status"],
                           "county_fips": place["county_fips"] or None},
            "names": [{"toponym": place["name"], "citations": [citation]}],
            "types": [{"label": place["kind"]}],
            "geometry": None if place["latitude"] == "" else {"type": "Point", "coordinates": [place["longitude"], place["latitude"]]},
            "links": [],
        }
        if place["gnis_id"]:
            feature["links"].append({"type": "closeMatch", "identifier": f"gnis:{place['gnis_id']}"})
        if place["census_geoid"]:
            feature["links"].append({"type": "closeMatch", "identifier": f"census-place:{place['census_geoid']}"})
        if place["first_counted"] != "":
            feature["when"] = {"timespans": [{"start": {"in": str(place["first_counted"])}, "end": {"in": str(place["last_counted"])}}],
                               "label": "Decades with a census count in the KSAH table, not founding or dissolution dates"}
        features.append(feature)
    return {"type": "FeatureCollection", "@context": LPF_CONTEXT, "name": "kansas_places_v1",
            "license": "Public domain sources (U.S. Census Bureau, USGS GNIS); KSAH table compilation by KU IPSR",
            "features": features}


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
    listed = dict(reversed(line.split("  ", 1)) for line in sums_path.read_text(encoding="utf-8").splitlines())
    if sorted(listed) != sorted(OUTPUT_FILES):
        problems.append(f"sha256sums.txt lists {sorted(listed)}, expected {sorted(OUTPUT_FILES)}")
    for name, digest in listed.items():
        path = out_dir / name
        if not path.exists() or sha256_file(path) != digest:
            problems.append(f"{name}: checksum mismatch")
    if problems:
        return problems

    report = json.loads((out_dir / "validation_report.json").read_text(encoding="utf-8"))
    with (out_dir / "places.csv").open(encoding="utf-8", newline="") as handle:
        places = list(csv.DictReader(handle))
    with (out_dir / "place_population.csv").open(encoding="utf-8", newline="") as handle:
        population = list(csv.DictReader(handle))
    lpf = json.loads((out_dir / "places.lpf.geojson").read_text(encoding="utf-8"))
    with (COUNTY_RELEASE / "county_versions.csv").open(encoding="utf-8", newline="") as handle:
        county_fips = {row["fips"] for row in csv.DictReader(handle) if row["end_date"] == "2000-12-31"}

    ids = [p["place_id"] for p in places]
    if len(ids) != len(set(ids)):
        problems.append("place_id values repeat")
    counted = [p for p in places if p["first_counted"]]
    if len(counted) != report["ksah_rows"]:
        problems.append(f"{len(counted)} counted places, KSAH has {report['ksah_rows']} rows")
    for year in DECADES:
        total = sum(int(r["population"]) for r in population if int(r["year"]) == year)
        if total != report["ksah_population_totals"][str(year)]:
            problems.append(f"{year}: place counts sum to {total}, expected {report['ksah_population_totals'][str(year)]}")
    known = set(ids)
    if any(r["place_id"] not in known for r in population):
        problems.append("population rows refer to unknown places")
    for place in places:
        located = place["latitude"] != ""
        if located and place["county_fips"] not in county_fips:
            problems.append(f"{place['place_id']}: county {place['county_fips']!r} is not a current Kansas county")
        if located and not (36.99 <= float(place["latitude"]) <= 40.01 and -102.06 <= float(place["longitude"]) <= -94.58):
            problems.append(f"{place['place_id']}: point outside Kansas")
        if place["first_counted"] and (place["status"] == "current") != (place["last_counted"] == "2020"):
            problems.append(f"{place['place_id']}: status {place['status']!r} disagrees with last_counted {place['last_counted']}")
        if located != bool(place["location_source"]):
            problems.append(f"{place['place_id']}: location and location_source disagree")
    if [f["@id"].rsplit("/", 1)[1] for f in lpf["features"]] != [i.replace(":", "-") for i in ids]:
        problems.append("Linked Places features and places.csv rows differ")
    allowed = set("AHLPRST")
    if any(not f["properties"].get("fclasses") or not set(f["properties"]["fclasses"]) <= allowed for f in lpf["features"]):
        problems.append("Linked Places features need fclasses from A, H, L, P, R, S, T")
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
        print("verified", OUT_DIR.relative_to(REPO_ROOT))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
