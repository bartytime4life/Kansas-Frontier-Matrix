#!/usr/bin/env python3
"""Replay a GDAL producer observation from retained bytes, including failures."""
from __future__ import annotations

import argparse
import base64
import gzip
import hashlib
import json
from pathlib import Path
from typing import Any

import pyarrow as pa
from jsonschema import Draft202012Validator

from tools.experiments.geoparquet import run_gdal_3_13_2_producer_probe as probe
from tools.validators.release.validate_geoparquet_2_rc_gdal_consumer_probe import (
    validate as validate_consumer,
)

SCHEMA = probe.ROOT / "schemas/contracts/v1/release/geoparquet_gdal_producer_observation.schema.json"


def _json(path: Path) -> Any:
    probe.regular(path)
    return json.loads(path.read_text(encoding="utf-8"))


def validate(source: Path, output: Path) -> dict[str, Any]:
    try:
        packet = _json(output / "manifest.json")
        schema = _json(SCHEMA)
        Draft202012Validator(schema).validate(packet)
        if probe.validate_source(source, source / "manifest.json").outcome != "PARTIAL":
            raise ValueError("source carrier bytes do not validate")
        prerequisite = _json(output / "consumer" / "manifest.json")
        if validate_consumer(source, output / "consumer" / "manifest.json").outcome != "PARTIAL":
            raise ValueError("consumer prerequisite does not validate")
        if packet["source_manifest_sha256"] != probe.digest(source / "manifest.json"):
            raise ValueError("source manifest digest mismatch")
        if packet["consumer_manifest_sha256"] != probe.digest(output / "consumer" / "manifest.json"):
            raise ValueError("consumer manifest digest mismatch")
        expected_toolchain = {**prerequisite["toolchain"], "pyarrow": "25.0.0",
                              "pyarrow_wheel_sha256": probe.consumer.PYARROW_WHEEL_SHA256}
        if pa.__version__ != "25.0.0" or packet["toolchain"] != expected_toolchain:
            raise ValueError("pinned toolchain mismatch")
        revision = probe.identity()
        if packet["revision"] != revision or not revision["clean"]:
            raise ValueError("source revision or input hash mismatch")
        if packet["governance"] != probe.GOVERNANCE:
            raise ValueError("governance boundary changed")
        execution = packet["execution"]
        original_source = Path(execution["source_root"])
        original_output = Path(execution["output_root"])
        if not original_source.is_absolute() or not original_output.is_absolute():
            raise ValueError("execution roots must be absolute")
        sources = _json(source / "manifest.json")["carriers"]
        if set(packet["cases"]) != set(probe.CASES):
            raise ValueError("six producer cases required")
        actual_cases = {}
        for name, (key, mode) in probe.CASES.items():
            source_name = sources[key]["path"]
            command = probe.writer_command(original_source, original_output, source_name, name, mode,
                                           execution["uid"], execution["gid"])
            writer = _json(output / f"{name}-write.command.json")
            if (writer["command"] != command or writer["returncode"] != 0
                    or writer.get("timeout_seconds") != probe.COMMAND_TIMEOUT_SECONDS):
                raise ValueError("writer command identity mismatch")
            for stream in ("stdout", "stderr"):
                path = output / f"{name}-write.{stream}.txt"
                probe.regular(path)
                if writer[f"{stream}_sha256"] != probe.digest(path):
                    raise ValueError("writer stream digest mismatch")
            _json(output / f"{name}-read.command.json")
            actual_cases[name] = {
                "source_key": key, "mode": mode, "writer": writer,
                "inspection": probe.inspect_carrier(output / "carriers" / f"{name}.parquet",
                                                     source / source_name, mode),
                "readback": probe.readback(output, name, probe.reader_command(original_output, name)),
            }
        # JSON booleans must not compare equal to numeric observations (False == 0 in Python).
        if json.dumps(packet["cases"], sort_keys=True) != json.dumps(actual_cases, sort_keys=True):
            raise ValueError("declared case differs from actual retained bytes")
        if packet["qualification"] != probe.qualification(actual_cases):
            raise ValueError("declared qualification differs from actual observations")
        return {"validation": "PASS", "qualification": packet["qualification"]}
    except Exception as error:
        # A bad/missing packet is an ERROR, never a compatibility HOLD or successful observation.
        return {"validation": "ERROR", "reason": f"{type(error).__name__}: {error}"}


def emit_bundle(source: Path, output: Path, *, marker: str = "KFM_GDAL_PRODUCER") -> None:
    """Retain binary carriers alongside the report in checksum-bound CI log chunks."""
    files = {}
    for label, root in (("source", source), ("producer", output)):
        for path in sorted(root.rglob("*")):
            if path.is_symlink():
                raise ValueError("symlink in observation bundle")
            if path.is_file():
                probe.regular(path)
                files[f"{label}/{path.relative_to(root).as_posix()}"] = base64.b64encode(path.read_bytes()).decode()
    payload = json.dumps(files, sort_keys=True, separators=(",", ":")).encode()
    if len(payload) > 10_000_000:
        raise ValueError("observation bundle exceeds fixed limit")
    compressed = gzip.compress(payload, mtime=0)
    encoded = base64.b64encode(compressed).decode()
    chunks = [encoded[i:i + 5000] for i in range(0, len(encoded), 5000)]
    print(f"{marker}_SHA256 {hashlib.sha256(compressed).hexdigest()} {len(compressed)}")
    for number, chunk in enumerate(chunks, 1):
        print(f"{marker}_BASE64 {number}/{len(chunks)} {chunk}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--emit-log", action="store_true")
    args = parser.parse_args()
    result = validate(args.source, args.output)
    print(json.dumps(result, sort_keys=True, separators=(",", ":")))
    if args.emit_log:
        emit_bundle(args.source, args.output)
    return 0 if result["validation"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
