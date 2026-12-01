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
