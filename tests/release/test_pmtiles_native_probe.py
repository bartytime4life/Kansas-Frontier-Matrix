"""Independent native consumer and malformed-control checks on fixed PMTiles bytes."""
from __future__ import annotations

import importlib.util
import gzip
import json
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools.experiments.pmtiles import native_probe as probe

HAS_GDAL = importlib.util.find_spec("osgeo") is not None


class FixedSourceTests(unittest.TestCase):
    def test_committed_bytes_match_the_existing_browser_manifest(self):
        spec, files = probe.source(probe.FIXTURES)
        self.assertEqual(spec["profile"], "kfm.synthetic-pmtiles.v1")
        self.assertEqual(len(files), 5)
        self.assertEqual([row["name"] for row in spec["fixtures"]],
                         ["base", "replacement", "empty", "malformed"])

    def test_altered_archive_or_reference_manifest_is_not_reinterpreted(self):
        _, files = probe.source(probe.FIXTURES)
        for changed in ("pmtiles-base.pmtiles", "pmtiles-archives.json"):
            with self.subTest(changed=changed), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                for name, raw in files.items():
                    (root / name).write_bytes(raw)
                path = root / changed
                path.write_bytes(path.read_bytes() + b" ")
                with self.assertRaisesRegex(ValueError, "digest mismatch"):
                    probe.source(root)

    def test_gzip_controls_keep_plain_payloads_and_coherent_section_lengths(self):
        spec, files = probe.source(probe.FIXTURES)
        reference = next(row for row in spec["fixtures"] if row["name"] == "base")
        original = files[reference["file"]]
        variants, faults = probe.gzip_variants(original)
        self.assertEqual(len(variants), 9)
        original_metadata = original[reference["metadataOffset"]:
                                     reference["metadataOffset"] + reference["metadataLength"]]
        original_tile = original[reference["tileOffset"]:]
        flags = {"gzip-internal": (2, 1), "gzip-tile": (1, 2), "gzip-both": (2, 2)}
        for name, compression in flags.items():
            with self.subTest(name=name):
                raw = variants[name]
                fields = struct.unpack_from("<11Q", raw, 8)
                self.assertIsNone(faults[name])
                self.assertEqual(tuple(raw[97:99]), compression)
                self.assertEqual(fields[0], 127)
                self.assertEqual(fields[2], fields[0] + fields[1])
                self.assertLess(fields[2] + fields[3], fields[6])
                self.assertEqual((fields[4], fields[5]), (fields[6], 0))
                self.assertEqual(fields[6], reference["tileOffset"])
                self.assertEqual(fields[6] + fields[7], len(raw))
                self.assertEqual(fields[8:], (1, 1, 1))
                sections = []
                for offset, length, codec in [(*fields[:2], compression[0]),
                                               (*fields[2:4], compression[0]),
                                               (*fields[6:8], compression[1])]:
                    member = raw[offset:offset + length]
                    if codec == 2:
                        self.assertEqual(member[:3], b"\x1f\x8b\x08")
                        self.assertEqual(member[3:8], b"\x00" * 5)  # No flags or clock.
                        member = gzip.decompress(member)
                    sections.append(member)
                self.assertEqual(sections[1:], [original_metadata, original_tile])
                # Independently decode all five root varints: one z0 entry,
                # run length one, exact stored tile length, relative offset zero.
                values, current, shift = [], 0, 0
                for byte in sections[0]:
                    current |= (byte & 127) << shift
                    if byte & 128:
                        shift += 7
                    else:
                        values.append(current)
                        current, shift = 0, 0
                self.assertEqual(shift, 0)
                self.assertEqual(values, [1, 0, 1, fields[7], 1])

    def test_each_gzip_fault_is_confined_to_one_declared_member(self):
        _, files = probe.source(probe.FIXTURES)
        variants, faults = probe.gzip_variants(files["pmtiles-base.pmtiles"])
        negatives = {name: section for name, section in faults.items() if section}
        self.assertEqual(len(negatives), 6)
        for name, damaged in negatives.items():
            with self.subTest(name=name):
                raw = variants[name]
                fields = struct.unpack_from("<8Q", raw, 8)
                self.assertEqual(tuple(raw[97:99]), (2, 2))
                self.assertEqual(fields[2], fields[0] + fields[1])
                self.assertEqual(fields[6] + fields[7], len(raw))
                failures = []
                for section, (offset, length) in {"root": fields[:2],
                                                  "metadata": fields[2:4],
                                                  "tile": fields[6:8]}.items():
                    try:
                        gzip.decompress(raw[offset:offset + length])
                    except (OSError, EOFError):
                        failures.append(section)
                self.assertEqual(failures, [damaged])

    def test_same_toolchain_repacking_reproduces_bytes_and_keeps_originals(self):
        _, files = probe.source(probe.FIXTURES)
        before = dict(files)
        first = probe.gzip_variants(files["pmtiles-base.pmtiles"])
        self.assertEqual(first, probe.gzip_variants(files["pmtiles-base.pmtiles"]))
        self.assertEqual(files, before)

    def test_leaf_pointers_keep_payloads_and_use_section_relative_offsets(self):
        _, files = probe.source(probe.FIXTURES)
        original = files["pmtiles-base.pmtiles"]
        source_fields = struct.unpack_from("<11Q", original, 8)
        variants, faults = probe.leaf_variants(original)
        self.assertEqual(len(variants), 6)
        flags = {"leaf-uncompressed": (1, 1), "leaf-internal-gzip": (2, 1),
                 "leaf-tile-gzip": (1, 2), "leaf-both-gzip": (2, 2)}
        for name, compression in flags.items():
            with self.subTest(name=name):
                raw = variants[name]
                fields = struct.unpack_from("<11Q", raw, 8)
                self.assertIsNone(faults[name])
                self.assertEqual(tuple(raw[97:99]), compression)
                self.assertEqual(fields[0], 127)
                self.assertLessEqual(fields[0] + fields[1], 16384)
                self.assertEqual(fields[2], fields[0] + fields[1])
                self.assertEqual(fields[4], fields[2] + fields[3])
                self.assertGreater(fields[5], 0)
                self.assertLessEqual(fields[4] + fields[5], fields[6])
                self.assertEqual(fields[6], source_fields[6])
                self.assertEqual(fields[6] + fields[7], len(raw))
                self.assertEqual(fields[8:], (1, 1, 1))
                sections = []
                for offset, length, codec in [(*fields[:2], compression[0]),
                                               (*fields[2:4], compression[0]),
                                               (*fields[4:6], compression[0]),
                                               (*fields[6:8], compression[1])]:
                    member = raw[offset:offset + length]
                    if codec == 2:
                        self.assertEqual(member[:8], b"\x1f\x8b\x08" + b"\x00" * 5)
                        member = gzip.decompress(member)
                    sections.append(member)
                self.assertEqual(sections[1], original[source_fields[2]:
                                                       source_fields[2] + source_fields[3]])
                self.assertEqual(sections[3], original[source_fields[6]:])
                # Decode independently: count, ID delta, run, stored length,
                # offset+1. Root run 0 points into leaves; leaf run 1 into tiles.
                for section, expected in [(sections[0], [1, 0, 0, fields[5], 1]),
                                          (sections[2], [1, 0, 1, fields[7], 1])]:
                    values, current, shift = [], 0, 0
                    for byte in section:
                        current |= (byte & 127) << shift
                        if byte & 128:
                            shift += 7
                        else:
                            values.append(current)
                            current, shift = 0, 0
                    self.assertEqual(shift, 0)
                    self.assertEqual(values, expected)

    def test_leaf_damage_keeps_other_members_and_stored_pointer_length_valid(self):
        _, files = probe.source(probe.FIXTURES)
        variants, faults = probe.leaf_variants(files["pmtiles-base.pmtiles"])
        negatives = {name: section for name, section in faults.items() if section}
        self.assertEqual(len(negatives), 2)
        for name, damaged in negatives.items():
            with self.subTest(name=name):
                raw = variants[name]
                fields = struct.unpack_from("<8Q", raw, 8)
                self.assertEqual(tuple(raw[97:99]), (2, 2))
                self.assertEqual(fields[2], fields[0] + fields[1])
                self.assertEqual(fields[4], fields[2] + fields[3])
                self.assertLessEqual(fields[4] + fields[5], fields[6])
                self.assertEqual(fields[6] + fields[7], len(raw))
                failures, decoded = [], {}
                for section, (offset, length) in {"root": fields[:2],
                                                  "metadata": fields[2:4],
                                                  "leaf": fields[4:6],
                                                  "tile": fields[6:8]}.items():
                    try:
                        decoded[section] = gzip.decompress(raw[offset:offset + length])
                    except (OSError, EOFError):
                        failures.append(section)
                self.assertEqual(failures, ["leaf"])
                self.assertEqual(damaged, "leaf")
                # This tiny leaf's length fits one varint byte, even truncated.
                self.assertLess(fields[5], 128)
                self.assertEqual(decoded["root"], bytes([1, 0, 0, fields[5], 1]))
                control = probe.gzip_integrity(variants["leaf-both-gzip"], include_leaf=True)
                inspected = probe.gzip_integrity(raw, include_leaf=True)
                for section in ("metadata", "tile"):
                    self.assertEqual(inspected[section]["stored_sha256"],
                                     control[section]["stored_sha256"])

    def test_leaf_repacking_is_repeatable_and_preserves_original_inputs(self):
        _, files = probe.source(probe.FIXTURES)
        before = dict(files)
        first = probe.leaf_variants(files["pmtiles-base.pmtiles"])
        self.assertEqual(first, probe.leaf_variants(files["pmtiles-base.pmtiles"]))
        self.assertEqual(probe.source(probe.FIXTURES)[1], before)
        self.assertEqual(files, before)


