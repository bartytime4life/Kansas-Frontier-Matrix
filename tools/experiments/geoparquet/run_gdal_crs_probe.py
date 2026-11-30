#!/usr/bin/env python3
"""Measure native CRS authority, conflicting declarations and spherical Geography."""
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

from tools.experiments.geoparquet import generate_pyarrow_25_carriers as generator
from tools.experiments.geoparquet import run_gdal_3_13_2_producer_probe as common

PROFILE = "kfm.geoparquet-gdal-crs-observation.v1"
TOLERANCE_DEGREES = 1e-9
CASE_NAMES = (
    "projected-authority", "projected-projjson", "projected-native-only",
    "projected-conflicting-inline", "unknown-crs", "geography-spherical",
)
EXTRA_INPUTS = (
    "tools/experiments/geoparquet/run_gdal_crs_probe.py",
    "tools/validators/release/validate_geoparquet_gdal_crs_observation.py",
    "schemas/contracts/v1/release/geoparquet_gdal_crs_observation.schema.json",
    "contracts/release/geoparquet_gdal_crs_observation.md",
    "tests/release/test_geoparquet_gdal_crs_observation.py",
)
SOURCE_PATHS = (*common.SOURCE_PATHS, *EXTRA_INPUTS)
REMAINING = (
    "GEODESIC_OPERATIONS_NOT_RUN", "OTHER_GEOGRAPHY_ALGORITHMS_NOT_RUN",
    "GEOSPATIAL_PRUNING_NOT_PROVED", "OTHER_ENGINES_NOT_RUN",
    "MALFORMED_CARRIER_MATRIX_INCOMPLETE", "PRODUCER_PROVENANCE_GAP_REMAINS",
)


def crs_id(value: Any) -> str:
    if value is None or value == "srid:0":
        return "UNKNOWN"
    if value in ("OGC:CRS84", "EPSG:4326"):
        return "CRS84"
    if value == "EPSG:3857":
        return "EPSG:3857"
    if isinstance(value, str) and value.startswith("{"):
        value = json.loads(value)
    if isinstance(value, dict):
        ident = value.get("id", {})
        return crs_id(f"{ident.get('authority')}:{ident.get('code')}")
    raise ValueError("CRS outside the bounded fixture identities")


def projected_definition(value: Any) -> dict[str, Any]:
    if (not isinstance(value, dict) or value.get("type") != "ProjectedCRS"
            or value.get("id") != {"authority": "EPSG", "code": 3857}
            or value.get("conversion", {}).get("method", {}).get("id")
            != {"authority": "EPSG", "code": 1024}):
        raise ValueError("expected complete EPSG:3857 PROJJSON from the pinned image")
    axes = value.get("coordinate_system", {}).get("axis", [])
    if len(axes) != 2 or [axis.get("direction") for axis in axes] != ["east", "north"]:
        raise ValueError("expected east/north projected coordinate axes")
    if any(axis.get("unit") != "metre" for axis in axes):
        raise ValueError("projected coordinate unit must be metre")
    if not isinstance(value.get("base_crs"), dict):
        raise ValueError("projected CRS must retain its base CRS")
    return value


def projected_points() -> list[list[float] | None]:
    # Independent spherical Web Mercator forward equations, not a GDAL oracle.
    radius = 6_378_137.0
    return [None if point is None else [
        radius * math.radians(point[0]),
        0.0 if point[1] == 0 else radius * math.log(math.tan(math.pi / 4 + math.radians(point[1]) / 2)),
    ] for point in common.consumer.COORDINATES]


def case_spec(name: str, definition: dict[str, Any]) -> dict[str, Any]:
    if name not in CASE_NAMES:
        raise ValueError("unknown CRS fixture")
    projected = name.startswith("projected-")
    native: Any = "EPSG:3857" if projected else "OGC:CRS84"
    inline: Any = definition if projected else generator.LEGACY_PROJJSON
    if name == "projected-projjson":
        native = definition
    elif name == "projected-conflicting-inline":
        inline = generator.LEGACY_PROJJSON
    elif name == "unknown-crs":
        native, inline = "srid:0", None
    return {"native": native, "inline": inline, "has_geo": name != "projected-native-only",
            "edges": "spherical" if name == "geography-spherical" else "planar",
            "coordinates": projected_points() if projected else common.consumer.COORDINATES}


