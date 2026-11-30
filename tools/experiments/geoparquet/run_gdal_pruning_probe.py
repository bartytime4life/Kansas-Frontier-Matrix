#!/usr/bin/env python3
"""Observe bounded spatial filtering with and without native row-group statistics."""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
import re
import struct
from typing import Any

import pyarrow as pa
import pyarrow.parquet as pq

from tools.experiments.geoparquet import run_gdal_crs_probe as crs

common = crs.common
generator = crs.generator
PROFILE = "kfm.geoparquet-gdal-pruning-observation.v1"
CARRIERS = {f"{frame}-{mode}": (frame, mode == "statistics")
            for frame in ("geographic", "projected") for mode in ("statistics", "no-statistics")}
QUERIES = {
    "first-group": [-0.25, -0.25, 1.25, 1.25],
    "second-group": [-1.25, 1.75, -0.75, 2.25],
    "all-groups": [-2.0, -1.0, 2.0, 3.0],
    "coarse-empty": [0.4, 0.4, 0.6, 0.6],
    "disjoint": [10.0, 10.0, 11.0, 11.0],
    "boundary": [-1.0, 1.75, -0.75, 2.0],
}
EXTRA_INPUTS = (
    "tools/experiments/geoparquet/run_gdal_pruning_probe.py",
    "tools/validators/release/validate_geoparquet_gdal_pruning_observation.py",
    "schemas/contracts/v1/release/geoparquet_gdal_pruning_observation.schema.json",
    "contracts/release/geoparquet_gdal_pruning_observation.md",
    "tests/release/test_geoparquet_gdal_pruning_observation.py",
)
SOURCE_PATHS = (*crs.SOURCE_PATHS, *EXTRA_INPUTS)
REMAINING = (
    "INDIVIDUAL_SELECTED_GROUP_IDS_NOT_EXPOSED", "ZERO_SELECTION_COUNT_NOT_EXPOSED",
    "MISSING_STATISTICS_SCAN_COUNT_NOT_EXPOSED", "GEOGRAPHY_PRUNING_NOT_RUN",
    "CORRUPT_STATISTICS_AND_WIDER_GEOMETRIES_NOT_RUN", "OTHER_ENGINES_NOT_RUN",
    "PRODUCER_AND_CRS_CONFLICT_GAPS_REMAIN",
)


def mercator(point: list[float]) -> list[float]:
    lon, lat = point
    return [6_378_137.0 * math.radians(lon), 0.0 if lat == 0 else
            6_378_137.0 * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))]


def query_box(frame: str, query: str) -> list[float]:
    bbox = QUERIES[query]
    return bbox.copy() if frame == "geographic" else [*mercator(bbox[:2]), *mercator(bbox[2:])]


def generate_cases(source: Path, definition: dict[str, Any]) -> None:
    if pa.__version__ != "25.0.0":
        raise ValueError("exact PyArrow 25.0.0 required")
    crs.projected_definition(definition)
    for name, (frame, statistics) in CARRIERS.items():
        projected = frame == "projected"
        points = crs.projected_points() if projected else common.consumer.COORDINATES
        values = [None if p is None else struct.pack("<BIdd", 1, 1, *p) for p in points]
        geometry = pa.ExtensionArray.from_storage(
            generator.GeoArrowWkbType({"crs": "EPSG:3857" if projected else "OGC:CRS84", "edges": "planar"}),
            pa.array(values, type=pa.binary()))
        table = pa.Table.from_arrays([pa.array(generator.IDS), pa.array(generator.LABELS), geometry],
                                    names=["feature_id", "label", "geometry"])
        table = table.replace_schema_metadata({
            b"geo": generator._geo_metadata("2.0.0-rc.1", definition if projected else generator.LEGACY_PROJJSON),
            b"kfm.synthetic": b"true", b"kfm.source": b"fixture-only:pruning-probe",
            b"kfm.correction_identity": b"gdal-pruning-observation-v1",
        })
        pq.write_table(table, source / f"{name}.parquet", version="2.6", compression="NONE",
                       use_dictionary=False, write_statistics=statistics, row_group_size=2,
                       store_schema=True, write_page_checksum=True)


