#!/usr/bin/env python3
"""Observe pinned GDAL rewrites; never equate successful I/O with 2.0 readiness."""
from __future__ import annotations

import argparse
import base64
import hashlib
import itertools
import json
import os
from pathlib import Path
import platform
import struct
import subprocess
from typing import Any

import pyarrow as pa
import pyarrow.parquet as pq

from tools.experiments.geoparquet import run_gdal_3_13_2_consumer_probe as consumer
from tools.validators.release.validate_geoparquet_2_rc_pyarrow_carriers import (
    validate as validate_source,
)

ROOT = Path(__file__).resolve().parents[3]
PROFILE = "kfm.geoparquet-gdal-producer-observation.v1"
SOURCE_KEYS = ("geoparquet_1_1", "geoparquet_2_rc_geometry")
MODES = ("NO", "YES", "ONLY")
CASES = {f"{key}-{mode}": (key, mode) for key, mode in itertools.product(SOURCE_KEYS, MODES)}
MAX_CARRIER_BYTES = 1_000_000
COMMAND_TIMEOUT_SECONDS = 60
SOURCE_PATHS = (
    ".github/workflows/geoparquet-gdal-producer-probe.yml",
    "contracts/release/geoparquet_gdal_producer_observation.md",
    "schemas/contracts/v1/release/geoparquet_gdal_producer_observation.schema.json",
    "tools/experiments/geoparquet/generate_pyarrow_25_carriers.py",
    "tools/experiments/geoparquet/run_gdal_3_13_2_consumer_probe.py",
    "tools/experiments/geoparquet/run_gdal_3_13_2_producer_probe.py",
    "tools/validators/release/validate_geoparquet_2_rc_pyarrow_carriers.py",
    "tools/validators/release/validate_geoparquet_2_rc_gdal_consumer_probe.py",
    "tools/validators/release/validate_geoparquet_gdal_producer_observation.py",
    "tests/release/test_geoparquet_gdal_producer_observation.py",
    "tests/ci/test_install_python_ci.py",
    "tools/ci/geoparquet-pyarrow-25.lock",
    "tools/ci/install_python_ci.py",
)
UNEXECUTED = (
    "PROJECTED_AND_CONFLICTING_CRS_NOT_RUN",
    "GEOGRAPHY_NOT_RUN",
    "GEOSPATIAL_ROW_GROUP_PRUNING_NOT_PROVED",
    "OTHER_ENGINES_NOT_RUN",
    "MALFORMED_CARRIER_MATRIX_NOT_RUN",
)
GOVERNANCE = dict.fromkeys((
    "default_changed", "adoption_authorized", "migration_authorized",
    "release_authorized", "deployment_authorized", "publication_authorized",
), False)


def digest(path: Path) -> str:
    return "sha256:" + hashlib.sha256(path.read_bytes()).hexdigest()


def regular(path: Path) -> None:
    if path.is_symlink() or not path.is_file() or path.stat().st_size > MAX_CARRIER_BYTES:
        raise ValueError(f"not a bounded regular probe file: {path.name}")