def generate_cases(source: Path, definition: dict[str, Any]) -> None:
    if pa.__version__ != "25.0.0":
        raise ValueError("exact PyArrow 25.0.0 required")
    projected_definition(definition)
    for name in CASE_NAMES:
        spec = case_spec(name, definition)
        wkb = [None if point is None else struct.pack("<BIdd", 1, 1, *point)
               for point in spec["coordinates"]]
        extension = generator.GeoArrowWkbType({"crs": spec["native"], "edges": spec["edges"]})
        geometry = pa.ExtensionArray.from_storage(extension, pa.array(wkb, type=pa.binary()))
        table = pa.Table.from_arrays([pa.array(generator.IDS), pa.array(generator.LABELS), geometry],
                                    names=["feature_id", "label", "geometry"])
        metadata = {b"kfm.synthetic": b"true", b"kfm.source": b"fixture-only:crs-probe",
                    b"kfm.correction_identity": b"gdal-crs-observation-v1"}
        if spec["has_geo"]:
            metadata[b"geo"] = generator._geo_metadata("2.0.0-rc.1", spec["inline"])
        generator._write(table.replace_schema_metadata(metadata), source / f"{name}.parquet")


def inspect_source(source: Path, name: str, definition: dict[str, Any]) -> dict[str, Any]:
    path = source / f"{name}.parquet"
    common.regular(path)
    file = pq.ParquetFile(path, arrow_extensions_enabled=False)
    if (file.metadata.num_rows != 4 or file.metadata.num_row_groups != 2
            or [file.metadata.row_group(i).num_rows for i in range(2)] != [2, 2]):
        raise ValueError("fixture must have four rows and two row groups")
    table = file.read()
    values = common._storage(table)
    points = [common._point(value) for value in values]
    spec = case_spec(name, definition)
    if (points != spec["coordinates"] or table.column("feature_id").to_pylist() != list(generator.IDS)
            or table.column("label").to_pylist() != list(generator.LABELS)):
        raise ValueError("source values differ from the fixed fixture")
    column = file.schema.column(file.schema.names.index("geometry"))
    logical = json.loads(column.logical_type.to_json())
    native = logical.get("crs", "OGC:CRS84")
    if crs_id(native) != crs_id(spec["native"]):
        raise ValueError("native CRS differs from the intended fixture")
    if name == "projected-projjson":
        if not isinstance(native, str) or not native.startswith("{") or json.loads(native) != definition:
            raise ValueError("the inline native PROJJSON representation was not preserved")
    elif native != spec["native"]:
        raise ValueError("native authority representation changed")
    expected_type = "Geography" if spec["edges"] == "spherical" else "Geometry"
    if column.physical_type != "BYTE_ARRAY" or logical.get("Type") != expected_type:
        raise ValueError("native physical/logical type mismatch")
    if expected_type == "Geography" and str(column.logical_type) != "Geography(crs=, algorithm=spherical)":
        raise ValueError("expected spherical native Geography")
    metadata = file.metadata.metadata or {}
    if (metadata.get(b"kfm.synthetic") != b"true" or metadata.get(b"kfm.source") != b"fixture-only:crs-probe"
            or metadata.get(b"kfm.correction_identity") != b"gdal-crs-observation-v1"):
        raise ValueError("fixture provenance metadata missing")
    geo = json.loads(metadata[b"geo"]) if b"geo" in metadata else None
    expected_geo = json.loads(generator._geo_metadata("2.0.0-rc.1", spec["inline"])) if spec["has_geo"] else None
    if geo != expected_geo:
        raise ValueError("inline CRS/metadata differs from the intended fixture")
    inline_identity = crs_id(spec["inline"]) if geo is not None else None
    native_identity = crs_id(native)
    conflict = inline_identity is not None and inline_identity != native_identity
    posture = "INVALID_CRS_CONFLICT" if conflict else (
        "NATIVE_PARQUET_ONLY" if geo is None else
        "VALID_UNKNOWN_CRS" if native_identity == "UNKNOWN" else "VALID_BOUNDED_CARRIER")
    return {"path": path.name, "sha256": common.digest(path), "size_bytes": path.stat().st_size,
            "logical_type": logical, "logical_type_string": str(column.logical_type),
            "native_crs_identity": native_identity, "inline_crs_identity": inline_identity,
            "input_posture": posture, "geo_metadata": geo, "coordinates": points,
            "wkb_sha256": [None if v is None else common.consumer._sha256_bytes(v) for v in values]}


