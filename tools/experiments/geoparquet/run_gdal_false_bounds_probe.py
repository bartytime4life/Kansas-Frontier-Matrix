#!/usr/bin/env python3
"""Observe false bounds and full-read rebuilds of three fixed four-row fixtures."""
from __future__ import annotations

import argparse
import io
import json
import math
from pathlib import Path
import struct
from typing import Any

import pyarrow as pa
import pyarrow.parquet as pq

from tools.experiments.geoparquet import run_gdal_pruning_probe as pruning

common = pruning.common
generator = pruning.generator
PROFILE = "kfm.geoparquet-gdal-false-bounds-observation.v4"
REBUILT = "rebuilt-bounds"
CARRIERS = ("correct-bounds", "no-statistics", "false-bounds", REBUILT)
DONOR = "translated-donor"
DONOR_POINTS = [[20.0, 20.0], [21.0, 21.0], None, [-1.0, 2.0]]
NULL_FIRST_POINTS = [None, None, [0.0, 0.0], [1.0, 1.0]]
NULL_FIRST_DONOR_POINTS = [None, None, [20.0, 20.0], [21.0, 21.0]]
NULL_LAST_POINTS = [[0.0, 0.0], [1.0, 1.0], None, None]
NULL_LAST_DONOR_POINTS = [[20.0, 20.0], [21.0, 21.0], None, None]
QUERIES = {
    "full-read": None,
    "original-group": [-0.25, -0.25, 1.25, 1.25],
    "unchanged-group": [-1.25, 1.75, -0.75, 2.25],
    "all-features": [-2.0, -1.0, 2.0, 3.0],
    "donor-window": [19.75, 19.75, 21.25, 21.25],
}
NULL_FIRST_QUERIES = {
    "full-read": None,
    "point-group": [-0.25, -0.25, 1.25, 1.25],
    "first-point": [-0.25, -0.25, 0.25, 0.25],
    "all-features": [-2.0, -1.0, 2.0, 3.0],
    "donor-window": [19.75, 19.75, 21.25, 21.25],
}
EXTRA_INPUTS = (
    "tools/experiments/geoparquet/run_gdal_false_bounds_probe.py",
    "tools/validators/release/validate_geoparquet_gdal_false_bounds_observation.py",
    "schemas/contracts/v1/release/geoparquet_gdal_false_bounds_observation.schema.json",
    "contracts/release/geoparquet_gdal_false_bounds_observation.md",
    "tests/release/test_geoparquet_gdal_false_bounds_observation.py",
)
SOURCE_PATHS = (*pruning.SOURCE_PATHS, *EXTRA_INPUTS)
REMAINING = (
    "OTHER_STATISTICS_CORRUPTION_NOT_RUN", "PROJECTED_AND_GEOGRAPHY_FALSE_BOUNDS_NOT_RUN",
    "WIDER_EMPTY_GEOMETRIES_AND_OTHER_NULL_LAYOUTS_NOT_RUN", "OTHER_ENGINES_NOT_RUN",
    "PHYSICAL_SCAN_COUNTS_AND_SELECTED_GROUP_IDS_NOT_EXPOSED",
    "PRODUCER_AND_CRS_CONFLICT_GAPS_REMAIN",
)


def _null_layout(*, null_first: bool, null_last: bool) -> str | None:
    if null_first and null_last:
        raise ValueError("select only one null-group layout")
    return "null-first" if null_first else "null-last" if null_last else None


def _coordinates(*, donor: bool, null_first: bool, null_last: bool) -> list:
    layout = _null_layout(null_first=null_first, null_last=null_last)
    if layout == "null-first":
        return NULL_FIRST_DONOR_POINTS if donor else NULL_FIRST_POINTS
    if layout == "null-last":
        return NULL_LAST_DONOR_POINTS if donor else NULL_LAST_POINTS
    return DONOR_POINTS if donor else common.consumer.COORDINATES


def _query_windows(*, null_first: bool, null_last: bool) -> dict:
    # Both null layouts query the same Point windows; their expected IDs differ.
    return NULL_FIRST_QUERIES if _null_layout(null_first=null_first, null_last=null_last) else QUERIES


