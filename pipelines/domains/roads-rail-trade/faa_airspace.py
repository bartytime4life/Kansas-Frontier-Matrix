"""FAA NASR airspace + airport snapshot -> Kansas aviation context product.

Inputs are an operator-supplied, digest-pinned NASR-derived snapshot (one 28-day
cycle). Output is EXTERNAL_CONTEXT_ONLY display context for the Site map: it is
not a KFM-released record, not the held APT candidate lane in faa_airports.py,
and never navigation or flight-planning data. Vertical limits keep their source
reference (MSL/AGL/SFC); nothing here converts AGL to MSL.
"""
from datetime import date, timedelta
import gzip
import hashlib
import io
import json
import math
import re

import rfc8785

VERSION = "faa-airspace-v2"
PROFILE = "kfm.aviation-kansas-context/v2"
# Kansas plus a ~15 NM margin so neighbouring Class B/C/D and MOAs that reach
# into the state stay whole. Features are kept or dropped, never clipped.
REGION = (-102.3, 36.7, -94.3, 40.3)
VOLUME_TYPES = ("CLASS_B", "CLASS_C", "CLASS_D", "CLASS_E2", "CLASS_E3", "CLASS_E4", "CLASS_E5", "CLASS_E6",
                "CLASS_E7", "MOA", "RESTRICTED", "PROHIBITED", "WARNING", "ALERT", "NSA")
REFERENCES = {"MSL", "AGL", "SFC"}
MAX_VOLUMES = 2000
MAX_RING_POINTS = 20000
MAX_COMPRESSED_BYTES = 32 * 1024 * 1024
# Proposed offline qualification limits, not provider measurements.
MAX_EXPANDED_BYTES = 128 * 1024 * 1024
MAX_PUBLIC_BYTES = 2 * 1024 * 1024
MAX_TOPOLOGY_PAIRS = 5_000_000
# Identifiers on Class B/C/D/E2-E4 are FAA location IDs of the associated airport.
AIRPORT_KEYED = {"CLASS_B", "CLASS_C", "CLASS_D", "CLASS_E2", "CLASS_E3", "CLASS_E4"}
# Federal airways and RNAV routes are the fixed structure IFR traffic flows along.
AIRWAY_TYPES = ("VICTOR", "JET", "RNAV_T", "RNAV_Q")
WEATHER_STATION = re.compile(r"^([A-Z0-9]{3,4}) (ASOS|AWOS-[0-9A-Z]+|AWOS)$")


def canonical(value):
    return rfc8785.dumps(value)


def sha(value):
    return "sha256:" + hashlib.sha256(value).hexdigest()


def _finite(value, low, high):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) and low <= value <= high


def _bound(value):
    if not isinstance(value, dict) or value.get("reference") not in REFERENCES or not _finite(value.get("valueFt"), -2000, 100000):
        raise ValueError("VERTICAL_BOUND_INVALID")
    out = {"value_ft": int(round(value["valueFt"])), "reference": value["reference"]}
    if value["reference"] == "SFC" and out["value_ft"] != 0:
        raise ValueError("VERTICAL_BOUND_INVALID")
    if value.get("inclusive") is False:
        out["inclusive"] = False
    return out


def _rings(geometry):
    if not isinstance(geometry, dict) or geometry.get("type") != "Polygon" or not isinstance(geometry.get("coordinates"), list):
        raise ValueError("GEOMETRY_INVALID")
    rings, total = [], 0
    for ring in geometry["coordinates"]:
        if not isinstance(ring, list) or len(ring) < 4:
            raise ValueError("GEOMETRY_INVALID")
        points = []
        for point in ring:
            if not isinstance(point, list) or len(point) < 2 or not _finite(point[0], -180, 180) or not _finite(point[1], -90, 90):
                raise ValueError("GEOMETRY_INVALID")
            # Five decimals is ~1 m; finer digits are generator arc-tracing noise.
            rounded = [round(point[0], 5), round(point[1], 5)]
            if not points or points[-1] != rounded:
                points.append(rounded)
        if len(points) < 4 or points[0] != points[-1]:
            raise ValueError("GEOMETRY_INVALID")
        total += len(points)
        rings.append(points)
    if not rings or total > MAX_RING_POINTS:
        raise ValueError("GEOMETRY_INVALID")
    return rings


