"""Real TIFF controls for the bounded COG experiment; GDAL is an explicit dependency."""
from __future__ import annotations

import copy
import base64
import contextlib
import gzip
import io
import importlib.util
import json
from pathlib import Path
import sys
import tarfile
import tempfile
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools.experiments.cog import native_probe as probe

HAS_GDAL = importlib.util.find_spec("osgeo") is not None


class FileBoundaryTests(unittest.TestCase):
    def test_regular_file_bound_and_symlink_rejection(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "bytes"
            path.write_bytes(b"1234")
            self.assertEqual(probe.regular_bytes(path, 4), b"1234")
            with self.assertRaises(ValueError):
                probe.regular_bytes(path, 3)
            link = Path(tmp) / "link"
            link.symlink_to(path)
            with self.assertRaises(ValueError):
                probe.regular_bytes(link)
            self.assertEqual(path.read_bytes(), b"1234")

    def test_log_packet_roundtrip_binds_actual_files_and_source(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "source.py").write_bytes(b"synthetic source\n")
            output = root / "output"
            output.mkdir()
            raw = bytes(range(256)) * 20
            (output / "fixture.tif").write_bytes(raw)
            stream = io.StringIO()
            git_results = ["a" * 40, "b" * 40, ""]
            with mock.patch.object(probe, "ROOT", root), mock.patch.object(
                probe, "SOURCE_PATHS", ("source.py",)
            ), mock.patch.object(probe.subprocess, "check_output", side_effect=git_results), contextlib.redirect_stdout(stream):
                probe.emit_packet(output)
            lines = stream.getvalue().splitlines()
            self.assertEqual(lines[-1], "KFM_COG_NATIVE_PACKET_END")
            packed = base64.b64decode("".join(lines[1:-1]), validate=True)
            self.assertEqual(lines[0], "KFM_COG_NATIVE_PACKET_V1 " + probe.digest(packed))
            with tarfile.open(fileobj=io.BytesIO(gzip.decompress(packed))) as archive:
                self.assertEqual(set(archive.getnames()), {"fixture.tif", "packet-index.json"})
                self.assertEqual(archive.extractfile("fixture.tif").read(), raw)
                index = json.load(archive.extractfile("packet-index.json"))
            self.assertEqual(index["files"]["fixture.tif"], {"bytes": len(raw), "sha256": probe.digest(raw)})
            self.assertEqual(index["sources"], {"source.py": probe.digest(b"synthetic source\n")})
            self.assertTrue(index["clean"])

    def test_packet_rejects_symlink_before_reading_or_git_calls(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "link").symlink_to(root / "missing")
            with mock.patch.object(probe.subprocess, "check_output") as git, self.assertRaises(ValueError):
                probe.emit_packet(root)
            git.assert_not_called()

    def test_packet_file_count_is_bounded_before_git_calls(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for i in range(65):
                (root / str(i)).write_bytes(b"")
            with mock.patch.object(probe.subprocess, "check_output") as git, self.assertRaises(ValueError):
                probe.emit_packet(root)
            git.assert_not_called()


@unittest.skipUnless(HAS_GDAL, "GDAL bindings required; exercised by cog-native-probe CI")
class NativeCOGTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.temp.cleanup)
        cls.output = Path(cls.temp.name) / "probe"
        cls.report = probe.run(cls.output)

    def test_real_carriers_and_expected_outcomes(self):
        self.assertTrue(self.report["expected_results_match"])
        self.assertEqual(self.report["acceptance"], "PARTIAL")
        self.assertEqual(set(self.report["cases"]), set(probe.EXPECTED))
        for name, case in self.report["cases"].items():
            with self.subTest(name=name):
                raw = (self.output / name).read_bytes()
                self.assertIn(raw[:4], (b"II*\x00", b"MM\x00*"))
                self.assertEqual(case["bytes"], len(raw))
                self.assertEqual(case["sha256"], probe.digest(raw))
        valid = self.report["cases"]["valid.tif"]
        self.assertEqual(valid["validation"]["warnings"], [])
        self.assertEqual(valid["validation"]["errors"], [])
        self.assertTrue(valid["samples_exact"])
        self.assertTrue(valid["metadata_overviews_masks_exact"])
        self.assertTrue(valid["byte_ranges_within_file"])
        self.assertEqual(len(valid["byte_ranges"]), 21)
        self.assertEqual({row["level"] for row in valid["byte_ranges"]}, {0, 1, 2})

    def test_two_independent_writes_are_byte_identical(self):
        self.assertEqual((self.output / "valid.tif").read_bytes(),
                         (self.output / "repeat.tif").read_bytes())

    def test_leader_corruption_is_structural_not_pixel_drift(self):
        case = self.report["cases"]["bad-leader.tif"]
        self.assertTrue(case["validation"]["errors"])
        self.assertTrue(case["samples_exact"])
        original = (self.output / "valid.tif").read_bytes()
        changed = (self.output / "bad-leader.tif").read_bytes()
        self.assertEqual(len(original), len(changed))
        self.assertEqual(sum(a != b for a, b in zip(original, changed)), 1)

    def test_one_interior_pixel_changes_without_a_structural_error(self):
        from osgeo import gdal

        case = self.report["cases"]["bad-pixel.tif"]
        self.assertTrue(case["validation"]["strict_clean"])
        self.assertFalse(case["samples_exact"])
        self.assertTrue(case["metadata_overviews_masks_exact"])
        with gdal.Open(str(self.output / "bad-pixel.tif")) as ds:
            actual = ds.GetRasterBand(1).ReadRaster()
        differences = [i for i, (a, b) in enumerate(zip(actual, probe.pixels())) if a != b]
        self.assertEqual(differences, [128 * probe.SIZE + 128])

    def test_truncation_fails_bounds_and_decoding_independently_of_validator(self):
        case = self.report["cases"]["truncated.tif"]
        self.assertFalse(case["byte_ranges_within_file"])
        self.assertFalse(case["samples_exact"])
        self.assertEqual(case["raster_read_error"], "TIFF_RASTER_READ_ERROR")
        self.assertEqual((self.output / "truncated.tif").read_bytes(),
                         (self.output / "valid.tif").read_bytes()[:-16])

    def test_striped_control_keeps_pixels_but_fails_profile(self):
        case = self.report["cases"]["striped.tif"]
        self.assertTrue(case["samples_exact"])
        self.assertFalse(case["metadata_overviews_masks_exact"])
        self.assertFalse(case["validation"]["strict_clean"])
        self.assertTrue(case["validation"]["warnings"] or case["validation"]["errors"])

    def test_semantic_failure_cannot_be_hidden_by_a_clean_format_result(self):
        cases = copy.deepcopy(self.report["cases"])
        cases["valid.tif"] = cases["bad-pixel.tif"]
        self.assertFalse(probe.matches_expected(cases, False))

    def test_reinspection_preserves_files_and_recovers_after_bad_inputs(self):
        before = {p.name: p.read_bytes() for p in self.output.iterdir()}
        for name in ("truncated.tif", "bad-leader.tif", "bad-pixel.tif", "valid.tif"):
            observed = probe.observe(self.output / name)
            self.assertEqual(observed, self.report["cases"][name])
        self.assertTrue(observed["samples_exact"])
        self.assertEqual(before, {p.name: p.read_bytes() for p in self.output.iterdir()})

    def test_version_mismatch_precedes_output_writes(self):
        output = Path(self.temp.name) / "wrong-version"
        with self.assertRaisesRegex(ValueError, "version mismatch"):
            probe.run(output, require_version="not-the-installed-version")
        self.assertFalse(output.exists())

    def test_existing_outputs_are_never_replaced(self):
        before = {p.name: p.read_bytes() for p in self.output.iterdir()}
        with self.assertRaises(ValueError):
            probe.run(self.output)
        self.assertEqual(before, {p.name: p.read_bytes() for p in self.output.iterdir()})


if __name__ == "__main__":
    unittest.main()