def metadata(*, null_first: bool = False, null_last: bool = False) -> dict[bytes, bytes]:
    layout = _null_layout(null_first=null_first, null_last=null_last)
    suffix = b":" + layout.encode() if layout else b""
    correction = b"-" + layout.encode() if layout else b""
    return {b"geo": generator._geo_metadata("2.0.0-rc.1", generator.LEGACY_PROJJSON),
            b"kfm.synthetic": b"true", b"kfm.source": b"fixture-only:false-bounds" + suffix,
            b"kfm.correction_identity": b"gdal-false-bounds" + correction + b"-v1"}


def write_carrier(path: Path, points: list, statistics: bool, *, null_first: bool = False, null_last: bool = False) -> None:
    geometry = pa.ExtensionArray.from_storage(
        generator.GeoArrowWkbType({"crs": "OGC:CRS84", "edges": "planar"}),
        pa.array([None if p is None else struct.pack("<BIdd", 1, 1, *p) for p in points], type=pa.binary()))
    table = pa.Table.from_arrays([pa.array(generator.IDS), pa.array(generator.LABELS), geometry],
                                names=["feature_id", "label", "geometry"]).replace_schema_metadata(metadata(null_first=null_first, null_last=null_last))
    pq.write_table(table, path, version="2.6", compression="NONE", use_dictionary=False,
                   write_statistics=statistics, row_group_size=2, store_schema=True, write_page_checksum=True)


def file_parts(path: Path) -> tuple[bytes, bytes]:
    """Bounded unencrypted PAR1 fixture only; the suffix includes length/magic."""
    common.regular(path)
    raw = path.read_bytes()
    if len(raw) < 12 or raw[:4] != b"PAR1" or raw[-4:] != b"PAR1":
        raise ValueError("invalid PAR1 fixture framing")
    length = struct.unpack("<I", raw[-8:-4])[0]
    start = len(raw) - 8 - length
    if length == 0 or start < 4:
        raise ValueError("invalid fixture footer length")
    return raw[:start], raw[start:]


def generate_cases(source: Path, *, null_first: bool = False, null_last: bool = False) -> None:
    if pa.__version__ != "25.0.0":
        raise ValueError("exact PyArrow 25.0.0 required")
    generator._register_geoarrow_type()
    points = _coordinates(donor=False, null_first=null_first, null_last=null_last)
    donor_points = _coordinates(donor=True, null_first=null_first, null_last=null_last)
    write_carrier(source / "correct-bounds.parquet", points, True, null_first=null_first, null_last=null_last)
    write_carrier(source / "no-statistics.parquet", points, False, null_first=null_first, null_last=null_last)
    write_carrier(source / f"{DONOR}.parquet", donor_points, True, null_first=null_first, null_last=null_last)
    data, footer = file_parts(source / "correct-bounds.parquet")
    donor_data, donor_footer = file_parts(source / f"{DONOR}.parquet")
    if len(data) != len(donor_data) or len(footer) != len(donor_footer):
        raise ValueError("donor layout differs; no footer substitution is allowed")
    (source / "false-bounds.parquet").write_bytes(data + donor_footer)
    rebuild_fixture(source, null_first=null_first, null_last=null_last)


def _full_scan_rewrite(raw: bytes) -> bytes:
    """Recompute statistics from all fixed-fixture rows, never a spatial filter."""
    if pa.__version__ != "25.0.0":
        raise ValueError("exact PyArrow 25.0.0 required")
    # A fresh interpreter otherwise reads plain binary and drops native Geometry on write.
    generator._register_geoarrow_type()
    file = pq.ParquetFile(pa.BufferReader(raw), arrow_extensions_enabled=False,
                          page_checksum_verification=True)
    if (file.metadata.num_rows != 4 or file.metadata.num_row_groups != 2
            or file.schema.names != ["feature_id", "label", "geometry"]):
        raise ValueError("rebuild is limited to the fixed four-record fixture")
    table = file.read()
    output = io.BytesIO()
    pq.write_table(table, output, version="2.6", compression="NONE", use_dictionary=False,
                   write_statistics=True, row_group_size=2, store_schema=True, write_page_checksum=True)
    return output.getvalue()