@unittest.skipUnless(HAS_GDAL, "GDAL bindings absent; dedicated native workflow must execute")
class NativeConsumerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix="kfm-pmtiles-native-test-")
        cls.root = Path(cls.temp.name)
        cls.output = cls.root / "probe"
        cls.before = probe.source(probe.FIXTURES)[1]
        cls.report = probe.run(cls.output)

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def test_native_controls_pass_without_upgrading_acceptance(self):
        self.assertTrue(self.report["checks_pass"], self.report["checks"])
        self.assertEqual(self.report["authority"], "NONE")
        self.assertEqual(self.report["outcome"], "PARTIAL")
        self.assertEqual(len(self.report["cases"]), 8)

    def test_both_point_archives_preserve_ids_boolean_properties_and_crs(self):
        for name, ids in [("base", [101, 202, 909]), ("replacement", [202, 303, 919])]:
            with self.subTest(name=name):
                result = self.report["cases"][name]
                self.assertTrue(result["semantic_match"], result)
                self.assertEqual(result["driver"], "PMTiles")
                layer = result["layers"][0]
                self.assertEqual((layer["epsg"], layer["axis_mapping"]), ("3857", [1, 2]))
                rows = layer["features"]
                self.assertEqual([r["properties"]["mvt_id"] for r in rows], ids)
                self.assertTrue(all(r["properties"]["synthetic"] is True for r in rows))
                self.assertEqual([r["geometry"]["type"] for r in rows], ["Point"] * 3)
                self.assertEqual(len({r["id"] for r in rows}), 3)

    def test_tolerated_empty_is_distinct_from_corrupt_or_truncated_tile(self):
        empty = self.report["cases"]["empty"]
        self.assertTrue(empty["semantic_match"])
        self.assertEqual(empty["layers"][0]["features"], [])
        self.assertEqual(empty["diagnostics"], [])
        for name in ("truncated-tile", "bad-protobuf"):
            with self.subTest(name=name):
                result = self.report["cases"][name]
                self.assertFalse(result["semantic_match"])
                self.assertTrue(result["read_status"] == "ERROR" or result["diagnostics"])

    def test_magic_and_truncated_header_are_rejected(self):
        for name in ("malformed", "truncated-header"):
            with self.subTest(name=name):
                self.assertEqual(self.report["cases"][name]["read_status"], "ERROR")

    def test_one_changed_coordinate_is_detected_without_a_driver_error(self):
        result = self.report["cases"]["shifted-point"]
        self.assertEqual(result["read_status"], "DECODED")
        self.assertEqual(result["diagnostics"], [])
        self.assertEqual(result["coordinate_mismatch_ids"], [101])
        self.assertTrue(result["checks"]["properties"])
        self.assertFalse(result["semantic_match"])
        old = self.before["pmtiles-base.pmtiles"]
        new = (self.output / "shifted-point.pmtiles").read_bytes()
        self.assertEqual(len(new), len(old))
        self.assertEqual(sum(a != b for a, b in zip(old, new)), 1)

    def test_same_process_recovery_and_all_input_bytes_are_preserved(self):
        self.assertEqual(self.report["recovery"], self.report["cases"]["base"])
        self.assertEqual(probe.source(probe.FIXTURES)[1], self.before)
        self.assertTrue(self.report["checks"]["source_and_case_bytes_unchanged"])
        self.assertEqual(json.loads((self.output / "report.json").read_text()), self.report)

    def test_gzip_positive_reads_equal_the_original_native_semantics(self):
        self.assertEqual(len(self.report["gzip_cases"]), 9)
        for name in ("gzip-internal", "gzip-tile", "gzip-both"):
            with self.subTest(name=name):
                result = self.report["gzip_cases"][name]
                self.assertEqual(result["native"],
                                 {**self.report["cases"]["base"], "file": name + ".pmtiles"})
                self.assertFalse(any(member["status"] == "ERROR"
                                     for member in result["member_integrity"].values()))
                raw = (self.output / (name + ".pmtiles")).read_bytes()
                self.assertEqual(self.report["derived_sha256"][name], probe.digest(raw))

    def test_all_six_damaged_gzip_streams_are_distinct_from_valid_empty(self):
        negatives = {name: row for name, row in self.report["gzip_cases"].items()
                     if row["expected_damaged_section"]}
        self.assertEqual(len(negatives), 6)
        for name, row in negatives.items():
            with self.subTest(name=name):
                self.assertFalse(row["native"]["semantic_match"])
                self.assertTrue(row["native"]["read_status"] == "ERROR"
                                or row["native"]["diagnostics"])
                failures = [part for part, member in row["member_integrity"].items()
                            if member["status"] == "ERROR"]
                self.assertEqual(failures, [row["expected_damaged_section"]])
        self.assertTrue(self.report["cases"]["empty"]["semantic_match"])
        self.assertEqual(self.report["recovery"], self.report["cases"]["base"])

    def test_wrong_version_and_existing_output_do_not_write(self):
        with self.assertRaisesRegex(ValueError, "version"):
            probe.run(self.root / "wrong-version", require_version="0.0.0")
        self.assertFalse((self.root / "wrong-version").exists())
        snapshot = {p.name: p.read_bytes() for p in self.output.iterdir()}
        with self.assertRaisesRegex(ValueError, "new or empty"):
            probe.run(self.output)
        self.assertEqual({p.name: p.read_bytes() for p in self.output.iterdir()}, snapshot)

    def test_four_leaf_reads_preserve_the_original_native_observation(self):
        self.assertEqual(len(self.report["leaf_cases"]), 6)
        positives = {name: row for name, row in self.report["leaf_cases"].items()
                     if row["expected_damaged_section"] is None}
        self.assertEqual(len(positives), 4)
        for name, row in positives.items():
            with self.subTest(name=name):
                self.assertEqual(row["native"],
                                 {**self.report["cases"]["base"], "file": name + ".pmtiles"})
                self.assertFalse(any(member["status"] == "ERROR"
                                     for member in row["member_integrity"].values()))
                raw = (self.output / (name + ".pmtiles")).read_bytes()
                self.assertEqual(self.report["derived_sha256"][name], probe.digest(raw))

    def test_two_leaf_faults_are_rejected_and_valid_base_recovers(self):
        negatives = {name: row for name, row in self.report["leaf_cases"].items()
                     if row["expected_damaged_section"]}
        self.assertEqual(len(negatives), 2)
        for name, row in negatives.items():
            with self.subTest(name=name):
                self.assertFalse(row["native"]["semantic_match"])
                self.assertTrue(row["native"]["read_status"] == "ERROR"
                                or row["native"]["diagnostics"])
                self.assertEqual([part for part, member in row["member_integrity"].items()
                                  if member["status"] == "ERROR"], ["leaf"])
        self.assertEqual(self.report["recovery"], self.report["cases"]["base"])

    def test_source_and_linked_output_are_refused(self):
        with self.assertRaisesRegex(ValueError, "outside source"):
            probe.run(probe.FIXTURES / "unexpected-probe")
        link = self.root / "linked"
        link.symlink_to(self.output, target_is_directory=True)
        with self.assertRaisesRegex(ValueError, "non-symlink"):
            probe.run(link)

    def test_separate_cli_process_records_the_same_semantics(self):
        output = self.root / "cli"
        completed = subprocess.run(
            [sys.executable, str(ROOT / "tools/experiments/pmtiles/native_probe.py"),
             "--output", str(output), "--require-version", self.report["gdal"]],
            capture_output=True, text=True, timeout=30,
        )
        self.assertEqual(completed.returncode, 0, completed.stderr)
        self.assertEqual(completed.stderr, "")
        self.assertTrue(json.loads(completed.stdout)["checks_pass"])
        self.assertEqual(json.loads((output / "report.json").read_text()), self.report)


if __name__ == "__main__":
    unittest.main()
