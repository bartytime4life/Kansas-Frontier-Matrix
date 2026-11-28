"""Synthetic offline proof for exact-byte USDM archive inspection diagnostics."""

from __future__ import annotations

import hashlib
import io
import json
from pathlib import Path
import struct
import subprocess
import sys
import warnings
import zipfile

import pytest

from tools.validators.source import usdm_polygon_archive as inspector


ROOT = Path(__file__).resolve().parents[2]
TOOL = ROOT / "tools/validators/source/usdm_polygon_archive.py"
STEM = "USDM_20261124"
GEOGRAPHIC = 'GEOGCS["Synthetic geographic",UNIT["Degree",0.0174532925199433]]'
PROJECTED = 'PROJCS["Synthetic Albers",UNIT["Meter",1]]'


def _header(size: int, bbox=(-110.0, 30.0, -90.0, 45.0)) -> bytes:
    data = bytearray(100)
    struct.pack_into(">I", data, 0, 9994)
    struct.pack_into(">I", data, 24, size // 2)
    struct.pack_into("<II", data, 28, 1000, 5)
    struct.pack_into("<4d", data, 36, *bbox)
    return bytes(data)


def _dbf(count: int, name="DM") -> bytes:
    header = bytearray(65)
    header[0] = 3
    struct.pack_into("<IHH", header, 4, count, 65, 6)
    header[32:32 + len(name)] = name.encode("ascii")
    header[43] = ord("N")
    header[48] = 5
    header[-1] = 13
    return bytes(header) + b"     0" * count + b"\x1a"


def _components(count=2, wkt=GEOGRAPHIC) -> dict[str, bytes]:
    # Null-shape record bodies avoid introducing actual source conditions or
    # asserting polygon topology; the inspector only checks record structure.
    records = b"".join(
        struct.pack(">II", i + 1, 2) + struct.pack("<I", 0)
        for i in range(count)
    )
    index = b"".join(struct.pack(">II", 50 + i * 6, 2) for i in range(count))
    return {
        ".shp": _header(100 + len(records)) + records,
        ".shx": _header(100 + len(index)) + index,
        ".dbf": _dbf(count),
        ".prj": wkt.encode("utf-8"),
        ".shp.xml": (
            b"<metadata><title>Synthetic</title><CreaDate>20261124</CreaDate>"
            b"<CreaTime>16241300</CreaTime><pubdate>20261125</pubdate></metadata>"
        ),
    }


def _write(tmp_path, components=None, extra=()) -> tuple[Path, str]:
    components = _components() if components is None else components
    buffer = io.BytesIO()
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", UserWarning)  # Duplicate-name test only.
        with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_STORED) as archive:
            for suffix, data in components.items():
                archive.writestr(STEM + suffix, data)
            for name, data in extra:
                archive.writestr(name, data)
    raw = buffer.getvalue()
    path = tmp_path / (STEM + "_M.zip")
    path.write_bytes(raw)
    return path, hashlib.sha256(raw).hexdigest()


@pytest.mark.parametrize("wkt,name,unit", (
    (GEOGRAPHIC, "Synthetic geographic", "Degree"),
    (PROJECTED, "Synthetic Albers", "Meter"),
))
def test_reports_package_crs_without_assuming_a_universal_projection(
    tmp_path, wkt, name, unit
):
    archive, digest = _write(tmp_path, _components(wkt=wkt))
    before = sorted(tmp_path.iterdir())
    first = inspector.inspect_archive(archive, expected_sha256=digest)
    assert first == inspector.inspect_archive(archive, expected_sha256=digest)
    assert sorted(tmp_path.iterdir()) == before
    assert first["status"] == "INSPECTED"
    assert first["record_count"] == 2
    assert first["input_sha256"] == digest
    assert first["projection_declaration"]["declared_name"] == name
    assert first["projection_declaration"]["declared_units"][0][0] == unit
    assert first["projection_declaration"]["authority_code_inferred"] is False
    assert first["raw_dbf_fields"][0]["name"] == "DM"
    assert not any(first["effects"].values())


def test_metadata_edit_and_pubdate_literals_do_not_become_verified_clocks(tmp_path):
    archive, digest = _write(tmp_path)
    result = inspector.inspect_archive(archive, expected_sha256=digest)
    literals = result["embedded_metadata_literals"]["date_fields"]
    assert {"tag": "CreaDate", "value": "20261124"} in literals
    assert {"tag": "pubdate", "value": "20261125"} in literals
    assert "source_valid_at" in result["not_established"]
    assert "published_at" in result["not_established"]
    assert "published_at" not in result and "source_valid_at" not in result
    assert result["filename_date_label"] == "2026-11-24"


def test_hash_mismatch_is_rejected_before_archive_parsing(tmp_path):
    archive, _ = _write(tmp_path)
    archive.write_bytes(b"not even a ZIP")
    with pytest.raises(inspector.InspectionError, match="USDM_HASH_MISMATCH"):
        inspector.inspect_archive(archive, expected_sha256="0" * 64)