def rebuild_fixture(source: Path, *, null_first: bool = False, null_last: bool = False) -> None:
    """Create a separate repair candidate for this known synthetic fixture only."""
    inspect_carrier(source, "false-bounds", null_first=null_first, null_last=null_last)
    path = source / "false-bounds.parquet"
    original = path.read_bytes()
    rebuilt = _full_scan_rewrite(original)
    # Exclusive creation also refuses symlinks and any existing result.
    with (source / f"{REBUILT}.parquet").open("xb") as output:
        output.write(rebuilt)
    if path.read_bytes() != original:
        raise ValueError("original false-bounds fixture changed during rebuild")


def inspect_carrier(source: Path, name: str, *, null_first: bool = False, null_last: bool = False) -> dict[str, Any]:
    path = source / f"{name}.parquet"
    data, footer = file_parts(path)
    file = pq.ParquetFile(path, arrow_extensions_enabled=False, page_checksum_verification=True)
    if (file.metadata.num_rows != 4 or file.metadata.num_row_groups != 2
            or file.schema.names != ["feature_id", "label", "geometry"]):
        raise ValueError("carrier exceeds the fixed four-record layout")
    table = file.read()
    points = [common._point(v) for v in common._storage(table)]
    expected = _coordinates(donor=name == DONOR, null_first=null_first, null_last=null_last)
    if (points != expected or table.column("feature_id").to_pylist() != list(generator.IDS)
            or table.column("label").to_pylist() != list(generator.LABELS)):
        raise ValueError("decoded fixture identity or coordinates changed")
    column = file.schema.column(2)
    logical = json.loads(column.logical_type.to_json())
    if (column.physical_type != "BYTE_ARRAY" or logical.get("Type") != "Geometry"
            or logical.get("crs", "OGC:CRS84") != "OGC:CRS84"):
        raise ValueError("native Geometry or CRS changed")
    actual_metadata = file.metadata.metadata or {}
    expected_metadata = metadata(null_first=null_first, null_last=null_last)
    if (set(actual_metadata) != {*expected_metadata, b"ARROW:schema"}
            or any(actual_metadata.get(k) != v for k, v in expected_metadata.items())):
        raise ValueError("inline metadata or provenance changed")
    groups = []
    statistics = name != "no-statistics"
    for i in range(2):
        group = file.metadata.row_group(i)
        chunk = group.column(2)
        if group.num_rows != 2 or chunk.is_geo_stats_set is not statistics or chunk.is_stats_set:
            raise ValueError("statistics presence or row-group layout changed")
        nonnull = [p for p in points[i * 2:i * 2 + 2] if p is not None]
        actual = [min(p[0] for p in nonnull), min(p[1] for p in nonnull),
                  max(p[0] for p in nonnull), max(p[1] for p in nonnull)] if nonnull else None
        bounds = None
        if statistics:
            geo = chunk.geo_statistics
            bounds = [geo.xmin, geo.ymin, geo.xmax, geo.ymax]
            affected = 1 if null_first else 0
            expected_bounds = ([20.0, 20.0, 21.0, 21.0] if i == affected and name in (DONOR, "false-bounds")
                               else actual if nonnull else [None, None, None, None])
            if (bounds != expected_bounds or geo.geospatial_types != ([1] if nonnull else None)
                    or any(getattr(geo, k) is not None for k in ("zmin", "zmax", "mmin", "mmax"))):
                raise ValueError("fixture geospatial statistics changed")
        covers = actual is None or bounds is None or (bounds[0] <= actual[0] and bounds[1] <= actual[1]
                                    and bounds[2] >= actual[2] and bounds[3] >= actual[3])
        groups.append({"row_group": i, "rows": 2, "declared_bounds": bounds, "decoded_bounds": actual,
                       "bounds_cover_decoded_points": covers, "decoded_null_count": 2 - len(nonnull)})
    return {"path": path.name, "sha256": common.digest(path), "size_bytes": path.stat().st_size,
            "data_region_bytes": len(data), "data_region_sha256": common.consumer._sha256_bytes(data),
            "footer_sha256": common.consumer._sha256_bytes(footer), "logical_type": logical,
            "has_statistics": statistics, "coordinates": points, "groups": groups,
            "bounds_preflight": "ACCEPT" if all(g["bounds_cover_decoded_points"] for g in groups) else "REJECT"}