def inspect_source(source: Path, name: str, definition: dict[str, Any]) -> dict[str, Any]:
    frame, statistics = CARRIERS[name]
    path = source / f"{name}.parquet"
    common.regular(path)
    file = pq.ParquetFile(path, arrow_extensions_enabled=False)
    table = file.read()
    points = [common._point(v) for v in common._storage(table)]
    expected_points = crs.projected_points() if frame == "projected" else common.consumer.COORDINATES
    if (points != expected_points or table.column("feature_id").to_pylist() != list(generator.IDS)
            or table.column("label").to_pylist() != list(generator.LABELS)
            or file.metadata.num_rows != 4 or file.metadata.num_row_groups != 2):
        raise ValueError("pruning fixture values or row groups changed")
    column = file.schema.column(file.schema.names.index("geometry"))
    logical = json.loads(column.logical_type.to_json())
    native_crs = "EPSG:3857" if frame == "projected" else "OGC:CRS84"
    if (column.physical_type != "BYTE_ARRAY" or logical.get("Type") != "Geometry"
            or logical.get("crs", "OGC:CRS84") != native_crs):
        raise ValueError("native Geometry/CRS changed")
    metadata = file.metadata.metadata or {}
    expected_metadata = {
        b"geo": generator._geo_metadata("2.0.0-rc.1", definition if frame == "projected" else generator.LEGACY_PROJJSON),
        b"kfm.synthetic": b"true", b"kfm.source": b"fixture-only:pruning-probe",
        b"kfm.correction_identity": b"gdal-pruning-observation-v1",
    }
    if any(metadata.get(k) != v for k, v in expected_metadata.items()):
        raise ValueError("inline CRS or fixture provenance changed")
    groups = []
    for i in range(2):
        group = file.metadata.row_group(i)
        chunk = group.column(file.schema.names.index("geometry"))
        group_points = points[i * 2:i * 2 + 2]
        nonnull = [p for p in group_points if p is not None]
        bounds = None
        if group.num_rows != 2 or chunk.is_geo_stats_set is not statistics or chunk.is_stats_set:
            raise ValueError("actual statistics presence or row-group shape changed")
        if statistics:
            geo = chunk.geo_statistics
            bounds = [geo.xmin, geo.ymin, geo.xmax, geo.ymax]
            expected = [min(p[0] for p in nonnull), min(p[1] for p in nonnull),
                        max(p[0] for p in nonnull), max(p[1] for p in nonnull)]
            if (bounds != expected or geo.geospatial_types != [1]
                    or any(getattr(geo, k) is not None for k in ("zmin", "zmax", "mmin", "mmax"))):
                raise ValueError("geospatial bounds or type changed")
        groups.append({"row_group": i, "rows": 2, "bounds": bounds,
                       "ordinary_statistics": False, "decoded_null_count": group_points.count(None),
                       "feature_ids": list(generator.IDS[i * 2:i * 2 + 2])})
    return {"path": path.name, "sha256": common.digest(path), "size_bytes": path.stat().st_size,
            "frame": frame, "has_statistics": statistics, "logical_type": logical,
            "coordinates": points, "groups": groups}


def expected_query(source_info: dict[str, Any], query: str) -> dict[str, Any]:
    """Full scan of actual decoded points; bounds predict groups separately."""
    bbox = query_box(source_info["frame"], query)
    ids = [ident for ident, p in zip(generator.IDS, source_info["coordinates"])
           if p is not None and bbox[0] <= p[0] <= bbox[2] and bbox[1] <= p[1] <= bbox[3]]
    predicted = []
    for group in source_info["groups"]:
        b = group["bounds"]
        if b is None or not (b[0] > bbox[2] or b[2] < bbox[0] or b[1] > bbox[3] or b[3] < bbox[1]):
            predicted.append(group["row_group"])
    return {"bbox_in_source_crs": bbox, "feature_ids": ids,
            "predicted_groups_from_bounds": predicted}


def query_command(source: Path, name: str, query: str) -> list[str]:
    return [*common.consumer._docker_run(source), "ogr2ogr", "--config", "CPL_DEBUG", "PARQUET",
            "--config", "OGR2OGR_USE_ARROW_API", "NO", "-q", "-f", "GeoJSON", "-spat",
            *[format(x, ".17g") for x in query_box(CARRIERS[name][0], query)],
            "-t_srs", "OGC:CRS84", "-lco", "RFC7946=YES", "/vsistdout/", f"/probe/{name}.parquet"]


def filtered_values_match(stdout: str, ids: list[int]) -> bool:
    try:
        payload = json.loads(stdout)
        features = payload["features"]
        if payload["type"] != "FeatureCollection" or len(features) != len(ids):
            return False
        for feature, ident in zip(features, ids):
            properties, geometry = feature["properties"], feature["geometry"]
            if (type(properties["feature_id"]) is not int or properties["feature_id"] != ident
                    or properties["label"] != generator.LABELS[ident - 1]
                    or geometry["type"] != "Point" or len(geometry["coordinates"]) != 2):
                return False
            target = common.consumer.COORDINATES[ident - 1]
            if target is None or not all(type(value) in (int, float) and math.isfinite(value)
                and math.isclose(value, expected, rel_tol=0, abs_tol=crs.TOLERANCE_DEGREES)
                for value, expected in zip(geometry["coordinates"], target)):
                return False
        return True
    except (KeyError, TypeError, ValueError):
        return False


