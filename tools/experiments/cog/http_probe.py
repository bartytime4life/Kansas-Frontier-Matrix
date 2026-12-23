"""Bounded loopback HTTP observations over real synthetic COG bytes; no service."""
from __future__ import annotations

import argparse
import base64
from contextlib import contextmanager
import gzip
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
from pathlib import Path
import platform
import re
import subprocess
import sys
import tarfile
import tempfile
import threading

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT))
from tools.experiments.cog import native_probe as native

LIMIT = 2 * 1024 * 1024
ORIGIN = "https://cog-client.example.invalid"
CACHE = "public, max-age=31536000, immutable"
EXPOSE = "Accept-Ranges, Content-Range, Content-Length, ETag"
ALLOW_HEADERS = "Range, If-Range, If-None-Match"
MODES = {"good", "wrong-range", "wrong-type", "missing-cors", "wrong-etag",
         "changed-bytes", "short-body", "ignore-range"}
SOURCE_PATHS = (
    "tools/experiments/cog/http_probe.py", "tools/experiments/cog/http-serving.md",
    "tests/release/test_cog_http_probe.py", ".github/workflows/cog-http-probe.yml",
    "data/receipts/generated/genrec-cog-http-serving-20261201.json",
    "tools/experiments/cog/native_probe.py",
    "tools/experiments/geoparquet/run_gdal_3_13_2_consumer_probe.py",
)


def byte_range(value: str, size: int) -> tuple[int, int] | None:
    """This fixture supports one byte range; unknown units are ignored."""
    if not value.startswith("bytes="):
        return None
    match = re.fullmatch(r"bytes=([0-9]{0,20})-([0-9]{0,20})", value)
    if not match or not any(match.groups()):
        raise ValueError("unsupported or malformed byte range")
    first, last = match.groups()
    if not first:
        length = int(last)
        if not length:
            raise ValueError("unsatisfiable byte range")
        return max(0, size - length), size - 1
    start, end = int(first), int(last) if last else size - 1
    if start >= size or end < start:
        raise ValueError("unsatisfiable byte range")
    return start, min(end, size - 1)


