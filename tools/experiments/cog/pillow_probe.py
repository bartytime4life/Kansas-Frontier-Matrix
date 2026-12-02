"""Read the six fixed synthetic COG controls with Pillow's raw TIFF decoder.

This is an experimental consumer observation, not a general TIFF validator,
CRS interpreter, COG conformance report, or release decision.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
from pathlib import Path
import platform
import warnings

NAMES = ("valid.tif", "repeat.tif", "striped.tif", "bad-leader.tif",
         "bad-pixel.tif", "truncated.tif")
SIZES = ((1024, 1024), (512, 512), (256, 256))
LIMIT = 2 * 1024 * 1024


def digest(raw: bytes) -> str:
    return "sha256:" + hashlib.sha256(raw).hexdigest()


def regular_bytes(path: Path) -> bytes:
    if path.is_symlink() or not path.is_file() or path.stat().st_size > LIMIT:
        raise ValueError("bounded regular file required")
    with path.open("rb") as stream:
        raw = stream.read(LIMIT + 1)
    if len(raw) > LIMIT:
        raise ValueError("file exceeds bound")
    return raw


def reference_pixels(width: int) -> bytes:
    """Construct the declared categorical grid without a raster library."""
    if width not in (1024, 512, 256):
        raise ValueError("unsupported synthetic grid")
    factor = 1024 // width
    rows = []
    for row in range(width):
        y = row * factor
        rows.append(bytes(0 if x * factor < 64 and y < 64 else
                          1 + (x * factor // 4 + 3 * (y // 4)) % 251
                          for x in range(width)))
    return b"".join(rows)


def geotags_match(tags) -> bool:
    """Check fixed GeoTIFF declarations; do not perform a CRS transformation."""
    keys = tuple(tags.get(34735, ()))
    if len(keys) < 4 or keys[:3] != (1, 1, 0) or len(keys) != 4 + 4 * keys[3]:
        return False
    entries = [tuple(keys[i:i + 4]) for i in range(4, len(keys), 4)]
    if len({entry[0] for entry in entries}) != len(entries):
        return False
    return (
        tuple(tags.get(33550, ())) == (1 / 1024, 1 / 1024, 0.0)
        and tuple(tags.get(33922, ())) == (0.0, 0.0, 0.0, 0.0, 1.0, 0.0)
        and {(1024, 0, 1, 2), (1025, 0, 1, 1),
             (2048, 0, 1, 4326), (2054, 0, 1, 9102)} <= set(entries)
    )


def observe(path: Path) -> dict:
    from PIL import Image, ImageFile, TiffImagePlugin

    if ImageFile.LOAD_TRUNCATED_IMAGES or TiffImagePlugin.READ_LIBTIFF:
        raise ValueError("strict raw TIFF configuration required")
    raw = regular_bytes(path)
    result = {"bytes": len(raw), "sha256": digest(raw), "levels": [],
              "byte_ranges": [], "byte_ranges_within_file": True,
              "base_geotags_match": False, "error": None, "warning_count": 0}
    if raw[:4] not in (b"II*\x00", b"MM\x00*"):
        result["error"] = "CLASSIC_TIFF_REQUIRED"
        return result
    with warnings.catch_warnings(record=True) as caught:
        warnings.simplefilter("always")
        try:
            with Image.open(io.BytesIO(raw), formats=["TIFF"]) as image:
                for level in range(4):
                    try:
                        image.seek(level)
                    except EOFError:
                        break
                    if level >= 3 or image.size != SIZES[level] or image.mode != "L":
                        result["error"] = "FIXED_PROFILE_REQUIRED"
                        break
                    tags = image.tag_v2
                    if tags.get(259) != 1 or not image.tile or image.use_load_libtiff:
                        result["error"] = "RAW_DECODER_REQUIRED"
                        break
                    codecs = sorted({tile[0] for tile in image.tile})
                    if codecs != ["raw"]:
                        result["error"] = "RAW_DECODER_REQUIRED"
                        break
                    tiled = 324 in tags
                    block = (tags.get(322), tags.get(323)) if tiled else (image.width, tags.get(278))
                    if not all(isinstance(n, int) and 0 < n <= 1024 for n in block):
                        result["error"] = "FIXED_PROFILE_REQUIRED"
                        break
                    offsets = tuple(tags.get(324 if tiled else 273, ()))
                    lengths = tuple(tags.get(325 if tiled else 279, ()))
                    columns = (image.width + block[0] - 1) // block[0]
                    rows = (image.height + block[1] - 1) // block[1]
                    if len(offsets) != len(lengths) or len(offsets) != columns * rows or len(offsets) > 512:
                        result["error"] = "FIXED_PROFILE_REQUIRED"
                        break
                    for index, (offset, length) in enumerate(zip(offsets, lengths)):
                        in_file = offset > 0 and length > 0 and offset + length <= len(raw)
                        result["byte_ranges_within_file"] &= in_file
                        result["byte_ranges"].append({"level": level, "block": [index % columns, index // columns],
                                                      "offset": offset, "bytes": length})
                    if level == 0:
                        result["base_geotags_match"] = geotags_match(tags)
                    item = {"size": list(image.size), "block": list(block), "tiled": tiled,
                            "decoder_names": codecs, "uses_libtiff": bool(image.use_load_libtiff),
                            "nodata_tag_matches": tags.get(42113) == "0",
                            "read_error": None, "samples_exact": False,
                            "decoded_sha256": None, "different_pixels": None}
                    try:
                        image.load()
                        actual = image.tobytes()
                        expected = reference_pixels(image.width)
                        item.update(decoded_sha256=digest(actual), samples_exact=actual == expected,
                                    different_pixels=sum(a != b for a, b in zip(actual, expected))
                                    + abs(len(actual) - len(expected)))
                    except OSError:
                        item["read_error"] = "TIFF_PIXEL_READ_ERROR"
                    result["levels"].append(item)
        except (OSError, ValueError, SyntaxError):
            result["error"] = "TIFF_READ_ERROR"
        result["warning_count"] = len(caught)
    return result


def matches_expected(cases: dict) -> bool:
    if set(cases) != set(NAMES):
        return False
    for name, case in cases.items():
        levels = case["levels"]
        if case["error"] or case["warning_count"] or not case["base_geotags_match"]:
            return False
        if len(levels) != (1 if name == "striped.tif" else 3):
            return False
        if case["byte_ranges_within_file"] != (name != "truncated.tif"):
            return False
        for index, level in enumerate(levels):
            if not level["nodata_tag_matches"] or level["decoder_names"] != ["raw"] or level["uses_libtiff"]:
                return False
            if level["size"] != list(SIZES[index]) or level["tiled"] != (name != "striped.tif"):
                return False
            if name != "striped.tif" and level["block"] != [256, 256]:
                return False
            truncated = name == "truncated.tif" and index == 0
            changed = name == "bad-pixel.tif" and index == 0
            if level["read_error"] != ("TIFF_PIXEL_READ_ERROR" if truncated else None):
                return False
            if level["samples_exact"] != (not truncated and not changed):
                return False
            if level["different_pixels"] != (None if truncated else int(changed)):
                return False
    return cases["valid.tif"]["sha256"] == cases["repeat.tif"]["sha256"]


def run(input_dir: Path, output: Path, require_version: str | None = None) -> dict:
    from PIL import Image

    if require_version is not None and Image.__version__ != require_version:
        raise ValueError("Pillow version mismatch")
    if input_dir.is_symlink() or not input_dir.is_dir() or output.is_symlink() or output.exists():
        raise ValueError("existing regular input directory and new report path required")
    before = {name: digest(regular_bytes(input_dir / name)) for name in NAMES}
    cases = {name: observe(input_dir / name) for name in NAMES}
    # Reopen the same valid file after all negative controls, in the same process.
    recovery = observe(input_dir / "valid.tif") == cases["valid.tif"]
    unchanged = before == {name: digest(regular_bytes(input_dir / name)) for name in NAMES}
    report = {"experiment": "synthetic-cog-pillow-consumer-v1", "pillow_version": Image.__version__,
              "python_version": platform.python_version(), "cases": cases,
              "same_process_recovery": recovery, "inputs_unchanged": unchanged,
              "expected_results_match": matches_expected(cases) and recovery and unchanged,
              "acceptance": "PARTIAL",
              "limits": ["fixed uncompressed classic-TIFF Byte fixture", "raw GeoTIFF declarations only",
                         "no GDAL mask or CRS transformation parity", "no COG layout validation",
                         "no independent human review, source admission or release authority"]}
    with output.open("x", encoding="utf-8") as stream:
        stream.write(json.dumps(report, indent=2, sort_keys=True) + "\n")
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--require-version")
    args = parser.parse_args(argv)
    try:
        report = run(args.input, args.output, args.require_version)
    except (OSError, ValueError):
        print(json.dumps({"error": "PILLOW_PROBE_INPUT_OR_OUTPUT_INVALID"}))
        return 1
    print(json.dumps(report, sort_keys=True))
    return 0 if report["expected_results_match"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
