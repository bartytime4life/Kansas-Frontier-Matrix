from __future__ import annotations

import copy
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

try:
    import pyarrow as pa
    from tools.experiments.geoparquet import generate_pyarrow_25_carriers as generator
except ModuleNotFoundError as error:
    if error.name != "pyarrow":
        raise
    raise unittest.SkipTest("producer footer tests require the CPython 3.12 PyArrow 25 lock") from error

from tools.experiments.geoparquet import run_gdal_3_13_2_producer_probe as probe
from tools.validators.release.validate_geoparquet_gdal_producer_observation import validate


class ProducerObservationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.source = self.root / "source"
        self.output = self.root / "producer"
        self.manifest = generator.generate(self.source)
        (self.output / "carriers").mkdir(parents=True)
        self.features = [
            {"type": "Feature", "properties": {"feature_id": ident, "label": label},
             "geometry": None if point is None else {"type": "Point", "coordinates": point}}
            for ident, label, point in zip(probe.consumer.IDS, probe.consumer.LABELS, probe.consumer.COORDINATES)
        ]
        self.geojson = json.dumps({"type": "FeatureCollection", "features": self.features})

    def carrier(self, name: str, mode: str, *, preserve: bool = False,
                labels: list[str] | None = None) -> Path:
        table = generator._baseline_table() if mode == "NO" else generator._rc_table()
        metadata = generator._baseline_table().schema.metadata if preserve else {}
        if mode != "ONLY":
            metadata = {**metadata, b"geo": generator._baseline_table().schema.metadata[b"geo"]}
        table = table.replace_schema_metadata(metadata)
        if labels is not None:
            table = table.set_column(1, "label", pa.array(labels))
        path = self.output / "carriers" / f"{name}.parquet"
        generator._write(table, path)
        return path

    def inspect(self, mode: str, *, source_key: str = "geoparquet_1_1", **kwargs):
        return probe.inspect_carrier(self.carrier("test", mode, **kwargs),
            self.source / self.manifest["carriers"][source_key]["path"], mode)

    def test_legacy_control_preserves_values_and_complete_metadata(self) -> None:
        result = self.inspect("NO", preserve=True)
        self.assertEqual(result["checks"]["values_and_nulls"], "PASS")
        self.assertEqual(result["checks"]["unknown_metadata_preservation"], "PASS")
        self.assertEqual(result["checks"]["format_version_preservation"], "PASS")
        self.assertEqual(result["logical_type"], {"Type": "None"})
        self.assertEqual(result["row_group_rows"], [2, 2])

    def test_geometry_logical_type_does_not_claim_rc_version(self) -> None:
        result = self.inspect("YES", source_key="geoparquet_2_rc_geometry")
        self.assertEqual(result["checks"]["physical_and_logical_type"], "PASS")
        self.assertEqual(result["checks"]["format_version_preservation"], "FAIL")
        self.assertEqual(result["checks"]["geoparquet_2_rc_output"], "NOT_SUPPORTED")
        self.assertEqual(result["geo_metadata"]["version"], "1.1.0")

    def test_native_only_is_not_conformant_geoparquet(self) -> None:
        result = self.inspect("ONLY")
        self.assertEqual(result["carrier_kind"], "NATIVE_PARQUET_WITHOUT_GEO")
        self.assertIsNone(result["geo_metadata"])
        self.assertEqual(result["checks"]["geoparquet_2_rc_output"], "NOT_SUPPORTED")
        self.assertEqual(result["checks"]["format_version_preservation"], "FAIL")

    def test_all_custom_metadata_loss_is_visible(self) -> None:
        result = self.inspect("NO")
        self.assertEqual(result["changed_or_missing_metadata"], [
            "kfm.correction_identity", "kfm.source", "kfm.synthetic"])
        self.assertEqual(result["checks"]["unknown_metadata_preservation"], "FAIL")

    def test_changed_attributes_are_not_hidden_by_valid_geometry(self) -> None:
        result = self.inspect("NO", labels=["wrong", "northeast", "missing", "northwest"])
        self.assertEqual(result["checks"]["values_and_nulls"], "FAIL")

    def test_native_crs_conflict_is_not_masked_by_inline_crs(self) -> None:
        class ProjectedWkb(pa.ExtensionType):
            def __init__(self):
                super().__init__(pa.binary(), "geoarrow.wkb")

            def __arrow_ext_serialize__(self):
                return b'{"crs":"EPSG:3857"}'

        array = pa.ExtensionArray.from_storage(ProjectedWkb(), pa.array(generator.GEOMETRIES, type=pa.binary()))
        table = generator._baseline_table().set_column(2, "geometry", array)
        path = self.output / "carriers" / "conflicting.parquet"
        generator._write(table, path)
        result = probe.inspect_carrier(path, self.source / generator.BASELINE_NAME, "YES")
        self.assertEqual(result["logical_type"]["crs"], "EPSG:3857")
        self.assertEqual(result["checks"]["crs84"], "FAIL")

    def test_wrong_mode_cannot_pass_native_type_check(self) -> None:
        path = self.carrier("legacy", "NO")
        result = probe.inspect_carrier(path, self.source / generator.BASELINE_NAME, "YES")
        self.assertEqual(result["checks"]["physical_and_logical_type"], "FAIL")

    def test_native_only_mode_rejects_retained_geo_metadata(self) -> None:
        path = self.carrier("both", "YES")
        result = probe.inspect_carrier(path, self.source / generator.BASELINE_NAME, "ONLY")
        self.assertEqual(result["checks"]["output_metadata_mode"], "FAIL")

    def test_symlink_is_rejected_before_read(self) -> None:
        target = self.carrier("real", "NO")
        link = self.output / "carriers" / "link.parquet"
        link.symlink_to(target)
        with self.assertRaisesRegex(ValueError, "bounded regular"):
            probe.inspect_carrier(link, self.source / generator.BASELINE_NAME, "NO")

    def test_writer_has_one_writable_fixture_mount_and_no_network(self) -> None:
        command = probe.writer_command(self.source, self.output, "fixture.parquet", "case", "YES", 1001, 1001)
        self.assertEqual(command[command.index("--network") + 1], "none")
        self.assertEqual(command[command.index("--user") + 1], "1001:1001")
        self.assertEqual(command[command.index("--volume") + 1], f"{self.source}:/probe:ro")
        self.assertEqual(command.count("--mount"), 1)
        self.assertIn("--read-only", command)
        with self.assertRaises(ValueError):
            probe.writer_command(self.source, self.output, "fixture.parquet", "case", "YES", 0, 0)

    def packet(self):
        """Synthetic replay fixture, explicitly not an actual GDAL execution."""
        prerequisite = probe.consumer._base_result(self.manifest, self.source / "manifest.json")
        prerequisite["toolchain"].update({
            "image_id": "sha256:" + "1" * 64,
            "repo_digests": ["ghcr.io/osgeo/gdal@" + probe.consumer.IMAGE_INDEX_SHA256],
            "gdal_version_output": "GDAL 3.13.2 test fixture",
        })
        for check in prerequisite["checks"]:
            if check not in ("gdal_producer_route", "geospatial_row_group_pruning"):
                prerequisite["checks"][check] = "PASS"
        for key, entry in self.manifest["carriers"].items():
            command = [*probe.consumer._docker_run(self.source), "ogr2ogr", "-t_srs", "OGC:CRS84", f"/probe/{entry['path']}"]
            prerequisite["carriers"][key] = probe.consumer._summary(entry, command,
                subprocess.CompletedProcess(command, 0, self.geojson, ""))
        prerequisite.update(outcome="PARTIAL", reason_codes=list(probe.consumer.PARTIAL_REASONS))
        (self.output / "consumer").mkdir()
        probe.write_json(self.output / "consumer" / "manifest.json", prerequisite)
        cases = {}
        for name, (key, mode) in probe.CASES.items():
            entry = self.manifest["carriers"][key]
            path = self.carrier(name, mode)
            writer = probe.writer_command(self.source, self.output, entry["path"], name, mode, 1001, 1001)
            reader = probe.reader_command(self.output, name)
            records = {}
            for step, command, stdout in (("write", writer, ""), ("read", reader, self.geojson)):
                records[step] = {"command": command, "returncode": 0, "timeout_seconds": probe.COMMAND_TIMEOUT_SECONDS}
                for stream, content in (("stdout", stdout), ("stderr", "")):
                    file = self.output / f"{name}-{step}.{stream}.txt"
                    file.write_text(content)
                    records[step][f"{stream}_sha256"] = probe.digest(file)
                probe.write_json(self.output / f"{name}-{step}.command.json", records[step])
            cases[name] = {"source_key": key, "mode": mode, "writer": records["write"],
                "inspection": probe.inspect_carrier(path, self.source / entry["path"], mode),
                "readback": probe.readback(self.output, name, reader)}
        revision = {"commit": "1" * 40, "tree": "2" * 40, "clean": True,
                    "inputs": {name: "sha256:" + "3" * 64 for name in probe.SOURCE_PATHS}}
        packet = {"profile": probe.PROFILE, "declared_default": "1.1.0", "candidate_version": "2.0.0-rc.1",
            "scope": "six-synthetic-gdal-writes-pyarrow-footer-inspection-and-gdal-readback",
            "revision": revision, "execution": {"source_root": str(self.source), "output_root": str(self.output),
                "uid": 1001, "gid": 1001, "python": "3.12.14"},
            "source_manifest_sha256": probe.digest(self.source / "manifest.json"),
            "consumer_manifest_sha256": probe.digest(self.output / "consumer" / "manifest.json"),
            "toolchain": {**prerequisite["toolchain"], "pyarrow": "25.0.0",
                "pyarrow_wheel_sha256": probe.consumer.PYARROW_WHEEL_SHA256},
            "cases": cases, "qualification": probe.qualification(cases), "governance": dict(probe.GOVERNANCE)}
        probe.write_json(self.output / "manifest.json", packet)
        return packet, revision

    def test_retained_negative_observation_validates_without_becoming_pass(self) -> None:
        packet, revision = self.packet()
        with patch.object(probe, "identity", return_value=revision):
            result = validate(self.source, self.output)
        self.assertEqual(result["validation"], "PASS", result)
        self.assertEqual(result["qualification"]["outcome"], "FAIL")
        self.assertEqual(packet["qualification"]["failed_checks"], [
            "format_version_preservation", "unknown_metadata_preservation"])

    def test_replay_rejects_forged_status_hash_mode_and_governance(self) -> None:
        original, revision = self.packet()
        mutations = (
            lambda p: p["qualification"].update(outcome="HOLD", failed_checks=[]),
            lambda p: p["cases"]["geoparquet_1_1-NO"]["inspection"]["checks"].update(unknown_metadata_preservation="PASS"),
            lambda p: p["cases"]["geoparquet_1_1-NO"].update(mode="YES"),
            lambda p: p["cases"]["geoparquet_1_1-NO"]["readback"]["coordinates"][0].__setitem__(0, False),
            lambda p: p.update(source_manifest_sha256="sha256:" + "0" * 64),
            lambda p: p["cases"].pop("geoparquet_1_1-NO"),
            lambda p: p["governance"].update(adoption_authorized=True),
        )
        for index, mutate in enumerate(mutations):
            with self.subTest(index=index):
                packet = copy.deepcopy(original)
                mutate(packet)
                probe.write_json(self.output / "manifest.json", packet)
                with patch.object(probe, "identity", return_value=revision):
                    self.assertEqual(validate(self.source, self.output)["validation"], "ERROR")

    def test_replay_rejects_changed_binary_and_readback_stream(self) -> None:
        _, revision = self.packet()
        binary = self.output / "carriers" / "geoparquet_1_1-NO.parquet"
        original = binary.read_bytes()
        self.carrier("geoparquet_1_1-NO", "NO", labels=["wrong", "northeast", "missing", "northwest"])
        with patch.object(probe, "identity", return_value=revision):
            self.assertEqual(validate(self.source, self.output)["validation"], "ERROR")
        binary.write_bytes(original)
        (self.output / "geoparquet_1_1-NO-read.stdout.txt").write_text("{}")
        with patch.object(probe, "identity", return_value=revision):
            self.assertEqual(validate(self.source, self.output)["validation"], "ERROR")

    def test_native_timeout_retains_partial_streams_without_retry(self) -> None:
        command = ["docker", "fixture-only"]
        error = subprocess.TimeoutExpired(command, 60, output=b"partial", stderr=b"diagnostic")
        with patch.object(probe.consumer, "_run", side_effect=error) as invoke:
            record = probe.capture(self.output, "timeout", command)
        invoke.assert_called_once_with(command, timeout=60)
        self.assertEqual(record["returncode"], 124)
        self.assertEqual(record["timeout_seconds"], 60)
        self.assertEqual((self.output / "timeout.stdout.txt").read_text(), "partial")
        self.assertIn("deadline", (self.output / "timeout.stderr.txt").read_text())

    def test_producer_command_has_an_explicit_deadline(self) -> None:
        command = ["docker", "fixture-only"]
        completed = subprocess.CompletedProcess(command, 0, "", "")
        with patch.object(probe.consumer, "_run", return_value=completed) as invoke:
            probe.execute(self.output, "bounded", command)
        invoke.assert_called_once_with(command, timeout=60)