class FixtureServer(ThreadingHTTPServer):
    """In-memory fixture bound only to an ephemeral IPv4 loopback port."""
    daemon_threads = False
    block_on_close = True

    def __init__(self, original: bytes, changed: bytes):
        if not isinstance(original, bytes) or not isinstance(changed, bytes) or not 0 < len(original) <= LIMIT or len(changed) != len(original):
            raise ValueError("bounded equal-length fixture bytes required")
        self.original, self.changed = original, changed
        self.digest = native.digest(original)
        self.etag = '"' + self.digest + '"'
        self.lock = threading.Lock()
        self.trace = []
        self.wire_bytes = 0
        self.limit_exceeded = False
        super().__init__(("127.0.0.1", 0), Handler)

    def path(self, mode="good"):
        if mode not in MODES:
            raise ValueError("unknown fixture mode")
        return f"/{mode}/{self.digest[7:]}.tif"


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.0"

    def setup(self):
        super().setup()
        self.connection.settimeout(3)

    def log_message(self, *_args):
        pass

    def respond(self, status, headers, body=b""):
        server = self.server
        body = b"" if self.command == "HEAD" else body
        record = {"method": self.command, "path": self.path,
                  "request_headers": {k.lower(): v for k, v in self.headers.items()
                                      if k.lower() in {"range", "origin", "if-range", "if-none-match"}},
                  "status": status, "response_headers": headers,
                  "body_bytes": len(body), "body_sha256": native.digest(body),
                  "write_complete": False}
        with server.lock:
            if len(server.trace) >= 256 or server.wire_bytes + len(body) > 32 * 1024 * 1024:
                server.limit_exceeded = True
                self.close_connection = True
                self.send_response(503)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            server.trace.append(record)
            server.wire_bytes += len(body)
        self.send_response(status)
        for name, value in headers.items():
            self.send_header(name, value)
        self.end_headers()
        try:
            if body:
                self.wfile.write(body)
            record["write_complete"] = True
        except (BrokenPipeError, ConnectionResetError):
            record["write_complete"] = False
        self.close_connection = True

    def serve(self):
        server = self.server
        mode = next((m for m in MODES if self.path == server.path(m)), None)
        origin = self.headers.get("Origin")
        if mode is None or origin not in (None, ORIGIN):
            self.respond(404 if mode is None else 403,
                         {"Content-Length": "0", "Cache-Control": "no-store"})
            return
        cors = {"Vary": "Origin"}
        if origin:
            cors.update({"Access-Control-Allow-Origin": ORIGIN, "Access-Control-Expose-Headers": EXPOSE})
        if mode == "missing-cors":
            cors.pop("Access-Control-Allow-Origin", None)
        if self.command == "OPTIONS":
            requested = self.headers.get("Access-Control-Request-Headers", "")
            allowed = {x.strip().lower() for x in ALLOW_HEADERS.split(",")}
            if self.headers.get("Access-Control-Request-Method") != "GET" or not {
                x.strip().lower() for x in requested.split(",") if x.strip()
            } <= allowed:
                self.respond(403, {"Content-Length": "0", "Cache-Control": "no-store"})
            else:
                self.respond(204, {**cors, "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
                                   "Access-Control-Allow-Headers": ALLOW_HEADERS})
            return
        if self.command not in {"GET", "HEAD"}:
            self.respond(405, {"Content-Length": "0", "Allow": "GET, HEAD, OPTIONS"})
            return
        size = len(server.original)
        headers = {"Accept-Ranges": "bytes", "Content-Type": "image/tiff",
                   "ETag": server.etag, "Cache-Control": CACHE, **cors}
        if mode == "wrong-type":
            headers["Content-Type"] = "text/plain"
        if mode == "wrong-etag":
            headers["ETag"] = '"wrong"'
        if self.headers.get("If-None-Match") in (server.etag, "W/" + server.etag, "*"):
            self.respond(304, headers)
            return
        selected = None
        range_header = self.headers.get("Range")
        if self.command == "GET" and range_header and mode != "ignore-range" and (
            self.headers.get("If-Range") in (None, server.etag)
        ):
            try:
                selected = byte_range(range_header, size)
            except ValueError:
                self.respond(416, {**headers, "Content-Range": f"bytes */{size}", "Content-Length": "0"})
                return
        source = server.changed if mode == "changed-bytes" else server.original
        start, end = selected if selected else (0, size - 1)
        body = source[start:end + 1]
        headers["Content-Length"] = str(len(body))
        if selected:
            headers["Content-Range"] = f"bytes {start}-{end}/{size + (mode == 'wrong-range')}"
        if mode == "short-body":
            body = body[:-1]
        self.respond(206 if selected else 200, headers, body)

    do_GET = do_HEAD = do_OPTIONS = do_POST = serve


@contextmanager
def running_server(original: bytes, changed: bytes):
    server = FixtureServer(original, changed)
    thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01})
    thread.start()
    try:
        yield server
    finally:
        server.shutdown()
        server.server_close()
        thread.join(3)
        if thread.is_alive():
            raise RuntimeError("fixture server did not stop")


def exchange(server, path, method="GET", headers=None):
    """Use a real HTTP connection; never follow redirects or accept a host input."""
    connection = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=3)
    result = {"method": method, "path": path, "request_headers": headers or {},
              "status": None, "headers": {}, "read_error": None}
    body = b""
    try:
        connection.request(method, path, headers=headers or {})
        response = connection.getresponse()
        result["status"] = response.status
        result["headers"] = {k.lower(): v for k, v in response.getheaders()
                             if k.lower() not in {"date", "server"}}
        if response.length is not None and response.length > LIMIT:
            result["read_error"] = "HTTP_BODY_BOUND"
        elif response.length is not None:
            body = response.read()
        else:
            body = response.read(LIMIT + 1)
            if len(body) > LIMIT:
                body = b""
                result["read_error"] = "HTTP_BODY_BOUND"
    except http.client.IncompleteRead as error:
        body = error.partial
        result["read_error"] = "HTTP_INCOMPLETE_BODY"
    except (OSError, http.client.HTTPException):
        result["read_error"] = "HTTP_READ_ERROR"
    finally:
        connection.close()
    result.update(body_bytes=len(body), body_sha256=native.digest(body))
    return result


