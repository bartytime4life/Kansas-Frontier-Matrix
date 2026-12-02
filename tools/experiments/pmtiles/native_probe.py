"""Observe the existing synthetic PMTiles/MVT fixtures with GDAL, without release authority."""
from __future__ import annotations

import argparse
import base64
import gzip
import hashlib
import io
import json
import math
from pathlib import Path
import platform
import struct
import subprocess
import tarfile
import zlib

ROOT = Path(__file__).resolve().parents[3]
FIXTURES = ROOT / "packages/maplibre/tests/browser-fixture"
MANIFEST_SHA256 = "564f8370243751ec98d692d7e43881d6b33212e1c11ab5b46f16196d123944f2"
SOURCE_PATHS = (
    "tools/experiments/pmtiles/native_probe.py",
    "tools/experiments/pmtiles/README.md",
    "tests/release/test_pmtiles_native_probe.py",
    ".github/workflows/pmtiles-native-probe.yml",
    "data/receipts/generated/genrec-pmtiles-gdal-consumer-leaf-20261202.json",
    "tools/experiments/geoparquet/run_gdal_3_13_2_consumer_probe.py",
    "packages/maplibre/package.json",
    "packages/maplibre/tests/pmtiles-fixtures.test.ts",
    "packages/maplibre/tests/browser-fixture/generate-pmtiles.py",
    "packages/maplibre/tests/browser-fixture/pmtiles-archives.json",
    *(f"packages/maplibre/tests/browser-fixture/pmtiles-{name}.pmtiles"
      for name in ("base", "replacement", "empty", "malformed")),
)