def definition_command(source: Path) -> list[str]:
    return [*common.consumer._docker_run(source), "gdalsrsinfo", "-o", "PROJJSON", "EPSG:3857"]


def info_command(source: Path, name: str) -> list[str]:
    return [*common.consumer._docker_run(source), "ogrinfo", "-json", "-so", "-al", f"/probe/{name}.parquet"]


def read_command(source: Path, name: str) -> list[str]:
    return [*common.consumer._docker_run(source), "ogr2ogr", "-q", "-f", "GeoJSON",
            "-t_srs", "OGC:CRS84", "-lco", "RFC7946=YES", "/vsistdout/", f"/probe/{name}.parquet"]


def command_record(output: Path, name: str, expected: list[str]) -> tuple[dict[str, Any], str, str]:
    path = output / f"{name}.command.json"
    common.regular(path)
    record = json.loads(path.read_text())
    if (set(record) != {"command", "returncode", "timeout_seconds", "stdout_sha256", "stderr_sha256"}
            or record.get("command") != expected
            or record.get("timeout_seconds") != common.COMMAND_TIMEOUT_SECONDS
            or type(record.get("returncode")) is not int):
        raise ValueError("command identity or deadline mismatch")
    streams = []
    for stream in ("stdout", "stderr"):
        path = output / f"{name}.{stream}.txt"
        common.regular(path)
        if record.get(f"{stream}_sha256") != common.digest(path):
            raise ValueError("command stream digest mismatch")
        streams.append(path.read_text())
    return record, streams[0], streams[1]


def values_match(stdout: str) -> bool:
    try:
        payload = json.loads(stdout)
        features = payload["features"]
        if payload["type"] != "FeatureCollection" or len(features) != 4:
            return False
        for feature, ident, label, expected in zip(features, generator.IDS, generator.LABELS, common.consumer.COORDINATES):
            if (type(feature["properties"]["feature_id"]) is not int
                    or feature["properties"]["feature_id"] != ident or feature["properties"]["label"] != label):
                return False
            geometry = feature["geometry"]
            if expected is None:
                if geometry is not None:
                    return False
            elif (not isinstance(geometry, dict) or geometry.get("type") != "Point"
                  or len(geometry.get("coordinates", [])) != 2
                  or not all(type(value) in (float, int) and math.isfinite(value)
                      and math.isclose(value, target, abs_tol=TOLERANCE_DEGREES, rel_tol=0)
                      for value, target in zip(geometry["coordinates"], expected))):
                return False
        return True
    except (KeyError, TypeError, ValueError):
        return False


def no_output_features(stdout: str) -> bool:
    """A refusal may emit nothing or an empty collection, never partial values."""
    if not stdout.strip():
        return True
    try:
        payload = json.loads(stdout)
        return payload["type"] == "FeatureCollection" and payload["features"] == []
    except (KeyError, TypeError, ValueError):
        return False


