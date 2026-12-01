"""Pillow-only consumer checks; native fixtures are supplied by the dedicated job."""
from __future__ import annotations

import contextlib
import copy
import importlib.util
import io
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools.experiments.cog import pillow_probe as probe

HAS_PILLOW = importlib.util.find_spec("PIL") is not None
FIXTURES = os.environ.get("KFM_COG_FIXTURE_DIR")


class BoundaryTests(unittest.TestCase):
    def test_read_bound_and_symlink_preserve_input(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "input"
            path.write_bytes(b"unchanged")
            link = Path(tmp) / "link"
            link.symlink_to(path)
            with self.assertRaises(ValueError):
                probe.regular_bytes(link)
            with mock.patch.object(probe, "LIMIT", 3), self.assertRaises(ValueError):
                probe.regular_bytes(path)
            self.assertEqual(path.read_bytes(), b"unchanged")

    def test_reference_has_known_corners_cells_and_overview_samples(self):
        raw = probe.reference_pixels(1024)
        self.assertEqual(raw[:64], bytes(64))
        self.assertEqual(raw[64], 17)
        self.assertEqual(raw[64 * 1024], 49)
        for factor in (2, 4):
            with self.subTest(factor=factor):
                expected = b"".join(raw[y * 1024:(y + 1) * 1024:factor]
                                    for y in range(0, 1024, factor))
                self.assertEqual(probe.reference_pixels(1024 // factor), expected)


@unittest.skipUnless(HAS_PILLOW, "Pillow required; pinned in cog-native-probe CI")
class PillowBoundaryTests(unittest.TestCase):
    def test_compressed_and_other_sized_images_stay_outside_the_fixed_profile(self):
        from PIL import Image
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "unsupported.tif"
            for size, compression, error in (((1024, 1024), "tiff_lzw", "RAW_DECODER_REQUIRED"),
                                              ((16, 16), "raw", "FIXED_PROFILE_REQUIRED")):
                with self.subTest(size=size, compression=compression):
                    Image.new("L", size).save(path, compression=compression)
                    before = path.read_bytes()
                    self.assertEqual(probe.observe(path)["error"], error)
                    self.assertEqual(path.read_bytes(), before)

    def test_invalid_header_is_finite_and_valid_reader_configuration_survives(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "invalid.tif"
            for raw, error in ((b"not TIFF", "CLASSIC_TIFF_REQUIRED"),
                               (b"II*\x00" + b"\xff" * 4, "TIFF_READ_ERROR")):
                with self.subTest(error=error):
                    path.write_bytes(raw)
                    self.assertEqual(probe.observe(path)["error"], error)
                    self.assertEqual(path.read_bytes(), raw)

    def test_permissive_truncation_and_libtiff_configuration_are_rejected(self):
        from PIL import ImageFile, TiffImagePlugin
        for module, name in ((ImageFile, "LOAD_TRUNCATED_IMAGES"), (TiffImagePlugin, "READ_LIBTIFF")):
            with self.subTest(name=name), mock.patch.object(module, name, True), self.assertRaises(ValueError):
                probe.observe(Path("not-read"))

    def test_wrong_version_and_invalid_cli_inputs_do_not_write(self):
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "report.json"
            with self.assertRaisesRegex(ValueError, "version mismatch"):
                probe.run(Path(tmp), output, require_version="different")
            stream = io.StringIO()
            with contextlib.redirect_stdout(stream):
                status = probe.main(["--input", tmp, "--output", str(output)])
            self.assertEqual(status, 1)
            self.assertEqual(json.loads(stream.getvalue()), {"error": "PILLOW_PROBE_INPUT_OR_OUTPUT_INVALID"})
            self.assertFalse(output.exists())


@unittest.skipUnless(HAS_PILLOW and FIXTURES, "Pinned native TIFF controls required; supplied by cog-native-probe CI")
class NativeFixtureConsumerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.input_dir = Path(FIXTURES)
        cls.temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.temp.cleanup)
        cls.output = Path(cls.temp.name) / "pillow.json"
        cls.report = probe.run(cls.input_dir, cls.output)
        cls.native = json.loads(probe.regular_bytes(cls.input_dir / "report.json"))

    def test_all_six_controls_match_and_actual_carrier_hashes_ranges_agree(self):
        self.assertTrue(self.report["expected_results_match"])
        self.assertEqual(self.report["acceptance"], "PARTIAL")
        for name, case in self.report["cases"].items():
            with self.subTest(name=name):
                native = self.native["cases"][name]
                for field in ("sha256", "bytes", "byte_ranges", "byte_ranges_within_file"):
                    self.assertEqual(case[field], native[field])
                self.assertEqual(case["levels"][0]["samples_exact"], native["samples_exact"])

    def test_bad_pixel_is_exactly_one_difference_and_overviews_are_unchanged(self):
        levels = self.report["cases"]["bad-pixel.tif"]["levels"]
        self.assertEqual([row["different_pixels"] for row in levels], [1, 0, 0])
        self.assertEqual([row["samples_exact"] for row in levels], [False, True, True])

    def test_bad_leader_is_readable_without_claiming_cog_conformance(self):
        case = self.report["cases"]["bad-leader.tif"]
        self.assertTrue(all(row["samples_exact"] for row in case["levels"]))
        self.assertFalse(self.native["cases"]["bad-leader.tif"]["validation"]["strict_clean"])

    def test_truncated_base_fails_but_intact_overviews_remain_readable(self):
        levels = self.report["cases"]["truncated.tif"]["levels"]
        self.assertEqual(levels[0]["read_error"], "TIFF_PIXEL_READ_ERROR")
        self.assertIsNone(levels[0]["decoded_sha256"])
        self.assertTrue(all(row["samples_exact"] for row in levels[1:]))

    def test_same_process_recovery_and_existing_report_preservation(self):
        self.assertTrue(self.report["same_process_recovery"])
        self.assertTrue(self.report["inputs_unchanged"])
        before = self.output.read_bytes()
        with self.assertRaises(ValueError):
            probe.run(self.input_dir, self.output)
        self.assertEqual(self.output.read_bytes(), before)

    def test_libtiff_decoder_is_never_called(self):
        from PIL import Image
        with mock.patch.object(Image.core, "libtiff_decoder", side_effect=AssertionError("libtiff used")):
            case = probe.observe(self.input_dir / "valid.tif")
        self.assertTrue(all(row["samples_exact"] for row in case["levels"]))
        self.assertTrue(all(row["decoder_names"] == ["raw"] and not row["uses_libtiff"] for row in case["levels"]))

    def test_consumer_process_does_not_import_gdal_or_rasterio(self):
        command = [sys.executable, "-B", "-c",
                   "import sys; from pathlib import Path; from tools.experiments.cog import pillow_probe as p; "
                   "r=p.observe(Path(sys.argv[1])); assert r['levels'][0]['samples_exact']; "
                   "assert not any(n.split('.')[0] in ('osgeo','rasterio') for n in sys.modules)",
                   str(self.input_dir / "valid.tif")]
        result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_actual_geotiff_pixel_scale_change_is_detected(self):
        raw = bytearray(probe.regular_bytes(self.input_dir / "valid.tif"))
        endian = "<" if raw[:2] == b"II" else ">"
        directory = struct.unpack_from(endian + "I", raw, 4)[0]
        count = struct.unpack_from(endian + "H", raw, directory)[0]
        for index in range(count):
            entry = directory + 2 + index * 12
            if struct.unpack_from(endian + "H", raw, entry)[0] == 33550:
                offset = struct.unpack_from(endian + "I", raw, entry + 8)[0]
                struct.pack_into(endian + "d", raw, offset, 2 / 1024)
                break
        else:
            self.fail("fixture lacks pixel scale")
        changed = Path(self.temp.name) / "changed-scale.tif"
        changed.write_bytes(raw)
        case = probe.observe(changed)
        self.assertFalse(case["base_geotags_match"])
        self.assertTrue(all(row["samples_exact"] for row in case["levels"]))
        cases = copy.deepcopy(self.report["cases"])
        cases["valid.tif"] = case
        self.assertFalse(probe.matches_expected(cases))


if __name__ == "__main__":
    unittest.main()
