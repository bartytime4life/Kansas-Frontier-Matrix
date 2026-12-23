"""Observe real synthetic COG bytes; this experiment grants no release authority."""
from __future__ import annotations

import argparse
import base64
import gzip
import hashlib
import io
import json
from pathlib import Path
import subprocess
import tarfile

SIZE = 1024
BLOCK = 256
FACTORS = (2, 4)
TRANSFORM = (0.0, 1 / SIZE, 0.0, 1.0, 0.0, -1 / SIZE)
OPTIONS = (
    "COMPRESS=NONE", "BLOCKSIZE=256", "OVERVIEW_COUNT=2",
    "RESAMPLING=NEAREST", "BIGTIFF=NO", "NUM_THREADS=1",
)
# Format, samples, metadata/overviews/masks, and byte bounds are separate.
# The upstream truncation result is observed, not assumed: local 3.10.3 reports
# clean structure even though the last tile extends beyond the file.
EXPECTED = {
    "valid.tif": (True, True, True, True),
    "repeat.tif": (True, True, True, True),
    "striped.tif": (False, True, False, True),
    "bad-leader.tif": (False, True, True, True),
    "bad-pixel.tif": (True, False, True, True),
    "truncated.tif": (None, False, False, False),
}
ROOT = Path(__file__).resolve().parents[3]
SOURCE_PATHS = (
    "tools/experiments/cog/native_probe.py",
    "tools/experiments/cog/README.md",
    "tests/release/test_cog_native_probe.py",
    ".github/workflows/cog-native-probe.yml",
    "data/receipts/generated/genrec-cog-native-proof-20261201.json",
    "tools/experiments/geoparquet/run_gdal_3_13_2_consumer_probe.py",
    "tools/experiments/cog/pillow_probe.py",
    "tools/experiments/cog/pillow-consumer.md",
    "tests/release/test_cog_pillow_probe.py",
    "data/receipts/generated/genrec-cog-pillow-consumer-20261201.json",
    "pipelines/domains/soil/crop_casma_tiles/requirements-tiles.lock",
    "pipelines/domains/soil/crop_casma_tiles/requirements-tiles.txt",
    "tools/ci/install_python_ci.py",
    "tools/ci/kfm_no_network/sitecustomize.py",
)