@pytest.mark.parametrize("name,code", (
    ("../outside.txt", "USDM_MEMBER_PATH_INVALID"),
    ("/outside.txt", "USDM_MEMBER_PATH_INVALID"),
    ("nested/outside.txt", "USDM_MEMBER_PATH_INVALID"),
    ("folder\\outside.txt", "USDM_MEMBER_PATH_INVALID"),
    ("USDM_20261117.prj", "USDM_MEMBER_LABEL_MISMATCH"),
    (STEM + ".py", "USDM_MEMBER_UNSUPPORTED"),
    (STEM + ".prj", "USDM_MEMBER_DUPLICATE"),
))
def test_ambiguous_or_unsupported_member_sets_fail(tmp_path, name, code):
    archive, digest = _write(tmp_path, extra=((name, b"untrusted"),))
    with pytest.raises(inspector.InspectionError, match=code):
        inspector.inspect_archive(archive, expected_sha256=digest)
    assert not (tmp_path.parent / "outside.txt").exists()


def test_missing_required_projection_is_rejected(tmp_path):
    parts = _components()
    del parts[".prj"]
    archive, digest = _write(tmp_path, parts)
    with pytest.raises(inspector.InspectionError, match="USDM_REQUIRED_MEMBER_MISSING"):
        inspector.inspect_archive(archive, expected_sha256=digest)


@pytest.mark.parametrize("case,code", (
    ("truncated_header", "USDM_SHAPE_HEADER_TRUNCATED"),
    ("declared_size", "USDM_SHAPE_LENGTH_INVALID"),
    ("shape_type", "USDM_SHAPE_TYPE_UNSUPPORTED"),
    ("record_size", "USDM_SHAPE_RECORD_INVALID"),
    ("index_offset", "USDM_INDEX_RECORD_MISMATCH"),
    ("dbf_count", "USDM_RECORD_COUNT_MISMATCH"),
    ("dbf_width", "USDM_DBF_WIDTH_INVALID"),
    ("missing_dm", "USDM_CLASSIFICATION_FIELD_UNSUPPORTED"),
    ("nonfinite_bbox", "USDM_BBOX_INVALID"),
    ("empty", "USDM_RECORD_SET_EMPTY"),
))
def test_inconsistent_binary_structure_fails(tmp_path, case, code):
    parts = _components()
    if case == "truncated_header":
        parts[".shp"] = parts[".shp"][:50]
    elif case in {"declared_size", "shape_type", "record_size", "nonfinite_bbox"}:
        shape = bytearray(parts[".shp"])
        if case == "declared_size":
            struct.pack_into(">I", shape, 24, 999)
        elif case == "shape_type":
            struct.pack_into("<I", shape, 32, 15)
        elif case == "record_size":
            struct.pack_into(">I", shape, 104, 99999)
        else:
            struct.pack_into("<d", shape, 36, float("nan"))
        parts[".shp"] = bytes(shape)
    elif case == "index_offset":
        index = bytearray(parts[".shx"])
        struct.pack_into(">I", index, 100, 51)
        parts[".shx"] = bytes(index)
    elif case == "dbf_count":
        parts[".dbf"] = _dbf(3)
    elif case == "dbf_width":
        table = bytearray(parts[".dbf"])
        table[48] = 6
        parts[".dbf"] = bytes(table)
    elif case == "missing_dm":
        parts[".dbf"] = _dbf(2, name="OTHER")
    else:
        parts = _components(count=0)
    archive, digest = _write(tmp_path, parts)
    with pytest.raises(inspector.InspectionError, match=code):
        inspector.inspect_archive(archive, expected_sha256=digest)


@pytest.mark.parametrize("xml,code", (
    (b'<!DOCTYPE x [<!ENTITY x SYSTEM "https://invalid.example/">]><x>&x;</x>',
     "USDM_XML_DTD_DENIED"),
    (b"<metadata><broken></metadata>", "USDM_XML_INVALID"),
    (("<metadata><title>" + "x" * 513 + "</title></metadata>").encode(),
     "USDM_XML_LITERAL_TOO_LONG"),
))
def test_metadata_does_not_trigger_entity_resolution_or_silent_truncation(
    tmp_path, xml, code
):
    parts = _components()
    parts[".shp.xml"] = xml
    archive, digest = _write(tmp_path, parts)
    with pytest.raises(inspector.InspectionError, match=code):
        inspector.inspect_archive(archive, expected_sha256=digest)


@pytest.mark.parametrize("constant,value,code", (
    ("MAX_ARCHIVE_BYTES", 100, "USDM_ARCHIVE_SIZE_INVALID"),
    ("MAX_EXPANDED_BYTES", 100, "USDM_EXPANDED_SIZE_EXCEEDED"),
    ("MAX_MEMBERS", 4, "USDM_MEMBER_COUNT_INVALID"),
    ("MAX_XML_BYTES", 8, "USDM_XML_SIZE_EXCEEDED"),
    ("MAX_XML_NODES", 2, "USDM_XML_COMPLEXITY_EXCEEDED"),
))
def test_bounded_work_limits_fail_explicitly(tmp_path, monkeypatch, constant, value, code):
    archive, digest = _write(tmp_path)
    monkeypatch.setattr(inspector, constant, value)
    with pytest.raises(inspector.InspectionError, match=code):
        inspector.inspect_archive(archive, expected_sha256=digest)


