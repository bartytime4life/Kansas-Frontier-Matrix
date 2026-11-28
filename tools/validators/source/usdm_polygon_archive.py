#!/usr/bin/env python3
"""Inspect a caller-supplied dated USDM polygon ZIP without network or extraction.

The deterministic diagnostics describe retained bytes, not source authenticity,
rights, observations, publication time, geometry validity or release authority.
"""

from __future__ import annotations

import argparse
from datetime import date
import hashlib
import io
import json
import math
from pathlib import Path, PurePosixPath
import re
import stat
import struct
from typing import Sequence
import xml.etree.ElementTree as ET
import zipfile
import zlib


MAX_ARCHIVE_BYTES = 8 * 1024 * 1024
MAX_EXPANDED_BYTES = 100 * 1024 * 1024
MAX_MEMBERS = 16
MAX_RECORDS = 100_000
MAX_XML_BYTES = 2 * 1024 * 1024
MAX_XML_NODES = 10_000
MAX_XML_DEPTH = 64
MAX_LITERALS = 64
REQUIRED_SUFFIXES = {".shp", ".shx", ".dbf", ".prj", ".shp.xml"}
OPTIONAL_SUFFIXES = {".cpg", ".sbn", ".sbx"}


class InspectionError(ValueError):
    """A bounded, public-safe diagnostic rather than an admission decision."""

    def __init__(self, code: str, exit_code: int = 1):
        super().__init__(code)
        self.code = code
        self.exit_code = exit_code


def _require(condition: bool, code: str) -> None:
    if not condition:
        raise InspectionError(code)


def _archive_bytes(path: Path) -> bytes:
    try:
        if path.is_symlink() or not path.is_file():
            raise InspectionError("USDM_INPUT_NOT_REGULAR_FILE", 2)
        with path.open("rb") as stream:
            raw = stream.read(MAX_ARCHIVE_BYTES + 1)
    except OSError as exc:
        raise InspectionError("USDM_INPUT_UNREADABLE", 2) from exc
    _require(0 < len(raw) <= MAX_ARCHIVE_BYTES, "USDM_ARCHIVE_SIZE_INVALID")
    return raw


def _members(raw: bytes, stem: str) -> dict[str, bytes]:
    members: dict[str, bytes] = {}
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            infos = archive.infolist()
            _require(0 < len(infos) <= MAX_MEMBERS, "USDM_MEMBER_COUNT_INVALID")
            total = 0
            for info in infos:
                name = PurePosixPath(info.filename)
                _require(
                    not info.is_dir()
                    and len(name.parts) == 1
                    and not name.is_absolute()
                    and ".." not in name.parts
                    and "\\" not in info.filename
                    and not stat.S_ISLNK(info.external_attr >> 16),
                    "USDM_MEMBER_PATH_INVALID",
                )
                _require(info.filename.startswith(stem), "USDM_MEMBER_LABEL_MISMATCH")
                suffix = info.filename[len(stem):]
                _require(
                    suffix in REQUIRED_SUFFIXES | OPTIONAL_SUFFIXES,
                    "USDM_MEMBER_UNSUPPORTED",
                )
                _require(suffix not in members, "USDM_MEMBER_DUPLICATE")
                _require(not info.flag_bits & 1, "USDM_MEMBER_ENCRYPTED")
                _require(
                    info.compress_type in {zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED},
                    "USDM_COMPRESSION_UNSUPPORTED",
                )
                total += info.file_size
                _require(total <= MAX_EXPANDED_BYTES, "USDM_EXPANDED_SIZE_EXCEEDED")
                if suffix == ".shp.xml":
                    _require(info.file_size <= MAX_XML_BYTES, "USDM_XML_SIZE_EXCEEDED")
                if suffix == ".prj":
                    _require(info.file_size <= 64 * 1024, "USDM_PRJ_SIZE_EXCEEDED")
                with archive.open(info) as stream:
                    data = stream.read(info.file_size + 1)
                _require(len(data) == info.file_size, "USDM_MEMBER_SIZE_MISMATCH")
                members[suffix] = data  # Reading the complete member verifies its CRC.
    except (
        zipfile.BadZipFile,
        OSError,
        RuntimeError,
        NotImplementedError,
        EOFError,
        UnicodeError,
        struct.error,
        zlib.error,
    ) as exc:
        raise InspectionError("USDM_ZIP_INVALID") from exc
    _require(REQUIRED_SUFFIXES <= members.keys(), "USDM_REQUIRED_MEMBER_MISSING")
    return members


