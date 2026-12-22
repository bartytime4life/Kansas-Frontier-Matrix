"""Kansas watersheds: HUC12 watersheds and USGS stream gauges.

The first hydrology dataset built with the county-history pipeline pattern. It joins:

* every HUC12 watershed in the USGS Watershed Boundary Dataset (WBD) whose ``states``
  attribute includes Kansas, from the two regions that cover the state (HU2 10, Missouri,
  and HU2 11, Arkansas-White-Red);
* every Kansas stream site for which USGS holds daily mean discharge, with its period of
  record, from the ``combined-metadata`` collection of the USGS Water Data API.

Each gauge gets the HUC12 that contains its point, and each gauge and watershed gets a
county by point-in-polygon against the current boundaries in the committed county-history
release, so the releases agree by construction.

The committed v1 release took its gauges from the older NWIS site service
(waterservices.usgs.gov/nwis/site), which USGS shuts down on February 22, 2027. v1 stays as it
was released and ``verify`` still checks it. ``capture`` and ``build`` use the replacement API,
so they prepare the next version in a directory of your choice and never touch v1.

Commands:

  capture  Download the source files. The WBD files must match their pinned SHA-256 digests; the
           gauge list changes daily, so its digest is written to ``capture-manifest.json`` beside it.
           Files already in the directory are reused.
  build    Turn the captured files into the processed dataset. Needs ``pyshp``.
  verify   Check a dataset, the committed v1 by default, with the standard library only.

Usage::

    python pipelines/domains/hydrology/kansas_watersheds.py capture RAW_DIR
    python pipelines/domains/hydrology/kansas_watersheds.py build RAW_DIR OUT_DIR
    python pipelines/domains/hydrology/kansas_watersheds.py verify [OUT_DIR]
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import hashlib
import json
import re
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from dataclasses import dataclass
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DATASET_ID = "kansas-watersheds"
VERSION = "v1"  # the committed release
NEXT_VERSION = "v2"  # what capture and build prepare
OUT_DIR = REPO_ROOT / "data/processed/hydrology" / DATASET_ID / VERSION
COUNTY_RELEASE = REPO_ROOT / "data/processed/settlements-infrastructure/kansas-county-history/v1"
GENERATOR = "pipelines/domains/hydrology/kansas_watersheds.py"
# Douglas-Peucker tolerance for the published polygons, in degrees (about 50 m in Kansas).
SIMPLIFY_DEGREES = 0.0005
COORD_DECIMALS = 5
# A gauge counts as reporting if its last daily value is within this many days of retrieval.
ACTIVE_WINDOW_DAYS = 30


@dataclass(frozen=True)
class Source:
    key: str
    url: str
    sha256: str
    filename: str
    title: str
    publisher: str
    license: str


SOURCES = (
    Source(
        key="wbd_hu2_10",
        url="https://prd-tnm.s3.amazonaws.com/StagedProducts/Hydrography/WBD/HU2/Shape/WBD_10_HU2_Shape.zip",
        sha256="986b4902698e1561208743ca15b8ac3e24b06df510cebc32c7203fc9a89471d0",
        filename="WBD_10_HU2_Shape.zip",
        title="Watershed Boundary Dataset, HU2 10 (Missouri Region), shapefile",
        publisher="U.S. Geological Survey and USDA Natural Resources Conservation Service",
        license="Public domain (U.S. Government work)",
    ),
    Source(
        key="wbd_hu2_11",
        url="https://prd-tnm.s3.amazonaws.com/StagedProducts/Hydrography/WBD/HU2/Shape/WBD_11_HU2_Shape.zip",
        sha256="49047c89ca440425a1251a253ced0e4e8c458aa8d1d7088bf09b2f077babd2ea",
        filename="WBD_11_HU2_Shape.zip",
        title="Watershed Boundary Dataset, HU2 11 (Arkansas-White-Red Region), shapefile",
        publisher="U.S. Geological Survey and USDA Natural Resources Conservation Service",
        license="Public domain (U.S. Government work)",
    ),
)
SOURCE_BY_KEY = {source.key: source for source in SOURCES}

GAUGES_KEY = "usgs_ks_discharge_series"
GAUGES_FILE = "usgs_ks_discharge_series.json"
GAUGES_URL = "https://api.waterdata.usgs.gov/ogcapi/v1/collections/combined-metadata/items?" + urllib.parse.urlencode({
    "f": "json", "state_name": "Kansas", "data_type": "Daily values", "parameter_code": "00060", "statistic_id": "00003",
    "limit": "10000"})
CAPTURE_MANIFEST = "capture-manifest.json"
RELEASED_RAW_DIR = REPO_ROOT / "data/raw/hydrology" / DATASET_ID  # holds the capture manifest v1 was released with

OUTPUT_FILES = ("watersheds.csv", "watersheds.geojson", "gauges.csv", "validation_report.json")
WATERSHED_FIELDS = ["huc12", "name", "huc10", "huc8", "area_sqkm", "states", "to_huc12", "hu_type",
                    "label_longitude", "label_latitude", "county_fips", "county", "gauges"]
GAUGE_FIELDS = ["site_no", "name", "latitude", "longitude", "county_fips", "county", "huc12", "nwis_huc8",
                "drainage_area_sqmi", "discharge_begin", "discharge_end", "discharge_days", "reporting"]


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _get(url: str) -> dict:
    for attempt in range(6):
        try:
            with urllib.request.urlopen(url, timeout=300) as response:  # noqa: S310 - fixed USGS https URL
                return json.load(response)
        except urllib.error.HTTPError as error:
            if error.code not in (429, 500, 502, 503, 504) or attempt == 5:
                raise
            time.sleep(10 * (attempt + 1))
    raise AssertionError("unreachable")


def _fetch_gauges() -> dict:
    """The gauge list, with the date of the answer. Every page is read."""
    features, retrieved, url = [], "", GAUGES_URL
    while url:
        page = _get(url)
        features += page["features"]
        retrieved = retrieved or page["timeStamp"][:10]
        url = next((link["href"] for link in page["links"] if link["rel"] == "next"), None) if page["features"] else None
    return {"retrieved": retrieved, "features": features}


def capture(raw_dir: Path) -> None:
    if raw_dir.resolve() == RELEASED_RAW_DIR.resolve():
        raise SystemExit("that directory holds the released v1 capture manifest; capture into another directory")
    raw_dir.mkdir(parents=True, exist_ok=True)
    for source in SOURCES:
        target = raw_dir / source.filename
        if not target.exists():
            with urllib.request.urlopen(source.url, timeout=900) as response:  # noqa: S310 - pinned https URLs
                target.write_bytes(response.read())
        actual = sha256_file(target)
        if actual != source.sha256:
            raise SystemExit(f"{target.name}: sha256 {actual} does not match pinned {source.sha256}. "
                             "USGS republishes WBD; review the new edition before re-pinning.")
        print(f"ok {target.name} sha256:{actual}")
    target = raw_dir / GAUGES_FILE
    if not target.exists():
        target.write_text(json.dumps(_fetch_gauges()) + "\n", encoding="utf-8")
    entry = {"key": GAUGES_KEY, "filename": GAUGES_FILE, "url": GAUGES_URL,
             "title": "USGS Water Data API combined metadata: Kansas daily mean discharge series and their sites",
             "publisher": "U.S. Geological Survey", "license": "Public domain (U.S. Government work)",
             "bytes": target.stat().st_size, "sha256": f"sha256:{sha256_file(target)}"}
    wbd = [{"key": s.key, "filename": s.filename, "url": s.url, "title": s.title, "publisher": s.publisher,
            "license": s.license, "sha256": f"sha256:{s.sha256}"} for s in SOURCES]
    manifest = {"object_type": "SourceCaptureManifest", "dataset_id": DATASET_ID, "version": NEXT_VERSION, "sources": [*wbd, entry]}
    (raw_dir / CAPTURE_MANIFEST).write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"ok {GAUGES_FILE} {entry['sha256']}")


def _check_raw(raw_dir: Path) -> dict[str, str]:
    """The digest of every captured file by key, after checking each file against the capture manifest."""
    manifest = raw_dir / CAPTURE_MANIFEST
    if not manifest.exists():
        raise SystemExit(f"{manifest} is missing; run capture first")
    digests = {entry["key"]: entry for entry in json.loads(manifest.read_text(encoding="utf-8"))["sources"]}
    if set(digests) != {*SOURCE_BY_KEY, GAUGES_KEY}:
        raise SystemExit("the capture manifest does not list the expected files; run capture again")
    for key, entry in digests.items():
        path = raw_dir / entry["filename"]
        if not path.exists() or f"sha256:{sha256_file(path)}" != entry["sha256"]:
            raise SystemExit(f"{path} is missing or differs from its digest; run capture again")
        if key in SOURCE_BY_KEY and entry["sha256"] != f"sha256:{SOURCE_BY_KEY[key].sha256}":
            raise SystemExit(f"{path} is not the pinned WBD edition")
    return {key: entry["sha256"] for key, entry in digests.items()}


# --- geometry helpers (standard library) ------------------------------------------------

def _in_ring(x: float, y: float, ring: list) -> bool:
    inside = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


def _in_rings(x: float, y: float, rings: list) -> bool:
    """Even-odd test over every ring, which handles holes and multiple parts."""
    return sum(_in_ring(x, y, ring) for ring in rings) % 2 == 1


def _bbox(rings: list) -> tuple[float, float, float, float]:
    xs = [x for ring in rings for x, _ in ring]
    ys = [y for ring in rings for _, y in ring]
    return min(xs), min(ys), max(xs), max(ys)


def _label_point(rings: list) -> tuple[float, float]:
    """A point guaranteed inside the polygon: the middle of the widest interior run of a
    horizontal line through the middle of the bounding box (nudged off vertices)."""
    west, south, east, north = _bbox(rings)
    for step in (0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8):
        y = south + (north - south) * step + 1e-9
        xs = sorted(x1 + (y - y1) * (x2 - x1) / (y2 - y1)
                    for ring in rings for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1])
                    if (y1 > y) != (y2 > y))
        runs = [(xs[i + 1] - xs[i], (xs[i] + xs[i + 1]) / 2) for i in range(0, len(xs) - 1, 2)]
        if runs:
            width, x = max(runs)
            if width > 0 and _in_rings(x, y, rings):
                return x, y
    raise ValueError("no interior point found")


def _simplify(points: list, tolerance: float) -> list:
    """Douglas-Peucker for a closed ring, split at the point farthest from the start."""
    if len(points) < 5:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    far = max(range(1, len(points) - 1), key=lambda i: (points[i][0] - points[0][0]) ** 2 + (points[i][1] - points[0][1]) ** 2)
    keep[far] = True
    stack = [(0, far), (far, len(points) - 1)]
    while stack:
        first, last = stack.pop()
        (ax, ay), (bx, by) = points[first], points[last]
        dx, dy = bx - ax, by - ay
        length = (dx * dx + dy * dy) ** 0.5 or 1.0
        worst, index = -1.0, -1
        for i in range(first + 1, last):
            px, py = points[i]
            distance = abs(dy * px - dx * py + bx * ay - by * ax) / length
            if distance > worst:
                worst, index = distance, i
        if worst > tolerance:
            keep[index] = True
            stack.extend([(first, index), (index, last)])
    return [point for point, kept in zip(points, keep) if kept]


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
            rings = [ring for polygon in polygons for ring in polygon]
            counties.append((props["fips"], props["name"].title().replace("Mcpherson", "McPherson"), rings, _bbox(rings)))
    return counties


def _county_at(counties, lon: float, lat: float) -> tuple[str, str]:
    for fips, name, rings, (west, south, east, north) in counties:
        if west <= lon <= east and south <= lat <= north and _in_rings(lon, lat, rings):
            return fips, name
    return "", ""


# --- readers -----------------------------------------------------------------------------

def parse_gauges(answer: dict) -> tuple[list[dict], list[str]]:
    """The USGS stream gauges of a captured gauge list, and the ones whose series has no dates.

    USGS lists some series without a begin or end date: the API holds no daily values for them,
    so they are reported and left out.
    """
    sites: dict[str, dict] = {}
    undated = []
    for feature in answer["features"]:
        row = feature["properties"]
        if row["agency_code"] != "USGS" or not row["site_type_code"].startswith("ST"):
            continue
        if (row["parameter_code"], row["statistic_id"], row["data_type"]) != ("00060", "00003", "Daily values"):
            raise SystemExit(f"{row['monitoring_location_id']}: unexpected series {row['id']}")
        site = row["monitoring_location_number"]
        if not row["begin"] or not row["end"]:
            undated.append(site)
            continue
        # Series dates are local midnight written in UTC, so the date part is the local day.
        begin, end = row["begin"][:10], row["end"][:10]
        if site in sites:
            sites[site]["begin"] = min(sites[site]["begin"], begin)
            sites[site]["end"] = max(sites[site]["end"], end)
            continue
        longitude, latitude = feature["geometry"]["coordinates"]
        area = row["drainage_area"]
        sites[site] = {"site_no": site, "name": " ".join(row["monitoring_location_name"].split()), "latitude": latitude,
                       "longitude": longitude, "huc8": (row["hydrologic_unit_code"] or "")[:8],
                       "drainage_area": "" if area is None else f"{area:.10g}", "begin": begin, "end": end}
    return [sites[site] for site in sorted(sites)], sorted(set(undated) - set(sites))


def _read_huc12(raw_dir: Path) -> list[dict]:
    import shapefile  # operator dependency (pyshp)

    watersheds = []
    for key in ("wbd_hu2_10", "wbd_hu2_11"):
        with zipfile.ZipFile(raw_dir / SOURCE_BY_KEY[key].filename) as archive, tempfile.TemporaryDirectory() as tmp:
            for ext in ("shp", "shx", "dbf", "prj"):
                archive.extract(f"Shape/WBDHU12.{ext}", tmp)
            reader = shapefile.Reader(str(Path(tmp) / "Shape/WBDHU12"))
            for index, record in enumerate(reader.iterRecords()):
                if "KS" not in record["states"].split(","):
                    continue
                shape = reader.shape(index)
                bounds = list(shape.parts) + [len(shape.points)]
                rings = [[(float(x), float(y)) for x, y in shape.points[bounds[i]:bounds[i + 1]]] for i in range(len(shape.parts))]
                watersheds.append({"huc12": record["huc12"], "name": record["name"], "area_sqkm": float(record["areasqkm"]),
                                   "states": record["states"], "to_huc12": record["tohuc"], "hu_type": record["hutype"],
                                   "rings": rings, "bbox": _bbox(rings)})
            reader.close()
    watersheds.sort(key=lambda w: w["huc12"])
    return watersheds


# --- build ---------------------------------------------------------------------------------

def build(raw_dir: Path, out_dir: Path) -> None:
    if out_dir.resolve() == OUT_DIR.resolve():
        raise SystemExit("v1 is released and stays as it is; build into another directory")
    digests = _check_raw(raw_dir)
    counties = _load_counties()
    watersheds = _read_huc12(raw_dir)
    answer = json.loads((raw_dir / GAUGES_FILE).read_text(encoding="utf-8"))
    retrieved = answer["retrieved"]
    sites, undated = parse_gauges(answer)
    active_after = (dt.date.fromisoformat(retrieved) - dt.timedelta(days=ACTIVE_WINDOW_DAYS)).isoformat()

    gauges, huc8_mismatches, unmatched = [], [], []
    for site in sites:
        lat, lon = site["latitude"], site["longitude"]
        huc12 = next((w["huc12"] for w in watersheds
                      if w["bbox"][0] <= lon <= w["bbox"][2] and w["bbox"][1] <= lat <= w["bbox"][3] and _in_rings(lon, lat, w["rings"])), "")
        fips, county = _county_at(counties, lon, lat)
        gauge = {"site_no": site["site_no"], "name": site["name"], "latitude": round(lat, 6),
                 "longitude": round(lon, 6), "county_fips": fips, "county": county, "huc12": huc12,
                 "nwis_huc8": site["huc8"], "drainage_area_sqmi": site["drainage_area"],
                 "discharge_begin": site["begin"], "discharge_end": site["end"],
                 "discharge_days": "",  # the replacement API gives no count of daily values
                 "reporting": "yes" if site["end"] >= active_after else "no"}
        if not huc12:
            unmatched.append(site["site_no"])
        elif huc12[:8] != gauge["nwis_huc8"]:
            huc8_mismatches.append({"site_no": site["site_no"], "nwis_huc8": gauge["nwis_huc8"], "wbd_huc12": huc12})
        gauges.append(gauge)

    per_huc = {}
    for gauge in gauges:
        if gauge["huc12"]:
            per_huc[gauge["huc12"]] = per_huc.get(gauge["huc12"], 0) + 1

    rows, features = [], []
    for w in watersheds:
        lon, lat = _label_point(w["rings"])
        fips, county = _county_at(counties, lon, lat)
        rows.append({"huc12": w["huc12"], "name": w["name"], "huc10": w["huc12"][:10], "huc8": w["huc12"][:8],
                     "area_sqkm": f"{w['area_sqkm']:.2f}", "states": w["states"], "to_huc12": w["to_huc12"],
                     "hu_type": w["hu_type"], "label_longitude": round(lon, COORD_DECIMALS), "label_latitude": round(lat, COORD_DECIMALS),
                     "county_fips": fips, "county": county, "gauges": per_huc.get(w["huc12"], 0)})
        rings = []
        for ring in w["rings"]:
            simple = [[round(x, COORD_DECIMALS), round(y, COORD_DECIMALS)] for x, y in _simplify(ring, SIMPLIFY_DEGREES)]
            if len(simple) >= 4:
                rings.append(simple)
        features.append({"type": "Feature", "properties": {"huc12": w["huc12"], "name": w["name"]},
                         "geometry": {"type": "MultiPolygon", "coordinates": [[ring] for ring in rings]}})

    out_dir.mkdir(parents=True, exist_ok=True)
    _write_csv(out_dir / "watersheds.csv", WATERSHED_FIELDS, rows)
    _write_csv(out_dir / "gauges.csv", GAUGE_FIELDS, gauges)
    collection = {"type": "FeatureCollection", "name": f"kansas_watersheds_{NEXT_VERSION}",
                  "attribution": "Watershed Boundary Dataset, U.S. Geological Survey and USDA NRCS (public domain)",
                  "note": f"Polygons simplified with Douglas-Peucker at {SIMPLIFY_DEGREES} degrees and rounded to {COORD_DECIMALS} decimals; "
                          "each ring is written as its own polygon part, so holes are not marked. Use the WBD source for analysis.",
                  "features": features}
    (out_dir / "watersheds.geojson").write_text(json.dumps(collection, separators=(",", ":")) + "\n", encoding="utf-8")
    report = {
        "dataset_id": DATASET_ID, "version": NEXT_VERSION,
        "sources": digests,
        "gauges_retrieved": retrieved,
        "watersheds": len(rows),
        "watersheds_by_region": {hu2: sum(1 for r in rows if r["huc12"][:2] == hu2) for hu2 in ("10", "11")},
        "watersheds_shared_with_other_states": sum(1 for r in rows if r["states"] != "KS"),
        "watersheds_without_kansas_county": sum(1 for r in rows if not r["county_fips"]),
        "gauges": len(gauges),
        "gauges_reporting": sum(1 for g in gauges if g["reporting"] == "yes"),
        "gauges_left_out_without_dates": undated,
        "gauges_without_huc12": unmatched,
        "gauge_huc8_disagreements": huc8_mismatches,
        "known_limits": [
            "Watershed polygons are simplified for display; use the Watershed Boundary Dataset itself for area or overlay analysis.",
            "A watershed's county is the county containing one interior label point. Most watersheds cross county lines; this is a pointer, not an area split.",
            "Watersheds whose label point falls outside Kansas have no county.",
            f"A gauge is 'reporting' if USGS lists daily mean discharge within {ACTIVE_WINDOW_DAYS} days of the retrieval date.",
            "discharge_days is empty: the USGS Water Data API does not give the number of daily values in a series.",
            "Only stream sites with daily mean discharge (parameter 00060) are included; stage-only and lake sites are not.",
            "Gauge coordinates come from USGS and can be rounded; a gauge on a watershed boundary may be assigned to the neighbouring HUC12, and a gauge on a river that forms a county line (for example the Kansas River at De Soto) may be assigned to the county across the river.",
        ],
    }
    (out_dir / "validation_report.json").write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    lines = [f"{sha256_file(out_dir / name)}  {name}" for name in OUTPUT_FILES]
    (out_dir / "sha256sums.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
    problems = verify(out_dir)
    if problems:
        raise SystemExit("\n".join(problems))
    print(f"built {out_dir}: {len(rows)} watersheds, {len(gauges)} gauges")


def _write_csv(path: Path, fields: list[str], rows: list[dict]) -> None:
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


# --- verify (standard library only) ------------------------------------------------------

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
    with (out_dir / "watersheds.csv").open(encoding="utf-8", newline="") as handle:
        watersheds = list(csv.DictReader(handle))
    with (out_dir / "gauges.csv").open(encoding="utf-8", newline="") as handle:
        gauges = list(csv.DictReader(handle))
    shapes = json.loads((out_dir / "watersheds.geojson").read_text(encoding="utf-8"))
    with (COUNTY_RELEASE / "county_versions.csv").open(encoding="utf-8", newline="") as handle:
        county_fips = {row["fips"] for row in csv.DictReader(handle) if row["end_date"] == "2000-12-31"}

    hucs = [w["huc12"] for w in watersheds]
    if hucs != sorted(set(hucs)):
        problems.append("huc12 values repeat or are out of order")
    if len(hucs) != report["watersheds"]:
        problems.append(f"{len(hucs)} watersheds, report says {report['watersheds']}")
    known = set(hucs)
    for w in watersheds:
        if not re.fullmatch(r"1[01]\d{10}", w["huc12"]) or w["huc8"] != w["huc12"][:8] or w["huc10"] != w["huc12"][:10]:
            problems.append(f"{w['huc12']}: malformed HUC codes")
        if "KS" not in w["states"].split(","):
            problems.append(f"{w['huc12']}: not a Kansas watershed")
        if w["county_fips"] and w["county_fips"] not in county_fips:
            problems.append(f"{w['huc12']}: county {w['county_fips']!r} is not a current Kansas county")
        if float(w["area_sqkm"]) <= 0:
            problems.append(f"{w['huc12']}: area must be positive")
    counted = {}
    sites = [g["site_no"] for g in gauges]
    if sites != sorted(set(sites)):
        problems.append("site_no values repeat or are out of order")
    for g in gauges:
        if g["huc12"]:
            if g["huc12"] not in known:
                problems.append(f"{g['site_no']}: huc12 {g['huc12']} is not in watersheds.csv")
            counted[g["huc12"]] = counted.get(g["huc12"], 0) + 1
        if g["county_fips"] and g["county_fips"] not in county_fips:
            problems.append(f"{g['site_no']}: county {g['county_fips']!r} is not a current Kansas county")
        if not (36.99 <= float(g["latitude"]) <= 40.01 and -102.06 <= float(g["longitude"]) <= -94.58):
            problems.append(f"{g['site_no']}: point outside Kansas")
        if g["discharge_begin"] and g["discharge_end"] and g["discharge_begin"] > g["discharge_end"]:
            problems.append(f"{g['site_no']}: discharge record ends before it begins")
        if g["reporting"] not in {"yes", "no"}:
            problems.append(f"{g['site_no']}: reporting must be yes or no")
    if len(gauges) != report["gauges"] or sum(g["reporting"] == "yes" for g in gauges) != report["gauges_reporting"]:
        problems.append("gauge counts disagree with the validation report")
    for w in watersheds:
        if int(w["gauges"]) != counted.get(w["huc12"], 0):
            problems.append(f"{w['huc12']}: gauge count {w['gauges']} disagrees with gauges.csv")
    if [f["properties"]["huc12"] for f in shapes["features"]] != hucs:
        problems.append("watersheds.geojson features and watersheds.csv rows differ")
    for feature in shapes["features"]:
        parts = feature["geometry"]["coordinates"]
        if not parts or any(len(ring) < 4 or ring[0] != ring[-1] for part in parts for ring in part):
            problems.append(f"{feature['properties']['huc12']}: geometry has an empty or unclosed ring")
            break
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("capture").add_argument("raw_dir", type=Path)
    bld = sub.add_parser("build")
    bld.add_argument("raw_dir", type=Path)
    bld.add_argument("out_dir", type=Path)
    sub.add_parser("verify").add_argument("out_dir", type=Path, nargs="?", default=OUT_DIR)
    args = parser.parse_args(argv)
    if args.command == "capture":
        capture(args.raw_dir)
    elif args.command == "build":
        build(args.raw_dir, args.out_dir)
    else:
        problems = verify(args.out_dir)
        for problem in problems:
            print(problem, file=sys.stderr)
        if problems:
            return 1
        print(f"verified {args.out_dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
