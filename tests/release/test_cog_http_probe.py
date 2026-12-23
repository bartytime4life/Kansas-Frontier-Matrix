"""Actual loopback exchanges, malformed responses and native COG reads."""
from __future__ import annotations

import base64
import contextlib
import gzip
import importlib.util
import io
import json
from pathlib import Path
import sys
import tarfile
import tempfile
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools.experiments.cog import http_probe as probe

HAS_GDAL = importlib.util.find_spec("osgeo") is not None
PAYLOAD = bytes(range(256)) * 4
CHANGED = PAYLOAD[:128] + bytes([PAYLOAD[128] ^ 1]) + PAYLOAD[129:]


class HTTPFixtureTests(unittest.TestCase):
    def test_actual_partial_response_and_wrong_range_are_distinct(self):
        with probe.running_server(PAYLOAD, CHANGED) as server:
            expected = {"content-range": "bytes 32-63/1024", "content-length": "32"}
            good = probe.exchange(server, server.path(), headers={"Range": "bytes=32-63"})
            self.assertEqual(probe.assess(good, 206, PAYLOAD[32:64], expected), [])
            bad = probe.exchange(server, server.path("wrong-range"), headers={"Range": "bytes=32-63"})
            self.assertEqual(probe.assess(bad, 206, PAYLOAD[32:64], expected), ["HTTP_HEADER_CONTENT_RANGE_MISMATCH"])
            self.assertEqual(good["body_sha256"], bad["body_sha256"])
        self.assertEqual(server.socket.fileno(), -1)
        self.assertTrue(all(row["write_complete"] for row in server.trace))

    def test_suffix_open_ended_and_clamped_ranges_use_actual_end(self):
        with probe.running_server(PAYLOAD, CHANGED) as server:
            for value in ("bytes=-16", "bytes=1008-", "bytes=1008-9999"):
                with self.subTest(range=value):
                    r = probe.exchange(server, server.path(), headers={"Range": value})
                    self.assertEqual(probe.assess(r, 206, PAYLOAD[-16:], {
                        "content-range": "bytes 1008-1023/1024", "content-length": "16"}), [])

    def test_conditionals_and_head_have_correct_precedence(self):
        with probe.running_server(PAYLOAD, CHANGED) as server:
            for tag in ('"stale"', "W/" + server.etag):
                r = probe.exchange(server, server.path(), headers={"Range": "bytes=0-3", "If-Range": tag})
                self.assertEqual(probe.assess(r, 200, PAYLOAD, {"content-range": None, "content-length": "1024"}), [])
            for tag in (server.etag, "W/" + server.etag, "*"):
                r = probe.exchange(server, server.path(), headers={"Range": "bytes=0-3", "If-None-Match": tag})
                self.assertEqual(probe.assess(r, 304, b"", {"content-range": None, "content-length": None}), [])
            head = probe.exchange(server, server.path(), "HEAD", {"Range": "bytes=0-3"})
            self.assertEqual(probe.assess(head, 200, b"", {"content-length": "1024", "content-range": None}), [])
            unknown = probe.exchange(server, server.path(), headers={"Range": "widgets=0-3"})
            self.assertEqual(probe.assess(unknown, 200, PAYLOAD, {"content-range": None}), [])

    def test_malformed_unsatisfiable_and_multiple_ranges_recover(self):
        with probe.running_server(PAYLOAD, CHANGED) as server:
            for value in ("bytes=1024-", "bytes=9-1", "bytes=-0", "bytes=", "bytes=x-y",
                          "bytes=0-1,4-5", "bytes=" + "9" * 100 + "-"):
                with self.subTest(range=value):
                    r = probe.exchange(server, server.path(), headers={"Range": value})
                    self.assertEqual(probe.assess(r, 416, b"", {"content-range": "bytes */1024", "content-length": "0"}), [])
            good = probe.exchange(server, server.path(), headers={"Range": "bytes=0-3"})
            self.assertEqual(probe.assess(good, 206, PAYLOAD[:4], {}), [])
            self.assertEqual(server.original, PAYLOAD)

    def test_short_body_returns_finite_failure_then_recovers(self):
        with probe.running_server(PAYLOAD, CHANGED) as server:
            r = probe.exchange(server, server.path("short-body"), headers={"Range": "bytes=32-63"})
            self.assertEqual(r["read_error"], "HTTP_INCOMPLETE_BODY")
            self.assertEqual(r["body_bytes"], 31)
            self.assertEqual(r["headers"]["content-length"], "32")
            self.assertEqual(set(probe.assess(r, 206, PAYLOAD[32:64], {})), {"HTTP_INCOMPLETE_BODY", "HTTP_BODY_MISMATCH"})
            good = probe.exchange(server, server.path(), headers={"Range": "bytes=32-63"})
            self.assertEqual(probe.assess(good, 206, PAYLOAD[32:64], {}), [])

    def test_content_identity_type_and_cors_are_independent(self):
        with probe.running_server(PAYLOAD, CHANGED) as server:
            without_origin = probe.exchange(server, server.path(), headers={"Range": "bytes=128-255"})
            self.assertEqual(probe.assess(without_origin, 206, PAYLOAD[128:256], {
                "vary": "Origin", "access-control-allow-origin": None}), [])
            expected = {"content-type": "image/tiff", "etag": server.etag,
                        "access-control-allow-origin": probe.ORIGIN, "vary": "Origin"}
            for mode, code in (("changed-bytes", "HTTP_BODY_MISMATCH"), ("wrong-type", "HTTP_HEADER_CONTENT_TYPE_MISMATCH"),
                               ("wrong-etag", "HTTP_HEADER_ETAG_MISMATCH"), ("missing-cors", "HTTP_HEADER_ACCESS_CONTROL_ALLOW_ORIGIN_MISMATCH")):
                with self.subTest(mode=mode):
                    r = probe.exchange(server, server.path(mode), headers={"Range": "bytes=128-255", "Origin": probe.ORIGIN})
                    self.assertEqual(probe.assess(r, 206, PAYLOAD[128:256], expected), [code])

    def test_preflight_denials_and_paths_do_not_expose_a_body_or_redirect(self):
        with probe.running_server(PAYLOAD, CHANGED) as server:
            cases = [('/../private.tif', "GET", {}, 404),
                     (server.path(), "GET", {"Origin": "https://denied.example.invalid"}, 403),
                     (server.path(), "POST", {}, 405),
                     (server.path(), "OPTIONS", {"Origin": probe.ORIGIN, "Access-Control-Request-Method": "GET",
                                                "Access-Control-Request-Headers": "Authorization"}, 403)]
            for path, method, headers, status in cases:
                r = probe.exchange(server, path, method, headers)
                self.assertEqual(probe.assess(r, status, b"", {"location": None}), [])
            r = probe.exchange(server, server.path(), "OPTIONS", {"Origin": probe.ORIGIN,
                "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "Range, If-Range"})
            self.assertEqual(probe.assess(r, 204, b"", {"access-control-allow-origin": probe.ORIGIN,
                "access-control-allow-headers": probe.ALLOW_HEADERS, "vary": "Origin"}), [])

    def test_payload_bounds_precede_socket_creation(self):
        with mock.patch.object(probe.ThreadingHTTPServer, "__init__") as init:
            for original, changed in ((b"", b""), (b"a", b"ab"), (bytearray(b"a"), b"a"),
                                      (b"x" * (probe.LIMIT + 1), b"x" * (probe.LIMIT + 1))):
                with self.assertRaises(ValueError):
                    probe.FixtureServer(original, changed)
            init.assert_not_called()


class PacketTests(unittest.TestCase):
    def test_packet_roundtrip_binds_actual_bytes_and_sources(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); (root / "source.py").write_bytes(b"synthetic source\n")
            output = root / "output"; output.mkdir(); (output / "bytes.bin").write_bytes(PAYLOAD)
            captured = io.StringIO()
            with mock.patch.object(probe, "ROOT", root), mock.patch.object(probe, "SOURCE_PATHS", ("source.py",)), \
                 mock.patch.object(probe.subprocess, "check_output", side_effect=["a"*40, "b"*40, ""]), \
                 contextlib.redirect_stdout(captured):
                probe.emit_packet(output)
            lines = captured.getvalue().splitlines(); packed = base64.b64decode("".join(lines[1:-1]), validate=True)
            self.assertEqual(lines[0], "KFM_COG_HTTP_PACKET_V1 " + probe.native.digest(packed))
            self.assertEqual(lines[-1], "KFM_COG_HTTP_PACKET_END")
            with tarfile.open(fileobj=io.BytesIO(gzip.decompress(packed))) as archive:
                self.assertEqual(archive.extractfile("bytes.bin").read(), PAYLOAD)
                index = json.load(archive.extractfile("packet-index.json"))
            self.assertEqual(index["sources"], {"source.py": probe.native.digest(b"synthetic source\n")})
            self.assertEqual(index["files"]["bytes.bin"], {"bytes": len(PAYLOAD), "sha256": probe.native.digest(PAYLOAD)})
            self.assertTrue(index["clean"])

    def test_packet_rejects_symlink_and_excess_files_before_git(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); (root / "link").symlink_to(root / "absent")
            with mock.patch.object(probe.subprocess, "check_output") as git, self.assertRaises(ValueError):
                probe.emit_packet(root)
            git.assert_not_called(); (root / "link").unlink()
            for i in range(33): (root / str(i)).write_bytes(b"")
            with mock.patch.object(probe.subprocess, "check_output") as git, self.assertRaises(ValueError):
                probe.emit_packet(root)
            git.assert_not_called()


@unittest.skipUnless(HAS_GDAL, "GDAL bindings required; exercised by cog-http-probe CI")
class NativeHTTPTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(); cls.addClassCleanup(cls.temp.cleanup)
        cls.output = Path(cls.temp.name) / "http"
        cls.report = probe.run(cls.output)

    def test_all_real_tiff_http_cases_have_their_expected_outcomes(self):
        self.assertTrue(self.report["expected_results_match"])
        self.assertEqual(len(self.report["cases"]), 50)
        self.assertTrue(self.report["inputs_unchanged"])
        self.assertTrue(self.report["listener_closed"])
        self.assertEqual(self.report["listener_host"], "127.0.0.1")
        self.assertEqual(self.report["acceptance"], "PARTIAL")
        self.assertEqual(sum(bool(c["findings"]) for c in self.report["cases"]), 7)
        self.assertEqual(sum(c["name"].startswith("tile-") for c in self.report["cases"]), 21)

    def test_native_gdal_range_reads_detect_changed_pixel_and_recover(self):
        reads = self.report["gdal_reads"]
        self.assertTrue(all(c["samples_exact"] and c["mask_exact"] for c in reads[0]["checks"]))
        self.assertFalse(reads[1]["checks"][0]["samples_exact"])
        self.assertTrue(all(c["samples_exact"] and c["mask_exact"] for c in reads[2]["checks"]))
        self.assertTrue(self.report["gdal_range_reads_observed"])
        for row in self.report["trace"][self.report["gdal_trace_start"]:]:
            if row["method"] == "GET":
                self.assertEqual(row["status"], 206)
                self.assertLess(row["body_bytes"], self.report["carrier"]["bytes"])

    def test_retained_tiffs_match_actual_trace_slices(self):
        original = (self.output / "valid.tif").read_bytes(); changed = (self.output / "changed.tif").read_bytes()
        self.assertEqual(sum(a != b for a,b in zip(original, changed)), 1)
        for row in self.report["trace"]:
            if row["status"] != 206 or not row["write_complete"]:
                continue
            value = row["request_headers"]["range"]
            # Independent parser for the fixed GDAL and explicit non-suffix traces.
            if not value.startswith("bytes=") or not value[6:].split("-")[0]:
                continue
            first, last = value[6:].split("-"); start = int(first); end = min(int(last) if last else len(original)-1, len(original)-1)
            body = (changed if row["path"].startswith('/changed-bytes/') else original)[start:end+1]
            if row["path"].startswith('/short-body/'): body = body[:-1]
            self.assertEqual(row["body_sha256"], probe.native.digest(body))
            self.assertEqual(row["body_bytes"], len(body))

    def test_wrong_version_and_existing_output_preserve_files(self):
        before = {p.name:p.read_bytes() for p in self.output.iterdir()}
        with self.assertRaisesRegex(ValueError, "version mismatch"):
            probe.run(Path(self.temp.name)/"wrong", require_version="not-installed")
        self.assertFalse((Path(self.temp.name)/"wrong").exists())
        with self.assertRaises(ValueError): probe.run(self.output)
        self.assertEqual(before,{p.name:p.read_bytes() for p in self.output.iterdir()})


if __name__ == "__main__":
    unittest.main()