def assess(response, status, body, headers):
    """Independent expected bytes/header values; no fixture parser is reused."""
    findings = []
    if response["read_error"]:
        findings.append(response["read_error"])
    if response["status"] != status:
        findings.append("HTTP_STATUS_MISMATCH")
    if response["body_bytes"] != len(body) or response["body_sha256"] != native.digest(body):
        findings.append("HTTP_BODY_MISMATCH")
    for name, expected in headers.items():
        if response["headers"].get(name) != expected:
            findings.append("HTTP_HEADER_" + name.upper().replace("-", "_") + "_MISMATCH")
    return findings


def http_cases(server, ranges):
    original, size, etag = server.original, len(server.original), server.etag
    common = {"accept-ranges": "bytes", "content-type": "image/tiff", "etag": etag,
              "cache-control": CACHE, "access-control-allow-origin": ORIGIN,
              "access-control-expose-headers": EXPOSE, "vary": "Origin"}
    cases = []

    def check(name, request=None, status=200, body=None, expected=None, mode="good",
              method="GET", path=None, required_findings=()):
        response = exchange(server, path or server.path(mode), method, {"Origin": ORIGIN, **(request or {})})
        wanted = original if body is None else body
        headers = common | {"content-length": str(len(wanted))} if expected is None else expected
        findings = assess(response, status, wanted, headers)
        cases.append({"name": name, "response": response, "findings": findings,
                      "expected_findings": list(required_findings),
                      "expected_match": set(findings) == set(required_findings)})

    check("full-get")
    check("head-ignores-range", {"Range": "bytes=0-3"}, body=b"", method="HEAD",
          expected=common | {"content-length": str(size)})
    for name, start, end in [("header", 0, 1023)] + [
        (f"tile-{i}", row["offset"], row["offset"] + row["bytes"] - 1) for i, row in enumerate(ranges)
    ]:
        check(name, {"Range": f"bytes={start}-{end}"}, 206, original[start:end + 1],
              common | {"content-range": f"bytes {start}-{end}/{size}", "content-length": str(end - start + 1)})
    partial = common | {"content-range": f"bytes {size - 16}-{size - 1}/{size}", "content-length": "16"}
    for name, value in (("suffix", "bytes=-16"), ("open-end", f"bytes={size-16}-"),
                        ("clamped-end", f"bytes={size-16}-{size+99}")):
        check(name, {"Range": value}, 206, original[-16:], partial)
    first = ranges[0]
    start, end = first["offset"], first["offset"] + first["bytes"] - 1
    request = {"Range": f"bytes={start}-{end}"}
    selected = original[start:end + 1]
    expected = common | {"content-range": f"bytes {start}-{end}/{size}", "content-length": str(len(selected))}
    check("current-if-range", request | {"If-Range": etag}, 206, selected, expected)
    for name, tag in (("stale-if-range", '"stale"'), ("weak-if-range", "W/" + etag)):
        check(name, request | {"If-Range": tag})
    for name, tag in (("not-modified", etag), ("weak-not-modified", "W/" + etag)):
        check(name, request | {"If-None-Match": tag}, 304, b"", common | {"content-range": None, "content-length": None})
    for name, value in (("past-eof", f"bytes={size}-"), ("reversed", "bytes=9-1"),
                        ("malformed", "bytes=bad"), ("zero-suffix", "bytes=-0"),
                        ("multiple-unsupported", "bytes=0-1,4-5")):
        check(name, {"Range": value}, 416, b"", common | {"content-range": f"bytes */{size}", "content-length": "0"})
    check("unknown-unit-ignored", {"Range": "widgets=0-1"})
    check("unknown-path", status=404, body=b"", path="/../private.tif",
          expected={"content-length": "0", "cache-control": "no-store", "location": None})
    check("denied-origin", {"Origin": "https://denied.example.invalid"}, 403, b"",
          {"content-length": "0", "access-control-allow-origin": None, "cache-control": "no-store"})
    check("unsupported-method", status=405, body=b"", method="POST",
          expected={"content-length": "0", "allow": "GET, HEAD, OPTIONS"})
    check("preflight", {"Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": ALLOW_HEADERS},
          204, b"", {"access-control-allow-origin": ORIGIN, "access-control-allow-methods": "GET, HEAD, OPTIONS",
                      "access-control-allow-headers": ALLOW_HEADERS, "vary": "Origin"}, method="OPTIONS")
    faults = {
        "wrong-range": ("HTTP_HEADER_CONTENT_RANGE_MISMATCH",),
        "wrong-type": ("HTTP_HEADER_CONTENT_TYPE_MISMATCH",),
        "missing-cors": ("HTTP_HEADER_ACCESS_CONTROL_ALLOW_ORIGIN_MISMATCH",),
        "wrong-etag": ("HTTP_HEADER_ETAG_MISMATCH",),
        "changed-bytes": ("HTTP_BODY_MISMATCH",),
        "short-body": ("HTTP_INCOMPLETE_BODY", "HTTP_BODY_MISMATCH"),
        "ignore-range": ("HTTP_STATUS_MISMATCH", "HTTP_BODY_MISMATCH", "HTTP_HEADER_CONTENT_RANGE_MISMATCH",
                         "HTTP_HEADER_CONTENT_LENGTH_MISMATCH"),
    }
    for mode, reasons in faults.items():
        check(mode, request, 206, selected, expected, mode=mode, required_findings=reasons)
    check("recovery-after-faults", request, 206, selected, expected)
    return cases