def inspect_sources(source: Path, *, null_first: bool = False, null_last: bool = False) -> tuple[dict, dict]:
    carriers = {name: inspect_carrier(source, name, null_first=null_first, null_last=null_last) for name in (*CARRIERS, DONOR)}
    control_data, control_footer = file_parts(source / "correct-bounds.parquet")
    false_data, false_footer = file_parts(source / "false-bounds.parquet")
    _, donor_footer = file_parts(source / f"{DONOR}.parquet")
    normalized = []
    metadata_values = []
    for name in ("correct-bounds", "false-bounds", DONOR):
        file = pq.ParquetFile(source / f"{name}.parquet", arrow_extensions_enabled=False)
        value = file.metadata.to_dict()
        for group in value["row_groups"]:
            for column in group["columns"]:
                column.pop("geo_statistics", None)
        normalized.append(value)
        metadata_values.append(file.metadata.metadata)
    if (control_data != false_data or false_footer != donor_footer or len(control_footer) != len(false_footer)
            or any(v != normalized[0] for v in normalized[1:])
            or any(v != metadata_values[0] for v in metadata_values[1:])):
        raise ValueError("mutation changed data pages, metadata or non-geospatial footer fields")
    changed = sum(a != b for a, b in zip(control_footer, false_footer))
    if changed != 8 or carriers["false-bounds"]["bounds_preflight"] != "REJECT":
        raise ValueError("expected eight-byte false-bounds substitution")
    return carriers, {"data_region_unchanged": True, "non_geospatial_footer_equal": True,
                      "donor_footer_used": True, "changed_footer_bytes": changed,
                      "affected_row_groups": [1 if null_first else 0]}


def expected_query(carrier: dict, query: str, *, null_first: bool = False, null_last: bool = False) -> dict:
    bbox = _query_windows(null_first=null_first, null_last=null_last)[query]
    ids = [ident for ident, point in zip(generator.IDS, carrier["coordinates"])
           if bbox is None or point is not None and bbox[0] <= point[0] <= bbox[2] and bbox[1] <= point[1] <= bbox[3]]
    # An all-null bounds object does not determine whether this engine scans the group.
    if bbox is not None and any(g["declared_bounds"] == [None, None, None, None] for g in carrier["groups"]):
        predicted = None
    else:
        predicted = [g["row_group"] for g in carrier["groups"] if bbox is None or g["declared_bounds"] is None
                     or not (g["declared_bounds"][0] > bbox[2] or g["declared_bounds"][2] < bbox[0]
                             or g["declared_bounds"][1] > bbox[3] or g["declared_bounds"][3] < bbox[1])]
    return {"bbox_in_source_crs": bbox, "feature_ids_from_full_scan": ids,
            "predicted_groups_from_declared_bounds": predicted}


def query_command(source: Path, name: str, query: str, *, null_first: bool = False, null_last: bool = False) -> list[str]:
    bbox = _query_windows(null_first=null_first, null_last=null_last)[query]
    spatial = [] if bbox is None else ["-spat", *[format(v, ".17g") for v in bbox]]
    return [*common.consumer._docker_run(source), "ogr2ogr", "--config", "CPL_DEBUG", "PARQUET",
            "--config", "OGR2OGR_USE_ARROW_API", "NO", "-q", "-f", "GeoJSON", *spatial,
            "-t_srs", "OGC:CRS84", "-lco", "RFC7946=YES", "/vsistdout/", f"/probe/{name}.parquet"]


def values_match(stdout: str, ids: list[int], *, coordinates: list | None = None) -> bool:
    try:
        payload = json.loads(stdout)
        features = payload["features"]
        if payload["type"] != "FeatureCollection" or len(features) != len(ids):
            return False
        for feature, ident in zip(features, ids):
            props, geom = feature["properties"], feature["geometry"]
            if (feature["type"] != "Feature" or type(props["feature_id"]) is not int
                    or props["feature_id"] != ident or props["label"] != generator.LABELS[ident - 1]):
                return False
            point = (common.consumer.COORDINATES if coordinates is None else coordinates)[ident - 1]
            if point is None:
                if geom is not None:
                    return False
            elif (geom["type"] != "Point" or len(geom["coordinates"]) != 2
                  or not all(type(v) in (int, float) and math.isfinite(v)
                             and math.isclose(v, p, rel_tol=0, abs_tol=pruning.crs.TOLERANCE_DEGREES)
                             for v, p in zip(geom["coordinates"], point))):
                return False
        return True
    except (KeyError, TypeError, ValueError):
        return False


