from __future__ import annotations

import copy
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

try:
    from tools.experiments.geoparquet import run_gdal_pruning_probe as probe
except ModuleNotFoundError as error:
    if error.name != "pyarrow":
        raise
    raise unittest.SkipTest("Pruning footer tests require the CPython 3.12 PyArrow 25 lock") from error

from tools.validators.release.validate_geoparquet_gdal_pruning_observation import validate


def definition():
    """Synthetic complete unit descriptor; native CI obtains its own GDAL bytes."""
    base = copy.deepcopy(probe.generator.LEGACY_PROJJSON)
    base.update(name="WGS 84", id={"authority": "EPSG", "code": 4326})
    base["coordinate_system"]["axis"].reverse()
    for key in ("$schema", "type", "scope", "area", "bbox"):
        base.pop(key, None)
    parameters = [("Latitude of natural origin", "degree", 8801),
                  ("Longitude of natural origin", "degree", 8802),
                  ("False easting", "metre", 8806), ("False northing", "metre", 8807)]
    return {"type": "ProjectedCRS", "name": "WGS 84 / Pseudo-Mercator", "base_crs": base,
        "conversion": {"name": "Popular Visualisation Pseudo-Mercator",
            "method": {"name": "Popular Visualisation Pseudo Mercator", "id": {"authority": "EPSG", "code": 1024}},
            "parameters": [{"name": name, "unit": unit, "value": 0, "id": {"authority": "EPSG", "code": code}}
                           for name, unit, code in parameters]},
        "coordinate_system": {"subtype": "Cartesian", "axis": [
            {"name": "Easting", "abbreviation": "X", "direction": "east", "unit": "metre"},
            {"name": "Northing", "abbreviation": "Y", "direction": "north", "unit": "metre"}]},
        "id": {"authority": "EPSG", "code": 3857}}


