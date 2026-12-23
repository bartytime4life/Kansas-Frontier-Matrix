from __future__ import annotations

import copy
import json
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

try:
    from tools.experiments.geoparquet import run_gdal_false_bounds_probe as probe
except ModuleNotFoundError as error:
    if error.name != "pyarrow":
        raise
    raise unittest.SkipTest("False-bounds footer tests require the CPython 3.12 PyArrow 25 lock") from error

from tools.validators.release.validate_geoparquet_gdal_false_bounds_observation import validate
from tools.validators.release import validate_geoparquet_gdal_false_bounds_observation as validator


class FalseBoundsObservationTests(unittest.TestCase):
    IDS = {"full-read": [1, 2, 3, 4], "original-group": [1, 2], "unchanged-group": [4],
           "all-features": [1, 2, 4], "donor-window": []}
    NULL_IDS = {"full-read": [1, 2, 3, 4], "point-group": [3, 4], "first-point": [3],
                "all-features": [3, 4], "donor-window": []}

    LAST_IDS = {"full-read": [1, 2, 3, 4], "point-group": [1, 2], "first-point": [1],
                "all-features": [1, 2], "donor-window": []}

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.source, self.output = self.root / "source", self.root / "reader"
        self.controls = probe.generator.generate(self.source)
        self.output.mkdir()
        probe.generate_cases(self.source)
        self.carriers, self.mutation = probe.inspect_sources(self.source)
        self.null_source = self.source / "null-first"
        self.null_source.mkdir()
        probe.generate_cases(self.null_source, null_first=True)
        self.null_carriers, self.null_mutation = probe.inspect_sources(self.null_source, null_first=True)
        self.last_source = self.source / "null-last"
        self.last_source.mkdir()
        probe.generate_cases(self.last_source, null_last=True)
        self.last_carriers, self.last_mutation = probe.inspect_sources(self.last_source, null_last=True)

    def geojson(self, ids, *, null_first=False, null_last=False):
        coordinates = (probe.NULL_LAST_POINTS if null_last else
                       probe.NULL_FIRST_POINTS if null_first else probe.common.consumer.COORDINATES)
        return json.dumps({"type": "FeatureCollection", "features": [
            {"type": "Feature", "properties": {"feature_id": ident, "label": probe.generator.LABELS[ident - 1]},
             "geometry": None if coordinates[ident - 1] is None else
                {"type": "Point", "coordinates": coordinates[ident - 1]}}
            for ident in ids]})

    def test_only_eight_footer_bytes_change_and_data_pages_are_identical(self):
        control_data, control_footer = probe.file_parts(self.source / "correct-bounds.parquet")
        false_data, false_footer = probe.file_parts(self.source / "false-bounds.parquet")
        donor_data, donor_footer = probe.file_parts(self.source / "translated-donor.parquet")
        self.assertEqual(control_data, false_data)
        self.assertNotEqual(control_data, donor_data)
        self.assertEqual(false_footer, donor_footer)
        self.assertEqual(sum(a != b for a, b in zip(control_footer, false_footer)), 8)
        self.assertEqual(self.mutation["affected_row_groups"], [0])
        self.assertTrue(self.mutation["non_geospatial_footer_equal"])

    def test_full_scan_detects_underreported_bounds_and_preserves_null(self):
        bad = self.carriers["false-bounds"]
        self.assertEqual(bad["coordinates"], [[0., 0.], [1., 1.], None, [-1., 2.]])
        self.assertEqual(bad["bounds_preflight"], "REJECT")
        self.assertEqual(bad["groups"][0]["declared_bounds"], [20., 20., 21., 21.])
        self.assertEqual(bad["groups"][0]["decoded_bounds"], [0., 0., 1., 1.])
        self.assertFalse(bad["groups"][0]["bounds_cover_decoded_points"])
        self.assertTrue(bad["groups"][1]["bounds_cover_decoded_points"])
        self.assertEqual(bad["groups"][1]["decoded_null_count"], 1)
        for name in ("correct-bounds", "no-statistics", "translated-donor", "rebuilt-bounds"):
            self.assertEqual(self.carriers[name]["bounds_preflight"], "ACCEPT")

    def test_rebuild_recovers_exact_control_and_preserves_malformed_source(self):
        original = self.source / "false-bounds.parquet"
        saved = original.read_bytes()
        rebuilt = self.source / "rebuilt-bounds.parquet"
        expected = (self.source / "correct-bounds.parquet").read_bytes()
        self.assertEqual(rebuilt.read_bytes(), expected)
        self.assertNotEqual(saved, expected)
        self.assertEqual(probe.file_parts(original)[0], probe.file_parts(rebuilt)[0])
        self.assertEqual(self.carriers["rebuilt-bounds"]["coordinates"], self.carriers["false-bounds"]["coordinates"])
        self.assertEqual(self.carriers["rebuilt-bounds"]["groups"][0]["declared_bounds"], [0., 0., 1., 1.])
        self.assertEqual(original.read_bytes(), saved)

    def test_rebuild_reads_the_malformed_input_without_access_to_correct_control(self):
        control = self.source / "correct-bounds.parquet"
        expected = control.read_bytes();control.unlink()
        rebuilt = self.source / "rebuilt-bounds.parquet";rebuilt.unlink()
        original = (self.source / "false-bounds.parquet").read_bytes()
        probe.rebuild_fixture(self.source)
        self.assertEqual(rebuilt.read_bytes(), expected)
        self.assertEqual((self.source / "false-bounds.parquet").read_bytes(), original)

    def test_rebuild_refuses_existing_results_and_symlink_targets(self):
        rebuilt = self.source / "rebuilt-bounds.parquet"
        original = (self.source / "false-bounds.parquet").read_bytes()
        saved = rebuilt.read_bytes()
        with self.assertRaises(FileExistsError):
            probe.rebuild_fixture(self.source)
        self.assertEqual(rebuilt.read_bytes(), saved)
        rebuilt.unlink()
        target = self.root / "unrelated-file";target.write_bytes(b"must remain unchanged")
        rebuilt.symlink_to(target)
        with self.assertRaises(FileExistsError):
            probe.rebuild_fixture(self.source)
        self.assertEqual(target.read_bytes(), b"must remain unchanged")
        self.assertEqual((self.source / "false-bounds.parquet").read_bytes(), original)

    def test_rebuild_preserves_native_geometry_in_a_fresh_interpreter(self):
        original = (self.source / "false-bounds.parquet").read_bytes()
        rebuilt = self.source / "rebuilt-bounds.parquet"
        rebuilt.unlink()
        subprocess.run([
            sys.executable, "-c",
            "import sys; from pathlib import Path; "
            "from tools.experiments.geoparquet import run_gdal_false_bounds_probe as probe; "
            "probe.rebuild_fixture(Path(sys.argv[1]))", str(self.source),
        ], cwd=probe.common.ROOT, check=True, capture_output=True, text=True, timeout=10)
        self.assertEqual(rebuilt.read_bytes(), (self.source / "correct-bounds.parquet").read_bytes())
        self.assertEqual((self.source / "false-bounds.parquet").read_bytes(), original)

    def test_rebuild_rejects_wrong_fixture_or_damaged_input_without_output(self):
        rebuilt = self.source / "rebuilt-bounds.parquet";rebuilt.unlink()
        original = self.source / "false-bounds.parquet"
        for raw in ((self.source / "correct-bounds.parquet").read_bytes(),
                    (self.source / "translated-donor.parquet").read_bytes(), b"PAR1"):
            with self.subTest(bytes=len(raw)):
                original.write_bytes(raw)
                with self.assertRaises(Exception):
                    probe.rebuild_fixture(self.source)
                self.assertFalse(rebuilt.exists())
                self.assertEqual(original.read_bytes(), raw)

    def test_oracle_never_uses_false_statistics_to_drop_expected_features(self):
        for name in probe.CARRIERS:
            for query, ids in self.IDS.items():
                with self.subTest(carrier=name, query=query):
                    result = probe.expected_query(self.carriers[name], query)
                    self.assertEqual(result["feature_ids_from_full_scan"], ids)
        bad = self.carriers["false-bounds"]
        self.assertEqual(probe.expected_query(bad, "original-group")["predicted_groups_from_declared_bounds"], [])
        self.assertEqual(probe.expected_query(bad, "all-features")["predicted_groups_from_declared_bounds"], [1])

    def test_silent_feature_omission_is_a_failure_even_with_matching_bad_bounds(self):
        for query, returned, stderr in (("original-group", [], ""),
                                       ("all-features", [4], "PARQUET: 1/2 row groups selected\n")):
            with self.subTest(query=query):
                result = probe.observe(self.carriers["false-bounds"], query,
                                       ({"returncode": 0}, self.geojson(returned), stderr))
                self.assertEqual(result["behavior"], "INCORRECT_RESULTS")
                self.assertEqual(result["checks"]["result_integrity"], "FAIL")
                self.assertEqual(probe.qualification({"query": result})["outcome"], "FAIL")

    def test_correct_full_scan_fallback_is_not_failed_for_ignoring_bad_bounds(self):
        result = probe.observe(self.carriers["false-bounds"], "original-group",
            ({"returncode": 0}, self.geojson([1, 2]), "PARQUET: 2/2 row groups selected\n"))
        self.assertEqual(result["behavior"], "CORRECT_RESULTS")
        self.assertEqual(result["selection_vs_declared_bounds"], "DIFFERS")
        self.assertEqual(probe.qualification({"query": result})["outcome"], "PARTIAL")

    def test_missing_statistics_read_is_correct_without_a_scan_count_claim(self):
        result = probe.observe(self.carriers["no-statistics"], "original-group",
                               ({"returncode": 0}, self.geojson([1, 2]), ""))
        self.assertEqual(result["checks"]["result_integrity"], "PASS")
        self.assertEqual(result["selection_vs_declared_bounds"], "NOT_EXPOSED")

    def test_full_read_requires_all_identities_and_null_geometry(self):
        self.assertTrue(probe.values_match(self.geojson([1, 2, 3, 4]), [1, 2, 3, 4]))
        self.assertFalse(probe.values_match(self.geojson([1, 2, 4]), [1, 2, 3, 4]))
        payload = json.loads(self.geojson([1, 2, 3, 4]))
        payload["features"][2]["geometry"] = {"type": "Point", "coordinates": [0., 0.]}
        self.assertFalse(probe.values_match(json.dumps(payload), [1, 2, 3, 4]))

    def test_boolean_nan_wrong_identity_and_extra_geometry_fail(self):
        changes = [lambda p: p["features"][0]["properties"].update(feature_id=True),
                   lambda p: p["features"][0]["geometry"]["coordinates"].__setitem__(0, False),
                   lambda p: p["features"][0]["geometry"]["coordinates"].__setitem__(1, float("nan")),
                   lambda p: p["features"][0].update(type="Geometry"),
                   lambda p: p["features"][0]["properties"].update(label="changed"),
                   lambda p: p["features"].append(json.loads(self.geojson([3]))["features"][0])]
        for change in changes:
            with self.subTest(change=change):
                value = json.loads(self.geojson([1, 2]));change(value)
                self.assertFalse(probe.values_match(json.dumps(value), [1, 2]))

    def test_unexplained_refusal_holds_instead_of_claiming_statistics_rejection(self):
        for output in ("", self.geojson([])):
            with self.subTest(output=output):
                result = probe.observe(self.carriers["false-bounds"], "original-group",
                                       ({"returncode": 1}, output, "unrelated error"))
                self.assertEqual(result["behavior"], "REFUSAL_UNCLASSIFIED")
                self.assertEqual(probe.qualification({"query": result})["outcome"], "HOLD")

    def test_partial_results_or_control_refusal_do_not_count_as_safe_handling(self):
        for name, output in (("false-bounds", self.geojson([1])), ("correct-bounds", "")):
            with self.subTest(carrier=name):
                result = probe.observe(self.carriers[name], "original-group", ({"returncode": 1}, output, "error"))
                self.assertEqual(probe.qualification({"query": result})["outcome"], "FAIL")

    def test_bad_or_contradictory_counts_fail_and_consistent_duplicates_remain(self):
        for stderr in ("PARQUET: -1/2 row groups selected\n", "PARQUET: 3/2 row groups selected\n",
                       "PARQUET: 1/3 row groups selected\n", "PARQUET: 1/2 row groups selected\nPARQUET: 2/2 row groups selected\n"):
            with self.subTest(stderr=stderr):
                result = probe.observe(self.carriers["correct-bounds"], "original-group",
                                       ({"returncode": 0}, self.geojson([1, 2]), stderr))
                self.assertEqual(probe.qualification({"query": result})["outcome"], "FAIL")
        result = probe.observe(self.carriers["correct-bounds"], "original-group",
            ({"returncode": 0}, self.geojson([1, 2]), "PARQUET: 1/2 row groups selected\n" * 2))
        self.assertEqual(result["observed_selection_counts"], [[1, 2], [1, 2]])

    def test_timeout_or_signal_is_error_not_a_refusal_or_empty_result(self):
        for code in (124, 137, -9):
            with self.subTest(code=code):
                result = probe.observe(self.carriers["false-bounds"], "original-group",
                                       ({"returncode": code}, self.geojson([]), "deadline or signal"))
                self.assertEqual(probe.qualification({"query": result})["outcome"], "ERROR")

    def test_donor_substitution_or_payload_damage_cannot_masquerade_as_false_bounds(self):
        path = self.source / "false-bounds.parquet"
        original = path.read_bytes()
        for name in ("correct-bounds", "translated-donor"):
            with self.subTest(replacement=name):
                path.write_bytes((self.source / f"{name}.parquet").read_bytes())
                with self.assertRaises(ValueError):
                    probe.inspect_sources(self.source)
        damaged = bytearray(original);damaged[220] ^= 1
        path.write_bytes(damaged)
        with self.assertRaises(Exception):
            probe.inspect_sources(self.source)

    def test_invalid_footer_framing_is_rejected_before_inspection(self):
        path = self.source / "false-bounds.parquet"
        for raw in (b"PAR1", b"PAR1" + struct.pack("<I", 0) + b"PAR1",
                    b"PAR1" + struct.pack("<I", 50000) + b"PAR1", b"XXXX" + b"0" * 20 + b"PAR1"):
            with self.subTest(raw=raw):
                path.write_bytes(raw)
                with self.assertRaises(ValueError):
                    probe.file_parts(path)

    def test_command_keeps_full_read_separate_and_uses_bounded_feature_path(self):
        full = probe.query_command(self.source, "false-bounds", "full-read")
        filtered = probe.query_command(self.source, "false-bounds", "original-group")
        self.assertNotIn("-spat", full)
        self.assertEqual(filtered[filtered.index("-spat") + 1:filtered.index("-spat") + 5], ["-0.25", "-0.25", "1.25", "1.25"])
        self.assertEqual(filtered[filtered.index("--network") + 1], "none")
        self.assertEqual(filtered[filtered.index("OGR2OGR_USE_ARROW_API") + 1], "NO")
        self.assertIn(f"{self.source}:/probe:ro", filtered)
        self.assertNotIn("-s_srs", filtered)

    def record(self, key, command, stdout, stderr=""):
        record = {"command": command, "returncode": 0, "timeout_seconds": 60}
        for stream, content in (("stdout", stdout), ("stderr", stderr)):
            path = self.output / f"{key}.{stream}.txt";path.write_text(content)
            record[f"{stream}_sha256"] = probe.common.digest(path)
        probe.common.write_json(self.output / f"{key}.command.json", record)
        return record, stdout, stderr

    def packet(self, safe_fallback=False):
        """Synthetic native streams for replay tests; no GDAL execution is claimed."""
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
        queries = {}
        for name in probe.CARRIERS:
            for query, expected_ids in self.IDS.items():
                ids = expected_ids
                if not safe_fallback and name == "false-bounds" and query in ("original-group", "all-features"):
                    ids = [] if query == "original-group" else [4]
                expected = probe.expected_query(self.carriers[name], query)
                count = len(expected["predicted_groups_from_declared_bounds"])
                if safe_fallback and name == "false-bounds":
                    count = 2
                stderr = f"PARQUET: {count}/2 row groups selected\n" if count and query != "full-read" and name != "no-statistics" else ""
                key = f"{name}--{query}"
                response = self.record(key, probe.query_command(self.source, name, query), self.geojson(ids), stderr)
                queries[key] = probe.observe(self.carriers[name], query, response)
        null_queries = {}
        for name in probe.CARRIERS:
            for query, expected_ids in self.NULL_IDS.items():
                ids = expected_ids
                if not safe_fallback and name == "false-bounds" and query in ("point-group", "first-point", "all-features"):
                    ids = []
                key = f"{name}--{query}"
                command = probe.query_command(self.null_source, name, query, null_first=True)
                stderr = "PARQUET: 1/2 row groups selected\n" if query != "full-read" and name != "no-statistics" else ""
                response = self.record(f"null-first--{key}", command, self.geojson(ids, null_first=True), stderr)
                null_queries[key] = probe.observe(self.null_carriers[name], query, response, null_first=True)
        last_queries = {}
        for name in probe.CARRIERS:
            for query, expected_ids in self.LAST_IDS.items():
                ids = expected_ids
                if not safe_fallback and name == "false-bounds" and query in ("point-group", "first-point", "all-features"):
                    ids = []
                key = f"{name}--{query}"
                command = probe.query_command(self.last_source, name, query, null_last=True)
                response = self.record(f"null-last--{key}", command, self.geojson(ids, null_last=True))
                last_queries[key] = probe.observe(self.last_carriers[name], query, response, null_last=True)
        revision = {"commit": "1" * 40, "tree": "2" * 40, "clean": True,
                    "inputs": {name: "sha256:" + "3" * 64 for name in probe.SOURCE_PATHS}}
        packet = {"profile": probe.PROFILE, "declared_default": "1.1.0", "candidate_version": "2.0.0-rc.1",
            "revision": revision, "source_root": str(self.source),
            "source_manifest_sha256": probe.common.digest(self.source / "manifest.json"),
            "consumer_manifest_sha256": probe.common.digest(self.output / "consumer" / "manifest.json"),
            "toolchain": {**prerequisite["toolchain"], "pyarrow": "25.0.0", "pyarrow_wheel_sha256": consumer.PYARROW_WHEEL_SHA256},
            "tolerance_degrees": probe.pruning.crs.TOLERANCE_DEGREES, "carriers": self.carriers, "mutation": self.mutation,
            "queries": queries, "qualification": probe.qualification(queries),
            "repair": probe.repair_observation(self.source, queries), "governance": dict(probe.common.GOVERNANCE),
            "null_first": {"fixture": "all-null-first", "source_subdirectory": "null-first",
                           "carriers": self.null_carriers, "mutation": self.null_mutation,
                           "queries": null_queries, "qualification": probe.qualification(null_queries),
                           "repair": probe.repair_observation(self.null_source, null_queries, null_first=True)},
            "null_last": {"fixture": "all-null-last", "source_subdirectory": "null-last",
                          "carriers": self.last_carriers, "mutation": self.last_mutation,
                          "queries": last_queries, "qualification": probe.qualification(last_queries),
                          "repair": probe.repair_observation(self.last_source, last_queries, null_last=True)}}
        probe.common.write_json(self.output / "manifest.json", packet)
        return packet, revision

    def test_complete_packet_replays_negative_native_result_without_erasing_failure(self):
        _, revision = self.packet()
        with patch.object(probe.common, "identity", return_value=revision):
            result = validate(self.root)
        self.assertEqual(result["validation"], "PASS", result)
        self.assertEqual(result["qualification"]["outcome"], "FAIL")
        self.assertEqual(result["repair_qualification"]["outcome"], "PARTIAL")
        self.assertEqual(result["qualification"]["failed_checks"],
            ["false-bounds--all-features:result_integrity", "false-bounds--original-group:result_integrity"])

    def test_complete_safe_fallback_packet_replays_without_false_failure(self):
        _, revision = self.packet(safe_fallback=True)
        with patch.object(probe.common, "identity", return_value=revision):
            result = validate(self.root)
        self.assertEqual(result["validation"], "PASS", result)
        self.assertEqual(result["qualification"]["outcome"], "PARTIAL")
        self.assertEqual(result["null_last_qualification"]["outcome"], "PARTIAL")
        self.assertEqual(result["null_last_repair_qualification"]["outcome"], "PARTIAL")

    def test_repaired_native_omission_is_retained_and_fails_cli(self):
        packet, revision = self.packet()
        with patch.object(probe.common, "identity", return_value=revision), patch("sys.argv", ["validate", "--root", str(self.root)]):
            self.assertEqual(validator.main(), 0, "original malformed result remains a valid negative observation")
        key = "rebuilt-bounds--original-group"
        response = self.record(key, probe.query_command(self.source, "rebuilt-bounds", "original-group"), self.geojson([]))
        packet["queries"][key] = probe.observe(self.carriers["rebuilt-bounds"], "original-group", response)
        packet["qualification"] = probe.qualification(packet["queries"])
        packet["repair"] = probe.repair_observation(self.source, packet["queries"])
        probe.common.write_json(self.output / "manifest.json", packet)
        with patch.object(probe.common, "identity", return_value=revision), patch("sys.argv", ["validate", "--root", str(self.root)]):
            result = validate(self.root)
            self.assertEqual(result["validation"], "PASS", result)
            self.assertEqual(result["repair_qualification"]["outcome"], "FAIL")
            self.assertEqual(validator.main(), 1, "a failed rebuilt read cannot produce a green workflow")

    def test_changed_rebuilt_data_or_provenance_breaks_replay(self):
        _, revision = self.packet()
        path = self.source / "rebuilt-bounds.parquet"
        original = path.read_bytes()
        for raw in ((self.source / "false-bounds.parquet").read_bytes(),
                    (self.source / "translated-donor.parquet").read_bytes(),
                    original.replace(b"fixture-only:false-bounds", b"fixture-only:other-bounds")):
            with self.subTest(bytes=len(raw)):
                self.assertNotEqual(raw, original)
                path.write_bytes(raw)
                with patch.object(probe.common, "identity", return_value=revision):
                    self.assertEqual(validate(self.root)["validation"], "ERROR")

    def test_forged_bounds_data_identity_native_results_and_qualification_are_rejected(self):
        original, revision = self.packet()
        changes = [lambda p: p["carriers"]["false-bounds"]["groups"][0]["decoded_bounds"].__setitem__(0, False),
                   lambda p: p["carriers"]["false-bounds"].update(bounds_preflight="ACCEPT"),
                   lambda p: p["mutation"].update(data_region_unchanged=False),
                   lambda p: p["queries"]["false-bounds--original-group"]["expected"].update(feature_ids_from_full_scan=[]),
                   lambda p: p["queries"]["false-bounds--original-group"].update(behavior="CORRECT_RESULTS"),
                   lambda p: p["qualification"].update(outcome="PARTIAL"),
                   lambda p: p["repair"].update(output_sha256="sha256:" + "0" * 64),
                   lambda p: p["repair"]["checks"].update(all_metadata_preserved=False),
                   lambda p: p["repair"]["qualification"].update(outcome="FAIL"),
                   lambda p: p["governance"].update(deployment_authorized=True)]
        for change in changes:
            with self.subTest(change=change):
                packet = copy.deepcopy(original);change(packet)
                probe.common.write_json(self.output / "manifest.json", packet)
                with patch.object(probe.common, "identity", return_value=revision):
                    self.assertEqual(validate(self.root)["validation"], "ERROR")

    def test_stream_deadline_command_or_carrier_tampering_breaks_replay(self):
        _, revision = self.packet()
        key = "false-bounds--original-group"
        path = self.output / f"{key}.stdout.txt"
        saved = path.read_text();path.write_text(self.geojson([1, 2]))
        with patch.object(probe.common, "identity", return_value=revision):
            self.assertEqual(validate(self.root)["validation"], "ERROR")
        path.write_text(saved)
        path = self.output / f"{key}.command.json"
        saved = json.loads(path.read_text())
        for field, value in (("timeout_seconds", None), ("command", ["echo", "fake"])):
            record = copy.deepcopy(saved);record[field] = value;probe.common.write_json(path, record)
            with patch.object(probe.common, "identity", return_value=revision):
                self.assertEqual(validate(self.root)["validation"], "ERROR")
        probe.common.write_json(path, saved)
        (self.source / "false-bounds.parquet").write_bytes(b"PAR1")
        with patch.object(probe.common, "identity", return_value=revision):
            self.assertEqual(validate(self.root)["validation"], "ERROR")

    def test_all_null_group_distinguishes_empty_native_bounds_from_absent_statistics(self):
        present = self.null_carriers["correct-bounds"]
        absent = self.null_carriers["no-statistics"]
        self.assertTrue(present["has_statistics"])
        self.assertFalse(absent["has_statistics"])
        self.assertEqual(present["groups"][0]["declared_bounds"], [None] * 4)
        self.assertIsNone(absent["groups"][0]["declared_bounds"])
        for carrier in (present, absent):
            self.assertIsNone(carrier["groups"][0]["decoded_bounds"])
            self.assertEqual(carrier["groups"][0]["decoded_null_count"], 2)
            self.assertEqual(carrier["groups"][1]["decoded_bounds"], [0., 0., 1., 1.])

    def test_null_first_mutation_changes_only_second_group_and_preserves_old_fixture_bytes(self):
        self.assertEqual(self.null_mutation["affected_row_groups"], [1])
        self.assertEqual(self.null_mutation["changed_footer_bytes"], 8)
        control, bad = (self.null_carriers[name] for name in ("correct-bounds", "false-bounds"))
        self.assertEqual(control["groups"][0], bad["groups"][0])
        self.assertEqual(control["data_region_sha256"], bad["data_region_sha256"])
        self.assertFalse(bad["groups"][1]["bounds_cover_decoded_points"])
        self.assertEqual(self.carriers["correct-bounds"]["sha256"],
                         "sha256:a7f10154e07c25b80e92ec5fcc50e8bf7d8c9b18e6d721f13df9e52bb15da430")
        self.assertEqual(self.carriers["false-bounds"]["sha256"],
                         "sha256:77b53dfd1f3f9ad61e4ddc00355fa5b7c66b0146d9feeec1162189c2c25c14c0")

    def test_null_first_oracle_keeps_null_rows_only_in_full_read(self):
        for name in probe.CARRIERS:
            for query, expected in self.NULL_IDS.items():
                with self.subTest(carrier=name, query=query):
                    actual = probe.expected_query(self.null_carriers[name], query, null_first=True)
                    self.assertEqual(actual["feature_ids_from_full_scan"], expected)

    def test_null_first_full_read_rejects_missing_or_invented_null_geometry(self):
        carrier = self.null_carriers["correct-bounds"]
        for ids in ([3, 4], [1, 3, 4], [2, 3, 4]):
            with self.subTest(ids=ids):
                result = probe.observe(carrier, "full-read", ({"returncode": 0}, self.geojson(ids, null_first=True), ""), null_first=True)
                self.assertEqual(result["checks"]["result_integrity"], "FAIL")
        payload = json.loads(self.geojson([1, 2, 3, 4], null_first=True))
        payload["features"][0]["geometry"] = {"type": "Point", "coordinates": [0., 0.]}
        self.assertFalse(probe.values_match(json.dumps(payload), [1, 2, 3, 4], coordinates=probe.NULL_FIRST_POINTS))

    def test_empty_native_bounds_do_not_invent_a_scan_count_prediction(self):
        carrier = self.null_carriers["correct-bounds"]
        for count in (0, 1, 2):
            with self.subTest(selected=count):
                response = ({"returncode": 0}, self.geojson([3, 4], null_first=True), f"PARQUET: {count}/2 row groups selected\n")
                result = probe.observe(carrier, "point-group", response, null_first=True)
                self.assertIsNone(result["expected"]["predicted_groups_from_declared_bounds"])
                self.assertEqual(result["selection_vs_declared_bounds"], "UNDETERMINED")
                self.assertEqual(result["observed_selection_counts"], [[count, 2]])
                self.assertEqual(result["checks"]["result_integrity"], "PASS")
        silent = probe.observe(carrier, "point-group", ({"returncode": 0}, self.geojson([3, 4], null_first=True), ""), null_first=True)
        self.assertEqual(silent["selection_vs_declared_bounds"], "NOT_EXPOSED")

    def test_null_first_fresh_process_rebuild_requires_explicit_family_and_no_control(self):
        original = (self.null_source / "false-bounds.parquet").read_bytes()
        expected = (self.null_source / "correct-bounds.parquet").read_bytes()
        rebuilt = self.null_source / "rebuilt-bounds.parquet"; rebuilt.unlink()
        (self.null_source / "correct-bounds.parquet").unlink()
        with self.assertRaises(ValueError):
            probe.rebuild_fixture(self.null_source)
        self.assertFalse(rebuilt.exists())
        subprocess.run([sys.executable, "-c", "import sys; from pathlib import Path; "
            "from tools.experiments.geoparquet import run_gdal_false_bounds_probe as p; "
            "p.rebuild_fixture(Path(sys.argv[1]), null_first=True)", str(self.null_source)],
            cwd=probe.common.ROOT, check=True, capture_output=True, text=True, timeout=10)
        self.assertEqual(rebuilt.read_bytes(), expected)
        self.assertEqual((self.null_source / "false-bounds.parquet").read_bytes(), original)

    def test_null_first_family_rejects_a_valid_file_from_the_other_fixture(self):
        (self.null_source / "false-bounds.parquet").write_bytes((self.source / "false-bounds.parquet").read_bytes())
        with self.assertRaises(ValueError):
            probe.inspect_sources(self.null_source, null_first=True)

    def test_null_first_failure_and_repair_have_separate_qualification(self):
        _, revision = self.packet()
        with patch.object(probe.common, "identity", return_value=revision):
            result = validate(self.root)
        self.assertEqual(result["validation"], "PASS", result)
        self.assertEqual(result["null_first_qualification"]["outcome"], "FAIL")
        self.assertEqual(len(result["null_first_qualification"]["failed_checks"]), 3)
        self.assertEqual(result["null_first_repair_qualification"]["outcome"], "PARTIAL")

    def test_null_first_rebuilt_read_cannot_drop_null_rows_and_still_pass_cli(self):
        packet, revision = self.packet()
        family = packet["null_first"]; key = "rebuilt-bounds--full-read"
        command = probe.query_command(self.null_source, "rebuilt-bounds", "full-read", null_first=True)
        response = self.record(f"null-first--{key}", command, self.geojson([3, 4], null_first=True))
        family["queries"][key] = probe.observe(self.null_carriers["rebuilt-bounds"], "full-read", response, null_first=True)
        family["qualification"] = probe.qualification(family["queries"])
        family["repair"] = probe.repair_observation(self.null_source, family["queries"], null_first=True)
        probe.common.write_json(self.output / "manifest.json", packet)
        with patch.object(probe.common, "identity", return_value=revision), patch("sys.argv", ["validate", "--root", str(self.root)]):
            result = validate(self.root)
            self.assertEqual(result["validation"], "PASS", result)
            self.assertEqual(result["repair_qualification"]["outcome"], "PARTIAL")
            self.assertEqual(result["null_first_repair_qualification"]["outcome"], "FAIL")
            self.assertEqual(validator.main(), 1)

    def test_forged_null_group_layout_prediction_or_qualification_is_rejected(self):
        original, revision = self.packet()
        changes = [lambda p: p["null_first"].update(source_subdirectory="../source"),
                   lambda p: p["null_first"]["mutation"].update(affected_row_groups=[0]),
                   lambda p: p["null_first"]["carriers"]["correct-bounds"]["groups"][0].update(decoded_null_count=0),
                   lambda p: p["null_first"]["carriers"]["correct-bounds"]["groups"][0].update(declared_bounds=None),
                   lambda p: p["null_first"]["queries"]["correct-bounds--point-group"]["expected"].update(predicted_groups_from_declared_bounds=[1]),
                   lambda p: p["null_first"]["qualification"].update(outcome="PARTIAL"),
                   lambda p: p["null_first"]["repair"]["qualification"].update(outcome="FAIL")]
        for change in changes:
            with self.subTest(change=change):
                packet = copy.deepcopy(original); change(packet)
                probe.common.write_json(self.output / "manifest.json", packet)
                with patch.object(probe.common, "identity", return_value=revision):
                    self.assertEqual(validate(self.root)["validation"], "ERROR")

    def test_null_first_command_mount_and_stream_are_bound_to_separate_family(self):
        _, revision = self.packet()
        key = "null-first--correct-bounds--point-group"
        command_path = self.output / f"{key}.command.json"
        saved = json.loads(command_path.read_text())
        changed = copy.deepcopy(saved)
        changed["command"] = probe.query_command(self.source, "correct-bounds", "point-group", null_first=True)
        probe.common.write_json(command_path, changed)
        with patch.object(probe.common, "identity", return_value=revision):
            self.assertEqual(validate(self.root)["validation"], "ERROR")
        probe.common.write_json(command_path, saved)
        (self.output / f"{key}.stdout.txt").write_text(self.geojson([1, 2]))
        with patch.object(probe.common, "identity", return_value=revision):
            self.assertEqual(validate(self.root)["validation"], "ERROR")

    def test_null_last_mutation_preserves_trailing_null_group_and_every_data_page(self):
        control, bad = (self.last_carriers[name] for name in ("correct-bounds", "false-bounds"))
        self.assertEqual(self.last_mutation["affected_row_groups"], [0])
        self.assertEqual(self.last_mutation["changed_footer_bytes"], 8)
        self.assertEqual(control["groups"][1], bad["groups"][1])
        self.assertEqual(control["data_region_sha256"], bad["data_region_sha256"])
        self.assertFalse(bad["groups"][0]["bounds_cover_decoded_points"])
        self.assertEqual(bad["groups"][1]["declared_bounds"], [None] * 4)
        self.assertEqual(bad["groups"][1]["decoded_null_count"], 2)
        self.assertIsNone(self.last_carriers["no-statistics"]["groups"][1]["declared_bounds"])
        self.assertEqual((self.last_source / "rebuilt-bounds.parquet").read_bytes(),
                         (self.last_source / "correct-bounds.parquet").read_bytes())

    def test_null_last_oracle_keeps_both_trailing_null_rows_only_in_full_read(self):
        for name in probe.CARRIERS:
            for query, expected in self.LAST_IDS.items():
                with self.subTest(carrier=name, query=query):
                    actual = probe.expected_query(self.last_carriers[name], query, null_last=True)
                    self.assertEqual(actual["feature_ids_from_full_scan"], expected)
                    response = ({"returncode": 0}, self.geojson(expected, null_last=True), "")
                    observed = probe.observe(self.last_carriers[name], query, response, null_last=True)
                    self.assertEqual(observed["checks"]["result_integrity"], "PASS")
                    if query != "full-read" and name != "no-statistics":
                        self.assertIsNone(actual["predicted_groups_from_declared_bounds"])

    def test_null_last_full_read_rejects_missing_and_invented_null_geometry(self):
        for ids in ([1, 2], [1, 2, 3], [1, 2, 4]):
            with self.subTest(ids=ids):
                response = ({"returncode": 0}, self.geojson(ids, null_last=True), "")
                result = probe.observe(self.last_carriers["correct-bounds"], "full-read", response, null_last=True)
                self.assertEqual(result["checks"]["result_integrity"], "FAIL")
        payload = json.loads(self.geojson([1, 2, 3, 4], null_last=True))
        payload["features"][3]["geometry"] = {"type": "Point", "coordinates": [0., 0.]}
        self.assertFalse(probe.values_match(json.dumps(payload), [1, 2, 3, 4], coordinates=probe.NULL_LAST_POINTS))

    def test_null_last_counts_remain_undetermined_with_empty_native_bounds(self):
        for count in (0, 1, 2):
            with self.subTest(count=count):
                response = ({"returncode": 0}, self.geojson([1, 2], null_last=True), f"PARQUET: {count}/2 row groups selected\n")
                result = probe.observe(self.last_carriers["false-bounds"], "point-group", response, null_last=True)
                self.assertEqual(result["selection_vs_declared_bounds"], "UNDETERMINED")
                self.assertEqual(result["checks"]["result_integrity"], "PASS")

    def test_null_last_fresh_process_rebuild_requires_explicit_family_and_no_control(self):
        original = (self.last_source / "false-bounds.parquet").read_bytes()
        expected = (self.last_source / "correct-bounds.parquet").read_bytes()
        rebuilt = self.last_source / "rebuilt-bounds.parquet"; rebuilt.unlink()
        (self.last_source / "correct-bounds.parquet").unlink()
        for flags in ({}, {"null_first": True}, {"null_first": True, "null_last": True}):
            with self.subTest(flags=flags), self.assertRaises(ValueError):
                probe.rebuild_fixture(self.last_source, **flags)
            self.assertFalse(rebuilt.exists())
        subprocess.run([sys.executable, "-c", "import sys; from pathlib import Path; "
            "from tools.experiments.geoparquet import run_gdal_false_bounds_probe as p; "
            "p.rebuild_fixture(Path(sys.argv[1]), null_last=True)", str(self.last_source)],
            cwd=probe.common.ROOT, check=True, capture_output=True, text=True, timeout=10)
        self.assertEqual(rebuilt.read_bytes(), expected)
        self.assertEqual((self.last_source / "false-bounds.parquet").read_bytes(), original)

    def test_null_last_rejects_other_families_and_ambiguous_generation_without_writes(self):
        path = self.last_source / "false-bounds.parquet"
        for other in (self.source, self.null_source):
            with self.subTest(other=other.name):
                path.write_bytes((other / path.name).read_bytes())
                with self.assertRaises(ValueError):
                    probe.inspect_carrier(self.last_source, "false-bounds", null_last=True)
        empty = self.root / "ambiguous"; empty.mkdir()
        with self.assertRaises(ValueError):
            probe.generate_cases(empty, null_first=True, null_last=True)
        self.assertEqual(list(empty.iterdir()), [])

    def test_null_last_negative_observation_and_repair_remain_separate(self):
        _, revision = self.packet()
        with patch.object(probe.common, "identity", return_value=revision):
            result = validate(self.root)
        self.assertEqual(result["validation"], "PASS", result)
        self.assertEqual(result["null_last_qualification"]["outcome"], "FAIL")
        self.assertEqual(len(result["null_last_qualification"]["failed_checks"]), 3)
        self.assertEqual(result["null_last_repair_qualification"]["outcome"], "PARTIAL")

    def test_null_last_rebuilt_read_cannot_drop_trailing_nulls_and_pass_either_cli(self):
        packet, revision = self.packet()
        family = packet["null_last"]; key = "rebuilt-bounds--full-read"
        command = probe.query_command(self.last_source, "rebuilt-bounds", "full-read", null_last=True)
        response = self.record(f"null-last--{key}", command, self.geojson([1, 2], null_last=True))
        family["queries"][key] = probe.observe(self.last_carriers["rebuilt-bounds"], "full-read", response, null_last=True)
        family["qualification"] = probe.qualification(family["queries"])
        family["repair"] = probe.repair_observation(self.last_source, family["queries"], null_last=True)
        probe.common.write_json(self.output / "manifest.json", packet)
        with patch.object(probe.common, "identity", return_value=revision), patch("sys.argv", ["validate", "--root", str(self.root)]):
            result = validate(self.root)
            self.assertEqual(result["validation"], "PASS", result)
            self.assertEqual(result["null_last_repair_qualification"]["outcome"], "FAIL")
            self.assertEqual(result["null_first_repair_qualification"]["outcome"], "PARTIAL")
            self.assertEqual(validator.main(), 1)
        with patch.object(probe, "run", return_value=packet), patch.object(probe.common, "write_json"), patch("sys.argv", ["probe", "--output", str(self.root)]):
            self.assertEqual(probe.main(), 1)

    def test_forged_or_missing_null_last_family_cannot_pass_replay(self):
        original, revision = self.packet()
        changes = [lambda p: p.pop("null_last"),
                   lambda p: p.update(profile="kfm.geoparquet-gdal-false-bounds-observation.v3"),
                   lambda p: p["null_last"].update(source_subdirectory="null-first"),
                   lambda p: p["null_last"]["mutation"].update(affected_row_groups=[1]),
                   lambda p: p["null_last"]["carriers"]["correct-bounds"]["groups"][1].update(decoded_null_count=0),
                   lambda p: p["null_last"]["carriers"]["correct-bounds"]["groups"][1].update(declared_bounds=None),
                   lambda p: p["null_last"]["queries"]["correct-bounds--point-group"]["expected"].update(predicted_groups_from_declared_bounds=[0]),
                   lambda p: p["null_last"]["qualification"].update(outcome="PARTIAL"),
                   lambda p: p["null_last"]["repair"]["qualification"].update(outcome="FAIL")]
        for change in changes:
            with self.subTest(change=change):
                packet = copy.deepcopy(original); change(packet)
                probe.common.write_json(self.output / "manifest.json", packet)
                with patch.object(probe.common, "identity", return_value=revision):
                    self.assertEqual(validate(self.root)["validation"], "ERROR")

    def test_null_last_execution_error_is_retained_and_fails_both_clis(self):
        packet, revision = self.packet()
        family = packet["null_last"]; key = "false-bounds--full-read"
        command = probe.query_command(self.last_source, "false-bounds", "full-read", null_last=True)
        record, stdout, stderr = self.record(f"null-last--{key}", command, "")
        record["returncode"] = 124
        probe.common.write_json(self.output / f"null-last--{key}.command.json", record)
        family["queries"][key] = probe.observe(self.last_carriers["false-bounds"], "full-read", (record, stdout, stderr), null_last=True)
        family["qualification"] = probe.qualification(family["queries"])
        probe.common.write_json(self.output / "manifest.json", packet)
        with patch.object(probe.common, "identity", return_value=revision), patch("sys.argv", ["validate", "--root", str(self.root)]):
            result = validate(self.root)
            self.assertEqual(result["validation"], "PASS", result)
            self.assertEqual(result["null_last_qualification"]["outcome"], "ERROR")
            self.assertEqual(result["null_last_repair_qualification"]["outcome"], "PARTIAL")
            self.assertEqual(validator.main(), 1)
        with patch.object(probe, "run", return_value=packet), patch.object(probe.common, "write_json"), patch("sys.argv", ["probe", "--output", str(self.root)]):
            self.assertEqual(probe.main(), 1)

    def test_null_last_command_mount_and_stream_are_bound_to_its_family(self):
        _, revision = self.packet()
        key = "null-last--correct-bounds--point-group"
        path = self.output / f"{key}.command.json"; saved = path.read_bytes()
        command = json.loads(saved)
        command["command"] = probe.query_command(self.null_source, "correct-bounds", "point-group", null_last=True)
        probe.common.write_json(path, command)
        with patch.object(probe.common, "identity", return_value=revision):
            self.assertEqual(validate(self.root)["validation"], "ERROR")
        path.write_bytes(saved)
        (self.output / f"{key}.stdout.txt").write_text(self.geojson([3, 4], null_first=True))
        with patch.object(probe.common, "identity", return_value=revision):
            self.assertEqual(validate(self.root)["validation"], "ERROR")