def pixels(factor: int = 1) -> bytes:
    """Known categorical cells are constant within aligned 4-by-4 squares."""
    return bytes(
        0 if x * factor < 64 and y * factor < 64
        else 1 + ((x * factor // 4) + 3 * (y * factor // 4)) % 251
        for y in range(SIZE // factor) for x in range(SIZE // factor)
    )


def digest(raw: bytes) -> str:
    return "sha256:" + hashlib.sha256(raw).hexdigest()


def regular_bytes(path: Path, limit: int = 2 * 1024 * 1024) -> bytes:
    if path.is_symlink() or not path.is_file() or path.stat().st_size > limit:
        raise ValueError("bounded regular file required")
    with path.open("rb") as stream:
        raw = stream.read(limit + 1)
    if len(raw) > limit:
        raise ValueError("file exceeds bound")
    return raw


def build(output: Path) -> None:
    from osgeo import gdal, osr

    if output.is_symlink() or (output.exists() and any(output.iterdir())):
        raise ValueError("a new or empty non-symlink output directory is required")
    output.mkdir(parents=True, exist_ok=True)
    gdal.UseExceptions()
    with gdal.GetDriverByName("MEM").Create("", SIZE, SIZE, 1, gdal.GDT_Byte) as source:
        source.SetGeoTransform(TRANSFORM)
        crs = osr.SpatialReference()
        crs.ImportFromEPSG(4326)
        crs.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
        source.SetSpatialRef(crs)
        band = source.GetRasterBand(1)
        band.SetNoDataValue(0)
        band.WriteRaster(0, 0, SIZE, SIZE, pixels())
        for name in ("valid.tif", "repeat.tif"):
            with gdal.GetDriverByName("COG").CreateCopy(
                str(output / name), source, options=list(OPTIONS),
            ):
                pass
        with gdal.GetDriverByName("GTiff").CreateCopy(
            str(output / "striped.tif"), source, options=["COMPRESS=NONE", "TILED=NO"],
        ):
            pass
    raw = regular_bytes(output / "valid.tif")
    with gdal.Open(str(output / "valid.tif")) as ds:
        band = ds.GetRasterBand(1)
        offset = int(band.GetMetadataItem("BLOCK_OFFSET_0_0", "TIFF"))
        assert band.GetBlockSize() == [BLOCK, BLOCK]
        assert int(band.GetMetadataItem("BLOCK_SIZE_0_0", "TIFF")) == BLOCK * BLOCK
    assert 4 <= offset < len(raw) - BLOCK * BLOCK
    leader = bytearray(raw)
    leader[offset - 4] ^= 1
    (output / "bad-leader.tif").write_bytes(leader)
    changed = bytearray(raw)
    # An interior uncompressed pixel leaves all tile leaders/trailers intact.
    changed[offset + 128 * BLOCK + 128] ^= 1
    (output / "bad-pixel.tif").write_bytes(changed)
    (output / "truncated.tif").write_bytes(raw[:-16])


def tiff_byte_ranges(ds, size: int) -> tuple[list[dict], bool]:
    band = ds.GetRasterBand(1)
    bands = [band] + [band.GetOverview(i) for i in range(band.GetOverviewCount())]
    ranges = []
    within = True
    for level, item in enumerate(bands):
        width, height = item.GetBlockSize()
        for y in range((item.YSize + height - 1) // height):
            for x in range((item.XSize + width - 1) // width):
                if len(ranges) >= 512:
                    return ranges, False
                offset = item.GetMetadataItem(f"BLOCK_OFFSET_{x}_{y}", "TIFF")
                count = item.GetMetadataItem(f"BLOCK_SIZE_{x}_{y}", "TIFF")
                if offset is None or count is None:
                    return ranges, False
                offset, count = int(offset), int(count)
                ranges.append({"level": level, "block": [x, y], "offset": offset, "bytes": count})
                if offset <= 0 or count <= 0 or offset + count > size:
                    within = False
    return ranges, bool(ranges) and within


def observe(path: Path, native_cli: bool = False) -> dict:
    from osgeo import gdal, osr
    from osgeo_utils.samples.validate_cloud_optimized_geotiff import (
        ValidateCloudOptimizedGeoTIFFException, validate,
    )

    raw = regular_bytes(path)
    gdal.UseExceptions()
    gdal.PushErrorHandler("CPLQuietErrorHandler")
    result = {"path": path.name, "bytes": len(raw), "sha256": digest(raw)}
    try:
        try:
            warnings, errors, details = validate(str(path), full_check=True)
        except (RuntimeError, ValidateCloudOptimizedGeoTIFFException):
            warnings, errors, details = [], ["TIFF_VALIDATION_READ_ERROR"], {}
        result["validation"] = {
            "warnings": warnings, "errors": errors, "details": details,
            "strict_clean": not warnings and not errors,
        }
        result["samples_exact"] = False
        result["metadata_overviews_masks_exact"] = False
        result["byte_ranges_within_file"] = False
        result["byte_ranges"] = []
        try:
            with gdal.Open(str(path)) as ds:
                band = ds.GetRasterBand(1)
                reference = osr.SpatialReference()
                reference.ImportFromEPSG(4326)
                reference.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
                result["byte_ranges"], result["byte_ranges_within_file"] = tiff_byte_ranges(ds, len(raw))
                result["metadata"] = {
                    "size": [ds.RasterXSize, ds.RasterYSize],
                    "bands": ds.RasterCount, "type": gdal.GetDataTypeName(band.DataType),
                    "transform": list(ds.GetGeoTransform()),
                    "crs_matches_epsg4326": bool(ds.GetSpatialRef().IsSame(reference)),
                    "data_axis_mapping": ds.GetSpatialRef().GetDataAxisToSRSAxisMapping(),
                    "nodata": band.GetNoDataValue(), "block": band.GetBlockSize(),
                    "overview_sizes": [
                        [band.GetOverview(i).XSize, band.GetOverview(i).YSize]
                        for i in range(band.GetOverviewCount())
                    ],
                }
                expected_metadata = {
                    "size": [SIZE, SIZE], "bands": 1, "type": "Byte",
                    "transform": list(TRANSFORM), "crs_matches_epsg4326": True,
                    "data_axis_mapping": [2, 1],
                    "nodata": 0, "block": [BLOCK, BLOCK],
                    "overview_sizes": [[SIZE // f, SIZE // f] for f in FACTORS],
                }
                result["samples_exact"] = band.ReadRaster() == pixels()
                mask = bytes(0 if value == 0 else 255 for value in pixels())
                metadata_ok = result["metadata"] == expected_metadata
                masks_ok = band.GetMaskBand().ReadRaster() == mask
                overview_checks = []
                if band.GetOverviewCount() == len(FACTORS):
                    for i, factor in enumerate(FACTORS):
                        overview = band.GetOverview(i)
                        expected = pixels(factor)
                        expected_mask = bytes(0 if value == 0 else 255 for value in expected)
                        overview_checks.append({
                            "factor": factor, "samples_exact": overview.ReadRaster() == expected,
                            "mask_exact": overview.GetMaskBand().ReadRaster() == expected_mask,
                            "nodata_exact": overview.GetNoDataValue() == 0,
                        })
                result["overview_checks"] = overview_checks
                result["metadata_overviews_masks_exact"] = metadata_ok and masks_ok and all(
                    row["samples_exact"] and row["mask_exact"] and row["nodata_exact"]
                    for row in overview_checks
                )
        except RuntimeError:
            result["raster_read_error"] = "TIFF_RASTER_READ_ERROR"
    finally:
        gdal.PopErrorHandler()
    result["native_cli"] = {"state": "NOT_RUN"}
    if native_cli:
        command = ["gdal", "driver", "cog", "validate", "--full-check=yes", str(path)]
        completed = subprocess.run(command, capture_output=True, text=True, timeout=60, check=False)
        result["native_cli"] = {
            "state": "EXECUTED", "arguments": command[:-1] + [path.name],
            "exit_code": completed.returncode,
            "stdout": completed.stdout.replace(str(path), path.name),
            "stderr": completed.stderr.replace(str(path), path.name),
        }
    return result


def matches_expected(cases: dict, native_cli: bool) -> bool:
    if set(cases) != set(EXPECTED):
        return False
    for name, expected in EXPECTED.items():
        case = cases[name]
        actual = (case["validation"]["strict_clean"], case["samples_exact"],
                  case["metadata_overviews_masks_exact"], case["byte_ranges_within_file"])
        if any(want is not None and got != want for got, want in zip(actual, expected)):
            return False
        if native_cli:
            cli = case["native_cli"]
            if cli["state"] != "EXECUTED":
                return False
            # GDAL allows warnings with exit zero; preserve that distinction.
            if (cli["exit_code"] == 0) != (not case["validation"]["errors"]):
                return False
    return cases["valid.tif"]["sha256"] == cases["repeat.tif"]["sha256"]


def run(output: Path, require_version: str | None = None, native_cli: bool = False) -> dict:
    from osgeo import gdal

    version = gdal.VersionInfo("RELEASE_NAME")
    if require_version is not None and version != require_version:
        raise ValueError("GDAL version mismatch")
    build(output)
    cases = {name: observe(output / name, native_cli) for name in EXPECTED}
    report = {
        "experiment": "synthetic-cog-native-proof-v1", "gdal_version": version,
        "creation_options": list(OPTIONS), "native_cli_requested": native_cli,
        "cases": cases, "expected_results_match": matches_expected(cases, native_cli),
        "acceptance": "PARTIAL",
        "limits": ["single GDAL engine family", "no HTTP serving proof", "no complete OGC class mapping",
                   "no source admission, independent review or release authority"],
    }
    (output / "report.json").write_text(json.dumps(report, indent=2, sort_keys=True) + "\n")
    return report


def emit_packet(output: Path) -> None:
    """Emit bounded synthetic QA bytes and immutable source bindings in job logs."""
    if output.is_symlink():
        raise ValueError("packet root cannot be a symlink")
    files = {}
    for path in sorted(output.rglob("*")):
        if path.is_symlink():
            raise ValueError("packet symlink denied")
        if path.is_file():
            files[path.relative_to(output).as_posix()] = regular_bytes(path)
            if len(files) > 64:
                raise ValueError("packet file count exceeds bound")
    if not files or sum(map(len, files.values())) > 12 * 1024 * 1024:
        raise ValueError("packet size outside bound")
    git = lambda *args: subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()
    index = {
        "commit": git("rev-parse", "HEAD"), "tree": git("rev-parse", "HEAD^{tree}"),
        "clean": not git("status", "--porcelain", "--untracked-files=all"),
        "sources": {name: digest(regular_bytes(ROOT / name)) for name in SOURCE_PATHS},
        "files": {name: {"bytes": len(raw), "sha256": digest(raw)} for name, raw in files.items()},
    }
    files["packet-index.json"] = (json.dumps(index, indent=2, sort_keys=True) + "\n").encode()
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w") as archive:
        for name, raw in files.items():
            info = tarfile.TarInfo(name)
            info.size = len(raw)
            info.mode = 0o644
            archive.addfile(info, io.BytesIO(raw))
    packed = gzip.compress(buf.getvalue(), mtime=0)
    if len(packed) > 2 * 1024 * 1024:
        raise ValueError("compressed packet exceeds bound")
    encoded = base64.b64encode(packed).decode()
    print("KFM_COG_NATIVE_PACKET_V1 " + digest(packed))
    for start in range(0, len(encoded), 100):
        print(encoded[start:start + 100])
    print("KFM_COG_NATIVE_PACKET_END")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--require-version")
    parser.add_argument("--native-cli", action="store_true")
    parser.add_argument("--emit-packet", action="store_true")
    args = parser.parse_args()
    if args.emit_packet:
        emit_packet(args.output)
        return 0
    report = run(args.output, args.require_version, args.native_cli)
    print(json.dumps(report, sort_keys=True))
    return 0 if report["expected_results_match"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