def gdal_read(server, mode):
    from osgeo import gdal

    options = {"GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR", "CPL_VSIL_CURL_ALLOWED_EXTENSIONS": ".tif",
               "GDAL_HTTP_MULTIRANGE": "SERIAL", "GDAL_HTTP_MAX_RETRY": "0", "GDAL_HTTP_TIMEOUT": "3",
               "GDAL_HTTP_CONNECTTIMEOUT": "3", "GDAL_HTTP_PROXY": "", "VSI_CACHE": "FALSE"}
    url = f"http://127.0.0.1:{server.server_port}" + server.path(mode)
    gdal.UseExceptions()
    gdal.VSICurlClearCache()
    try:
        with gdal.config_options(options), gdal.Open("/vsicurl/" + url) as ds:
            band = ds.GetRasterBand(1)
            checks = []
            for factor, item in [(1, band)] + [(f, band.GetOverview(i)) for i, f in enumerate(native.FACTORS)]:
                expected = native.pixels(factor)
                checks.append({"factor": factor, "samples_exact": item.ReadRaster() == expected,
                               "mask_exact": item.GetMaskBand().ReadRaster() == bytes(0 if x == 0 else 255 for x in expected)})
            return {"mode": mode, "checks": checks, "read_error": None}
    except RuntimeError:
        return {"mode": mode, "checks": [], "read_error": "GDAL_HTTP_READ_ERROR"}
    finally:
        gdal.VSICurlClearCache()