def test_crc_corruption_is_rejected_even_when_input_hash_matches(tmp_path):
    archive, _ = _write(tmp_path)
    raw = bytearray(archive.read_bytes())
    with zipfile.ZipFile(io.BytesIO(raw)) as package:
        info = package.infolist()[0]
    name_size, extra_size = struct.unpack_from("<HH", raw, info.header_offset + 26)
    raw[info.header_offset + 30 + name_size + extra_size + 44] ^= 1
    archive.write_bytes(raw)
    with pytest.raises(inspector.InspectionError, match="USDM_ZIP_INVALID"):
        inspector.inspect_archive(archive, expected_sha256=hashlib.sha256(raw).hexdigest())


def test_symlink_input_is_rejected(tmp_path):
    sub = tmp_path / "input"
    sub.mkdir()
    original, digest = _write(sub)
    link = tmp_path / original.name
    link.symlink_to(original)
    with pytest.raises(inspector.InspectionError, match="USDM_INPUT_NOT_REGULAR_FILE"):
        inspector.inspect_archive(link, expected_sha256=digest)


@pytest.mark.parametrize("case,code", (
    ("invalid_utf8_name", "USDM_ZIP_INVALID"),
    ("truncated_zip", "USDM_ZIP_INVALID"),
    ("symlink_member", "USDM_MEMBER_PATH_INVALID"),
    ("compression", "USDM_COMPRESSION_UNSUPPORTED"),
    ("projection_encoding", "USDM_PRJ_ENCODING_UNSUPPORTED"),
    ("projection_declaration", "USDM_PRJ_DECLARATION_INVALID"),
    ("invalid_calendar_label", "USDM_ARCHIVE_LABEL_INVALID"),
))
def test_unsupported_inputs_have_stable_diagnostics(tmp_path, case, code):
    parts = _components()
    if case == "projection_encoding":
        parts[".prj"] = b"\xff"
    elif case == "projection_declaration":
        parts[".prj"] = b"not a projection declaration"
    archive, digest = _write(tmp_path, parts)
    raw = bytearray(archive.read_bytes())
    if case in {"invalid_utf8_name", "compression", "symlink_member"}:
        central = raw.index(b"PK\x01\x02")
        if case == "invalid_utf8_name":
            struct.pack_into("<H", raw, central + 8, 0x800)
            raw[central + 46] = 0xff
        elif case == "compression":
            struct.pack_into("<H", raw, central + 10, 99)
        else:
            struct.pack_into("<I", raw, central + 38, 0o120777 << 16)
    elif case == "truncated_zip":
        raw = raw[:-30]
    elif case == "invalid_calendar_label":
        archive = archive.rename(tmp_path / "USDM_20260230_M.zip")
    archive.write_bytes(raw)
    digest = hashlib.sha256(raw).hexdigest()
    with pytest.raises(inspector.InspectionError, match=code):
        inspector.inspect_archive(archive, expected_sha256=digest)


def test_observed_metadata_and_inactive_candidate_share_exact_capture_identity():
    fixture = json.loads((ROOT / (
        "fixtures/connectors/drought_monitor/inspected_polygon_20261124.json"
    )).read_text())
    candidate = json.loads((ROOT / (
        "fixtures/contracts/v1/source/source_descriptor/valid/valid_usdm_inactive.json"
    )).read_text())
    expected = fixture["expected_facts"]
    capture = fixture["capture"]
    head = candidate["source_head"]
    assert head["method"] == "http_get"
    assert head["observed_at"] == capture["observed_at"]
    assert head["content_identity"]["content_sha256"] == expected["input_sha256"]
    assert head["content_identity"]["content_length"] == expected["input_bytes"]
    assert head["content_identity"]["source_head_uri"] == capture["final_url"]
    assert candidate["rights"]["last_verified_at"] is None
    assert candidate["rights"]["verified_by"] is None
    assert candidate["rights"]["rights_status"] == "unknown"
    assert candidate["connectors"]["activation_state"] == "disabled"
    assert candidate["lifecycle"]["registry_state"] == "proposed"
    assert candidate["release_state"] == "not_released"
    assert candidate["review_state"] == "needs_review"
    assert candidate["public_release"]["allowed"] is False
    assert not any(expected["effects"].values())


def test_cli_is_cwd_independent_and_emits_finite_errors(tmp_path):
    archive, digest = _write(tmp_path)
    commands = ((digest, 0, "INSPECTED"), ("0" * 64, 1, "ERROR"), ("bad", 2, "ERROR"))
    for expected_hash, exit_code, status in commands:
        result = subprocess.run(
            [sys.executable, str(TOOL), str(archive), "--expected-sha256", expected_hash],
            cwd=tmp_path, capture_output=True, text=True, check=False, timeout=20,
        )
        assert result.returncode == exit_code, result.stdout + result.stderr
        assert not result.stderr
        assert json.loads(result.stdout)["status"] == status