def observe(carrier: dict, query: str, response: tuple, *, null_first: bool = False, null_last: bool = False) -> dict:
    record, stdout, stderr = response
    expected = expected_query(carrier, query, null_first=null_first, null_last=null_last)
    correct = values_match(stdout, expected["feature_ids_from_full_scan"], coordinates=carrier["coordinates"])
    code = record["returncode"]
    checks = {"result_integrity": "PASS" if code == 0 and correct else "FAIL"}
    behavior = "CORRECT_RESULTS" if code == 0 and correct else "INCORRECT_RESULTS"
    if code == 1:
        behavior = "REFUSAL_UNCLASSIFIED"
        # An unexplained nonzero exit cannot prove deliberate statistics rejection.
        if carrier["bounds_preflight"] == "REJECT" and (not stdout.strip() or values_match(stdout, [])):
            checks["result_integrity"] = "NOT_PROVED"
    elif code != 0:
        behavior = "EXECUTION_ERROR"
        checks["execution"] = "ERROR"
    counts = []
    try:
        counts = pruning.selection_counts(stderr)
        checks["selection_diagnostic"] = "PASS"
    except ValueError:
        checks["selection_diagnostic"] = "FAIL"
    groups = expected["predicted_groups_from_declared_bounds"]
    predicted = len(groups) if groups is not None else None
    comparison = "NOT_EXPOSED"
    if counts:
        checks["selection_count_shape"] = "PASS" if all(c[0] <= c[1] == 2 and c == counts[0] for c in counts) else "FAIL"
        comparison = ("UNDETERMINED" if predicted is None else
                      "MATCHES" if all(c == [predicted, 2] for c in counts) else "DIFFERS")
    else:
        checks["selection_count_shape"] = "NOT_EXPOSED"
    # Ignoring false bounds and returning correct features is a safe fallback.
    # A count differing from the invalid footer is descriptive, never a failure.
    return {"expected": expected, "command": record, "behavior": behavior,
            "observed_selection_counts": counts, "selection_vs_declared_bounds": comparison, "checks": checks}


def qualification(queries: dict) -> dict:
    failed = sorted(f"{name}:{key}" for name, q in queries.items()
                    for key, value in q["checks"].items() if value in ("FAIL", "ERROR"))
    unproved = sorted(name for name, q in queries.items() if "NOT_PROVED" in q["checks"].values())
    error = any("ERROR" in q["checks"].values() for q in queries.values())
    return {"outcome": "ERROR" if error else "FAIL" if failed else "HOLD" if unproved else "PARTIAL",
            "failed_checks": failed, "unproved_queries": unproved, "reason_codes": list(REMAINING)}


def repair_observation(source: Path, queries: dict, *, null_first: bool = False, null_last: bool = False) -> dict:
    """Replay the full scan, preserved bytes and separately qualified reads."""
    original = source / "false-bounds.parquet"
    repaired = source / f"{REBUILT}.parquet"
    common.regular(original); common.regular(repaired)
    raw, rebuilt = original.read_bytes(), repaired.read_bytes()
    files = [pq.ParquetFile(pa.BufferReader(value), arrow_extensions_enabled=False,
                            page_checksum_verification=True) for value in (raw, rebuilt)]
    tables = [file.read() for file in files]
    checks = {
        "original_false_bounds_retained": inspect_carrier(source, "false-bounds", null_first=null_first, null_last=null_last)["bounds_preflight"] == "REJECT",
        "full_scan_rewrite_reproduced": rebuilt == _full_scan_rewrite(raw),
        "correct_control_bytes_recovered": rebuilt == (source / "correct-bounds.parquet").read_bytes(),
        "data_region_preserved": file_parts(original)[0] == file_parts(repaired)[0],
        "all_metadata_preserved": files[0].metadata.metadata == files[1].metadata.metadata,
        "schema_and_rows_preserved": tables[0].equals(tables[1], check_metadata=True),
        "rebuilt_bounds_cover_data": inspect_carrier(source, REBUILT, null_first=null_first, null_last=null_last)["bounds_preflight"] == "ACCEPT",
    }
    if not all(checks.values()):
        raise ValueError("full-scan rebuild changed data, metadata or failed to recover correct bounds")
    selected = {f"{REBUILT}--{query}": queries[f"{REBUILT}--{query}"]
                for query in _query_windows(null_first=null_first, null_last=null_last)}
    return {"operation": "fixed-fixture-full-scan-pyarrow-rewrite", "input_path": original.name,
            "output_path": repaired.name, "input_sha256": common.digest(original),
            "output_sha256": common.digest(repaired), "checks": checks,
            "qualification": qualification(selected)}


