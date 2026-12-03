#!/usr/bin/env python3
"""Replay the unchanged-page/false-bounds fixture and its native observations."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import pyarrow as pa
from jsonschema import Draft202012Validator

from tools.experiments.geoparquet import run_gdal_false_bounds_probe as probe
from tools.validators.release.validate_geoparquet_gdal_crs_observation import read_json
from tools.validators.release.validate_geoparquet_2_rc_gdal_consumer_probe import validate as validate_consumer
from tools.validators.release.validate_geoparquet_gdal_producer_observation import emit_bundle

SCHEMA = probe.common.ROOT / "schemas/contracts/v1/release/geoparquet_gdal_false_bounds_observation.schema.json"


def validate(root: Path) -> dict:
    source, output = root / "source", root / "reader"
    try:
        packet = read_json(output / "manifest.json")
        Draft202012Validator(read_json(SCHEMA)).validate(packet)
        if probe.common.validate_source(source, source / "manifest.json").outcome != "PARTIAL":
            raise ValueError("original carrier controls do not validate")
        prerequisite = read_json(output / "consumer" / "manifest.json")
        if validate_consumer(source, output / "consumer" / "manifest.json").outcome != "PARTIAL":
            raise ValueError("image and consumer controls do not validate")
        if (packet["source_manifest_sha256"] != probe.common.digest(source / "manifest.json")
                or packet["consumer_manifest_sha256"] != probe.common.digest(output / "consumer" / "manifest.json")):
            raise ValueError("control manifest digest mismatch")
        if packet["toolchain"] != {**prerequisite["toolchain"], "pyarrow": "25.0.0",
                                   "pyarrow_wheel_sha256": probe.common.consumer.PYARROW_WHEEL_SHA256}:
            raise ValueError("toolchain differs from authenticated controls")
        if pa.__version__ != "25.0.0":
            raise ValueError("exact inspector version required")
        revision = probe.common.identity(probe.SOURCE_PATHS)
        if packet["revision"] != revision or not revision["clean"]:
            raise ValueError("source revision/input binding changed")
        if packet["governance"] != probe.common.GOVERNANCE:
            raise ValueError("governance boundary changed")
        original_source = Path(packet["source_root"])
        if not original_source.is_absolute():
            raise ValueError("source execution root must be absolute")
        carriers, mutation = probe.inspect_sources(source)
        queries = {}
        for name in probe.CARRIERS:
            for query in probe.QUERIES:
                key = f"{name}--{query}"
                command = probe.query_command(original_source, name, query)
                response = probe.pruning.crs.command_record(output, key, command)
                queries[key] = probe.observe(carriers[name], query, response)
        for key, actual in (("carriers", carriers), ("mutation", mutation), ("queries", queries),
                            ("qualification", probe.qualification(queries)),
                            ("repair", probe.repair_observation(source, queries))):
            if json.dumps(packet[key], sort_keys=True) != json.dumps(actual, sort_keys=True):
                raise ValueError(f"declared {key} differ from actual retained bytes")
        qualifications = {}
        for field, flags in (("null_first", {"null_first": True}), ("null_last", {"null_last": True})):
            subdirectory = field.replace("_", "-")
            null_source = source / subdirectory
            null_carriers, null_mutation = probe.inspect_sources(null_source, **flags)
            null_queries = {}
            for name in probe.CARRIERS:
                for query in probe.NULL_FIRST_QUERIES:
                    key = f"{name}--{query}"
                    command = probe.query_command(original_source / subdirectory, name, query, **flags)
                    response = probe.pruning.crs.command_record(output, f"{subdirectory}--{key}", command)
                    null_queries[key] = probe.observe(null_carriers[name], query, response, **flags)
            actual_null = {"fixture": "all-" + subdirectory, "source_subdirectory": subdirectory,
                           "carriers": null_carriers, "mutation": null_mutation, "queries": null_queries,
                           "qualification": probe.qualification(null_queries),
                           "repair": probe.repair_observation(null_source, null_queries, **flags)}
            if json.dumps(packet[field], sort_keys=True) != json.dumps(actual_null, sort_keys=True):
                raise ValueError(f"declared all-{subdirectory} family differs from actual retained bytes")
            qualifications[field + "_qualification"] = packet[field]["qualification"]
            qualifications[field + "_repair_qualification"] = packet[field]["repair"]["qualification"]
        return {"validation": "PASS", "qualification": packet["qualification"],
                "repair_qualification": packet["repair"]["qualification"], **qualifications}
    except Exception as error:
        return {"validation": "ERROR", "reason": f"{type(error).__name__}: {error}"}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--emit-log", action="store_true")
    args = parser.parse_args()
    result = validate(args.root)
    print(json.dumps(result, sort_keys=True, separators=(",", ":")))
    if args.emit_log:
        emit_bundle(args.root / "source", args.root / "reader", marker="KFM_GDAL_FALSE_BOUNDS")
    return 0 if (result["validation"] == "PASS" and result["qualification"]["outcome"] != "ERROR"
                 and result["repair_qualification"]["outcome"] == "PARTIAL"
                 and result["null_first_qualification"]["outcome"] != "ERROR"
                 and result["null_first_repair_qualification"]["outcome"] == "PARTIAL"
                 and result["null_last_qualification"]["outcome"] != "ERROR"
                 and result["null_last_repair_qualification"]["outcome"] == "PARTIAL") else 1


if __name__ == "__main__":
    raise SystemExit(main())