def observe(name: str, source_info: dict[str, Any], info: tuple, read: tuple) -> dict[str, Any]:
    info_record, info_stdout, info_stderr = info
    read_record, read_stdout, read_stderr = read
    checks: dict[str, str] = {}
    observed_crs = None
    edges = None
    if info_record["returncode"] == 0:
        try:
            layers = json.loads(info_stdout)["layers"]
            if len(layers) != 1 or len(layers[0]["geometryFields"]) != 1:
                raise ValueError("one native geometry layer required")
            system = layers[0]["geometryFields"][0]["coordinateSystem"]
            observed_crs = crs_id(system["projjson"] if system is not None else None)
            edges = layers[0].get("metadata", {}).get("", {}).get("EDGES")
        except (KeyError, TypeError, ValueError):
            checks["native_layer_info"] = "FAIL"
        else:
            checks["native_layer_info"] = "PASS"
    else:
        checks["native_layer_info"] = "FAIL"
    checks["native_crs_recognition"] = "PASS" if observed_crs == source_info["native_crs_identity"] else "FAIL"
    checks["spherical_edge_metadata"] = (
        "PASS" if edges == "SPHERICAL" else "FAIL") if name == "geography-spherical" else "NOT_APPLICABLE"
    if name == "unknown-crs":
        # This pinned GDAL maps srid:0 to EPSG:0 and reports that lookup failure.
        # Retain its diagnostic without treating it as support for local SRIDs.
        rejected = (read_record["returncode"] == 1 and observed_crs == "UNKNOWN"
            and no_output_features(read_stdout) and re.search(
            r"source layer has no coordinate system|no source (?:srs|crs|spatial reference)"
            r"|crs not found:\s*EPSG:0(?:\s|$)", read_stderr, re.I))
        checks["unknown_crs_transform_rejection"] = "PASS" if rejected else "FAIL"
        checks["transformed_values"] = "NOT_APPLICABLE"
    else:
        checks["transformed_values"] = "PASS" if read_record["returncode"] == 0 and values_match(read_stdout) else "FAIL"
    if name == "projected-conflicting-inline":
        def conflict_error(record: dict[str, Any], stderr: str) -> bool:
            return bool(record["returncode"] == 1
                and re.search(r"crs|coordinate reference|spatial reference", stderr, re.I)
                and re.search(r"conflict|inconsistent|does not match", stderr, re.I))
        rejected = conflict_error(read_record, read_stderr) and no_output_features(read_stdout)
        checks["conflicting_crs_rejection"] = "PASS" if rejected else "FAIL"
        if rejected:
            checks["transformed_values"] = "NOT_APPLICABLE"
            if conflict_error(info_record, info_stderr):
                checks["native_layer_info"] = "NOT_APPLICABLE"
                checks["native_crs_recognition"] = "NOT_APPLICABLE"
    if any(record["returncode"] not in (0, 1) for record in (info_record, read_record)):
        checks["execution"] = "ERROR"
    return {"source": source_info, "info": info_record, "read": read_record,
            "observed_crs": observed_crs, "observed_edges": edges, "checks": checks}


def qualification(cases: dict[str, Any]) -> dict[str, Any]:
    failed = sorted(f"{name}:{check}" for name, entry in cases.items()
                    for check, status in entry["checks"].items() if status in ("FAIL", "ERROR"))
    errors = any("ERROR" in entry["checks"].values() for entry in cases.values())
    return {"outcome": "ERROR" if errors else "FAIL" if failed else "PARTIAL",
            "failed_checks": failed, "reason_codes": list(REMAINING)}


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
        raise RuntimeError("authenticated image/control prerequisite failed; retained packet describes the result")
    common.execute(output, "crs3857", definition_command(source))
    definition = projected_definition(json.loads((output / "crs3857.stdout.txt").read_text()))
    generate_cases(source, definition)
    cases = {}
    for name in CASE_NAMES:
        common.capture(output, name + "-info", info_command(source, name))
        common.capture(output, name + "-read", read_command(source, name))
        cases[name] = observe(name, inspect_source(source, name, definition),
            command_record(output, name + "-info", info_command(source, name)),
            command_record(output, name + "-read", read_command(source, name)))
    return {"profile": PROFILE, "declared_default": "1.1.0", "candidate_version": "2.0.0-rc.1",
            "revision": revision, "source_root": str(source),
            "source_manifest_sha256": common.digest(source / "manifest.json"),
            "consumer_manifest_sha256": common.digest(output / "consumer" / "manifest.json"),
            "toolchain": {**prerequisite["toolchain"], "pyarrow": pa.__version__,
                          "pyarrow_wheel_sha256": common.consumer.PYARROW_WHEEL_SHA256},
            "tolerance_degrees": TOLERANCE_DEGREES, "cases": cases,
            "qualification": qualification(cases), "governance": common.GOVERNANCE}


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