def digest(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def regular_bytes(path: Path, limit: int = 2 * 1024 * 1024) -> bytes:
    if path.is_symlink() or not path.is_file() or path.stat().st_size > limit:
        raise ValueError("bounded regular file required")
    with path.open("rb") as stream:
        raw = stream.read(limit + 1)
    if len(raw) > limit:
        raise ValueError("file exceeds bound")
    return raw


def source(fixtures: Path) -> tuple[dict, dict[str, bytes]]:
    manifest = regular_bytes(fixtures / "pmtiles-archives.json")
    if digest(manifest) != MANIFEST_SHA256:
        raise ValueError("fixed synthetic manifest digest mismatch")
    spec = json.loads(manifest)
    files = {"pmtiles-archives.json": manifest}
    for row in spec["fixtures"]:
        raw = regular_bytes(fixtures / row["file"])
        if len(raw) != row["bytes"] or digest(raw) != row["sha256"]:
            raise ValueError("fixed synthetic archive digest mismatch")
        files[row["file"]] = raw
    return spec, files


def projected_point(point: list[int]) -> list[float]:
    """Independent z0, extent-4096 Web-Mercator conversion; no GDAL transform."""
    half = math.pi * 6378137
    return [(point[0] / 4096 * 2 - 1) * half,
            (1 - point[1] / 4096 * 2) * half]


def _gzip_member(raw: bytes) -> bytes:
    stream = io.BytesIO()
    # No filename or wall clock. Deflate bytes remain toolchain-dependent.
    with gzip.GzipFile(fileobj=stream, mode="wb", filename="", mtime=0,
                       compresslevel=9) as member:
        member.write(raw)
    return stream.getvalue()


def _varint(value: int) -> bytes:
    encoded = bytearray()
    while value >= 128:
        encoded.append((value & 127) | 128)
        value >>= 7
    encoded.append(value)
    return bytes(encoded)


def _damage_gzip(raw: bytes, kind: str | None) -> bytes:
    if kind == "crc":
        return raw[:-8] + bytes([raw[-8] ^ 1]) + raw[-7:]
    if kind == "truncated":
        return raw[:-4]
    return raw


def gzip_variants(original: bytes) -> tuple[dict[str, bytes], dict[str, str | None]]:
    """Repack the fixed one-entry z0 base, preserving metadata and MVT bytes."""
    fields = struct.unpack_from("<11Q", original, 8)
    metadata = original[fields[2]:fields[2] + fields[3]]
    tile = original[fields[6]:fields[6] + fields[7]]

    def archive(internal: bool, tile_gzip: bool, section: str | None = None,
                kind: str | None = None) -> bytes:
        tile_bytes = _gzip_member(tile) if tile_gzip else tile
        tile_bytes = _damage_gzip(tile_bytes, kind if section == "tile" else None)
        # One tile ID 0, run length 1, actual stored tile length, offset 0.
        root = b"\x01\x00\x01" + _varint(len(tile_bytes)) + b"\x01"
        root = _gzip_member(root) if internal else root
        root = _damage_gzip(root, kind if section == "root" else None)
        meta = _gzip_member(metadata) if internal else metadata
        meta = _damage_gzip(meta, kind if section == "metadata" else None)
        header = bytearray(original[:127])
        struct.pack_into("<11Q", header, 8, 127, len(root), 127 + len(root), len(meta),
                         fields[6], 0, fields[6], len(tile_bytes), 1, 1, 1)
        header[97] = 2 if internal else 1
        header[98] = 2 if tile_gzip else 1
        return (bytes(header) + root + meta).ljust(fields[6], b"\x00") + tile_bytes

    variants = {"gzip-internal": archive(True, False),
                "gzip-tile": archive(False, True),
                "gzip-both": archive(True, True)}
    faults: dict[str, str | None] = {name: None for name in variants}
    for section in ("root", "metadata", "tile"):
        for kind in ("crc", "truncated"):
            name = f"gzip-{section}-{kind}"
            variants[name] = archive(True, True, section, kind)
            faults[name] = section
    return variants, faults


def leaf_variants(original: bytes) -> tuple[dict[str, bytes], dict[str, str | None]]:
    """Route the fixed z0 tile through one leaf, retaining its decoded payload."""
    fields = struct.unpack_from("<11Q", original, 8)
    metadata = original[fields[2]:fields[2] + fields[3]]
    tile = original[fields[6]:fields[6] + fields[7]]

    def archive(internal: bool, tile_gzip: bool, fault: str | None = None) -> bytes:
        tile_bytes = _gzip_member(tile) if tile_gzip else tile
        # The leaf contains tile ID 0, run length 1 and tile-relative offset 0.
        leaf = b"\x01\x00\x01" + _varint(len(tile_bytes)) + b"\x01"
        leaf = _gzip_member(leaf) if internal else leaf
        leaf = _damage_gzip(leaf, fault)
        # Run length 0 makes the root entry a leaf pointer. Its length is the
        # stored (possibly damaged) leaf length; its offset is leaf-relative 0.
        root = b"\x01\x00\x00" + _varint(len(leaf)) + b"\x01"
        root = _gzip_member(root) if internal else root
        meta = _gzip_member(metadata) if internal else metadata
        leaf_offset = 127 + len(root) + len(meta)
        if leaf_offset + len(leaf) > fields[6]:
            raise ValueError("fixed leaf layout exceeds prefix space")
        header = bytearray(original[:127])
        struct.pack_into("<11Q", header, 8, 127, len(root), 127 + len(root), len(meta),
                         leaf_offset, len(leaf), fields[6], len(tile_bytes), 1, 1, 1)
        header[97] = 2 if internal else 1
        header[98] = 2 if tile_gzip else 1
        return (bytes(header) + root + meta + leaf).ljust(fields[6], b"\x00") + tile_bytes

    variants = {"leaf-uncompressed": archive(False, False),
                "leaf-internal-gzip": archive(True, False),
                "leaf-tile-gzip": archive(False, True),
                "leaf-both-gzip": archive(True, True)}
    faults: dict[str, str | None] = {name: None for name in variants}
    for kind in ("crc", "truncated"):
        name = f"leaf-gzip-{kind}"
        variants[name] = archive(True, True, kind)
        faults[name] = "leaf"
    return variants, faults


def gzip_integrity(raw: bytes, *, include_leaf: bool = False) -> dict[str, dict]:
    """Check the exact derived member bytes separately from GDAL's observation."""
    fields = struct.unpack_from("<8Q", raw, 8)
    sections = {"root": (*fields[:2], raw[97]),
                "metadata": (*fields[2:4], raw[97])}
    if include_leaf:
        sections["leaf"] = (*fields[4:6], raw[97])
    sections["tile"] = (*fields[6:8], raw[98])
    result = {}
    for name, (offset, length, compression) in sections.items():
        stored = raw[offset:offset + length]
        row = {"offset": offset, "bytes": length, "stored_sha256": digest(stored),
               "status": "NOT_COMPRESSED"}
        if compression == 2:
            try:
                decoded = gzip.decompress(stored)
                row.update(status="VALID", decoded_bytes=len(decoded),
                           decoded_sha256=digest(decoded))
            except (OSError, EOFError, zlib.error):
                row["status"] = "ERROR"
        result[name] = row
    return result


def observe(path: Path, expected: dict) -> dict:
    from osgeo import gdal, ogr

    errors: list[list[int]] = []
    result = {"file": path.name, "read_status": "ERROR", "driver": None,
              "layers": [], "diagnostics": errors}
    # A driver can emit CE_Failure yet return an empty iterator. Capture both
    # channels; a zero feature count alone is not successful empty decoding.
    gdal.PushErrorHandler(lambda level, code, _message: errors.append([level, code]))
    try:
        with gdal.ExceptionMgr(useExceptions=True), ogr.ExceptionMgr(useExceptions=True):
            with gdal.OpenEx(str(path), gdal.OF_VECTOR | gdal.OF_READONLY,
                             allowed_drivers=["PMTiles"]) as dataset:
                result["driver"] = dataset.GetDriver().ShortName
                result["metadata"] = dataset.GetMetadata()
                for layer in dataset:
                    crs = layer.GetSpatialRef()
                    rows = []
                    declared_count = layer.GetFeatureCount()
                    for feature in layer:
                        # Export retains Boolean fields and keeps GDAL's local
                        # feature id separate from the actual MVT id property.
                        rows.append(json.loads(feature.ExportToJson()))
                    result["layers"].append({
                        "name": layer.GetName(), "reported_feature_count": declared_count,
                        "epsg": crs.GetAuthorityCode(None) if crs else None,
                        "axis_mapping": crs.GetDataAxisToSRSAxisMapping() if crs else None,
                        "features": rows,
                    })
                result["read_status"] = "DECODED"
    except RuntimeError:
        result["read_status"] = "ERROR"
    finally:
        gdal.PopErrorHandler()

    layers = result["layers"]
    layer = layers[0] if len(layers) == 1 else {}
    rows = layer.get("features", [])
    wanted = expected["features"]
    actual_ids = [row.get("properties", {}).get("mvt_id") for row in rows]
    expected_ids = [row["id"] for row in wanted]
    identity_match = actual_ids == expected_ids
    mismatch_ids = []
    properties_match = identity_match
    geometry_match = identity_match
    for actual, reference in zip(rows, wanted):
        properties_match &= actual.get("properties") == {
            "mvt_id": reference["id"], **reference["properties"],
        }
        geometry = actual.get("geometry") or {}
        coordinates = geometry.get("coordinates", [])
        matches = (geometry.get("type") == "Point" and len(coordinates) == 2
                   and all(math.isclose(value, target, rel_tol=0, abs_tol=1e-7)
                           for value, target in zip(coordinates, projected_point(reference["tileCoordinate"]))))
        geometry_match &= matches
        if not matches:
            mismatch_ids.append(reference["id"])
    result["checks"] = {
        "read_completed": result["read_status"] == "DECODED",
        "no_driver_diagnostics": not errors,
        "layer_and_count": (len(layers) == 1 and layer.get("name") == "markers"
                            and layer.get("reported_feature_count") == len(wanted)
                            and len(rows) == len(wanted)),
        "crs_and_axis_order": layer.get("epsg") == "3857" and layer.get("axis_mapping") == [1, 2],
        "archive_metadata": result.get("metadata") == {
            "name": "Synthetic browser fixture", "version": expected["name"], "ZOOM_LEVEL": "0",
        },
        "mvt_identity": identity_match,
        "properties": properties_match,
        "projected_geometry": geometry_match,
    }
    result["coordinate_mismatch_ids"] = mismatch_ids
    result["semantic_match"] = all(result["checks"].values())
    return result


def run(output: Path, *, fixtures: Path = FIXTURES, require_version: str | None = None) -> dict:
    from osgeo import gdal

    version = gdal.VersionInfo("RELEASE_NAME")
    if require_version is not None and version != require_version:
        raise ValueError("required GDAL version is unavailable")
    if any(gdal.GetDriverByName(name) is None for name in ("PMTiles", "MVT")):
        raise ValueError("both native PMTiles and MVT drivers are required")
    spec, inputs = source(fixtures)
    resolved = output.resolve()
    if resolved.is_relative_to(ROOT) or resolved.is_relative_to(fixtures.resolve()):
        raise ValueError("output must be outside source and input directories")
    if output.is_symlink() or (output.exists() and (not output.is_dir() or any(output.iterdir()))):
        raise ValueError("new or empty non-symlink output directory required")
    output.mkdir(parents=True, exist_ok=True)
    for name, raw in inputs.items():
        (output / name).write_bytes(raw)
    references = {row["name"]: row for row in spec["fixtures"]}
    original = inputs["pmtiles-base.pmtiles"]
    needle = bytes.fromhex("09801e801f")  # First Point MoveTo: (1920, 1984).
    if original.count(needle) != 1:
        raise ValueError("fixed first-point encoding changed")
    shifted = bytearray(original)
    shifted[original.index(needle) + 1] += 2  # Change x from 1920 to 1921; same length.
    tile_offset = references["base"]["tileOffset"]
    mutations = {
        "truncated-header": original[:126],
        "truncated-tile": original[:-1],
        "bad-protobuf": original[:tile_offset] + b"\xff" + original[tile_offset + 1:],
        "shifted-point": bytes(shifted),
    }
    compressed, faults = gzip_variants(original)
    leaves, leaf_faults = leaf_variants(original)
    derived = {**mutations, **compressed, **leaves}
    for name, raw in derived.items():
        (output / f"{name}.pmtiles").write_bytes(raw)
    cases = {}
    for name in ("base", "replacement", "empty", "malformed"):
        expected = references[name] if name != "malformed" else references["base"]
        cases[name] = observe(output / references[name]["file"], expected)
    for name in mutations:
        cases[name] = observe(output / f"{name}.pmtiles", references["base"])
    compression_cases = {}
    for name, raw in compressed.items():
        compression_cases[name] = {
            "expected_damaged_section": faults[name],
            "member_integrity": gzip_integrity(raw),
            "native": observe(output / f"{name}.pmtiles", references["base"]),
        }
    leaf_cases = {}
    for name, raw in leaves.items():
        leaf_cases[name] = {
            "expected_damaged_section": leaf_faults[name],
            "member_integrity": gzip_integrity(raw, include_leaf=True),
            "native": observe(output / f"{name}.pmtiles", references["base"]),
        }
    recovered = observe(output / references["base"]["file"], references["base"])
    unchanged = all(regular_bytes(fixtures / name) == raw for name, raw in inputs.items())
    copied_unchanged = all(regular_bytes(output / name) == raw for name, raw in inputs.items())
    mutations_unchanged = all(regular_bytes(output / f"{name}.pmtiles") == raw
                            for name, raw in derived.items())
    checks = {
        "three_decoded_controls": all(cases[name]["semantic_match"] for name in ("base", "replacement", "empty")),
        "five_negative_controls": all(not cases[name]["semantic_match"] for name in ("malformed", *mutations)),
        "bad_magic_and_header_rejected": all(cases[name]["read_status"] == "ERROR" for name in ("malformed", "truncated-header")),
        "damaged_tiles_diagnosed": all(cases[name]["read_status"] == "ERROR" or cases[name]["diagnostics"] for name in ("truncated-tile", "bad-protobuf")),
        "one_coordinate_detected": (cases["shifted-point"]["coordinate_mismatch_ids"] == [101]
                                    and cases["shifted-point"]["checks"]["properties"]
                                    and cases["shifted-point"]["checks"]["no_driver_diagnostics"]),
        "same_process_recovery": recovered == cases["base"],
        "source_and_case_bytes_unchanged": unchanged and copied_unchanged and mutations_unchanged,
        "three_gzip_controls": all(row["native"]["semantic_match"]
                                   for row in compression_cases.values()
                                   if row["expected_damaged_section"] is None),
        "six_gzip_streams_rejected": all(
            not row["native"]["semantic_match"]
            and (row["native"]["read_status"] == "ERROR" or row["native"]["diagnostics"])
            for row in compression_cases.values() if row["expected_damaged_section"]),
        "gzip_fault_isolation": all(
            [part for part, member in row["member_integrity"].items()
             if member["status"] == "ERROR"]
            == ([row["expected_damaged_section"]] if row["expected_damaged_section"] else [])
            for row in compression_cases.values()),
        "four_leaf_controls": all(row["native"]["semantic_match"]
                                   for row in leaf_cases.values()
                                   if row["expected_damaged_section"] is None),
        "two_leaf_gzip_streams_rejected": all(
            not row["native"]["semantic_match"]
            and (row["native"]["read_status"] == "ERROR" or row["native"]["diagnostics"])
            for row in leaf_cases.values() if row["expected_damaged_section"]),
        "leaf_gzip_fault_isolation": all(
            [part for part, member in row["member_integrity"].items()
             if member["status"] == "ERROR"]
            == ([row["expected_damaged_section"]] if row["expected_damaged_section"] else [])
            for row in leaf_cases.values()),
    }
    report = {
        "profile": "kfm.synthetic-pmtiles-gdal-consumer.v1", "outcome": "PARTIAL",
        "authority": "NONE", "gdal": version, "checks_pass": all(checks.values()),
        "checks": checks, "cases": cases, "recovery": recovered,
        "gzip_cases": compression_cases,
        "leaf_cases": leaf_cases,
        "gzip_toolchain": {"python": platform.python_version(),
                           "zlib_build": zlib.ZLIB_VERSION,
                           "zlib_runtime": zlib.ZLIB_RUNTIME_VERSION,
                           "mtime": 0, "filename": "", "compression_level": 9},
        "input_sha256": {name: digest(raw) for name, raw in inputs.items()},
        "derived_sha256": {name: digest(raw) for name, raw in derived.items()},
        "limits": ["Points at z0 only; no general PMTiles or MVT conformance",
                   "Empty fixture has zero root entries: reader tolerance, not conformance to PMTiles v3 section 4.2",
                   "Gzip covers fixed single-member z0 controls only; deflate bytes are toolchain-dependent",
                   "Leaf coverage is one z0 tile in one leaf; no multi-leaf or mixed-root layout conformance",
                   "No HTTP/cache, other compression or production-source acceptance",
                   "GDAL feature ids are local; MVT identities are mvt_id properties",
                   "Independent human review and release acceptance remain pending"],
    }
    (output / "report.json").write_text(json.dumps(report, indent=2, sort_keys=True) + "\n")
    return report


def emit_packet(output: Path) -> None:
    """Retain bounded synthetic bytes with source and per-file checksum bindings."""
    if output.is_symlink():
        raise ValueError("packet root cannot be a symlink")
    files = {}
    for path in sorted(output.rglob("*")):
        if path.is_symlink():
            raise ValueError("packet symlink denied")
        if path.is_file():
            files[path.relative_to(output).as_posix()] = regular_bytes(path)
            if len(files) > 32:
                raise ValueError("packet file count exceeds bound")
    if not files or sum(map(len, files.values())) > 4 * 1024 * 1024:
        raise ValueError("packet size outside bound")
    git = lambda *args: subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()
    index = {"commit": git("rev-parse", "HEAD"), "tree": git("rev-parse", "HEAD^{tree}"),
             "clean": not git("status", "--porcelain", "--untracked-files=all"),
             "sources": {name: digest(regular_bytes(ROOT / name)) for name in SOURCE_PATHS},
             "files": {name: {"bytes": len(raw), "sha256": digest(raw)} for name, raw in files.items()}}
    files["packet-index.json"] = (json.dumps(index, indent=2, sort_keys=True) + "\n").encode()
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w") as archive:
        for name, raw in files.items():
            entry = tarfile.TarInfo(name); entry.size = len(raw); entry.mode = 0o644
            archive.addfile(entry, io.BytesIO(raw))
    packed = gzip.compress(buf.getvalue(), mtime=0)
    if len(packed) > 1024 * 1024:
        raise ValueError("compressed packet exceeds bound")
    encoded = base64.b64encode(packed).decode()
    print("KFM_PMTILES_NATIVE_PACKET_V1 sha256:" + digest(packed))
    for start in range(0, len(encoded), 100):
        print(encoded[start:start + 100])
    print("KFM_PMTILES_NATIVE_PACKET_END")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--fixtures", type=Path, default=FIXTURES)
    parser.add_argument("--require-version")
    parser.add_argument("--emit-packet", action="store_true")
    args = parser.parse_args()
    if args.emit_packet:
        emit_packet(args.output)
        return 0
    report = run(args.output, fixtures=args.fixtures, require_version=args.require_version)
    print(json.dumps({key: report[key] for key in ("profile", "outcome", "gdal", "checks_pass", "checks")}))
    return 0 if report["checks_pass"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
