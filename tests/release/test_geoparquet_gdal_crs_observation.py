from __future__ import annotations

import copy
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

try:
    from tools.experiments.geoparquet import run_gdal_crs_probe as probe
except ModuleNotFoundError as error:
    if error.name != "pyarrow":
        raise
    raise unittest.SkipTest("CRS footer tests require the CPython 3.12 PyArrow 25 lock") from error

from tools.validators.release.validate_geoparquet_gdal_crs_observation import validate


def definition():
    """Complete synthetic CRS descriptor for unit tests; CI obtains GDAL's own bytes."""
    base = copy.deepcopy(probe.generator.LEGACY_PROJJSON)
    base.update(name="WGS 84", id={"authority": "EPSG", "code": 4326})
    base["coordinate_system"]["axis"].reverse()
    for key in ("$schema", "type", "scope", "area", "bbox"):
        base.pop(key, None)
    parameters = [("Latitude of natural origin", "degree", 8801),
                  ("Longitude of natural origin", "degree", 8802),
                  ("False easting", "metre", 8806), ("False northing", "metre", 8807)]
    return {"$schema": "https://proj.org/schemas/v0.7/projjson.schema.json", "type": "ProjectedCRS",
        "name": "WGS 84 / Pseudo-Mercator", "base_crs": base,
        "conversion": {"name": "Popular Visualisation Pseudo-Mercator",
            "method": {"name": "Popular Visualisation Pseudo Mercator", "id": {"authority": "EPSG", "code": 1024}},
            "parameters": [{"name": name, "unit": unit, "value": 0, "id": {"authority": "EPSG", "code": code}}
                           for name, unit, code in parameters]},
        "coordinate_system": {"subtype": "Cartesian", "axis": [
            {"name": "Easting", "abbreviation": "X", "direction": "east", "unit": "metre"},
            {"name": "Northing", "abbreviation": "Y", "direction": "north", "unit": "metre"}]},
        "id": {"authority": "EPSG", "code": 3857}}


class CrsObservationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.source, self.output = self.root / "source", self.root / "reader"
        self.controls = probe.generator.generate(self.source)
        self.output.mkdir()
        self.definition = definition()
        probe.generate_cases(self.source, self.definition)
        self.geojson = json.dumps({"type": "FeatureCollection", "features": [
            {"type": "Feature", "properties": {"feature_id": ident, "label": label},
             "geometry": None if point is None else {"type": "Point", "coordinates": point}}
            for ident, label, point in zip(probe.generator.IDS, probe.generator.LABELS, probe.common.consumer.COORDINATES)
        ]})

    def source_info(self, name):
        return probe.inspect_source(self.source, name, self.definition)

    def responses(self, name):
        ident = self.source_info(name)["native_crs_identity"]
        native = None if ident == "UNKNOWN" else {"projjson": {
            "id": {"authority": "EPSG", "code": 3857 if ident == "EPSG:3857" else 4326}}}
        info = {"layers": [{"geometryFields": [{"coordinateSystem": native}],
            "metadata": {"": {"EDGES": "SPHERICAL"} if name == "geography-spherical" else {}}}]}
        read = ({"returncode": 1}, "", "Can't transform coordinates, source layer has no coordinate system.") if name == "unknown-crs" else ({"returncode": 0}, self.geojson, "")
        return ({"returncode": 0}, json.dumps(info), ""), read

    def observed(self, name):
        info, read = self.responses(name)
        return probe.observe(name, self.source_info(name), info, read)

    def test_actual_footers_cover_native_authority_inline_unknown_and_geography(self):
        self.assertEqual(self.source_info("projected-authority")["logical_type"]["crs"], "EPSG:3857")
        self.assertEqual(json.loads(self.source_info("projected-projjson")["logical_type"]["crs"]), self.definition)
        self.assertEqual(self.source_info("unknown-crs")["logical_type"]["crs"], "srid:0")
        self.assertEqual(self.source_info("geography-spherical")["logical_type_string"], "Geography(crs=, algorithm=spherical)")
        self.assertEqual(self.source_info("projected-native-only")["input_posture"], "NATIVE_PARQUET_ONLY")

    def test_web_mercator_oracle_has_known_numeric_coordinates(self):
        points = probe.projected_points()
        self.assertEqual(points[0], [0.0, 0.0])
        self.assertAlmostEqual(points[1][0], 111319.49079327357, places=7)
        self.assertAlmostEqual(points[1][1], 111325.1428663851, places=7)
        self.assertAlmostEqual(points[3][1], 222684.20850554455, places=7)
        self.assertIsNone(points[2])

    def test_projected_descriptor_rejects_changed_units(self):
        bad = copy.deepcopy(self.definition)
        bad["coordinate_system"]["axis"][0]["unit"] = "degree"
        with self.assertRaisesRegex(ValueError, "unit"):
            probe.generate_cases(self.source, bad)

    def test_preflight_marks_conflict_even_when_native_coordinates_are_correct(self):
        result = self.observed("projected-conflicting-inline")
        self.assertEqual(result["source"]["input_posture"], "INVALID_CRS_CONFLICT")
        self.assertEqual(result["checks"]["native_crs_recognition"], "PASS")
        self.assertEqual(result["checks"]["transformed_values"], "PASS")
        self.assertEqual(result["checks"]["conflicting_crs_rejection"], "FAIL")

    def test_correct_explicit_conflict_rejection_is_supported_by_the_oracle(self):
        rejected = ({"returncode": 1}, "", "CRS declarations are inconsistent")
        result = probe.observe("projected-conflicting-inline", self.source_info("projected-conflicting-inline"), rejected, rejected)
        self.assertEqual(result["checks"]["conflicting_crs_rejection"], "PASS")
        self.assertNotIn("FAIL", result["checks"].values())

    def test_ignoring_native_projection_fails_numeric_readback(self):
        info, read = self.responses("projected-authority")
        wrong = json.loads(read[1])
        wrong["features"][1]["geometry"]["coordinates"] = probe.projected_points()[1]
        result = probe.observe("projected-authority", self.source_info("projected-authority"), info,
                               (read[0], json.dumps(wrong), ""))
        self.assertEqual(result["checks"]["transformed_values"], "FAIL")

    def test_unknown_crs_requires_rejection_even_if_numbers_look_geographic(self):
        self.assertEqual(self.observed("unknown-crs")["checks"]["unknown_crs_transform_rejection"], "PASS")
        info, _ = self.responses("unknown-crs")
        result = probe.observe("unknown-crs", self.source_info("unknown-crs"), info, ({"returncode": 0}, self.geojson, ""))
        self.assertEqual(result["checks"]["unknown_crs_transform_rejection"], "FAIL")

    def test_container_failure_is_never_accepted_as_unknown_crs_rejection(self):
        info, _ = self.responses("unknown-crs")
        result = probe.observe("unknown-crs", self.source_info("unknown-crs"), info,
                               ({"returncode": 125}, "", "Docker unavailable"))
        self.assertEqual(probe.qualification({"unknown-crs": result})["outcome"], "ERROR")

    def test_pinned_unknown_srid_diagnostic_requires_exact_zero_code(self):
        info, _ = self.responses("unknown-crs")
        empty = json.dumps({"type": "FeatureCollection", "name": "unknown-crs", "features": []})
        diagnostic = "ERROR 1: PROJ: proj_create_from_database: crs not found: EPSG:0\n"
        result = probe.observe("unknown-crs", self.source_info("unknown-crs"), info,
                               ({"returncode": 1}, empty, diagnostic))
        self.assertEqual(result["checks"]["unknown_crs_transform_rejection"], "PASS")
        for code in ("1", "01", "3857"):
            with self.subTest(code=code):
                result = probe.observe("unknown-crs", self.source_info("unknown-crs"), info,
                    ({"returncode": 1}, empty, diagnostic.replace("EPSG:0", "EPSG:" + code)))
                self.assertEqual(result["checks"]["unknown_crs_transform_rejection"], "FAIL")

    def test_rejection_never_accepts_partial_or_unparseable_output(self):
        info, _ = self.responses("unknown-crs")
        partial = json.loads(self.geojson)
        partial["features"] = partial["features"][:1]
        for stdout in (self.geojson, json.dumps(partial), "{}", "not-json"):
            with self.subTest(stdout=stdout):
                result = probe.observe("unknown-crs", self.source_info("unknown-crs"), info,
                    ({"returncode": 1}, stdout, "Source layer has no coordinate system"))
                self.assertEqual(result["checks"]["unknown_crs_transform_rejection"], "FAIL")
                conflict = ({"returncode": 1}, stdout, "CRS declarations are inconsistent")
                result = probe.observe("projected-conflicting-inline",
                    self.source_info("projected-conflicting-inline"), conflict, conflict)
                self.assertEqual(result["checks"]["conflicting_crs_rejection"], "FAIL")

    def test_spherical_metadata_must_be_observed(self):
        self.assertEqual(self.observed("geography-spherical")["checks"]["spherical_edge_metadata"], "PASS")
        info, read = self.responses("geography-spherical")
        payload = json.loads(info[1]);payload["layers"][0]["metadata"][""]["EDGES"] = "PLANAR"
        result = probe.observe("geography-spherical", self.source_info("geography-spherical"),
                               (info[0], json.dumps(payload), ""), read)
        self.assertEqual(result["checks"]["spherical_edge_metadata"], "FAIL")

    def test_numeric_comparison_rejects_axis_swap_nonfinite_and_changed_null(self):
        for mode in ("swap", "nonfinite", "null"):
            with self.subTest(mode=mode):
                payload = json.loads(self.geojson)
                if mode == "swap":
                    payload["features"][3]["geometry"]["coordinates"] = [2, -1]
                elif mode == "nonfinite":
                    payload["features"][1]["geometry"]["coordinates"] = [float("nan"), 1]
                else:
                    payload["features"][2]["geometry"] = {"type": "Point", "coordinates": [0, 0]}
                self.assertFalse(probe.values_match(json.dumps(payload)))

    def record(self, name, command, returncode, stdout, stderr):
        record = {"command": command, "returncode": returncode, "timeout_seconds": 60}
        for stream, content in (("stdout", stdout), ("stderr", stderr)):
            path = self.output / f"{name}.{stream}.txt"
            path.write_text(content)
            record[f"{stream}_sha256"] = probe.common.digest(path)
        probe.common.write_json(self.output / f"{name}.command.json", record)
        return record, stdout, stderr

    def packet(self):
        """Synthetic replay envelope, not evidence of a native GDAL execution."""
        consumer = probe.common.consumer
        prerequisite = consumer._base_result(self.controls, self.source / "manifest.json")
        prerequisite["toolchain"].update(image_id="sha256:" + "1" * 64,
            repo_digests=["ghcr.io/osgeo/gdal@" + consumer.IMAGE_INDEX_SHA256], gdal_version_output="GDAL 3.13.2 unit fixture")
        for check in prerequisite["checks"]:
            if check not in ("gdal_producer_route", "geospatial_row_group_pruning"):
                prerequisite["checks"][check] = "PASS"
        for key, entry in self.controls["carriers"].items():
            command = [*consumer._docker_run(self.source), "ogr2ogr", "-t_srs", "OGC:CRS84", f"/probe/{entry['path']}"]
            prerequisite["carriers"][key] = consumer._summary(entry, command,
                subprocess.CompletedProcess(command, 0, self.geojson, ""))
        prerequisite.update(outcome="PARTIAL", reason_codes=list(consumer.PARTIAL_REASONS))
        (self.output / "consumer").mkdir()
        probe.common.write_json(self.output / "consumer" / "manifest.json", prerequisite)
        self.record("crs3857", probe.definition_command(self.source), 0, json.dumps(self.definition), "")
        cases = {}
        for name in probe.CASE_NAMES:
            info, read = self.responses(name)
            info = self.record(name + "-info", probe.info_command(self.source, name), info[0]["returncode"], info[1], info[2])
            read = self.record(name + "-read", probe.read_command(self.source, name), read[0]["returncode"], read[1], read[2])
            cases[name] = probe.observe(name, self.source_info(name), info, read)
        revision = {"commit": "1" * 40, "tree": "2" * 40, "clean": True,
                    "inputs": {name: "sha256:" + "3" * 64 for name in probe.SOURCE_PATHS}}
        packet = {"profile": probe.PROFILE, "declared_default": "1.1.0", "candidate_version": "2.0.0-rc.1",
            "revision": revision, "source_root": str(self.source),
            "source_manifest_sha256": probe.common.digest(self.source / "manifest.json"),
            "consumer_manifest_sha256": probe.common.digest(self.output / "consumer" / "manifest.json"),
            "toolchain": {**prerequisite["toolchain"], "pyarrow": "25.0.0", "pyarrow_wheel_sha256": consumer.PYARROW_WHEEL_SHA256},
            "tolerance_degrees": probe.TOLERANCE_DEGREES, "cases": cases,
            "qualification": probe.qualification(cases), "governance": dict(probe.common.GOVERNANCE)}
        probe.common.write_json(self.output / "manifest.json", packet)
        return packet, revision

    def test_negative_packet_replays_without_upgrading_qualification(self):
        _, revision = self.packet()
        with patch.object(probe.common, "identity", return_value=revision):
            result = validate(self.root)
        self.assertEqual(result["validation"], "PASS", result)
        self.assertEqual(result["qualification"]["failed_checks"], ["projected-conflicting-inline:conflicting_crs_rejection"])
        self.assertEqual(result["qualification"]["outcome"], "FAIL")

    def test_forged_qualification_and_governance_are_rejected(self):
        original, revision = self.packet()
        for field in ("qualification", "governance", "numeric_type"):
            with self.subTest(field=field):
                packet = copy.deepcopy(original)
                if field == "qualification":
                    packet[field].update(outcome="PARTIAL", failed_checks=[])
                elif field == "governance":
                    packet[field]["release_authorized"] = True
                else:
                    packet["cases"]["projected-authority"]["source"]["coordinates"][0][0] = False
                probe.common.write_json(self.output / "manifest.json", packet)
                with patch.object(probe.common, "identity", return_value=revision):
                    self.assertEqual(validate(self.root)["validation"], "ERROR")

    def test_replay_rejects_readback_mutation_and_unbounded_command(self):
        _, revision = self.packet()
        path = self.output / "projected-authority-read.stdout.txt"
        original = path.read_text();path.write_text("{}")
        with patch.object(probe.common, "identity", return_value=revision):
            self.assertEqual(validate(self.root)["validation"], "ERROR")
        path.write_text(original)
        path = self.output / "projected-authority-read.command.json"
        record = json.loads(path.read_text());record["timeout_seconds"] = None
        probe.common.write_json(path, record)
        with patch.object(probe.common, "identity", return_value=revision):
            self.assertEqual(validate(self.root)["validation"], "ERROR")

    def test_symlinked_carrier_is_rejected_before_inspection(self):
        path = self.source / "projected-authority.parquet"
        target = path.with_name("redirected.parquet");path.rename(target);path.symlink_to(target)
        with self.assertRaisesRegex(ValueError, "bounded regular"):
            self.source_info("projected-authority")