def write_json(path: Path, value: Any) -> None:
    path.write_text(json.dumps(value, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def identity(paths: tuple[str, ...] = SOURCE_PATHS) -> dict[str, Any]:
    def git(*args: str) -> str:
        return subprocess.check_output(["git", *args], cwd=ROOT, text=True, timeout=10).strip()
    return {
        "commit": git("rev-parse", "HEAD"), "tree": git("rev-parse", "HEAD^{tree}"),
        "clean": not git("status", "--porcelain"),
        "inputs": {name: digest(ROOT / name) for name in paths},
    }


def _point(value: bytes | None) -> list[float] | None:
    if value is None:
        return None
    if len(value) != 21 or value[0] not in (0, 1):
        raise ValueError("expected a two-dimensional Point WKB")
    order = "<" if value[0] else ">"
    kind, x, y = struct.unpack(order + "Idd", value[1:])
    if kind != 1:
        raise ValueError("unexpected WKB geometry type")
    return [x, y]


def _storage(table: pa.Table) -> list[bytes | None]:
    values = table.column("geometry").combine_chunks()
    return (values.storage if isinstance(values, pa.ExtensionArray) else values).to_pylist()


def _crs84(value: Any) -> bool:
    # Missing native/inline CRS has CRS84 semantics. Explicit null is unknown.
    return value == "OGC:CRS84" or (
        isinstance(value, dict) and value.get("id") == {"authority": "OGC", "code": "CRS84"}
    )


def inspect_carrier(path: Path, source_path: Path, mode: str) -> dict[str, Any]:
    regular(path)
    regular(source_path)
    if mode not in MODES:
        raise ValueError("unknown GDAL output mode")
    file = pq.ParquetFile(path, arrow_extensions_enabled=False)
    if file.metadata.num_rows > 4 or file.metadata.num_row_groups > 4:
        raise ValueError("carrier exceeds the four-row fixture boundary")
    table = file.read()
    column = file.schema.column(file.schema.names.index("geometry"))
    logical = json.loads(column.logical_type.to_json())
    metadata = file.metadata.metadata or {}
    source_metadata = pq.ParquetFile(source_path).metadata.metadata or {}
    geo = json.loads(metadata[b"geo"]) if b"geo" in metadata else None
    source_geo = json.loads(source_metadata[b"geo"])
    unknown_keys = sorted(key for key in source_metadata if key.startswith(b"kfm."))
    changed = [key.decode() for key in unknown_keys if metadata.get(key) != source_metadata[key]]
    values = _storage(table)
    coordinates = [_point(value) for value in values]
    expected = "None" if mode == "NO" else "Geometry"
    inline_crs = (geo or {}).get("columns", {}).get("geometry", {}).get("crs", "OGC:CRS84")
    native_crs = logical.get("crs", "OGC:CRS84")
    ids = table.column("feature_id").to_pylist()
    labels = table.column("label").to_pylist()
    groups = [file.metadata.row_group(i).num_rows for i in range(file.metadata.num_row_groups)]
    if geo is None:
        carrier_kind = "NATIVE_PARQUET_WITHOUT_GEO"
    elif geo.get("version") == "1.1.0":
        carrier_kind = "GEOPARQUET_1_1_METADATA"
    else:
        carrier_kind = "OTHER_GEO_VERSION"
    checks = {
        "values_and_nulls": "PASS" if (ids == consumer.IDS and labels == consumer.LABELS
            and coordinates == consumer.COORDINATES) else "FAIL",
        "physical_and_logical_type": "PASS" if column.physical_type == "BYTE_ARRAY"
            and logical.get("Type") == expected else "FAIL",
        "crs84": "PASS" if _crs84(inline_crs) and _crs84(native_crs) else "FAIL",
        "row_group_shape": "PASS" if groups == [2, 2] else "FAIL",
        "output_metadata_mode": "PASS" if (geo is None if mode == "ONLY" else
            geo is not None and geo.get("version") == "1.1.0") else "FAIL",
        "unknown_metadata_preservation": "FAIL" if changed else "PASS",
        "format_version_preservation": "PASS" if geo is not None
            and geo.get("version") == source_geo["version"] else "FAIL",
        # This pinned writer emits 1.1.0 or no geo metadata. Neither is 2.0 RC.
        # Unexpected version bytes need a separate conformance review, never automatic PASS.
        "geoparquet_2_rc_output": "NOT_SUPPORTED" if geo is None
            or geo.get("version") == "1.1.0" else "NEEDS_REVIEW",
    }
    return {
        "sha256": digest(path), "size_bytes": path.stat().st_size,
        "created_by": file.metadata.created_by, "row_count": file.metadata.num_rows,
        "row_group_rows": groups, "physical_type": column.physical_type,
        "logical_type": logical, "geo_metadata": geo, "carrier_kind": carrier_kind,
        "metadata_keys": sorted(key.decode() for key in metadata),
        "changed_or_missing_metadata": changed,
        "retained_custom_metadata": {
            key.decode(): base64.b64encode(metadata[key]).decode()
            for key in unknown_keys if key in metadata
        },
        "feature_ids": ids, "labels": labels, "coordinates": coordinates,
        "wkb_sha256": [None if value is None else consumer._sha256_bytes(value) for value in values],
        "checks": checks,
    }


def writer_command(source: Path, output: Path, source_name: str, name: str, mode: str,
                   uid: int, gid: int) -> list[str]:
    if uid <= 0 or gid < 0 or mode not in MODES:
        raise ValueError("producer requires an unprivileged host uid and a known mode")
    base = consumer._docker_run(source)
    base[base.index("--user") + 1] = f"{uid}:{gid}"
    base[-1:-1] = ["--mount", f"type=bind,source={output / 'carriers'},destination=/out"]
    return [*base, "ogr2ogr", "-f", "Parquet", f"/out/{name}.parquet", f"/probe/{source_name}",
            "-nln", "fixture", "-lco", f"USE_PARQUET_GEO_TYPES={mode}",
            "-lco", "GEOMETRY_ENCODING=WKB", "-lco", "ROW_GROUP_SIZE=2",
            "-lco", "COMPRESSION=NONE", "-lco", "WRITE_COVERING_BBOX=NO"]


def reader_command(output: Path, name: str) -> list[str]:
    return [*consumer._docker_run(output / "carriers"), "ogr2ogr", "-q", "-f", "GeoJSON",
            "-t_srs", "OGC:CRS84", "-lco", "RFC7946=YES", "/vsistdout/", f"/probe/{name}.parquet"]


def capture(output: Path, name: str, command: list[str]) -> dict[str, Any]:
    """Retain a single bounded invocation, including expected negative fixtures."""
    try:
        result = consumer._run(command, timeout=COMMAND_TIMEOUT_SECONDS)
    except subprocess.TimeoutExpired as error:
        result = subprocess.CompletedProcess(command, 124,
            consumer._timeout_text(error.stdout), consumer._timeout_text(error.stderr)
            + f"\nCommand exceeded {COMMAND_TIMEOUT_SECONDS}-second deadline.\n")
    for stream in ("stdout", "stderr"):
        (output / f"{name}.{stream}.txt").write_text(getattr(result, stream), encoding="utf-8")
    record = {"command": command, "returncode": result.returncode,
              "timeout_seconds": COMMAND_TIMEOUT_SECONDS,
              "stdout_sha256": digest(output / f"{name}.stdout.txt"),
              "stderr_sha256": digest(output / f"{name}.stderr.txt")}
    write_json(output / f"{name}.command.json", record)
    return record


def execute(output: Path, name: str, command: list[str]) -> dict[str, Any]:
    record = capture(output, name, command)
    if record["returncode"]:
        raise RuntimeError(f"{name} failed; retained command and streams describe the failure")
    return record


def readback(output: Path, name: str, command: list[str]) -> dict[str, Any]:
    record = json.loads((output / f"{name}-read.command.json").read_text())
    if (record["command"] != command or record["returncode"] != 0
            or record.get("timeout_seconds") != COMMAND_TIMEOUT_SECONDS):
        raise ValueError("readback command identity mismatch")
    streams = {}
    for stream in ("stdout", "stderr"):
        path = output / f"{name}-read.{stream}.txt"
        regular(path)
        if digest(path) != record[f"{stream}_sha256"]:
            raise ValueError("readback stream digest mismatch")
        streams[stream] = path.read_text()
    completed = subprocess.CompletedProcess(command, 0, streams["stdout"], streams["stderr"])
    return consumer._summary({"path": f"{name}.parquet", "sha256": digest(output / "carriers" / f"{name}.parquet")}, command, completed)


def qualification(cases: dict[str, Any]) -> dict[str, Any]:
    failures = sorted({check for entry in cases.values()
                       for check, status in entry["inspection"]["checks"].items() if status == "FAIL"})
    if any(entry["readback"]["read_status"] != "PASS" for entry in cases.values()):
        failures.append("gdal_readback")
    return {
        "outcome": "FAIL" if failures else "HOLD",
        "failed_checks": failures,
        "reason_codes": ["GDAL_2_RC_PRODUCER_NOT_QUALIFIED", *UNEXECUTED],
    }


def run(source: Path, output: Path) -> dict[str, Any]:
    source, output = source.resolve(), output.resolve()
    if validate_source(source, source / "manifest.json").outcome != "PARTIAL":
        raise ValueError("actual source carrier validation failed")
    revision = identity()
    if not revision["clean"]:
        raise ValueError("native observation requires a clean checkout")
    output.mkdir(parents=True, exist_ok=False)
    (output / "carriers").mkdir()
    source_manifest = json.loads((source / "manifest.json").read_text())
    prerequisite = consumer.run(source, source / "manifest.json", output / "consumer")
    write_json(output / "consumer" / "manifest.json", prerequisite)
    if prerequisite["outcome"] != "PARTIAL":
        raise RuntimeError("pinned image/consumer prerequisite did not pass; see retained packet")
    cases = {}
    for name, (key, mode) in CASES.items():
        entry = source_manifest["carriers"][key]
        command = writer_command(source, output, entry["path"], name, mode, os.getuid(), os.getgid())
        written = execute(output, name + "-write", command)
        command = reader_command(output, name)
        execute(output, name + "-read", command)
        cases[name] = {
            "source_key": key, "mode": mode, "writer": written,
            "inspection": inspect_carrier(output / "carriers" / f"{name}.parquet", source / entry["path"], mode),
            "readback": readback(output, name, command),
        }
    return {
        "profile": PROFILE, "declared_default": "1.1.0", "candidate_version": "2.0.0-rc.1",
        "scope": "six-synthetic-gdal-writes-pyarrow-footer-inspection-and-gdal-readback",
        "revision": revision,
        "execution": {"source_root": str(source), "output_root": str(output),
                      "uid": os.getuid(), "gid": os.getgid(), "python": platform.python_version()},
        "source_manifest_sha256": digest(source / "manifest.json"),
        "consumer_manifest_sha256": digest(output / "consumer" / "manifest.json"),
        "toolchain": {**prerequisite["toolchain"], "pyarrow": pa.__version__,
                      "pyarrow_wheel_sha256": consumer.PYARROW_WHEEL_SHA256},
        "cases": cases, "qualification": qualification(cases), "governance": GOVERNANCE,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    packet = run(args.source, args.output)
    write_json(args.output / "manifest.json", packet)
    print(json.dumps({"observation": "RECORDED", "qualification": packet["qualification"]}, sort_keys=True))
    # Exit means observations were collected. Qualification may still be FAIL.
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