class PruningObservationTests(unittest.TestCase):
    EXPECTED_IDS = {"first-group": [1, 2], "second-group": [4], "all-groups": [1, 2, 4],
                    "coarse-empty": [], "disjoint": [], "boundary": [4]}
    EXPECTED_GROUPS = {"first-group": [0], "second-group": [1], "all-groups": [0, 1],
                       "coarse-empty": [0], "disjoint": [], "boundary": [1]}

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.source, self.output = self.root / "source", self.root / "reader"
        self.controls = probe.generator.generate(self.source)
        self.output.mkdir()
        self.definition = definition()
        probe.generate_cases(self.source, self.definition)

    def source_info(self, name="projected-statistics"):
        return probe.inspect_source(self.source, name, self.definition)

    def geojson(self, ids):
        return json.dumps({"type": "FeatureCollection", "features": [
            {"type": "Feature", "properties": {"feature_id": ident, "label": probe.generator.LABELS[ident - 1]},
             "geometry": None if probe.common.consumer.COORDINATES[ident - 1] is None else
                {"type": "Point", "coordinates": probe.common.consumer.COORDINATES[ident - 1]}}
            for ident in ids]})

    def response(self, name, query):
        count = len(self.EXPECTED_GROUPS[query])
        stderr = f"PARQUET: {count}/2 row groups selected\n" if probe.CARRIERS[name][1] and count else ""
        return ({"returncode": 0}, self.geojson(self.EXPECTED_IDS[query]), stderr)

    def test_four_actual_carriers_separate_geometry_identity_from_statistics(self):
        for name, (frame, statistics) in probe.CARRIERS.items():
            with self.subTest(name=name):
                source = self.source_info(name)
                self.assertEqual(source["logical_type"]["Type"], "Geometry")
                self.assertEqual(source["has_statistics"], statistics)
                self.assertEqual([g["bounds"] is not None for g in source["groups"]], [statistics, statistics])
                self.assertEqual(source["frame"], frame)
                self.assertIsNone(source["coordinates"][2])

    def test_full_scan_oracle_covers_both_groups_coarse_empty_null_and_boundary(self):
        for name in probe.CARRIERS:
            for query in probe.QUERIES:
                with self.subTest(name=name, query=query):
                    result = probe.expected_query(self.source_info(name), query)
                    self.assertEqual(result["feature_ids"], self.EXPECTED_IDS[query])
                    self.assertEqual(result["predicted_groups_from_bounds"],
                        self.EXPECTED_GROUPS[query] if probe.CARRIERS[name][1] else [0, 1])

    def test_native_command_uses_bounded_feature_path_and_source_crs_filter(self):
        command = probe.query_command(self.source, "projected-statistics", "second-group")
        self.assertIn("OGR2OGR_USE_ARROW_API", command)
        self.assertEqual(command[command.index("OGR2OGR_USE_ARROW_API") + 1], "NO")
        self.assertEqual(command[command.index("CPL_DEBUG") + 1], "PARQUET")
        self.assertEqual(command[command.index("--network") + 1], "none")
        self.assertIn(f"{self.source}:/probe:ro", command)
        self.assertNotIn("-s_srs", command)

    def test_missing_selection_trace_holds_correct_numeric_results(self):
        result = probe.observe(self.source_info(), "first-group", ({"returncode": 0}, self.geojson([1, 2]), ""))
        self.assertEqual(result["checks"]["filtered_values"], "PASS")
        self.assertEqual(probe.qualification({"query": result})["outcome"], "HOLD")

    def test_missing_statistics_fallback_is_not_called_a_proven_scan_count(self):
        result = probe.observe(self.source_info("projected-no-statistics"), "second-group",
                               self.response("projected-no-statistics", "second-group"))
        self.assertEqual(result["checks"]["filtered_values"], "PASS")
        self.assertEqual(result["checks"]["selected_group_count"], "NOT_EXPOSED")

    def test_empty_results_do_not_substitute_for_a_coarse_selection_trace(self):
        source = self.source_info()
        result = probe.observe(source, "coarse-empty", self.response("projected-statistics", "coarse-empty"))
        self.assertEqual(result["observed_selection_counts"], [[1, 2]])
        self.assertEqual(result["checks"]["filtered_values"], "PASS")
        result = probe.observe(source, "coarse-empty", ({"returncode": 0}, self.geojson([]), ""))
        self.assertEqual(result["checks"]["selected_group_count"], "NOT_PROVED")

    def test_zero_selection_has_an_explicit_trace_limit(self):
        result = probe.observe(self.source_info(), "disjoint", self.response("projected-statistics", "disjoint"))
        self.assertEqual(result["checks"]["filtered_values"], "PASS")
        self.assertEqual(result["checks"]["selected_group_count"], "NOT_EXPOSED")

    def test_every_selection_diagnostic_must_match_the_actual_footer(self):
        for stderr in ("PARQUET: 2/2 row groups selected\n", "PARQUET: 1/1 row groups selected\n",
                       "PARQUET: 1/2 row groups selected\nPARQUET: 2/2 row groups selected\n",
                       "PARQUET: -1/2 row groups selected\n"):
            with self.subTest(stderr=stderr):
                result = probe.observe(self.source_info(), "first-group", ({"returncode": 0}, self.geojson([1, 2]), stderr))
                self.assertEqual(probe.qualification({"query": result})["outcome"], "FAIL")

    def test_duplicate_matching_trace_does_not_claim_individual_group_ids(self):
        stderr = "PARQUET: 1/2 row groups selected\n" * 2
        result = probe.observe(self.source_info(), "first-group", ({"returncode": 0}, self.geojson([1, 2]), stderr))
        self.assertEqual(result["observed_selection_counts"], [[1, 2], [1, 2]])
        self.assertEqual(result["checks"]["selected_group_count"], "PASS")

    def test_wrong_geometry_identity_or_extra_null_fails_even_with_good_trace(self):
        mutations = [lambda p: p["features"][0]["properties"].update(feature_id=True),
                     lambda p: p["features"][0]["properties"].update(label="changed"),
                     lambda p: p["features"][0]["geometry"]["coordinates"].__setitem__(0, False),
                     lambda p: p["features"][0]["geometry"]["coordinates"].__setitem__(1, float("nan")),
                     lambda p: p["features"].append(json.loads(self.geojson([3]))["features"][0])]
        for mutate in mutations:
            with self.subTest(mutate=mutate):
                payload = json.loads(self.geojson([1, 2]));mutate(payload)
                result = probe.observe(self.source_info(), "first-group",
                    ({"returncode": 0}, json.dumps(payload), "PARQUET: 1/2 row groups selected\n"))
                self.assertEqual(result["checks"]["filtered_values"], "FAIL")

    def test_mislabeled_missing_statistics_carrier_is_rejected(self):
        (self.source / "projected-no-statistics.parquet").write_bytes((self.source / "projected-statistics.parquet").read_bytes())
        with self.assertRaisesRegex(ValueError, "statistics presence"):
            self.source_info("projected-no-statistics")

    def test_timeout_is_an_execution_error_not_an_empty_query_result(self):
        result = probe.observe(self.source_info(), "disjoint", ({"returncode": 124}, self.geojson([]), "deadline"))
        self.assertEqual(probe.qualification({"query": result})["outcome"], "ERROR")

    def record(self, name, command, stdout, stderr=""):
        record = {"command": command, "returncode": 0, "timeout_seconds": 60}
        for stream, content in (("stdout", stdout), ("stderr", stderr)):
            path = self.output / f"{name}.{stream}.txt";path.write_text(content)
            record[f"{stream}_sha256"] = probe.common.digest(path)
        probe.common.write_json(self.output / f"{name}.command.json", record)
        return record, stdout, stderr

    def packet(self):
        """Synthetic replay packet; these responses are not native execution proof."""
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
                subprocess.CompletedProcess(command, 0, self.geojson([1, 2, 3, 4]), ""))
        prerequisite.update(outcome="PARTIAL", reason_codes=list(consumer.PARTIAL_REASONS))
        (self.output / "consumer").mkdir()
        probe.common.write_json(self.output / "consumer" / "manifest.json", prerequisite)
        self.record("crs3857", probe.crs.definition_command(self.source), json.dumps(self.definition))
        carriers = {name: self.source_info(name) for name in probe.CARRIERS}
        queries = {}
        for name in probe.CARRIERS:
            for query in probe.QUERIES:
                key = f"{name}--{query}"
                _, stdout, stderr = self.response(name, query)
                response = self.record(key, probe.query_command(self.source, name, query), stdout, stderr)
                queries[key] = probe.observe(carriers[name], query, response)
        revision = {"commit": "1" * 40, "tree": "2" * 40, "clean": True,
                    "inputs": {name: "sha256:" + "3" * 64 for name in probe.SOURCE_PATHS}}
        packet = {"profile": probe.PROFILE, "declared_default": "1.1.0", "candidate_version": "2.0.0-rc.1",
            "revision": revision, "source_root": str(self.source),
            "source_manifest_sha256": probe.common.digest(self.source / "manifest.json"),
            "consumer_manifest_sha256": probe.common.digest(self.output / "consumer" / "manifest.json"),
            "toolchain": {**prerequisite["toolchain"], "pyarrow": "25.0.0", "pyarrow_wheel_sha256": consumer.PYARROW_WHEEL_SHA256},
            "tolerance_degrees": probe.crs.TOLERANCE_DEGREES, "carriers": carriers, "queries": queries,
            "qualification": probe.qualification(queries), "governance": dict(probe.common.GOVERNANCE)}
        probe.common.write_json(self.output / "manifest.json", packet)
        return packet, revision

    def test_complete_synthetic_packet_replays_as_partial(self):
        _, revision = self.packet()
        with patch.object(probe.common, "identity", return_value=revision):
            result = validate(self.root)
        self.assertEqual(result["validation"], "PASS", result)
        self.assertEqual(result["qualification"]["outcome"], "PARTIAL")

    def test_forged_footer_counts_results_and_governance_are_rejected(self):
        original, revision = self.packet()
        mutations = [lambda p: p["carriers"]["geographic-statistics"]["groups"][0]["bounds"].__setitem__(0, False),
            lambda p: p["queries"]["geographic-statistics--first-group"].update(observed_selection_counts=[[2, 2]]),
            lambda p: p["queries"]["geographic-statistics--first-group"]["expected"].update(feature_ids=[]),
            lambda p: p["qualification"].update(outcome="HOLD"),
            lambda p: p["governance"].update(deployment_authorized=True)]
        for mutate in mutations:
            with self.subTest(mutate=mutate):
                packet = copy.deepcopy(original);mutate(packet)
                probe.common.write_json(self.output / "manifest.json", packet)
                with patch.object(probe.common, "identity", return_value=revision):
                    self.assertEqual(validate(self.root)["validation"], "ERROR")

    def test_changed_stream_deadline_and_truncated_carrier_are_rejected(self):
        _, revision = self.packet()
        path = self.output / "geographic-statistics--first-group.stderr.txt"
        saved = path.read_text();path.write_text("PARQUET: 2/2 row groups selected\n")
        with patch.object(probe.common, "identity", return_value=revision):
            self.assertEqual(validate(self.root)["validation"], "ERROR")
        path.write_text(saved)
        path = self.output / "geographic-statistics--first-group.command.json"
        record = json.loads(path.read_text());record["timeout_seconds"] = None
        probe.common.write_json(path, record)
        with patch.object(probe.common, "identity", return_value=revision):
            self.assertEqual(validate(self.root)["validation"], "ERROR")
        record["timeout_seconds"] = 60;probe.common.write_json(path, record)
        (self.source / "projected-statistics.parquet").write_bytes(b"PAR1")
        with patch.object(probe.common, "identity", return_value=revision):
            self.assertEqual(validate(self.root)["validation"], "ERROR")