def _bbox(rings):
    xs = [p[0] for p in rings[0]]
    ys = [p[1] for p in rings[0]]
    return [min(xs), min(ys), max(xs), max(ys)]


def _intersects(box):
    return box[2] >= REGION[0] and box[0] <= REGION[2] and box[3] >= REGION[1] and box[1] <= REGION[3]


def _distance_km(lon1, lat1, lon2, lat2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 6371.0088 * 2 * math.asin(min(1, math.sqrt(a)))


def _airport(record):
    """Published NASR facility fields. Contacts, owner/manager names and remarks are never copied."""
    stations = sorted({m.group(2) for f in record.get("frequencies") or [] if isinstance(f, dict)
                       for m in [WEATHER_STATION.match(str(f.get("use") or ""))] if m})
    ctaf = sorted({f["frequencyMhz"] for f in record.get("frequencies") or []
                   if isinstance(f, dict) and f.get("use") == "CTAF" and _finite(f.get("frequencyMhz"), 100, 400)})
    runways = []
    for runway in record.get("runways") or []:
        ends = [{"id": str(e["id"]), "lon": round(e["lon"], 6), "lat": round(e["lat"], 6),
                 "elevation_ft": e.get("elevationFt") if _finite(e.get("elevationFt"), -1500, 15000) else None}
                for e in runway.get("ends") or [] if _finite(e.get("lon"), -180, 180) and _finite(e.get("lat"), -90, 90)]
        if len(ends) != 2 or not _finite(runway.get("lengthFt"), 1, 30000):
            continue
        runways.append({"id": str(runway["id"]), "length_ft": int(runway["lengthFt"]),
                        "width_ft": int(runway["widthFt"]) if _finite(runway.get("widthFt"), 1, 1000) else None,
                        "surface": runway.get("surfaceType"), "lighting": runway.get("lighting"), "ends": ends})
    icao = record.get("icao")
    return {"faa_id": record["faaId"], "icao_id": icao if isinstance(icao, str) and re.fullmatch(r"[A-Z]{4}", icao) else None,
            "name": record["name"], "city": record.get("city"), "county": record.get("county"), "state": record.get("state"),
            "lon": round(record["lon"], 6), "lat": round(record["lat"], 6),
            "elevation_ft": round(record["elevationFt"], 1), "facility_type": record["facilityType"],
            "use": "PUBLIC" if record.get("useType") == "PUBLIC" else "PRIVATE",
            "ownership": record.get("ownershipType"), "tower": record.get("towerType"),
            "weather_station": stations[0] if stations else None, "ctaf_mhz": ctaf[0] if ctaf else None,
            "traffic_pattern_ft_agl": record.get("trafficPatternAltitudeFtAgl") if _finite(record.get("trafficPatternAltitudeFtAgl"), 100, 5000) else None,
            "runways": sorted(runways, key=lambda r: r["id"])}


def _airway_segments(record):
    """Consecutive-waypoint segments touching the region; MEA/MAA belong to the leg's first point."""
    points = [w for w in record.get("waypoints") or [] if isinstance(w, dict)]
    segments = []
    for start, end in zip(points, points[1:]):
        if not all(_finite(w.get("lon"), -180, 180) and _finite(w.get("lat"), -90, 90) for w in (start, end)):
            continue
        box = [min(start["lon"], end["lon"]), min(start["lat"], end["lat"]), max(start["lon"], end["lon"]), max(start["lat"], end["lat"])]
        if not _intersects(box):
            continue
        segments.append({"designation": record["designation"], "type": record["type"],
                         "from": start.get("identifier") or start.get("name"), "to": end.get("identifier") or end.get("name"),
                         "coords": [[round(start["lon"], 5), round(start["lat"], 5)], [round(end["lon"], 5), round(end["lat"], 5)]],
                         "mea_ft": start.get("minimumEnrouteAltitudeFt") if _finite(start.get("minimumEnrouteAltitudeFt"), 0, 60000) else None,
                         "maa_ft": start.get("maximumAuthorizedAltitudeFt") if _finite(start.get("maximumAuthorizedAltitudeFt"), 0, 99999) else None})
    return segments


def _bounded_input(blob):
    if len(blob) > MAX_COMPRESSED_BYTES:
        raise ValueError("INPUT_TOO_LARGE")
    try:
        with gzip.GzipFile(fileobj=io.BytesIO(blob), mode="rb") as handle:
            raw = handle.read(MAX_EXPANDED_BYTES + 1)
    except (OSError, EOFError) as error:
        raise ValueError("INPUT_GZIP_INVALID") from error
    if len(raw) > MAX_EXPANDED_BYTES:
        raise ValueError("INPUT_EXPANDED_TOO_LARGE")
    return json.loads(raw)


def prepare(airspace_gz, airports_gz, airways_gz, source):
    """Deterministic product from one NASR cycle. Any shape drift fails the whole run.

    `source` binds the exact upstream package identity and integrity strings the
    operator verified; the data-file digests are recomputed here.
    """
    airspace, airports, airways = (_bounded_input(blob) for blob in (airspace_gz, airports_gz, airways_gz))
    cycle = airspace.get("properties", {}).get("nasrCycleDate")
    if airspace.get("type") != "FeatureCollection" or not isinstance(airspace.get("features"), list) or not cycle:
        raise ValueError("AIRSPACE_SHAPE_INVALID")
    if any(other.get("meta", {}).get("nasrCycleDate") != cycle or not isinstance(other.get("records"), list) for other in (airports, airways)):
        raise ValueError("CYCLE_MISMATCH")
    effective = date.fromisoformat(cycle)
    if set(source) != {"airspace", "airports", "airways"} or any(not isinstance(source[k], dict) or set(source[k]) != {"package", "version", "integrity"}
                                                         or not all(isinstance(v, str) and v for v in source[k].values()) for k in source):
        raise ValueError("SOURCE_BINDING_INVALID")

    elevations, facilities, by_id = [], [], {}
    for record in airports["records"]:
        if not isinstance(record, dict) or not _finite(record.get("lon"), -180, 180) or not _finite(record.get("lat"), -90, 90):
            continue
        if not (REGION[0] <= record["lon"] <= REGION[2] and REGION[1] <= record["lat"] <= REGION[3]):
            continue
        if record.get("status") != "OPEN" or not _finite(record.get("elevationFt"), -1500, 15000) or not record.get("faaId"):
            continue
        # Every open facility, public or private use, is projected and may anchor
        # its own airspace. Nearest-ground anchors skip heliports, whose
        # published elevation can be a rooftop rather than the ground.
        by_id[record["faaId"]] = (record["lon"], record["lat"], record["elevationFt"])
        facilities.append(_airport(record))
        if record.get("facilityType") != "HELIPORT":
            elevations.append((record["faaId"], record["lon"], record["lat"], record["elevationFt"]))

    volumes, rejects, class_a = [], [], None
    for index, feature in enumerate(airspace["features"]):
        props = feature.get("properties") if isinstance(feature, dict) else None
        if not isinstance(props, dict):
            raise ValueError("AIRSPACE_SHAPE_INVALID")
        kind = props.get("type")
        try:
            rings = _rings(feature.get("geometry"))
        except ValueError as error:
            rejects.append({"index": index, "type": kind, "reason": str(error)})
            continue
        if not _intersects(_bbox(rings)):
            continue
        if kind == "CLASS_A":
            class_a = {"floor": _bound(props["floor"]), "ceiling": _bound(props["ceiling"])}
            continue
        if kind not in VOLUME_TYPES:
            continue
        try:
            floor, ceiling = _bound(props.get("floor")), _bound(props.get("ceiling"))
        except ValueError as error:
            rejects.append({"index": index, "type": kind, "reason": str(error)})
            continue
        identifier = props.get("identifier") or ""
        xs, ys = [p[0] for p in rings[0][:-1]], [p[1] for p in rings[0][:-1]]
        cx, cy = sum(xs) / len(xs), sum(ys) / len(ys)
        if kind in AIRPORT_KEYED and identifier in by_id:
            ground = {"ft": round(by_id[identifier][2]), "method": "ASSOCIATED_AIRPORT", "airport": identifier, "distance_km": 0}
        elif elevations:
            near = min(elevations, key=lambda e: _distance_km(cx, cy, e[1], e[2]))
            ground = {"ft": round(near[3]), "method": "NEAREST_AIRPORT", "airport": near[0],
                      "distance_km": round(_distance_km(cx, cy, near[1], near[2]), 1)}
        else:
            ground = None
        volumes.append({"type": kind, "identifier": identifier, "name": props.get("name") or "",
                        "state": props.get("state"), "floor": floor, "ceiling": ceiling,
                        "schedule": props.get("scheduleDescription"), "controlling_facility": props.get("controllingFacility"),
                        "ground_reference": ground, "bbox": _bbox(rings), "rings": rings})
    if len(volumes) > MAX_VOLUMES:
        raise ValueError("VOLUME_BUDGET_EXCEEDED")
    order = {kind: n for n, kind in enumerate(VOLUME_TYPES)}
    volumes.sort(key=lambda v: (order[v["type"]], v["identifier"], v["name"], v["floor"]["value_ft"], canonical(v["rings"])))
    for volume in volumes:
        # Identity is the content: a boundary or limit change yields a new ID.
        volume["id"] = "faa-airspace:" + hashlib.sha256(canonical({k: volume[k] for k in ("type", "identifier", "name", "floor", "ceiling", "rings")})).hexdigest()[:16]
    facilities.sort(key=lambda a: a["faa_id"])
    routes = sorted((segment for record in airways["records"] if isinstance(record, dict) and record.get("type") in AIRWAY_TYPES
                     and isinstance(record.get("designation"), str) for segment in _airway_segments(record)),
                    key=lambda r: (r["type"], r["designation"], r["coords"]))
    payload = {"profile": PROFILE, "generator": VERSION, "nasr_cycle": cycle,
               "valid_from": effective.isoformat(), "valid_to_exclusive": (effective + timedelta(days=28)).isoformat(),
               "evidence_role": "EXTERNAL_CONTEXT_ONLY", "region_bbox": list(REGION),
               "source": {"authority": "FAA NASR 28-day subscription (14 CFR Part 71/73 airspace; APT airports)",
                          "nasr_url": "https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/",
                          "airspace": {**source["airspace"], "sha256": sha(airspace_gz)},
                          "airports": {**source["airports"], "sha256": sha(airports_gz)},
                          "airways": {**source["airways"], "sha256": sha(airways_gz)}},
               "limitations": ["Not for navigation, flight planning or UAS authorization. Check current FAA charts, NOTAMs, TFRs and B4UFLY/LAANC.",
                               "Temporary flight restrictions, NOTAM activations and UAS Facility Map grid ceilings are not included.",
                               "Private-use facilities need the owner's permission to land; listing one is not an invitation to use it.",
                               "Display heights above ground use an associated or nearest airport elevation; source limits keep their MSL/AGL/SFC reference.",
                               "Horizontal coordinates are NASR NAD83 values used as WGS84 for display (sub-metre difference in Kansas)."],
               "class_a": class_a, "volumes": volumes, "airports": facilities, "airways": routes,
               "airport_counts": {"public_use": sum(a["use"] == "PUBLIC" for a in facilities),
                                  "private_use": sum(a["use"] == "PRIVATE" for a in facilities)},
               "rejects": rejects}
    payload["product_id"] = sha(canonical(payload))
    return payload


def verify(product):
    """Integrity seal check for a committed product; not authentication of the FAA source."""
    subject = {k: v for k, v in product.items() if k != "product_id"}
    if product.get("profile") != PROFILE or product.get("evidence_role") != "EXTERNAL_CONTEXT_ONLY" or product.get("product_id") != sha(canonical(subject)):
        raise ValueError("PRODUCT_DIGEST_MISMATCH")
    return product


def _public_bytes(product):
    """Exact on-disk encoding used by the existing generator CLI."""
    return (json.dumps(product, separators=(",", ":"), sort_keys=True) + "\n").encode("utf-8")


def _require_same_cycle(product, expected_cycle):
    effective = date.fromisoformat(expected_cycle)
    if (expected_cycle != effective.isoformat()
            or product["nasr_cycle"] != expected_cycle
            or product["valid_from"] != expected_cycle
            or product["valid_to_exclusive"] != (effective + timedelta(days=28)).isoformat()):
        raise ValueError("CANDIDATE_EDITION_MISMATCH")


def _airway_label_valid(value):
    """Do not qualify labels that the pinned Site consumer cannot retain."""
    if not isinstance(value, str) or not value.strip():
        return False
    # TypeScript's text(..., 16) counts UTF-16 code units. No normalization
    # or truncation is permitted in a source qualification check.
    try:
        return len(value.encode("utf-16-le")) <= 32
    except UnicodeEncodeError:
        return False


def _strict_source_coverage(airspace, airports, airways):
    """Refuse lossy source structures until their meaning can be represented.

    The legacy generator stays available for exact historical replay. This
    qualification seam never guesses how altitude exclusions, holes or
    multipart boundaries should be flattened.
    """
    from tools.validators.validate_spatial_geometry import validate_candidate

    pairs = 0
    for feature in airspace["features"]:
        props = feature["properties"]
        rings = _rings(feature["geometry"])
        if not _intersects(_bbox(rings)):
            continue
        if props.get("type") not in (*VOLUME_TYPES, "CLASS_A", "ARTCC"):
            raise ValueError("CANDIDATE_AIRSPACE_TYPE_UNREVIEWED")
        if props.get("type") == "ARTCC":
            continue
        if props.get("exclusions") or feature.get("exclusions"):
            raise ValueError("CANDIDATE_VERTICAL_EXCLUSION_UNSUPPORTED")
        if len(rings) != 1:
            raise ValueError("CANDIDATE_HOLE_TOPOLOGY_UNVERIFIED")
        points = len(rings[0])
        pairs += points * (points - 1) // 2
        if pairs > MAX_TOPOLOGY_PAIRS:
            raise ValueError("CANDIDATE_TOPOLOGY_BUDGET_EXCEEDED")
        # Reuse the existing exact ring validator, including its position cap.
        result = validate_candidate({
            "geometry": {"type": "Polygon", "coordinates": rings},
            "crs": "EPSG:4326", "precision_bucket": "region",
        })
        if not result.ok:
            raise ValueError("CANDIDATE_TOPOLOGY_INVALID")
        floor, ceiling = _bound(props.get("floor")), _bound(props.get("ceiling"))
        if floor["reference"] == ceiling["reference"] and floor["value_ft"] >= ceiling["value_ft"]:
            raise ValueError("CANDIDATE_VERTICAL_ORDER_INVALID")
    ids = set()
    for record in airports["records"]:
        if not isinstance(record, dict) or not _finite(record.get("lon"), -180, 180) or not _finite(record.get("lat"), -90, 90):
            raise ValueError("CANDIDATE_AIRPORT_POSITION_UNVERIFIED")
        if not (REGION[0] <= record["lon"] <= REGION[2] and REGION[1] <= record["lat"] <= REGION[3]):
            continue
        if record.get("status") == "CLOSED":
            continue
        if (record.get("status") != "OPEN" or record.get("useType") not in ("PUBLIC", "PRIVATE")
                or not _finite(record.get("elevationFt"), -1500, 15000)
                or not isinstance(record.get("faaId"), str) or not record["faaId"]):
            raise ValueError("CANDIDATE_AIRPORT_UNREVIEWED")
        if record["faaId"] in ids:
            raise ValueError("CANDIDATE_AIRPORT_ID_DUPLICATE")
        ids.add(record["faaId"])
        runways = record.get("runways") or []
        if len(_airport(record)["runways"]) != len(runways):
            raise ValueError("CANDIDATE_RUNWAY_OMISSION")
        runway_ids = set()
        for runway in runways:
            if runway["id"] in runway_ids or len({end["id"] for end in runway["ends"]}) != 2:
                raise ValueError("CANDIDATE_RUNWAY_ID_DUPLICATE")
            runway_ids.add(runway["id"])
    for record in airways["records"]:
        if not isinstance(record, dict):
            raise ValueError("CANDIDATE_AIRWAY_UNREVIEWED")
        if record.get("type") not in AIRWAY_TYPES:
            continue
        points = record.get("waypoints")
        if not isinstance(points, list) or len(points) < 2 or not _airway_label_valid(record.get("designation")):
            raise ValueError("CANDIDATE_AIRWAY_UNREVIEWED")
        for point in points:
            if (not isinstance(point, dict) or not _finite(point.get("lon"), -180, 180)
                    or not _finite(point.get("lat"), -90, 90)
                    or not _airway_label_valid(point.get("identifier") or point.get("name"))):
                raise ValueError("CANDIDATE_AIRWAY_OMISSION")


def prepare_refresh_candidate(airspace_gz, airports_gz, airways_gz, source, *,
                              expected_cycle, sql_cohort, apt_rows, runway_rows, end_rows):
    """Offline qualification of legacy-format input bytes against a SQL cohort.

    Returns a held receipt and an in-memory display-context candidate. No
    official-source authentication, direct FAA conversion, source admission,
    pin replacement, signing or publication authority is provided.
    """
    product = verify(prepare(airspace_gz, airports_gz, airways_gz, source))
    _require_same_cycle(product, expected_cycle)
    if product["rejects"]:
        raise ValueError("CANDIDATE_GEOMETRY_REJECTS")
    _strict_source_coverage(*(_bounded_input(blob) for blob in (airspace_gz, airports_gz, airways_gz)))
    if len({volume["id"] for volume in product["volumes"]}) != len(product["volumes"]):
        raise ValueError("CANDIDATE_VOLUME_ID_DUPLICATE")
    public_bytes = _public_bytes(product)
    if len(public_bytes) > MAX_PUBLIC_BYTES:
        raise ValueError("CANDIDATE_PUBLIC_BUDGET_EXCEEDED")
    reconciliation = reconcile_kansas_airports(product, sql_cohort, apt_rows, runway_rows, end_rows)
    receipt = {
        "profile": "kfm.faa-refresh-qualification-draft/v1",
        "edition": expected_cycle,
        "product_id": product["product_id"],
        "asset_sha256": sha(public_bytes),
        "asset_bytes": len(public_bytes),
        "max_bytes": MAX_PUBLIC_BYTES,
        "source_input_sha256": {k: product["source"][k]["sha256"] for k in ("airspace", "airports", "airways")},
        "reconciliation": reconciliation,
        "official_source_authentication": "NOT_VERIFIED",
        "direct_faa_conversion": "NOT_VERIFIED",
        "independent_review": "PENDING",
        "release_state": "HOLD",
        "publication_authorized": False,
    }
    receipt["receipt_id"] = sha(canonical(receipt))
    return product, receipt


def reconcile_kansas_airports(product, cohort, apt_rows, runway_rows, end_rows):
    """Compare the common Kansas cohort, not the broader display envelope.

    Input rows are caller-supplied, contact-free projections of APT_BASE,
    APT_RWY and APT_RWY_END. The caller must independently verify that these
    rows came from the exact captured SQL cohort; this function does not
    access a database or authenticate the provider archive. Only counts,
    digests and a held status leave this function.
    """
    expected = product["nasr_cycle"]
    if cohort.get("edition") != expected:
        raise ValueError("RECONCILIATION_CYCLE_MISMATCH")
    members = cohort.get("members")
    required = {"APT_BASE", "APT_RWY", "APT_RWY_END", "APT_ATT", "APT_RMK", "APT_CON", "APT_ARS"}
    if (not isinstance(members, dict) or set(members) != required
            or any(not isinstance(v, str) or not re.fullmatch(r"[0-9a-f]{64}", v) for v in members.values())
            or not isinstance(cohort.get("archive"), dict)
            or not re.fullmatch(r"[0-9a-f]{64}", str(cohort["archive"].get("sha256", "")))):
        raise ValueError("RECONCILIATION_COHORT_UNBOUND")
    row_date = date.fromisoformat(expected).strftime("%Y/%m/%d")
    def identity(row):
        if row.get("eff_date") != row_date or row.get("state_code") != "KS":
            raise ValueError("RECONCILIATION_ROW_SCOPE_MISMATCH")
        if not row.get("site_no") or not row.get("site_type_code"):
            raise ValueError("RECONCILIATION_IDENTITY_MISSING")
        return row["site_no"], row["site_type_code"]

    def num(value):
        try:
            result = float(value)
        except (ValueError, TypeError, OverflowError):
            raise ValueError("RECONCILIATION_NUMBER_INVALID") from None
        if not math.isfinite(result):
            raise ValueError("RECONCILIATION_NUMBER_INVALID")
        return result

    def same(value, other, tolerance):
        return abs(num(value) - num(other)) <= tolerance

    facilities, eligible = {}, {}
    for row in apt_rows:
        key = identity(row)
        if key in facilities:
            raise ValueError("RECONCILIATION_SITE_DUPLICATE")
        facilities[key] = row
        if row.get("arpt_status") != "O":
            continue
        lon, lat = num(row.get("long_decimal")), num(row.get("lat_decimal"))
        if not (REGION[0] <= lon <= REGION[2] and REGION[1] <= lat <= REGION[3]):
            continue
        if row.get("facility_use_code") not in ("PU", "PR"):
            raise ValueError("RECONCILIATION_USE_UNKNOWN")
        airport_id = row.get("arpt_id")
        if not airport_id or airport_id in eligible:
            raise ValueError("RECONCILIATION_FAA_ID_DUPLICATE")
        eligible[airport_id] = key
    projected = {}
    for airport in product["airports"]:
        if airport.get("state") != "KS":
            continue
        if airport["faa_id"] in projected:
            raise ValueError("RECONCILIATION_FAA_ID_DUPLICATE")
        projected[airport["faa_id"]] = airport
    if not eligible or set(eligible) != set(projected):
        raise ValueError("RECONCILIATION_AIRPORT_COVERAGE_MISMATCH")
    for airport_id, key in eligible.items():
        row, airport = facilities[key], projected[airport_id]
        # Half-unit rounding plus a tiny floating-point guard; this is not
        # independent datum verification. Datum review remains mandatory.
        if (not same(row["long_decimal"], airport["lon"], 0.00000051)
                or not same(row["lat_decimal"], airport["lat"], 0.00000051)
                or not same(row["elev"], airport["elevation_ft"], 0.05000001)
                or airport["use"] != {"PU": "PUBLIC", "PR": "PRIVATE"}[row["facility_use_code"]]):
            raise ValueError("RECONCILIATION_AIRPORT_ATTRIBUTES_MISMATCH")
    runway_index, endpoint_index = {}, {}
    for row in runway_rows:
        site = identity(row)
        if site not in facilities:
            raise ValueError("RECONCILIATION_ORPHAN_RUNWAY")
        key = (*site, row["rwy_id"])
        if key in runway_index:
            raise ValueError("RECONCILIATION_RUNWAY_DUPLICATE")
        runway_index[key] = row
    for row in end_rows:
        site = identity(row)
        parent = (*site, row["rwy_id"])
        if parent not in runway_index:
            raise ValueError("RECONCILIATION_ORPHAN_ENDPOINT")
        key = (*parent, row["rwy_end_id"])
        if key in endpoint_index:
            raise ValueError("RECONCILIATION_ENDPOINT_DUPLICATE")
        endpoint_index[key] = row
    matched_runways, matched_ends = set(), set()
    eligible_sites = set(eligible.values())
    for airport_id, site in eligible.items():
        for runway in projected[airport_id]["runways"]:
            key = (*site, runway["id"])
            row = runway_index.get(key)
            if row is None or key in matched_runways or not same(row["rwy_len"], runway["length_ft"], 0):
                raise ValueError("RECONCILIATION_RUNWAY_MISMATCH")
            matched_runways.add(key)
            for end in runway["ends"]:
                end_key = (*key, end["id"])
                source = endpoint_index.get(end_key)
                if (source is None or end_key in matched_ends
                        or not same(source["long_decimal"], end["lon"], 0.00000051)
                        or not same(source["lat_decimal"], end["lat"], 0.00000051)):
                    raise ValueError("RECONCILIATION_ENDPOINT_MISMATCH")
                matched_ends.add(end_key)
    # Do not silently discard incomplete runway geometry, even when the old
    # renderer would. A later reviewed policy can enumerate explicit exclusions.
    if (matched_runways != {k for k in runway_index if k[:2] in eligible_sites}
            or matched_ends != {k for k in endpoint_index if k[:2] in eligible_sites}):
        raise ValueError("RECONCILIATION_RUNWAY_COVERAGE_MISMATCH")
    return {
        "state": "SYNTHETIC_OR_OPERATOR_INPUT_MATCH",
        "sql_cohort_sha256": sha(canonical(cohort)),
        "sql_rows_sha256": sha(canonical([apt_rows, runway_rows, end_rows])),
        "matched_kansas_airports": len(projected),
        "matched_kansas_runways": len(matched_runways),
        "matched_kansas_endpoints": len(matched_ends),
        "excluded_sql_facilities": len(facilities) - len(eligible),
        "other_state_display_airports": len(product["airports"]) - len(projected),
        "datum_and_source_provenance": "REVIEW_REQUIRED",
    }


if __name__ == "__main__":
    import argparse
    from pathlib import Path
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("airspace_gz")
    parser.add_argument("airports_gz")
    parser.add_argument("airways_gz")
    parser.add_argument("output")
    parser.add_argument("--source", required=True, help="JSON {airspace|airports|airways: {package, version, integrity}}")
    args = parser.parse_args()
    out = Path(args.output)
    if out.exists():
        raise SystemExit("OUTPUT_EXISTS")
    result = prepare(Path(args.airspace_gz).read_bytes(), Path(args.airports_gz).read_bytes(), Path(args.airways_gz).read_bytes(),
                     json.loads(args.source))
    # Keep historical CLI encoding while refusing overwrite races.
    with out.open("xb") as handle:
        handle.write(_public_bytes(result))
    print(json.dumps({"product_id": result["product_id"], "volumes": len(result["volumes"]),
                      "airports": len(result["airports"]), "airway_segments": len(result["airways"]), "rejects": len(result["rejects"]), "bytes": out.stat().st_size}))
