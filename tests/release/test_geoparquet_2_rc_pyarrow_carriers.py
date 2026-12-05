from __future__ import annotations

import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

try:
    from tools.experiments.geoparquet import generate_pyarrow_25_carriers as generator
    from tools.experiments.geoparquet.generate_pyarrow_25_carriers import generate
except ModuleNotFoundError as exc:
    if exc.name != "pyarrow":
        raise
    # The PyArrow 25 lock is CPython 3.12-only. Its dedicated workflows assert
    # the install before running this module; other interpreters skip it.
    raise unittest.SkipTest(
        "PyArrow 25 carriers run with the CPython 3.12 geoparquet-pyarrow-25 lock"
    ) from exc
from tools.validators.release.validate_geoparquet_2_rc_pyarrow_carriers import (
    EXPECTED_REASONS,
    validate,
)
import pyarrow as pa
import pyarrow.parquet as pq


VALIDATOR = "tools.validators.release.validate_geoparquet_2_rc_pyarrow_carriers"
CARRIER_KEYS = ("geoparquet_1_1", "geoparquet_2_rc_geometry")
MALFORMED_CASES = (
    "missing_geometry", "missing_feature_id", "missing_geo",
    "invalid_geo_json", "invalid_geo_utf8", "geo_null", "geo_array", "geo_scalar",
    "columns_missing", "columns_null", "columns_array", "columns_scalar",
    "geometry_metadata_missing", "geometry_metadata_null",
    "geometry_metadata_array", "geometry_metadata_scalar", "deep_geo_json",
)
NATIVE_CRS_CONFLICTS = (
    "EPSG:3857", "srid:0", {"id": {"authority": "EPSG", "code": 3857}},
    {}, '{"private_fixture_marker":', '[]',
    ' {"id":{"authority":"EPSG","code":3857}}',
)
LABEL_CASES = ("missing", "altered", "null", "wrong_type", "reordered")
PROVENANCE_FIELDS = (b"kfm.source", b"kfm.correction_identity")
PROVENANCE_CASES = ("missing", "altered", "empty")
WKB_DIGEST_CASES = ("altered", "reordered", "null_replaced", "false_null", "all_null", "invalid_text")


GEOMETRY_METADATA_FIELDS = ("primary_column", "encoding", "geometry_types")
GEOMETRY_METADATA_CASES = ("missing", "null", "wrong_type", "conflict", "empty")


