"""Independent native consumer and malformed-control checks on fixed PMTiles bytes."""
from __future__ import annotations

import importlib.util
import json
from pathlib import Path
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

    def test_wrong_version_and_existing_output_do_not_write(self):
        with self.assertRaisesRegex(ValueError, "version"):
            probe.run(self.root / "wrong-version", require_version="0.0.0")
        self.assertFalse((self.root / "wrong-version").exists())
        snapshot = {p.name: p.read_bytes() for p in self.output.iterdir()}
        with self.assertRaisesRegex(ValueError, "new or empty"):
            probe.run(self.output)
        self.assertEqual({p.name: p.read_bytes() for p in self.output.iterdir()}, snapshot)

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