def run(output: Path, require_version=None):
    from osgeo import gdal

    version = gdal.VersionInfo("RELEASE_NAME")
    if require_version and version != require_version:
        raise ValueError("GDAL version mismatch")
    if output.is_symlink() or (output.exists() and any(output.iterdir())):
        raise ValueError("new or empty non-symlink output directory required")
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        source = Path(temp) / "source"
        native.build(source)
        original, changed = native.regular_bytes(source / "valid.tif"), native.regular_bytes(source / "bad-pixel.tif")
    (output / "valid.tif").write_bytes(original)
    (output / "changed.tif").write_bytes(changed)
    carrier = native.observe(output / "valid.tif")
    with running_server(original, changed) as server:
        cases = http_cases(server, carrier["byte_ranges"])
        first = len(server.trace)
        reads = [gdal_read(server, mode) for mode in ("good", "changed-bytes", "good")]
    trace = server.trace
    expected_reads = all(r["read_error"] is None and len(r["checks"]) == 3 for r in reads)
    expected_reads &= all(c["mask_exact"] and c["samples_exact"] for r in (reads[0], reads[2]) for c in r["checks"])
    expected_reads &= bool(reads[1]["checks"]) and not reads[1]["checks"][0]["samples_exact"]
    expected_reads &= all(c["mask_exact"] and (c["samples_exact"] or c["factor"] == 1) for c in reads[1]["checks"])
    transfers = [r for r in trace[first:] if r["method"] == "GET"]
    range_reads = bool(transfers) and all(r["status"] == 206 and "range" in r["request_headers"] for r in transfers)
    carrier_ok = all(carrier[k] for k in ("samples_exact", "metadata_overviews_masks_exact", "byte_ranges_within_file")) and carrier["validation"]["strict_clean"]
    inputs_unchanged = native.regular_bytes(output / "valid.tif") == original and native.regular_bytes(output / "changed.tif") == changed
    listener_closed = server.socket.fileno() == -1
    report = {"experiment": "synthetic-cog-loopback-http-v1", "gdal_version": version,
              "python_version": platform.python_version(), "listener_host": server.server_address[0],
              "listener_closed": listener_closed,
              "acceptance": "PARTIAL", "carrier": carrier, "changed_sha256": native.digest(changed),
              "cases": cases, "gdal_reads": reads, "gdal_trace_start": first, "trace": trace,
              "gdal_range_reads_observed": range_reads, "limit_exceeded": server.limit_exceeded,
              "inputs_unchanged": inputs_unchanged,
              "wire_body_bytes": server.wire_bytes,
              "expected_results_match": all(c["expected_match"] for c in cases) and expected_reads and range_reads
              and carrier_ok and inputs_unchanged and listener_closed and server.server_address[0] == "127.0.0.1"
              and not server.limit_exceeded and all(r["write_complete"] for r in trace),
              "limits": ["loopback fixture only; no live endpoint", "no browser CORS/cache enforcement proof",
                         "single GDAL engine family", "no complete HTTP/OGC conformance or release authority"]}
    (output / "report.json").write_text(json.dumps(report, indent=2, sort_keys=True) + "\n")
    return report


def emit_packet(output):
    if output.is_symlink():
        raise ValueError("packet symlink denied")
    files = {}
    for path in sorted(output.rglob("*")):
        if path.is_symlink():
            raise ValueError("packet symlink denied")
        if path.is_file():
            files[path.relative_to(output).as_posix()] = native.regular_bytes(path)
            if len(files) > 32:
                raise ValueError("packet file count exceeded")
    if not files or sum(map(len, files.values())) > 8 * LIMIT:
        raise ValueError("packet size outside bound")
    git = lambda *args: subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()
    index = {"commit": git("rev-parse", "HEAD"), "tree": git("rev-parse", "HEAD^{tree}"),
             "clean": not git("status", "--porcelain", "--untracked-files=all"),
             "sources": {n: native.digest(native.regular_bytes(ROOT / n)) for n in SOURCE_PATHS},
             "files": {n: {"bytes": len(raw), "sha256": native.digest(raw)} for n, raw in files.items()}}
    files["packet-index.json"] = (json.dumps(index, indent=2, sort_keys=True) + "\n").encode()
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w") as archive:
        for name, raw in files.items():
            entry = tarfile.TarInfo(name)
            entry.size, entry.mode = len(raw), 0o644
            archive.addfile(entry, io.BytesIO(raw))
    packed = gzip.compress(buf.getvalue(), mtime=0)
    if len(packed) > LIMIT:
        raise ValueError("compressed packet exceeds bound")
    print("KFM_COG_HTTP_PACKET_V1 " + native.digest(packed))
    encoded = base64.b64encode(packed).decode()
    for start in range(0, len(encoded), 100):
        print(encoded[start:start + 100])
    print("KFM_COG_HTTP_PACKET_END")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--require-version")
    parser.add_argument("--emit-packet", action="store_true")
    args = parser.parse_args()
    if args.emit_packet:
        emit_packet(args.output)
        return 0
    report = run(args.output, args.require_version)
    print(json.dumps({k: v for k, v in report.items() if k not in {"cases", "trace", "carrier"}}, sort_keys=True))
    return 0 if report["expected_results_match"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