def changed_geometry_metadata_carrier(root: Path, key: str, field: str, case: str) -> dict[str, bytes]:
    """Keep the fixed rows while rebinding a changed inline geometry declaration."""
    manifest = generate(root)
    originals = {path.name: path.read_bytes() for path in root.iterdir()}
    path = root / manifest["carriers"][key]["path"]
    with pq.ParquetFile(path) as file:
        table = file.read(use_threads=False)
    metadata = dict(table.schema.metadata)
    geo = json.loads(metadata[b"geo"])
    geometry = geo["columns"]["geometry"]
    owner = geo if field == "primary_column" else geometry
    if case == "missing":
        owner.pop(field)
    elif case == "extra":
        geo["fixture_note"] = geometry["fixture_note"] = "retained-review-control"
    elif case == "null":
        owner[field] = None
    elif case == "wrong_type":
        owner[field] = "Point" if field == "geometry_types" else ["private_fixture_marker"]
    elif case == "conflict":
        owner[field] = ["Polygon"] if field == "geometry_types" else "private_fixture_marker"
    elif case == "empty":
        owner[field] = [] if field == "geometry_types" else ""
    else:
        raise AssertionError(case)
    metadata[b"geo"] = json.dumps(geo).encode("utf-8")
    generator._write(table.replace_schema_metadata(metadata), path)
    version = "1.1.0" if key == "geoparquet_1_1" else "2.0.0-rc.1"
    manifest["carriers"][key] = generator._carrier_summary(path, version)
    (root / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    with pq.ParquetFile(path) as file:
        actual = file.read(use_threads=False)
        geometry = actual.column("geometry").combine_chunks()
        storage = geometry.storage if isinstance(geometry, pa.ExtensionArray) else geometry
        assert actual.column("feature_id").to_pylist() == list(generator.IDS)
        assert actual.column("label").to_pylist() == list(generator.LABELS)
        assert storage.to_pylist() == list(generator.GEOMETRIES)
    return originals


def changed_wkb_digest_manifest(root: Path, case: str) -> dict[str, bytes]:
    manifest = generate(root)
    originals = {path.name: path.read_bytes() for path in root.iterdir()}
    hashes = manifest["expected_semantics"]["geometry_wkb_sha256"]
    if case == "altered":
        hashes[0] = "sha256:" + "0" * 64
    elif case == "reordered":
        hashes[0], hashes[1] = hashes[1], hashes[0]
    elif case == "null_replaced":
        hashes[2] = "sha256:" + hashlib.sha256(b"").hexdigest()
    elif case == "false_null":
        hashes[0] = None
    elif case == "all_null":
        hashes[:] = [None] * 4
    elif case == "invalid_text":
        hashes[0] = "private_fixture_marker"
    else:
        raise AssertionError(case)
    (root / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    return originals


def rewrite_first_geometry(root: Path, manifest: dict, key: str) -> None:
    path = root / manifest["carriers"][key]["path"]
    with pq.ParquetFile(path) as file:
        table = file.read(use_threads=False)
    geometry = table.column("geometry").combine_chunks()
    values = [generator.GEOMETRIES[1], *generator.GEOMETRIES[1:]]
    replacement = pa.array(values, type=pa.binary())
    if isinstance(geometry, pa.ExtensionArray):
        replacement = pa.ExtensionArray.from_storage(geometry.type, replacement)
    table = table.set_column(table.schema.get_field_index("geometry"), "geometry", replacement)
    generator._write(table, path)
    version = "1.1.0" if key == "geoparquet_1_1" else "2.0.0-rc.1"
    manifest["carriers"][key] = generator._carrier_summary(path, version)


def changed_provenance_carrier(root: Path, key: str, field: bytes, case: str) -> dict[str, bytes]:
    """Keep readable geometry and labels while changing a fixed provenance value."""
    manifest = generate(root)
    originals = {path.name: path.read_bytes() for path in root.iterdir()}
    path = root / manifest["carriers"][key]["path"]
    with pq.ParquetFile(path) as file:
        table = file.read(use_threads=False)
    metadata = dict(table.schema.metadata)
    if case == "missing":
        metadata.pop(field)
    elif case == "extra":
        metadata[b"unrelated.fixture.note"] = b"retained-review-control"
    else:
        metadata[field] = b"private_fixture_marker" if case == "altered" else b""
    generator._write(table.replace_schema_metadata(metadata), path)
    version = "1.1.0" if key == "geoparquet_1_1" else "2.0.0-rc.1"
    manifest["carriers"][key] = generator._carrier_summary(path, version)
    (root / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    with pq.ParquetFile(path) as file:
        actual = file.read(use_threads=False)
        geometry = actual.column("geometry").combine_chunks()
        storage = geometry.storage if isinstance(geometry, pa.ExtensionArray) else geometry
        assert actual.column("feature_id").to_pylist() == list(generator.IDS)
        assert actual.column("label").to_pylist() == list(generator.LABELS)
        assert storage.to_pylist() == list(generator.GEOMETRIES)
    return originals


def changed_label_carrier(root: Path, key: str, case: str) -> dict[str, bytes]:
    """Bind readable carriers with unchanged identities and WKB, but wrong labels."""
    manifest = generate(root)
    originals = {path.name: path.read_bytes() for path in root.iterdir()}
    entry = manifest["carriers"][key]
    path = root / entry["path"]
    with pq.ParquetFile(path) as file:
        table = file.read(use_threads=False)
    if case == "missing":
        table = table.drop(["label"])
    else:
        values = {
            "altered": ["private_fixture_marker", *generator.LABELS[1:]],
            "null": [None, *generator.LABELS[1:]],
            "wrong_type": [1, 2, 3, 4],
            "reordered": list(reversed(generator.LABELS)),
        }[case]
        table = table.set_column(table.schema.get_field_index("label"), "label", pa.array(values))
    generator._write(table, path)
    version = "1.1.0" if key == "geoparquet_1_1" else "2.0.0-rc.1"
    manifest["carriers"][key] = generator._carrier_summary(path, version)
    (root / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    with pq.ParquetFile(path) as file:
        actual = file.read(use_threads=False)
        geometry = actual.column("geometry").combine_chunks()
        storage = geometry.storage if isinstance(geometry, pa.ExtensionArray) else geometry
        assert actual.column("feature_id").to_pylist() == list(generator.IDS)
        assert storage.to_pylist() == list(generator.GEOMETRIES)
    return originals


def native_crs_carrier(root: Path, crs, *, edges: str = "planar"):
    """Bind real native metadata while leaving the inline CRS84 claim intact."""
    manifest = generate(root)
    originals = {path.name: path.read_bytes() for path in root.iterdir()}
    path = root / generator.RC_NAME
    with pq.ParquetFile(path) as file:
        table = file.read(use_threads=False)
    geometry = pa.ExtensionArray.from_storage(
        generator.GeoArrowWkbType({"crs": crs, "edges": edges}),
        pa.array(generator.GEOMETRIES, type=pa.binary()),
    )
    table = table.set_column(table.schema.get_field_index("geometry"), "geometry", geometry)
    generator._write(table, path)
    manifest["carriers"]["geoparquet_2_rc_geometry"] = generator._carrier_summary(
        path, "2.0.0-rc.1"
    )
    (root / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    with pq.ParquetFile(path) as file:
        column = file.schema.column(file.schema.names.index("geometry"))
        logical = json.loads(column.logical_type.to_json())
    return originals, logical


def malformed_carrier(root: Path, key: str, case: str) -> dict[str, bytes]:
    """Write real readable Parquet, retaining a schema-valid manifest and digest."""
    manifest = generate(root)
    originals = {path.name: path.read_bytes() for path in root.iterdir()}
    entry = manifest["carriers"][key]
    path = root / entry["path"]
    table = pq.read_table(path)
    if case in {"missing_geometry", "missing_feature_id"}:
        table = table.drop([case.removeprefix("missing_")])
    else:
        metadata = dict(table.schema.metadata)
        raw_values = {
            "invalid_geo_json": b'{"private_fixture_marker":',
            "invalid_geo_utf8": b"\xffprivate_fixture_marker",
            "geo_null": b"null", "geo_array": b"[]", "geo_scalar": b"42",
            "deep_geo_json": b"[" * 2000 + b"0" + b"]" * 2000,
        }
        if case == "missing_geo":
            metadata.pop(b"geo")
        elif case in raw_values:
            metadata[b"geo"] = raw_values[case]
        else:
            geo = json.loads(metadata[b"geo"])
            if case.startswith("columns_"):
                owner, name = geo, "columns"
            else:
                owner, name = geo["columns"], "geometry"
            kind = case.rsplit("_", 1)[1]
            if kind == "missing":
                owner.pop(name)
            else:
                owner[name] = {"null": None, "array": [], "scalar": "private_fixture_marker"}[kind]
            metadata[b"geo"] = json.dumps(geo).encode("utf-8")
        table = table.replace_schema_metadata(metadata)
    pq.write_table(table, path, version="2.6", compression="NONE", use_dictionary=False,
                   write_statistics=True, row_group_size=2, store_schema=True,
                   write_page_checksum=True)
    # Prove the rejection concerns the profile, not a corrupt Parquet container
    # or a stale digest. Keep the other manifest declarations as negative controls.
    pq.read_table(path)
    entry["sha256"] = f"sha256:{hashlib.sha256(path.read_bytes()).hexdigest()}"
    entry["size_bytes"] = path.stat().st_size
    (root / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    return originals


class GeoParquet2RcPyArrowCarrierProbeTests(unittest.TestCase):
    def test_extent_and_identity_follow_carrier_bytes(self) -> None:
        cases = (
            ({"bbox": [30, 40, 31, 41]}, None, ["GEOMETRY_BBOX_MISMATCH"]),
            ({"bbox": [0, 0, 1, 2]}, None, ["GEOMETRY_BBOX_MISMATCH"]),
            ({"bbox": [1, 0, -1, 2]}, None, ["GEOMETRY_BBOX_MISMATCH"]),  # excludes origin
            ({"bbox": [-1, False, 1, 2]}, None, ["GEOMETRY_BBOX_MISMATCH"]),
            ({"bbox": None}, None, ["GEOMETRY_BBOX_MISMATCH"]),
            ({"bbox": [-1, 0, 0, 1, 2, 3]}, None, ["GEOMETRY_BBOX_MISMATCH"]),
            ({}, pa.float64(), ["IDENTITY_MISMATCH"]),
            ({}, pa.decimal128(10, 0), ["IDENTITY_MISMATCH"]),
            ({"bbox": [30, 40, 31, 41]}, pa.float64(), ["GEOMETRY_BBOX_MISMATCH", "IDENTITY_MISMATCH"]),
            ({"bbox": [-1, 0.0, 1.0, 2]}, pa.int32(), []),
            ({"bbox": [-180, -90, 180, 90]}, pa.uint64(), []),
            ({"bbox": [0, 0, -1, 2]}, None, []),  # wrapped extent contains all three points
        )
        for key, version in zip(CARRIER_KEYS, ("1.1.0", "2.0.0-rc.1"), strict=True):
            with tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                manifest = generate(root)
                manifest_path = root / "manifest.json"
                path = root / manifest["carriers"][key]["path"]
                with pq.ParquetFile(path) as file:
                    original = file.read(use_threads=False)
                for properties, id_type, reasons in cases:
                    with self.subTest(key=key, properties=properties, id_type=id_type):
                        metadata = dict(original.schema.metadata)
                        geo = json.loads(metadata[b"geo"])
                        geo["columns"]["geometry"].update(properties)
                        metadata[b"geo"] = json.dumps(geo).encode()
                        table = original.replace_schema_metadata(metadata)
                        if id_type is not None:
                            index = table.schema.get_field_index("feature_id")
                            table = table.set_column(index, "feature_id", pa.array(generator.IDS, type=id_type))
                        generator._write(table, path)
                        manifest["carriers"][key] = generator._carrier_summary(path, version)
                        manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
                        result = validate(root, manifest_path)
                        self.assertEqual(result.outcome, "ERROR" if reasons else "PARTIAL")
                        self.assertEqual(result.reason_codes, tuple(reasons) if reasons else EXPECTED_REASONS)

    def test_geometry_metadata_api_rejects_and_recovers(self) -> None:
        for key in CARRIER_KEYS:
            for field in GEOMETRY_METADATA_FIELDS:
                for case in GEOMETRY_METADATA_CASES:
                    with self.subTest(carrier=key, field=field, case=case), tempfile.TemporaryDirectory() as temp:
                        root = Path(temp)
                        originals = changed_geometry_metadata_carrier(root, key, field, case)
                        before = {path.name: path.read_bytes() for path in root.iterdir()}
                        self.assertEqual(validate(root, root / "manifest.json").as_dict(), {
                            "outcome": "ERROR", "reason_codes": ["GEOMETRY_METADATA_MISMATCH"],
                        })
                        self.assertEqual(before, {path.name: path.read_bytes() for path in root.iterdir()})
                        for name, raw in originals.items():
                            (root / name).write_bytes(raw)
                        self.assertEqual(validate(root, root / "manifest.json").as_dict(), {
                            "outcome": "PARTIAL", "reason_codes": list(EXPECTED_REASONS),
                        })

    def test_geometry_metadata_cli_refuses_without_input_diagnostics(self) -> None:
        for key in CARRIER_KEYS:
            for field in GEOMETRY_METADATA_FIELDS:
                for case in GEOMETRY_METADATA_CASES:
                    with self.subTest(carrier=key, field=field, case=case), tempfile.TemporaryDirectory() as temp:
                        root = Path(temp)
                        changed_geometry_metadata_carrier(root, key, field, case)
                        before = {path.name: path.read_bytes() for path in root.iterdir()}
                        result = subprocess.run(
                            [sys.executable, "-m", VALIDATOR, "--root", str(root),
                             "--manifest", str(root / "manifest.json")],
                            cwd=Path(__file__).resolve().parents[2], capture_output=True,
                            text=True, timeout=30, check=False,
                        )
                        self.assertEqual(result.returncode, 1, (result.stdout, result.stderr))
                        self.assertEqual(result.stderr, "")
                        self.assertEqual(json.loads(result.stdout), {
                            "outcome": "ERROR", "reason_codes": ["GEOMETRY_METADATA_MISMATCH"],
                        })
                        self.assertEqual(before, {path.name: path.read_bytes() for path in root.iterdir()})

    def test_geometry_metadata_keeps_prior_digest_findings(self) -> None:
        for key in CARRIER_KEYS:
            with self.subTest(carrier=key), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                changed_geometry_metadata_carrier(root, key, "encoding", "conflict")
                path = root / "manifest.json"
                manifest = json.loads(path.read_text())
                manifest["carriers"][key]["sha256"] = "sha256:" + "0" * 64
                path.write_text(json.dumps(manifest), encoding="utf-8")
                self.assertEqual(validate(root, path).as_dict(), {
                    "outcome": "ERROR",
                    "reason_codes": ["CARRIER_DECLARATION_MISMATCH", "CARRIER_DIGEST_MISMATCH",
                                     "GEOMETRY_METADATA_MISMATCH"],
                })

    def test_geometry_metadata_extra_properties_remain_partial(self) -> None:
        for key in CARRIER_KEYS:
            with self.subTest(carrier=key), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                changed_geometry_metadata_carrier(root, key, "geometry_types", "extra")
                before = {path.name: path.read_bytes() for path in root.iterdir()}
                self.assertEqual(validate(root, root / "manifest.json").as_dict(), {
                    "outcome": "PARTIAL", "reason_codes": list(EXPECTED_REASONS),
                })
                self.assertEqual(before, {path.name: path.read_bytes() for path in root.iterdir()})


    def test_declared_wkb_digests_api_reject_and_recover(self) -> None:
        for case in WKB_DIGEST_CASES:
            with self.subTest(case=case), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                originals = changed_wkb_digest_manifest(root, case)
                before = {path.name: path.read_bytes() for path in root.iterdir()}
                self.assertEqual(validate(root, root / "manifest.json").as_dict(), {
                    "outcome": "ERROR", "reason_codes": ["WKB_DIGEST_DECLARATION_MISMATCH"],
                })
                self.assertEqual(before, {path.name: path.read_bytes() for path in root.iterdir()})
                self.assertEqual({k: v for k, v in before.items() if k.endswith(".parquet")},
                                 {k: v for k, v in originals.items() if k.endswith(".parquet")})
                (root / "manifest.json").write_bytes(originals["manifest.json"])
                self.assertEqual(validate(root, root / "manifest.json").as_dict(), {
                    "outcome": "PARTIAL", "reason_codes": list(EXPECTED_REASONS),
                })

    def test_declared_wkb_digests_cli_are_finite(self) -> None:
        for case in WKB_DIGEST_CASES:
            with self.subTest(case=case), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                changed_wkb_digest_manifest(root, case)
                before = {path.name: path.read_bytes() for path in root.iterdir()}
                result = subprocess.run(
                    [sys.executable, "-m", VALIDATOR, "--root", str(root),
                     "--manifest", str(root / "manifest.json")],
                    cwd=Path(__file__).resolve().parents[2], capture_output=True,
                    text=True, timeout=30, check=False,
                )
                self.assertEqual(result.returncode, 1, (result.stdout, result.stderr))
                self.assertEqual(result.stderr, "")
                self.assertEqual(json.loads(result.stdout), {
                    "outcome": "ERROR", "reason_codes": ["WKB_DIGEST_DECLARATION_MISMATCH"],
                })
                self.assertEqual(before, {path.name: path.read_bytes() for path in root.iterdir()})

    def test_declared_wkb_digests_keep_prior_digest_findings(self) -> None:
        for key in CARRIER_KEYS:
            with self.subTest(carrier=key), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                changed_wkb_digest_manifest(root, "altered")
                path = root / "manifest.json"
                manifest = json.loads(path.read_text())
                manifest["carriers"][key]["sha256"] = "sha256:" + "0" * 64
                path.write_text(json.dumps(manifest), encoding="utf-8")
                self.assertEqual(validate(root, path).as_dict(), {
                    "outcome": "ERROR", "reason_codes": [
                        "CARRIER_DECLARATION_MISMATCH", "CARRIER_DIGEST_MISMATCH",
                        "WKB_DIGEST_DECLARATION_MISMATCH",
                    ],
                })

    def test_wkb_digests_compare_each_actual_carrier(self) -> None:
        for key in CARRIER_KEYS:
            with self.subTest(carrier=key), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                manifest = generate(root)
                rewrite_first_geometry(root, manifest, key)
                path = root / "manifest.json"
                path.write_text(json.dumps(manifest), encoding="utf-8")
                self.assertEqual(validate(root, path).as_dict(), {
                    "outcome": "ERROR", "reason_codes": ["WKB_DIGEST_DECLARATION_MISMATCH", "WKB_MISMATCH"],
                })

    def test_matching_wkb_digests_cannot_override_fixed_geometry(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            manifest = generate(root)
            for key in CARRIER_KEYS:
                rewrite_first_geometry(root, manifest, key)
            hashes = manifest["expected_semantics"]["geometry_wkb_sha256"]
            hashes[0] = hashes[1]
            path = root / "manifest.json"
            path.write_text(json.dumps(manifest), encoding="utf-8")
            self.assertEqual(validate(root, path).as_dict(), {
                "outcome": "ERROR", "reason_codes": ["WKB_MISMATCH"],
            })

    def test_provenance_api_rejects_changes_and_recovers(self) -> None:
        for key in CARRIER_KEYS:
            for field in PROVENANCE_FIELDS:
                for case in PROVENANCE_CASES:
                    with self.subTest(carrier=key, field=field, case=case), tempfile.TemporaryDirectory() as temp:
                        root = Path(temp)
                        originals = changed_provenance_carrier(root, key, field, case)
                        before = {path.name: path.read_bytes() for path in root.iterdir()}
                        result = validate(root, root / "manifest.json")
                        self.assertEqual(result.as_dict(), {
                            "outcome": "ERROR", "reason_codes": ["PROVENANCE_METADATA_MISMATCH"],
                        })
                        self.assertEqual(before, {path.name: path.read_bytes() for path in root.iterdir()})
                        for name, raw in originals.items():
                            (root / name).write_bytes(raw)
                        self.assertEqual(validate(root, root / "manifest.json").as_dict(), {
                            "outcome": "PARTIAL", "reason_codes": list(EXPECTED_REASONS),
                        })

    def test_provenance_cli_rejects_changes_without_input_diagnostics(self) -> None:
        for key in CARRIER_KEYS:
            for field in PROVENANCE_FIELDS:
                for case in PROVENANCE_CASES:
                    with self.subTest(carrier=key, field=field, case=case), tempfile.TemporaryDirectory() as temp:
                        root = Path(temp)
                        changed_provenance_carrier(root, key, field, case)
                        before = {path.name: path.read_bytes() for path in root.iterdir()}
                        result = subprocess.run(
                            [sys.executable, "-m", VALIDATOR, "--root", str(root),
                             "--manifest", str(root / "manifest.json")],
                            cwd=Path(__file__).resolve().parents[2], capture_output=True,
                            text=True, timeout=30, check=False,
                        )
                        self.assertEqual(result.returncode, 1, (result.stdout, result.stderr))
                        self.assertEqual(result.stderr, "")
                        self.assertEqual(json.loads(result.stdout), {
                            "outcome": "ERROR", "reason_codes": ["PROVENANCE_METADATA_MISMATCH"],
                        })
                        self.assertEqual(before, {path.name: path.read_bytes() for path in root.iterdir()})

    def test_provenance_mismatch_preserves_prior_digest_findings(self) -> None:
        for key in CARRIER_KEYS:
            with self.subTest(carrier=key), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                changed_provenance_carrier(root, key, b"kfm.correction_identity", "altered")
                path = root / "manifest.json"
                manifest = json.loads(path.read_text())
                manifest["carriers"][key]["sha256"] = "sha256:" + "0" * 64
                path.write_text(json.dumps(manifest), encoding="utf-8")
                result = validate(root, path)
                self.assertEqual(result.outcome, "ERROR")
                self.assertEqual(result.reason_codes, (
                    "CARRIER_DECLARATION_MISMATCH", "CARRIER_DIGEST_MISMATCH", "PROVENANCE_METADATA_MISMATCH",
                ))

    def test_provenance_does_not_reject_unrelated_metadata(self) -> None:
        for key in CARRIER_KEYS:
            with self.subTest(carrier=key), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                changed_provenance_carrier(root, key, b"kfm.source", "extra")
                before = {path.name: path.read_bytes() for path in root.iterdir()}
                self.assertEqual(validate(root, root / "manifest.json").as_dict(), {
                    "outcome": "PARTIAL", "reason_codes": list(EXPECTED_REASONS),
                })
                self.assertEqual(before, {path.name: path.read_bytes() for path in root.iterdir()})

    def test_labels_api_rejects_changes_and_recovers(self) -> None:
        for key in CARRIER_KEYS:
            for case in LABEL_CASES:
                with self.subTest(carrier=key, case=case), tempfile.TemporaryDirectory() as temp:
                    root = Path(temp)
                    originals = changed_label_carrier(root, key, case)
                    before = {path.name: path.read_bytes() for path in root.iterdir()}
                    result = validate(root, root / "manifest.json")
                    reason = "CARRIER_UNREADABLE" if case == "missing" else "LABEL_MISMATCH"
                    self.assertEqual(result.as_dict(), {"outcome": "ERROR", "reason_codes": [reason]})
                    self.assertEqual(before, {path.name: path.read_bytes() for path in root.iterdir()})
                    for name, raw in originals.items():
                        (root / name).write_bytes(raw)
                    recovered = validate(root, root / "manifest.json")
                    self.assertEqual(recovered.as_dict(), {
                        "outcome": "PARTIAL", "reason_codes": list(EXPECTED_REASONS),
                    })

    def test_labels_cli_rejects_changes_without_input_diagnostics(self) -> None:
        for key in CARRIER_KEYS:
            for case in LABEL_CASES:
                with self.subTest(carrier=key, case=case), tempfile.TemporaryDirectory() as temp:
                    root = Path(temp)
                    changed_label_carrier(root, key, case)
                    before = {path.name: path.read_bytes() for path in root.iterdir()}
                    result = subprocess.run(
                        [sys.executable, "-m", VALIDATOR, "--root", str(root),
                         "--manifest", str(root / "manifest.json")],
                        cwd=Path(__file__).resolve().parents[2], capture_output=True,
                        text=True, timeout=30, check=False,
                    )
                    reason = "CARRIER_UNREADABLE" if case == "missing" else "LABEL_MISMATCH"
                    self.assertEqual(result.returncode, 1, (result.stdout, result.stderr))
                    self.assertEqual(result.stderr, "")
                    self.assertEqual(json.loads(result.stdout), {
                        "outcome": "ERROR", "reason_codes": [reason],
                    })
                    self.assertEqual(before, {path.name: path.read_bytes() for path in root.iterdir()})

    def test_labels_mismatch_preserves_prior_digest_findings(self) -> None:
        for key in CARRIER_KEYS:
            with self.subTest(carrier=key), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                changed_label_carrier(root, key, "altered")
                manifest_path = root / "manifest.json"
                manifest = json.loads(manifest_path.read_text())
                manifest["carriers"][key]["sha256"] = "sha256:" + "0" * 64
                manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
                result = validate(root, manifest_path)
                self.assertEqual(result.outcome, "ERROR")
                self.assertEqual(result.reason_codes, (
                    "CARRIER_DECLARATION_MISMATCH", "CARRIER_DIGEST_MISMATCH", "LABEL_MISMATCH",
                ))

    def test_generated_carriers_validate_as_partial(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            generate(root)
            result = validate(root, root / "manifest.json")
        self.assertEqual(result.outcome, "PARTIAL")
        self.assertEqual(result.reason_codes, EXPECTED_REASONS)

    def test_cli_valid_control_emits_partial(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            generate(root)
            before = {path.name: path.read_bytes() for path in root.iterdir()}
            result = subprocess.run(
                [sys.executable, "-m", VALIDATOR, "--root", str(root),
                 "--manifest", str(root / "manifest.json")],
                cwd=Path(__file__).resolve().parents[2], capture_output=True,
                text=True, timeout=30, check=False,
            )
            self.assertEqual(result.returncode, 0, (result.stdout, result.stderr))
            self.assertEqual(result.stderr, "")
            self.assertEqual(json.loads(result.stdout), {
                "outcome": "PARTIAL", "reason_codes": list(EXPECTED_REASONS),
            })
            self.assertEqual(before, {path.name: path.read_bytes() for path in root.iterdir()})

    def test_tampered_carrier_digest_errors(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            generate(root)
            path = root / "synthetic-geoparquet-2.0.0-rc.1.parquet"
            path.write_bytes(path.read_bytes() + b"tamper")
            result = validate(root, root / "manifest.json")
        self.assertEqual(result.outcome, "ERROR")
        self.assertIn("CARRIER_DIGEST_MISMATCH", result.reason_codes)

    def test_symlinked_carrier_path_errors_without_following_target(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            generate(root)
            candidate = root / "synthetic-geoparquet-2.0.0-rc.1.parquet"
            target = root / "redirected-carrier.parquet"
            target.write_bytes(candidate.read_bytes())
            candidate.unlink()
            try:
                candidate.symlink_to(target)
            except OSError:
                self.skipTest("symlinks unavailable")
            result = validate(root, root / "manifest.json")
        self.assertEqual(result.outcome, "ERROR")
        self.assertIn("CARRIER_PATH_INVALID", result.reason_codes)

    def test_governance_claim_errors(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            manifest = generate(root)
            manifest["governance"]["adoption_authorized"] = True
            (root / "manifest.json").write_text(
                json.dumps(manifest, indent=2, sort_keys=True) + "\n",
                encoding="utf-8",
            )
            result = validate(root, root / "manifest.json")
        self.assertEqual(result.outcome, "ERROR")
        self.assertIn("GOVERNANCE_BOUNDARY_VIOLATION", result.reason_codes)

    def test_declared_interoperable_outcome_errors(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            manifest = generate(root)
            manifest["outcome"] = "INTEROPERABLE_CANDIDATE"
            (root / "manifest.json").write_text(
                json.dumps(manifest, indent=2, sort_keys=True) + "\n",
                encoding="utf-8",
            )
            result = validate(root, root / "manifest.json")
        self.assertEqual(result.outcome, "ERROR")
        self.assertIn("DECLARED_OUTCOME_MISMATCH", result.reason_codes)

    def test_crs_declaration_conflict_errors(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            manifest = generate(root)
            manifest["carriers"]["geoparquet_2_rc_geometry"]["geo_metadata"][
                "columns"
            ]["geometry"]["crs"] = {
                "id": {"authority": "EPSG", "code": 3857}
            }
            (root / "manifest.json").write_text(
                json.dumps(manifest, indent=2, sort_keys=True) + "\n",
                encoding="utf-8",
            )
            result = validate(root, root / "manifest.json")
        self.assertEqual(result.outcome, "ERROR")
        self.assertIn(
            "CARRIER_METADATA_DECLARATION_MISMATCH", result.reason_codes
        )

    def test_readable_malformed_carriers_error_and_recover_without_changes(self) -> None:
        for key in CARRIER_KEYS:
            for case in MALFORMED_CASES:
                with self.subTest(carrier=key, case=case), tempfile.TemporaryDirectory() as temp:
                    root = Path(temp)
                    originals = malformed_carrier(root, key, case)
                    before = {path.name: path.read_bytes() for path in root.iterdir()}
                    try:
                        result = validate(root, root / "manifest.json")
                        self.assertEqual(result.outcome, "ERROR")
                        self.assertIn("CARRIER_UNREADABLE", result.reason_codes)
                        self.assertEqual(result.reason_codes, tuple(sorted(set(result.reason_codes))))
                        self.assertEqual(set(result.as_dict()), {"outcome", "reason_codes"})
                        self.assertNotIn("private_fixture_marker", json.dumps(result.as_dict()))
                        self.assertNotIn(str(root), json.dumps(result.as_dict()))
                    finally:
                        self.assertEqual(before, {path.name: path.read_bytes() for path in root.iterdir()})
                        for name, raw in originals.items():
                            (root / name).write_bytes(raw)
                        recovered = validate(root, root / "manifest.json")
                        self.assertEqual(recovered.outcome, "PARTIAL")
                        self.assertEqual(recovered.reason_codes, EXPECTED_REASONS)

    def test_cli_rejects_readable_malformed_carriers_without_traceback(self) -> None:
        for key in CARRIER_KEYS:
            for case in MALFORMED_CASES:
                with self.subTest(carrier=key, case=case), tempfile.TemporaryDirectory() as temp:
                    root = Path(temp)
                    malformed_carrier(root, key, case)
                    before = {path.name: path.read_bytes() for path in root.iterdir()}
                    result = subprocess.run(
                        [sys.executable, "-m", VALIDATOR, "--root", str(root),
                         "--manifest", str(root / "manifest.json")],
                        cwd=Path(__file__).resolve().parents[2], capture_output=True,
                        text=True, timeout=30, check=False,
                    )
                    self.assertEqual(result.returncode, 1, (result.stdout, result.stderr))
                    self.assertEqual(result.stderr, "")
                    payload = json.loads(result.stdout)
                    self.assertEqual(set(payload), {"outcome", "reason_codes"})
                    self.assertEqual(payload["outcome"], "ERROR")
                    self.assertIn("CARRIER_UNREADABLE", payload["reason_codes"])
                    self.assertNotIn("private_fixture_marker", result.stdout)
                    self.assertNotIn(str(root), result.stdout)
                    self.assertEqual(before, {path.name: path.read_bytes() for path in root.iterdir()})

    def test_prior_digest_finding_survives_malformed_inspection(self) -> None:
        for key in CARRIER_KEYS:
            with self.subTest(carrier=key), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                originals = malformed_carrier(root, key, "missing_geometry")
                (root / "manifest.json").write_bytes(originals["manifest.json"])
                result = validate(root, root / "manifest.json")
                self.assertEqual(result.outcome, "ERROR")
                self.assertEqual(result.reason_codes, ("CARRIER_DIGEST_MISMATCH", "CARRIER_UNREADABLE"))

    def test_native_crs_conflicts_reject_and_recover_without_changes(self) -> None:
        for crs in NATIVE_CRS_CONFLICTS:
            with self.subTest(crs=crs), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                originals, logical = native_crs_carrier(root, crs)
                self.assertEqual(logical["Type"], "Geometry")
                self.assertIn("crs", logical)
                before = {path.name: path.read_bytes() for path in root.iterdir()}
                try:
                    result = validate(root, root / "manifest.json")
                    self.assertEqual(result.as_dict(), {
                        "outcome": "ERROR", "reason_codes": ["CRS_SEMANTIC_CONFLICT"],
                    })
                finally:
                    self.assertEqual(before, {path.name: path.read_bytes() for path in root.iterdir()})
                    for name, data in originals.items():
                        (root / name).write_bytes(data)
                    self.assertEqual(validate(root, root / "manifest.json").as_dict(), {
                        "outcome": "PARTIAL", "reason_codes": list(EXPECTED_REASONS),
                    })

    def test_native_crs_defaults_and_crs84_identity_remain_partial(self) -> None:
        for crs in (None, "OGC:CRS84", generator.PROJJSON, generator.LEGACY_PROJJSON,
                    ' {"id":{"authority":"OGC","code":"CRS84"}}'):
            with self.subTest(crs=crs), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                _, logical = native_crs_carrier(root, crs)
                self.assertEqual(logical["Type"], "Geometry")
                if crs is None:
                    self.assertNotIn("crs", logical)  # Parquet's native CRS84 default.
                before = {path.name: path.read_bytes() for path in root.iterdir()}
                self.assertEqual(validate(root, root / "manifest.json").as_dict(), {
                    "outcome": "PARTIAL", "reason_codes": list(EXPECTED_REASONS),
                })
                self.assertEqual(before, {path.name: path.read_bytes() for path in root.iterdir()})

    def test_native_geography_cannot_impersonate_geometry_in_crs_text(self) -> None:
        for crs in ("Geometry", "private_fixture_marker:Geometry", "OGC:CRS84"):
            with self.subTest(crs=crs), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                _, logical = native_crs_carrier(root, crs, edges="spherical")
                self.assertEqual(logical["Type"], "Geography")
                before = {path.name: path.read_bytes() for path in root.iterdir()}
                self.assertEqual(validate(root, root / "manifest.json").as_dict(), {
                    "outcome": "ERROR", "reason_codes": ["RC_GEOMETRY_LOGICAL_TYPE_MISSING"],
                })
                self.assertEqual(before, {path.name: path.read_bytes() for path in root.iterdir()})

    def test_cli_native_crs_and_geography_failures_are_finite(self) -> None:
        cases = [(crs, "planar", "CRS_SEMANTIC_CONFLICT") for crs in NATIVE_CRS_CONFLICTS]
        cases += [(crs, "spherical", "RC_GEOMETRY_LOGICAL_TYPE_MISSING")
                  for crs in ("Geometry", "private_fixture_marker:Geometry")]
        for crs, edges, reason in cases:
            with self.subTest(crs=crs, edges=edges), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                native_crs_carrier(root, crs, edges=edges)
                before = {path.name: path.read_bytes() for path in root.iterdir()}
                result = subprocess.run(
                    [sys.executable, "-m", VALIDATOR, "--root", str(root),
                     "--manifest", str(root / "manifest.json")],
                    cwd=Path(__file__).resolve().parents[2], capture_output=True,
                    text=True, timeout=30, check=False,
                )
                self.assertEqual(result.returncode, 1, (result.stdout, result.stderr))
                self.assertEqual(result.stderr, "")
                self.assertEqual(json.loads(result.stdout), {"outcome": "ERROR", "reason_codes": [reason]})
                self.assertNotIn(str(root), result.stdout)
                self.assertNotIn("private_fixture_marker", result.stdout)
                self.assertEqual(before, {path.name: path.read_bytes() for path in root.iterdir()})

    def test_native_crs_conflict_keeps_prior_digest_findings(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            originals, _ = native_crs_carrier(root, "EPSG:3857")
            manifest = json.loads((root / "manifest.json").read_text())
            manifest["carriers"]["geoparquet_2_rc_geometry"]["sha256"] = json.loads(
                originals["manifest.json"]
            )["carriers"]["geoparquet_2_rc_geometry"]["sha256"]
            (root / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
            self.assertEqual(validate(root, root / "manifest.json").as_dict(), {
                "outcome": "ERROR", "reason_codes": [
                    "CARRIER_DECLARATION_MISMATCH", "CARRIER_DIGEST_MISMATCH", "CRS_SEMANTIC_CONFLICT",
                ],
            })

    def test_unexpected_inspection_failures_and_process_control_propagate(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            generate(root)
            for failure in (RuntimeError, KeyboardInterrupt, SystemExit):
                with self.subTest(failure=failure.__name__), patch(
                    f"{VALIDATOR}._metadata", side_effect=failure("unexpected")
                ):
                    with self.assertRaises(failure):
                        validate(root, root / "manifest.json")


if __name__ == "__main__":
    unittest.main()