def run(root: Path) -> dict:
    root = root.resolve()
    revision = common.identity(SOURCE_PATHS)
    if not revision["clean"]:
        raise ValueError("native observations require a clean checkout")
    root.mkdir(parents=True, exist_ok=False)
    source, output = root / "source", root / "reader"
    generator.generate(source)
    output.mkdir()
    prerequisite = common.consumer.run(source, source / "manifest.json", output / "consumer")
    common.write_json(output / "consumer" / "manifest.json", prerequisite)
    if prerequisite["outcome"] != "PARTIAL":
        raise RuntimeError("authenticated image/control prerequisite failed")
    generate_cases(source)
    carriers, mutation = inspect_sources(source)
    queries = {}
    for name in CARRIERS:
        for query in QUERIES:
            key = f"{name}--{query}"
            command = query_command(source, name, query)
            common.capture(output, key, command)
            queries[key] = observe(carriers[name], query, pruning.crs.command_record(output, key, command))
    families = {}
    for field, flags in (("null_first", {"null_first": True}), ("null_last", {"null_last": True})):
        subdirectory = field.replace("_", "-")
        null_source = source / subdirectory
        null_source.mkdir()
        generate_cases(null_source, **flags)
        null_carriers, null_mutation = inspect_sources(null_source, **flags)
        null_queries = {}
        for name in CARRIERS:
            for query in NULL_FIRST_QUERIES:
                key = f"{name}--{query}"
                capture_key = f"{subdirectory}--{key}"
                command = query_command(null_source, name, query, **flags)
                common.capture(output, capture_key, command)
                null_queries[key] = observe(null_carriers[name], query,
                    pruning.crs.command_record(output, capture_key, command), **flags)
        families[field] = {"fixture": "all-" + subdirectory, "source_subdirectory": subdirectory,
                           "carriers": null_carriers, "mutation": null_mutation, "queries": null_queries,
                           "repair": repair_observation(null_source, null_queries, **flags),
                           "qualification": qualification(null_queries)}
    return {"profile": PROFILE, "declared_default": "1.1.0", "candidate_version": "2.0.0-rc.1",
            "revision": revision, "source_root": str(source),
            "source_manifest_sha256": common.digest(source / "manifest.json"),
            "consumer_manifest_sha256": common.digest(output / "consumer" / "manifest.json"),
            "toolchain": {**prerequisite["toolchain"], "pyarrow": pa.__version__,
                          "pyarrow_wheel_sha256": common.consumer.PYARROW_WHEEL_SHA256},
            "tolerance_degrees": pruning.crs.TOLERANCE_DEGREES,
            "carriers": carriers, "mutation": mutation, "queries": queries,
            "repair": repair_observation(source, queries),
            **families,
            "qualification": qualification(queries), "governance": common.GOVERNANCE}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    packet = run(args.output)
    common.write_json(args.output / "reader" / "manifest.json", packet)
    print(json.dumps({"observation": "RECORDED", "qualification": packet["qualification"],
                      "repair_qualification": packet["repair"]["qualification"],
                      "null_first_qualification": packet["null_first"]["qualification"],
                      "null_first_repair_qualification": packet["null_first"]["repair"]["qualification"],
                      "null_last_qualification": packet["null_last"]["qualification"],
                      "null_last_repair_qualification": packet["null_last"]["repair"]["qualification"]}, sort_keys=True))
    return 1 if (packet["qualification"]["outcome"] == "ERROR"
                 or packet["repair"]["qualification"]["outcome"] != "PARTIAL"
                 or packet["null_first"]["qualification"]["outcome"] == "ERROR"
                 or packet["null_first"]["repair"]["qualification"]["outcome"] != "PARTIAL"
                 or packet["null_last"]["qualification"]["outcome"] == "ERROR"
                 or packet["null_last"]["repair"]["qualification"]["outcome"] != "PARTIAL") else 0


if __name__ == "__main__":
    raise SystemExit(main())
