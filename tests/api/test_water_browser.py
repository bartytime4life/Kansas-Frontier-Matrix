"""Opt-in native browser/HTTP boundary; every store and review is synthetic.

This exercises the Python app, not the Explorer UI, Worker adapter or a real
USGS capture. The browser is provisioned separately; an opted-in launch failure
is an error, never a skip or a reason to disable the sandbox.
"""

import base64
from datetime import datetime, timedelta, timezone
import hashlib
from importlib.metadata import version
import json
import os
from pathlib import Path
import platform
import sqlite3
import subprocess
import sys
from threading import Thread
from urllib.parse import urlsplit
from wsgiref.simple_server import WSGIRequestHandler, make_server

import pytest


ROOT = Path(__file__).resolve().parents[2]
SENTINEL = "KFM_SYNTHETIC_PRIVATE_WATER_SENTINEL_20261130"
STATIONS = ["USGS-06892518", "USGS-07156900"]


def fingerprint(root):
    return {
        path.relative_to(root).as_posix(): {
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            "bytes": path.stat().st_size,
            "mode": oct(path.stat().st_mode & 0o777),
        }
        for path in sorted(root.rglob("*")) if path.is_file()
    }


def source_inputs():
    paths = [
        "apps/governed-api/src/governed_api/main.py",
        "apps/governed-api/src/governed_api/water.py",
        "apps/governed-api/src/governed_api/stub.py",
        "packages/release/src/release/local_store.py",
        "packages/release/src/release/local_admin.py",
        "packages/release/src/release/core.py",
        "packages/release/src/release/water_projection.py",
        "packages/policy-runtime/src/policy_runtime/core.py",
        "packages/evidence-resolver/src/evidence_resolver/core.py",
        "packages/evidence-resolver/src/evidence_resolver/verification_history.py",
        "packages/connectors-core/src/connectors_core/captured_json.py",
        "pipelines/domains/hydrology/normalize.py",
        "pipelines/domains/hydrology/package.py",
        "pipelines/domains/hydrology/validate.py",
        "tests/domains/hydrology/test_usgs_water_normalizer.py",
        "tests/packages/release/test_water_snapshot.py",
        "tests/api/test_water_browser.py",
        ".github/workflows/water-pilot.yml",
        "tools/ci/install_python_ci.py",
        "tools/ci/python-test.lock",
        "tools/ci/python-browser.lock",
        "pyproject.toml",
    ]
    return [{"path": path, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}
            for path in paths for raw in [(ROOT / path).read_bytes()]]


@pytest.mark.skipif(os.environ.get("KFM_WATER_BROWSER_TESTS") != "1",
                    reason="Opt in with KFM_WATER_BROWSER_TESTS=1 and provision sandboxed Chrome")