def _shape_header(data: bytes) -> tuple[float, ...]:
    _require(len(data) >= 100, "USDM_SHAPE_HEADER_TRUNCATED")
    _require(struct.unpack_from(">I", data, 0)[0] == 9994, "USDM_SHAPE_CODE_INVALID")
    _require(
        struct.unpack_from(">I", data, 24)[0] * 2 == len(data),
        "USDM_SHAPE_LENGTH_INVALID",
    )
    _require(struct.unpack_from("<I", data, 28)[0] == 1000, "USDM_SHAPE_VERSION_INVALID")
    _require(struct.unpack_from("<I", data, 32)[0] == 5, "USDM_SHAPE_TYPE_UNSUPPORTED")
    bbox = struct.unpack_from("<4d", data, 36)
    _require(
        all(math.isfinite(value) for value in bbox)
        and bbox[0] <= bbox[2]
        and bbox[1] <= bbox[3],
        "USDM_BBOX_INVALID",
    )
    return bbox


def _shape_records(data: bytes) -> list[tuple[int, int]]:
    records: list[tuple[int, int]] = []
    offset = 100
    while offset < len(data):
        _require(len(records) < MAX_RECORDS, "USDM_RECORD_LIMIT_EXCEEDED")
        _require(offset + 8 <= len(data), "USDM_SHAPE_RECORD_TRUNCATED")
        number, words = struct.unpack_from(">II", data, offset)
        end = offset + 8 + 2 * words
        _require(
            number == len(records) + 1 and words >= 2 and end <= len(data),
            "USDM_SHAPE_RECORD_INVALID",
        )
        _require(
            struct.unpack_from("<I", data, offset + 8)[0] in {0, 5},
            "USDM_RECORD_TYPE_UNSUPPORTED",
        )
        records.append((offset // 2, words))
        offset = end
    _require(bool(records), "USDM_RECORD_SET_EMPTY")
    return records


def _dbf_header(data: bytes) -> tuple[int, list[dict[str, object]]]:
    _require(len(data) >= 33 and data[0] == 3, "USDM_DBF_HEADER_UNSUPPORTED")
    count = struct.unpack_from("<I", data, 4)[0]
    header, width = struct.unpack_from("<HH", data, 8)
    _require(
        33 <= header <= len(data)
        and (header - 33) % 32 == 0
        and data[header - 1] == 13
        and 0 < count <= MAX_RECORDS,
        "USDM_DBF_HEADER_INVALID",
    )
    expected = header + count * width
    _require(
        len(data) == expected or (len(data) == expected + 1 and data[-1] == 26),
        "USDM_DBF_LENGTH_INVALID",
    )
    fields = []
    names: set[str] = set()
    for offset in range(32, header - 1, 32):
        raw = data[offset:offset + 32]
        try:
            name = raw[:11].split(b"\0", 1)[0].decode("ascii")
        except UnicodeDecodeError as exc:
            raise InspectionError("USDM_DBF_FIELD_INVALID") from exc
        _require(
            bool(name) and name.lower() not in names and raw[16] > 0,
            "USDM_DBF_FIELD_INVALID",
        )
        names.add(name.lower())
        fields.append({
            "name": name,
            "type": chr(raw[11]),
            "width": raw[16],
            "decimals": raw[17],
        })
    _require(width == 1 + sum(f["width"] for f in fields), "USDM_DBF_WIDTH_INVALID")
    _require(
        any(
            f["name"] == "DM" and f["type"] == "N" and f["decimals"] == 0
            for f in fields
        ),
        "USDM_CLASSIFICATION_FIELD_UNSUPPORTED",
    )
    return count, fields


def _projection(data: bytes) -> dict[str, object]:
    try:
        text = data.decode("utf-8-sig").strip()
    except UnicodeDecodeError as exc:
        raise InspectionError("USDM_PRJ_ENCODING_UNSUPPORTED") from exc
    declaration = re.match(r'([A-Z_]+)\s*\[\s*"([^"\x00]+)"', text)
    _require(bool(declaration) and "\x00" not in text, "USDM_PRJ_DECLARATION_INVALID")
    assert declaration is not None
    return {
        "wkt_root": declaration.group(1),
        "declared_name": declaration.group(2),
        "declared_units": [
            list(value) for value in re.findall(
                r'UNIT\s*\[\s*"([^"\x00]+)"\s*,\s*([0-9.eE+-]+)', text
            )
        ],
        "wkt": text,
        "authority_code_inferred": False,
        "semantic_crs_validation_performed": False,
    }


def _xml_literals(data: bytes) -> dict[str, object]:
    try:
        text = data.decode("utf-8-sig")
        _require(
            "<!DOCTYPE" not in text.upper() and "<!ENTITY" not in text.upper(),
            "USDM_XML_DTD_DENIED",
        )
        root = ET.fromstring(text)
    except (UnicodeDecodeError, ET.ParseError) as exc:
        raise InspectionError("USDM_XML_INVALID") from exc
    stack = [(root, 1)]
    nodes = 0
    dates = []
    titles = []
    while stack:
        node, depth = stack.pop()
        nodes += 1
        _require(
            nodes <= MAX_XML_NODES and depth <= MAX_XML_DEPTH,
            "USDM_XML_COMPLEXITY_EXCEEDED",
        )
        stack.extend((child, depth + 1) for child in reversed(node))
        tag = node.tag.rsplit("}", 1)[-1]
        is_date = re.search("date|time", tag, re.I) or tag.lower() == "metd"
        if not is_date and tag.lower() not in {"title", "restitle"}:
            continue
        value = " ".join("".join(node.itertext()).split())
        _require(len(value) <= 512, "USDM_XML_LITERAL_TOO_LONG")
        if value:
            if is_date:
                dates.append({"tag": tag, "value": value})
            else:
                titles.append(value)
        _require(len(dates) + len(titles) <= MAX_LITERALS, "USDM_XML_LITERAL_LIMIT")
    return {"date_fields": dates, "title_fields": titles}


def inspect_archive(archive: Path, *, expected_sha256: str) -> dict[str, object]:
    """Return observations of exact retained bytes; never fetch or infer clocks."""
    if not isinstance(expected_sha256, str) or not re.fullmatch(
        r"[0-9a-fA-F]{64}", expected_sha256
    ):
        raise InspectionError("USDM_EXPECTED_HASH_INVALID", 2)
    archive = Path(archive)
    label = re.fullmatch(r"(USDM_(\d{8}))_M\.zip", archive.name)
    if not label:
        raise InspectionError("USDM_ARCHIVE_LABEL_INVALID", 2)
    raw_date = label.group(2)
    try:
        calendar_label = date(int(raw_date[:4]), int(raw_date[4:6]), int(raw_date[6:]))
    except ValueError as exc:
        raise InspectionError("USDM_ARCHIVE_LABEL_INVALID", 2) from exc
    raw = _archive_bytes(archive)
    digest = hashlib.sha256(raw).hexdigest()
    _require(digest == expected_sha256.lower(), "USDM_HASH_MISMATCH")
    members = _members(raw, label.group(1))
    bbox = _shape_header(members[".shp"])
    _require(_shape_header(members[".shx"]) == bbox, "USDM_INDEX_BBOX_MISMATCH")
    records = _shape_records(members[".shp"])
    index = members[".shx"]
    _require((len(index) - 100) % 8 == 0, "USDM_INDEX_LENGTH_INVALID")
    entries = [struct.unpack_from(">II", index, i) for i in range(100, len(index), 8)]
    _require(entries == records, "USDM_INDEX_RECORD_MISMATCH")
    count, fields = _dbf_header(members[".dbf"])
    _require(count == len(records), "USDM_RECORD_COUNT_MISMATCH")
    return {
        "status": "INSPECTED",
        "archive_name": archive.name,
        "filename_date_label": calendar_label.isoformat(),
        "input_sha256": digest,
        "input_bytes": len(raw),
        "zip_crc_verified": True,
        "members": [
            {
                "name": label.group(1) + suffix,
                "bytes": len(data),
                "sha256": hashlib.sha256(data).hexdigest(),
            }
            for suffix, data in sorted(members.items())
        ],
        "shape_type": 5,
        "native_bbox": list(bbox),
        "record_count": count,
        "raw_dbf_fields": fields,
        "projection_declaration": _projection(members[".prj"]),
        "embedded_metadata_literals": _xml_literals(members[".shp.xml"]),
        "not_established": [
            "source_authenticity", "rights_acceptance", "crs_semantics",
            "geometry_validity_and_coverage", "attribute_units",
            "source_valid_at", "published_at", "source_conditions",
        ],
        "effects": {
            "network": False, "extraction": False, "registry_write": False,
            "source_admission": False, "activation": False, "release": False,
        },
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--expected-sha256", required=True)
    args = parser.parse_args(argv)
    try:
        result = inspect_archive(args.archive, expected_sha256=args.expected_sha256)
    except InspectionError as exc:
        print(json.dumps({"status": "ERROR", "code": exc.code}, sort_keys=True))
        return exc.exit_code
    print(json.dumps(result, sort_keys=True, allow_nan=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