def selection_counts(stderr: str) -> list[list[int]]:
    counts = []
    for line in stderr.splitlines():
        if "row groups selected" not in line:
            continue
        match = re.fullmatch(r"PARQUET: ([0-9]+)/([0-9]+) row groups selected\s*", line)
        if not match:
            raise ValueError("malformed native row-group selection diagnostic")
        counts.append([int(match[1]), int(match[2])])
    return counts


def observe(source_info: dict[str, Any], query: str, response: tuple) -> dict[str, Any]:
    record, stdout, stderr = response
    expected = expected_query(source_info, query)
    checks = {"filtered_values": "PASS" if record["returncode"] == 0
              and filtered_values_match(stdout, expected["feature_ids"]) else "FAIL"}
    counts = []
    try:
        counts = selection_counts(stderr)
        checks["selection_diagnostic"] = "PASS"
    except ValueError:
        checks["selection_diagnostic"] = "FAIL"
    expected_count = len(expected["predicted_groups_from_bounds"])
    if counts:
        checks["selected_group_count"] = "PASS" if all(c == [expected_count, 2] for c in counts) else "FAIL"
    elif source_info["has_statistics"] and expected_count:
        checks["selected_group_count"] = "NOT_PROVED"
    else:
        checks["selected_group_count"] = "NOT_EXPOSED"
    if record["returncode"] not in (0, 1):
        checks["execution"] = "ERROR"
    return {"expected": expected, "command": record, "observed_selection_counts": counts,
            "checks": checks}


def qualification(queries: dict[str, Any]) -> dict[str, Any]:
    failed = sorted(f"{name}:{key}" for name, entry in queries.items()
                    for key, value in entry["checks"].items() if value in ("FAIL", "ERROR"))
    unproved = sorted(name for name, entry in queries.items() if "NOT_PROVED" in entry["checks"].values())
    error = any("ERROR" in entry["checks"].values() for entry in queries.values())
    return {"outcome": "ERROR" if error else "FAIL" if failed else "HOLD" if unproved else "PARTIAL",
            "failed_checks": failed, "unproved_queries": unproved, "reason_codes": list(REMAINING)}


def run(root: Path) -> dict[str, Any]:
    root = root.resolve()
    source, output = root / "source", root / "reader"
    revision = common.identity(SOURCE_PATHS)
    if not revision["clean"]:
        raise ValueError("native observations require a clean checkout")
    root.mkdir(parents=True, exist_ok=False)
    generator.generate(source)
    output.mkdir()
    prerequisite = common.consumer.run(source, source / "manifest.json", output / "consumer")
    common.write_json(output / "consumer" / "manifest.json", prerequisite)
    if prerequisite["outcome"] != "PARTIAL":
        raise RuntimeError("authenticated image/control prerequisite failed")
    common.execute(output, "crs3857", crs.definition_command(source))
    definition = crs.projected_definition(json.loads((output / "crs3857.stdout.txt").read_text()))
    generate_cases(source, definition)
    carriers = {name: inspect_source(source, name, definition) for name in CARRIERS}
    queries = {}
    for name, source_info in carriers.items():
        for query in QUERIES:
            key = f"{name}--{query}"
            command = query_command(source, name, query)
            common.capture(output, key, command)
            queries[key] = observe(source_info, query, crs.command_record(output, key, command))
    return {"profile": PROFILE, "declared_default": "1.1.0", "candidate_version": "2.0.0-rc.1",
            "revision": revision, "source_root": str(source),
            "source_manifest_sha256": common.digest(source / "manifest.json"),
            "consumer_manifest_sha256": common.digest(output / "consumer" / "manifest.json"),
            "toolchain": {**prerequisite["toolchain"], "pyarrow": pa.__version__,
                          "pyarrow_wheel_sha256": common.consumer.PYARROW_WHEEL_SHA256},
            "tolerance_degrees": crs.TOLERANCE_DEGREES, "carriers": carriers, "queries": queries,
            "qualification": qualification(queries), "governance": common.GOVERNANCE}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    packet = run(args.output)
    common.write_json(args.output / "reader" / "manifest.json", packet)
    print(json.dumps({"observation": "RECORDED", "qualification": packet["qualification"]}, sort_keys=True))
    return 1 if packet["qualification"]["outcome"] == "ERROR" else 0


if __name__ == "__main__":
    raise SystemExit(main())