def test_native_browser_water_serving_and_private_store_boundary(tmp_path, monkeypatch):
    monkeypatch.syspath_prepend(str(ROOT / "apps/governed-api/src"))
    from playwright.sync_api import sync_playwright
    from connectors_core.captured_json import canonical_bytes
    from governed_api import main
    from pipelines.domains.hydrology.validate import validate_candidate
    from release.local_admin import activate, stage
    from release.local_store import LocalReleaseStore
    from tests.packages.release.test_water_snapshot import synthetic_decision, synthetic_snapshot

    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    dirty = subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT, text=True)
    report = {
        "schema": "kfm.water-browser-boundary/v1", "completed": False,
        "source_commit": commit,
        "source_tree": subprocess.check_output(["git", "rev-parse", "HEAD^{tree}"], cwd=ROOT, text=True).strip(),
        "clean_checkout": not dirty, "started_at": datetime.now(timezone.utc).isoformat(),
        "environment": {"python": sys.version, "platform": platform.system(), "kernel": platform.release(),
                        "uid": os.getuid(), "playwright": version("playwright")},
        "scope": "Actual Python governed API and native browser fetch; disposable synthetic stores and review only. Explorer UI, Worker/private Site, retained real-USGS capture and operational acceptance remain separate.",
        "inputs": source_inputs(), "reads": [], "store_comparisons": [],
        "external_requests": [], "page_errors": [], "browser_requests": [],
    }
    if os.environ.get("CI"):
        assert not dirty, "CI must exercise the clean checked-out candidate"
    serving = tmp_path / "synthetic-serving"
    candidate = tmp_path / "synthetic-candidate"
    for lane in ["data/raw", "data/work", "data/quarantine", "release/candidates", "private"]:
        target = candidate / lane / "private.txt"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(SENTINEL)
    snapshot = synthetic_snapshot(cleared=True)
    raw = canonical_bytes(snapshot)
    now = datetime.now(timezone.utc).replace(microsecond=0)
    stamp = lambda value: value.isoformat().replace("+00:00", "Z")
    decision = synthetic_decision(snapshot) | {
        "reviewed_at": stamp(now - timedelta(minutes=2)),
        "released_at": stamp(now - timedelta(minutes=1)),
        "expires_at": stamp(now + timedelta(hours=1)),
    }
    package_id = stage(serving, raw, actor="synthetic-owner", now=stamp(now), validator=validate_candidate)
    monkeypatch.setattr(main, "_RELEASE_STORE", LocalReleaseStore(str(serving)))
    package_path = serving / "objects" / (package_id.split(":")[1] + ".json")
    private = serving / "private.txt"
    private.write_text(SENTINEL)
    report["fixture"] = {"package_id": package_id, "snapshot_sha256": hashlib.sha256(raw).hexdigest(),
                         "snapshot_bytes": len(raw), "decision": decision,
                         "private_sentinel_sha256": hashlib.sha256(SENTINEL.encode()).hexdigest()}

    class Silent(WSGIRequestHandler):
        def log_message(self, *_):
            pass

    try:
        with make_server("127.0.0.1", 0, main.app, handler_class=Silent) as server:
            origin = f"http://127.0.0.1:{server.server_port}"
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                with sync_playwright() as playwright:
                    executable = os.environ["KFM_WATER_TEST_CHROMIUM"]
                    # Current Playwright omits this flag by default; Chrome requires
                    # it for the command-line readback that verifies our sandbox.
                    with playwright.chromium.launch(executable_path=executable, chromium_sandbox=True,
                                                    args=["--enable-automation"]) as browser:
                        cdp = browser.new_browser_cdp_session()
                        report["browser"] = cdp.send("Browser.getVersion")
                        args = cdp.send("Browser.getBrowserCommandLine")["arguments"]
                        assert "--no-sandbox" not in args and "--disable-web-security" not in args
                        report["sandbox_enabled"] = True
                        with browser.new_context(service_workers="block") as context:
                            def observed(request):
                                assert len(report["browser_requests"]) < 128
                                report["browser_requests"].append({"url": request.url, "method": request.method})
                            context.on("request", observed)
                            def isolate(route):
                                url = urlsplit(route.request.url)
                                if f"{url.scheme}://{url.netloc}" == origin:
                                    route.continue_()
                                else:
                                    report["external_requests"].append(route.request.url)
                                    route.abort()
                            context.route("**/*", isolate)
                            page = context.new_page()
                            page.on("pageerror", lambda error: report["page_errors"].append(str(error)))
                            # Start on the actual API origin; no test route or replacement app is installed.
                            assert page.goto(origin + "/healthz").status == 200

                            def read(phase, path, method="GET"):
                                assert len(report["reads"]) < 128
                                value = page.evaluate("""async ({path, method}) => {
                                  const response = await fetch(path, {method, cache:'no-store', credentials:'same-origin'});
                                  return {status:response.status, url:response.url, headers:Object.fromEntries(response.headers), text:await response.text()};
                                }""", {"path": path, "method": method})
                                text = value.pop("text")
                                assert len(text.encode()) <= 512 * 1024
                                body = json.loads(text)
                                report["reads"].append({"phase": phase, "path": path, "method": method,
                                    **value, "response_bytes": len(text.encode()),
                                    "response_sha256": hashlib.sha256(text.encode()).hexdigest(), "response_text": text})
                                assert {"url": value["url"], "method": method} in report["browser_requests"]
                                for forbidden in (SENTINEL, str(tmp_path), "data/raw", "data/work", "data/quarantine",
                                                  "release/candidates", "activation.sqlite", "/private"):
                                    assert forbidden not in text, "Response exposed a private-store marker"
                                assert value["headers"]["cache-control"] == "no-store"
                                assert value["headers"]["x-content-type-options"] == "nosniff"
                                return value, body

                            def check_views(phase, expected, *, reason=None, status=200):
                                before = fingerprint(tmp_path)
                                for view in ["bootstrap", "layers", "evidence"]:
                                    response, body = read(phase, "/v1/" + view)
                                    assert response["status"] == status
                                    assert response["headers"]["x-kfm-correlation-id"]
                                    assert body["envelope"]["outcome"] == expected
                                    if reason:
                                        assert body["envelope"]["reason_code"] == reason
                                    if expected != "ANSWER":
                                        assert "data" not in body and body["envelope"]["evidence_refs"] == []
                                    else:
                                        assert body["data"]["package_id"] == package_id
                                        assert body["data"]["source_id"] == "usgs-nwis"
                                        assert body["envelope"]["freshness"] == "stale-accepted"
                                        assert len(body["envelope"]["evidence_refs"]) == 2
                                        if view == "layers":
                                            assert sorted(s["id"] for s in body["data"]["stations"]) == STATIONS
                                            candidate_data = json.loads(snapshot["artifacts"]["candidate.json"])
                                            assert body["data"]["observations"] == candidate_data["observations"]
                                after = fingerprint(tmp_path)
                                assert after == before, "Browser reads must not write either private store"
                                report["store_comparisons"].append({"phase": phase, "before": before, "after": after})

                            check_views("staged-without-review", "ABSTAIN", reason="NO_APPROVED_SNAPSHOT")
                            activate(serving, package_id, decision, expected_active=None, now=stamp(now), validator=validate_candidate)
                            check_views("synthetic-approved", "ANSWER")
                            before = fingerprint(tmp_path)
                            for view in ["layers", "evidence"]:
                                response, body = read("station-filter", f"/v1/{view}?station_id={STATIONS[0]}")
                                assert response["status"] == 200 and body["data"]["package_id"] == package_id
                                rows = body["data"]["stations" if view == "layers" else "entries"]
                                assert len(rows) == 1 and rows[0]["id" if view == "layers" else "station_id"] == STATIONS[0]
                            for path in ["/data/raw/private.txt", "/data/work/private.txt", "/data/quarantine/private.txt",
                                         "/release/candidates/private.txt", "/private/private.txt", "/private.txt",
                                         "/activation.sqlite", "/objects/" + package_path.name,
                                         "/data%2fraw/private.txt", "/data/raw/../work/private.txt"]:
                                response, body = read("private-path-denial", path)
                                assert response["status"] == 404 and body["outcome"] == "ERROR"
                                assert body["reason_code"] == "SAFE_RUNTIME_ERROR" and "data" not in body
                            for query in ["path=/data/raw/private.txt", "root=/private", "package_id=" + package_id,
                                          "station_id=../private", "station_id=" + STATIONS[0] + "&station_id=" + STATIONS[1],
                                          "x=" + "a" * 257]:
                                response, body = read("invalid-query", "/v1/evidence?" + query)
                                assert response["status"] == 400 and body["envelope"]["reason_code"] == "INVALID_QUERY"
                                assert "data" not in body and body["envelope"]["evidence_refs"] == []
                            for method in ["POST", "PUT", "PATCH", "DELETE"]:
                                response, body = read("write-denial", "/v1/layers", method)
                                assert response["status"] == 405 and response["headers"]["allow"] == "GET"
                                assert body["envelope"]["reason_code"] == "METHOD_NOT_ALLOWED" and "data" not in body
                            assert fingerprint(tmp_path) == before
                            report["store_comparisons"].append({"phase": "filtered-and-denied-reads", "before": before, "after": fingerprint(tmp_path)})

                            with sqlite3.connect(serving / "activation.sqlite") as db:
                                db.execute("UPDATE water_packages SET state='WITHDRAWN' WHERE package_id=?", (package_id,))
                            check_views("withdrawn", "ABSTAIN", reason="NO_APPROVED_SNAPSHOT")
                            with sqlite3.connect(serving / "activation.sqlite") as db:
                                db.execute("UPDATE water_packages SET state='STAGED' WHERE package_id=?", (package_id,))
                            package_path.write_bytes(b"invalid synthetic snapshot")
                            check_views("corrupt-object", "ERROR", reason="RELEASE_STORE_UNAVAILABLE", status=503)
                            package_path.write_bytes(raw)
                            check_views("restored-same-package", "ANSWER")
                            response, health = read("final-health", "/healthz")
                            assert response["status"] == 200 and health["evidence_readiness"] == "NOT_ESTABLISHED"
                            assert not report["external_requests"] and not report["page_errors"]
                            report["completed"] = True
            finally:
                server.shutdown()
                thread.join(timeout=5)
                assert not thread.is_alive()
    finally:
        report["finished_at"] = datetime.now(timezone.utc).isoformat()
        raw_report = (json.dumps(report, indent=2, sort_keys=True) + "\n").encode()
        artifact_dir = Path(os.environ.get("KFM_WATER_BROWSER_ARTIFACTS", tmp_path / "browser-report"))
        artifact_dir.mkdir(parents=True, exist_ok=True)
        (artifact_dir / "report.json").write_bytes(raw_report)
        digest = hashlib.sha256(raw_report).hexdigest()
        print(f"KFM_WATER_BOUNDARY_REPORT sha256={digest} bytes={len(raw_report)} completed={report['completed']}")
        encoded = base64.b64encode(raw_report).decode()
        chunks = [encoded[i:i + 4000] for i in range(0, len(encoded), 4000)]
        for index, chunk in enumerate(chunks, 1):
            print(f"KFM_WATER_BOUNDARY_BASE64 {index}/{len(chunks)} {chunk}")
