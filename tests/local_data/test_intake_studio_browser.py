"""Opt-in real Chromium UI checks; all files and extraction are synthetic.

Run separately from the no-network suite with KFM_INTAKE_BROWSER_TESTS=1.
Missing Playwright or a failed browser launch is an error when explicitly run.
"""

import hashlib
import json
import os
import sqlite3
import tempfile
import threading
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit

from tests.local_data.studio_auth import session_headers, signed_in_headers
from tests.local_data.test_intake_studio import fake_extract
from tools.local_data import intake, manage
from tools.local_data.intake_studio import research
from tools.local_data.intake_studio.intake_server import Server, Store


def add_session_cookie(context, origin, headers):
    """Give the browser the synthetic owner's session cookie."""
    name, token = headers["Cookie"].split("=", 1)
    context.add_cookies(
        [
            {
                "name": name,
                "value": token,
                "url": origin,
                "httpOnly": True,
                "sameSite": "Strict",
            }
        ]
    )


@unittest.skipUnless(
    os.environ.get("KFM_INTAKE_BROWSER_TESTS") == "1",
    "Opt in with KFM_INTAKE_BROWSER_TESTS=1 and provision Playwright/Chromium",
)
class BrowserTests(unittest.TestCase):
    def fixture_page(self, browser, directory, assets, responses):
        """Serve real UI assets with synthetic responses and no network traffic."""
        root = Path(__file__).resolve().parents[2] / "tools/local_data" / directory
        page = browser.new_page()
        unexpected = []
        self.addCleanup(self.assertEqual, unexpected, [])
        page.on("pageerror", lambda error: unexpected.append(str(error)))

        def respond(route):
            url = urlsplit(route.request.url)
            name = url.path[1:] or "index.html"
            if url.hostname == "127.0.0.1":
                if name == "index.html":
                    # Test-only enforcement catches any return to string-based HTML rendering,
                    # even if the sample's punctuation happened to be escaped correctly.
                    return route.fulfill(path=root / name, headers={
                        "Content-Security-Policy": "require-trusted-types-for 'script'"
                    })
                if name in assets:
                    return route.fulfill(path=root / name)
                if url.path in responses:
                    status, body = responses[url.path]
                    return route.fulfill(status=status, json=body)
            unexpected.append(url.path)
            route.abort()

        page.route("**/*", respond)
        return page

    def test_standalone_desk_reconnect_requires_a_new_link_open(self):
        from playwright.sync_api import expect, sync_playwright

        with sync_playwright() as playwright:
            executable = os.environ.get("KFM_INTAKE_TEST_CHROMIUM")
            with playwright.chromium.launch(**({"executable_path": executable} if executable else {})) as browser:
                page = self.fixture_page(
                    browser, "intake_desk", {"desk.css", "desk.js", "reviews.js", "ai-review.js"},
                    {"/api/status": (200, {"job": {"state": "idle"}, "analysisAllowed": False}),
                     "/api/reviews": (200, {"packages": []})},
                )
                page.add_init_script("sessionStorage.setItem('kfm-intake-session', 'z'.repeat(43))")
                page.goto("http://127.0.0.1/?view=desk#keep=yes&kfm-intake=" + "a" * 43)
                expect(page.locator("#job")).to_contain_text("analysis is disabled")
                self.assertEqual(page.url, "http://127.0.0.1/?view=desk#keep=yes")
                self.assertTrue(page.evaluate("sessionStorage.length === 0 && localStorage.length === 0"))
                page.reload()
                expect(page.locator("#job")).to_contain_text("Open the private connection link")
                self.assertTrue(page.evaluate("sessionStorage.length === 0 && localStorage.length === 0"))
                for i, fragment in enumerate(("short", "a" * 43 + "&kfm-intake=" + "b" * 43)):
                    url = f"http://127.0.0.1/?case={i}"
                    page.goto(url + "#kfm-intake=" + fragment)
                    expect(page.locator("#job")).to_contain_text("Open the private connection link")
                    self.assertEqual(page.url, url)

    def test_inbox_detail_suggestions_and_errors_keep_literal_text(self):
        from playwright.sync_api import expect, sync_playwright

        sample = 'A <b>field</b> & "notes"'
        record = {
            "id": "a" * 32, "name": "field.pdf", "version": 1, "mime": "application/pdf", "size": 32,
            "review": {"title": sample, "description": sample, "domain": sample},
            "analysis": {"text": sample, "warnings": [sample], "suggestions": [
                {"domain": "hydrology", "surface": "Reference library", "evidence": [{"term": "water", "excerpt": sample}]}
            ]},
        }
        with sync_playwright() as playwright:
            executable = os.environ.get("KFM_INTAKE_TEST_CHROMIUM")
            with playwright.chromium.launch(**({"executable_path": executable} if executable else {})) as browser:
                record_path = "/api/files/" + record["id"]
                responses = {
                    "/api/session": (200, {"token": "synthetic", "capabilities": {"ocr": True, "pdf": True}}),
                    "/api/files": (200, {"files": [record]}),
                    record_path: (200, {"file": record}),
                }
                page = self.fixture_page(browser, "intake_studio/local-web", {"style.css", "app.js"}, responses)
                page.goto("http://127.0.0.1/")
                row = page.locator(".file-row")
                expect(row.locator("strong")).to_have_text(sample)
                row.click()
                expect(row).to_have_attribute("aria-pressed", "true")
                expect(page.locator("#detail h2")).to_have_text(sample)
                for name in ("title", "description", "domain"):
                    expect(page.locator(f'#review-form [name="{name}"]')).to_have_value(sample)
                expect(page.locator(".text-output")).to_have_text(sample)
                expect(page.locator("blockquote")).to_contain_text(sample)
                expect(page.locator("#detail b, #file-list b")).to_have_count(0)
                page.get_by_role("button", name="Use suggestion").click()
                expect(page.locator("#route-domain")).to_have_text("hydrology")
                expect(page.locator("#dirty-state")).to_have_text("Unsaved changes")
                expect(page.locator("#send-to-kfm")).to_be_disabled()
                page.once("dialog", lambda dialog: dialog.accept())
                responses[record_path] = (409, {"error": sample})
                row.click()
                expect(page.locator("#detail .note.error")).to_have_text(sample)
                expect(page.locator("#detail b")).to_have_count(0)

    def test_source_directory_filters_and_refresh(self):
        import sqlite3

        from playwright.sync_api import expect, sync_playwright
        from tools.local_data import intake, manage
        from tools.local_data.intake_studio import research

        with sync_playwright() as playwright:
            executable = os.environ.get("KFM_INTAKE_TEST_CHROMIUM")
            with playwright.chromium.launch(**({"executable_path": executable} if executable else {})) as browser:
                for viewport in ({"width": 1365, "height": 936}, {"width": 390, "height": 844}):
                    with self.subTest(viewport=viewport), tempfile.TemporaryDirectory() as tmp:
                        base = Path(tmp).resolve()
                        working = base / "working"
                        manage.init_store(working)
                        archive = working / research.PREFIX / "synthetic-history"
                        archive.mkdir(parents=True)
                        (archive / "example.txt").write_text("Generated catalog fixture")
                        intake.analyze(working)
                        (working / research.OBS).parent.mkdir(parents=True, exist_ok=True)
                        with sqlite3.connect(working / research.OBS) as db:
                            db.executescript("""
                                CREATE TABLE kfm_feed_state(feed,updated_at);
                                INSERT INTO kfm_feed_state VALUES('drought','2026-12-01T00:00:00Z');
                                CREATE TABLE kfm_sql_sources(file_id,source_id,state);
                            """)
                        with sqlite3.connect(working / research.TIGER) as db:
                            db.executescript("""
                                CREATE TABLE us_county(geoid,name);
                                INSERT INTO us_county VALUES('20173','Synthetic QA');
                            """)
                        store = Store(base / "studio", base / "runtime", kfm_root=working)
                        server = Server(0, store)
                        thread = threading.Thread(target=server.serve_forever, daemon=True)
                        thread.start()
                        context = browser.new_context(viewport=viewport)
                        try:
                            add_session_cookie(context, server.origin, signed_in_headers(self, server.accounts))
                            page = context.new_page()
                            errors, external = [], []
                            page.on("pageerror", lambda error: errors.append(str(error)))
                            def route(request):
                                if urlsplit(request.request.url).hostname == "127.0.0.1":
                                    request.continue_()
                                else:
                                    external.append(request.request.url)
                                    request.abort()
                            context.route("**/*", route)
                            page.goto(server.origin + "/research#local-sources")
                            expect(page.get_by_role("heading", name="Source directory")).to_be_visible()
                            expect(page.locator("#research-catalog-summary")).to_contain_text("Some evidence lanes were not read")
                            expect(page.locator("#research-catalog-metrics")).to_contain_text("Registered SQL commands")
                            page.get_by_text("What was inspected", exact=True).click()
                            expect(page.locator("#research-catalog-coverage")).to_contain_text("Bulk data · Database not present")
                            selector = page.locator("#research-source-scope")
                            selector.select_option("unregistered")
                            rows = page.locator(".research-source-row")
                            expect(rows).to_have_count(1)
                            expect(rows).to_contain_text("synthetic-history")
                            expect(rows).to_contain_text("Not registered")
                            expect(rows).to_contain_text("Folder observed")
                            expect(rows).to_contain_text("No mapped Research view")
                            expect(rows.get_by_role("link", name="Browse Working Data")).to_have_attribute(
                                "href", research.working_search("synthetic-history"))
                            # A real state-table change invalidates the server snapshot;
                            # refresh drops the page's cached result, not any private data.
                            with sqlite3.connect(working / research.OBS) as db:
                                db.execute("INSERT INTO kfm_feed_state VALUES('synthetic-added','2026-12-02T00:00:00Z')")
                            page.get_by_role("button", name="Refresh sources").click()
                            expect(rows).to_have_count(2)
                            expect(selector).to_have_value("unregistered")
                            expect(rows.filter(has_text="synthetic-added")).to_contain_text("State recorded")
                            page.locator("#research-source-reset").click()
                            expect(page.locator("#research-search")).to_be_focused()
                            selector.select_option("mapped")
                            page.locator("#research-search").fill("drought monitor")
                            expect(rows).to_have_count(1)
                            expect(rows).to_contain_text("Configured target: Observations")
                            expect(rows).to_contain_text("Observations · state timestamp: 2026-12-01")
                            expect(rows.get_by_role("link", name="County timeline")).to_have_attribute("href", "#county-year")
                            expect(rows.get_by_role("link", name="Wheat & drought")).to_have_attribute("href", "#harvest")
                            self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"), viewport["width"] + 1)
                            self.assertEqual(errors, [])
                            self.assertEqual(external, [])
                        finally:
                            context.close()
                            server.shutdown()
                            server.server_close()
                            thread.join(2)
                            research.clear_cache()

    def test_flag_retention_reopen_restart_and_ready_denial(self):
        from playwright.sync_api import expect, sync_playwright

        with sync_playwright() as playwright:
            executable = os.environ.get("KFM_INTAKE_TEST_CHROMIUM")
            with playwright.chromium.launch(
                **({"executable_path": executable} if executable else {})
            ) as browser:
                for viewport in [
                    {"width": 1365, "height": 1000},
                    {"width": 390, "height": 844},
                ]:
                    with (
                        self.subTest(viewport=viewport),
                        tempfile.TemporaryDirectory() as root,
                    ):
                        store = Store(root, Path(root) / "missing-runtime")
                        server = Server(0, store)
                        thread = threading.Thread(
                            target=server.serve_forever, daemon=True
                        )
                        thread.start()
                        context = browser.new_context(
                            viewport=viewport, accept_downloads=True
                        )
                        # The Studio requires an account session.
                        add_session_cookie(
                            context, server.origin, signed_in_headers(self, server.accounts)
                        )
                        page = context.new_page()
                        errors, external = [], []
                        page.on(
                            "pageerror",
                            lambda error, errors=errors: errors.append(str(error)),
                        )
                        page.on(
                            "request",
                            lambda request, external=external: (
                                external.append(request.url)
                                if urlsplit(request.url).hostname != "127.0.0.1"
                                and not request.url.startswith(("blob:", "data:"))
                                else None
                            ),
                        )
                        page.on("dialog", lambda dialog: dialog.accept())
                        try:
                            page.goto(server.origin)
                            # "0 files" is in the static HTML. Wait for app.js to
                            # replace the connecting placeholder, which happens only
                            # after it holds the session token that upload() needs.
                            expect(page.locator("#file-list")).to_contain_text(
                                "No files yet"
                            )
                            expect(page.locator("#visible-count")).to_have_text(
                                "0 files"
                            )
                            body = b"\x89PNG\r\n\x1a\nsynthetic browser regression"
                            with patch(
                                "tools.local_data.intake_studio.intake_server.subprocess.run",
                                side_effect=fake_extract,
                            ):
                                page.locator("#files-input").set_input_files(
                                    {
                                        "name": "browser-synthetic.png",
                                        "mimeType": "image/png",
                                        "buffer": body,
                                    }
                                )
                                expect(page.locator("#review-form")).to_be_visible()
                            record_id = store.list()[0]["id"]

                            def save(status=200, page=page):
                                with page.expect_response(
                                    lambda response: (
                                        response.url.endswith("/review")
                                        and response.request.method == "POST"
                                    )
                                ) as response:
                                    page.locator("#save-review").click()
                                self.assertEqual(response.value.status, status)
                                if status == 200:
                                    expect(
                                        page.locator("#save-message")
                                    ).to_contain_text("Saved revision")

                            for name, value in {
                                "source": "Synthetic QA source",
                                "reviewer": "Synthetic QA",
                                "description": "archaeological burial location",
                            }.items():
                                page.locator(f'[name="{name}"]').fill(value)
                            for name, value in {
                                "rights": "Owned by me",
                                "sensitivity": "Public",
                                "domain": "hydrology",
                                "surface": "Reference library",
                            }.items():
                                page.locator(f'[name="{name}"]').select_option(
                                    label=value
                                )
                            save()
                            flag = page.locator(".note").filter(has_text="Review flag:")
                            expect(flag).to_have_count(1)
                            for description, decision in [
                                ("Harmless water notes", "Keep quarantined"),
                                ("", "Needs review"),
                            ]:
                                page.locator('[name="description"]').fill(description)
                                page.locator('[name="decision"]').select_option(
                                    label=decision
                                )
                                save()
                                expect(flag).to_have_count(1)

                            # Discard an unsaved edit, then reopen the saved record.
                            page.locator('[name="description"]').fill(
                                "Unsaved harmless edit"
                            )
                            page.reload()
                            page.locator("[data-file]").click()
                            expect(page.locator('[name="description"]')).to_have_value(
                                ""
                            )
                            expect(flag).to_have_count(1)

                            # Restart the server and Store with the same private inbox.
                            port = server.server_port
                            server.shutdown()
                            server.server_close()
                            thread.join(timeout=5)
                            server = Server(
                                port, Store(root, Path(root) / "missing-runtime")
                            )
                            thread = threading.Thread(
                                target=server.serve_forever, daemon=True
                            )
                            thread.start()
                            # Sessions do not survive a restart: each process
                            # keys them afresh, so the stored owner signs in again.
                            add_session_cookie(
                                context, server.origin, session_headers(server.accounts)
                            )
                            page.reload()
                            page.locator("[data-file]").click()
                            expect(flag).to_have_count(1)
                            page.locator('[name="decision"]').select_option(
                                label="Ready for integration review"
                            )
                            save(400)
                            expect(page.locator("#save-message")).to_contain_text(
                                "separate governed review"
                            )
                            self.assertEqual(
                                server.store.get(record_id)["review"]["decision"],
                                "Needs review",
                            )

                            # Export the last saved revision through the actual UI.
                            with page.expect_download() as download:
                                page.locator("#export-record").click()
                            with zipfile.ZipFile(download.value.path()) as archive:
                                proposal = json.loads(
                                    archive.read("review-proposal.json")
                                )
                                self.assertTrue(proposal["record"]["analysis"]["flags"])
                                self.assertFalse(any(proposal["authority"].values()))
                                self.assertEqual(
                                    archive.read("original/browser-synthetic.png"), body
                                )
                                for name, digest in json.loads(
                                    archive.read("checksums.json")
                                ).items():
                                    self.assertEqual(
                                        hashlib.sha256(archive.read(name)).hexdigest(),
                                        digest,
                                    )
                            self.assertEqual(errors, [])
                            self.assertEqual(external, [])
                        finally:
                            context.close()
                            server.shutdown()
                            server.server_close()
                            thread.join(timeout=5)

    def test_large_file_uploads_in_verified_parts_and_resumes(self):
        from playwright.sync_api import expect, sync_playwright

        from tools.local_data.intake_studio import intake_backend

        chunk = 4096
        body = b"\x89PNG\r\n\x1a\n" + bytes(range(256)) * 60  # 15,368 bytes: four parts
        with (
            patch.multiple(intake_backend, SINGLE_UPLOAD_BYTES=1024, UPLOAD_CHUNK_BYTES=chunk),
            sync_playwright() as playwright,
        ):
            executable = os.environ.get("KFM_INTAKE_TEST_CHROMIUM")
            with playwright.chromium.launch(
                **({"executable_path": executable} if executable else {})
            ) as browser, tempfile.TemporaryDirectory() as root:
                store = Store(root, Path(root) / "missing-runtime")
                server = Server(0, store)
                thread = threading.Thread(target=server.serve_forever, daemon=True)
                thread.start()
                context = browser.new_context()
                auth = signed_in_headers(self, server.accounts)
                add_session_cookie(context, server.origin, auth)
                owner = server.accounts.session(auth["Cookie"].split("=", 1)[1])["id"]
                page = context.new_page()
                parts = []
                page.on(
                    "request",
                    lambda request: parts.append(request.url)
                    if "/chunk?offset=" in request.url
                    else None,
                )
                try:
                    # A half-finished upload of the same file, remembered by the
                    # browser, resumes from the server's stored byte count.
                    upload = store.uploads.create(
                        "large-synthetic.png", len(body), owner=owner
                    )
                    first = body[:chunk]
                    store.uploads.append(
                        upload["id"], 0, first, hashlib.sha256(first).hexdigest(), owner=owner
                    )
                    page.goto(server.origin)
                    expect(page.locator("#file-list")).to_contain_text("No files yet")
                    with patch(
                        "tools.local_data.intake_studio.intake_server.subprocess.run",
                        side_effect=fake_extract,
                    ):
                        page.locator("#files-input").evaluate(
                            """(input, [id, bytes]) => {
                                const file = new File([new Uint8Array(bytes)], 'large-synthetic.png',
                                                      {type: 'image/png', lastModified: 1700000000000});
                                localStorage.setItem(`kfm-upload:${file.name}:${file.size}:${file.lastModified}`, id);
                                const transfer = new DataTransfer();
                                transfer.items.add(file);
                                input.files = transfer.files;
                                input.dispatchEvent(new Event('change', {bubbles: true}));
                            }""",
                            [upload["id"], list(body)],
                        )
                        expect(page.locator("#review-form")).to_be_visible()
                    records = store.list()
                    self.assertEqual(len(records), 1)
                    self.assertEqual(records[0]["size"], len(body))
                    self.assertEqual(records[0]["sha256"], hashlib.sha256(body).hexdigest())
                    self.assertEqual(store.original_bytes(records[0]), body)
                    # Only the three parts after the stored first part were sent.
                    self.assertEqual(
                        [url.rsplit("=", 1)[1] for url in parts],
                        [str(chunk), str(2 * chunk), str(3 * chunk)],
                    )
                    self.assertEqual(
                        page.evaluate("Object.keys(localStorage).filter(k => k.startsWith('kfm-upload:'))"),
                        [],
                    )
                finally:
                    context.close()
                    server.shutdown()
                    server.server_close()
                    thread.join(timeout=5)


def synthetic_archive(root):
    manage.init_store(root)
    sources = (
        ("drought", "synthetic-drought.csv", "map_date,d2\n20250304,12\n", "usdm-county-statistics"),
        ("air-quality", "synthetic-air.csv", "date,aqi\n2025-03-01,60\n", "epa-aqs-daily-aqi-county"),
    )
    for feed, name, content, _ in sources:
        path = root / "data/raw/sql-feeds" / feed / name
        path.parent.mkdir(parents=True)
        path.write_text(content)
    intake.analyze(root)
    (root / research.OBS).parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(root / research.TIGER) as db:
        db.execute("CREATE TABLE us_county(geoid,name)")
        db.execute("INSERT INTO us_county VALUES('20045','Synthetic QA')")
    records = []
    with sqlite3.connect(root / research.OBS) as db:
        db.executescript("""
            CREATE TABLE kfm_feed_state(feed,updated_at);
            CREATE TABLE kfm_sql_sources(file_id,source_id,state,source_path,sha256,source_url,receipt_json);
            CREATE TABLE kfm_usdm_county_stats(file_id,map_date,d2,fips,measure,statistic_format_id);
            INSERT INTO kfm_usdm_county_stats VALUES(1,'20250304',12,'20045','area_percent',1);
            CREATE TABLE kfm_aqs_daily_aqi_county(file_id,date,aqi,state_code,county_code);
            INSERT INTO kfm_aqs_daily_aqi_county VALUES(2,'2025-03-01',60,'20','045');
            CREATE TABLE kfm_storm_event_details(file_id,begin_yearmonth,event_id,cz_type,cz_fips,event_type,state_fips,year);
        """)
        for file_id, (feed, name, _, source_id) in enumerate(sources, 1):
            relative = "sql-feeds/" + feed + "/" + name
            record = intake.get_item(root, intake.item_id("raw", relative))
            records.append(record)
            db.execute("INSERT INTO kfm_sql_sources VALUES(?,?,'complete',?,?,?,?)",
                       (file_id, source_id, record["store_path"], record["sha256"],
                        "https://example.test/" + name, "{}"))
            db.execute("INSERT INTO kfm_feed_state VALUES(?,?)", (feed, "2026-12-01T00:00:00Z"))
            if file_id == 1:
                receipt = root / "data/receipts/ingest" / (relative + ".json")
                receipt.parent.mkdir(parents=True)
                receipt.write_text(json.dumps({"format":"kfm-sql-feed-receipt-v1", "feed":feed,
                    "path":record["store_path"], "sha256":record["sha256"], "bytes":record["size_bytes"],
                    "source_url":"https://example.test/report", "retrieved_at":"2026-12-01T00:00:00Z"}))
    return records


@unittest.skipUnless(os.environ.get("KFM_INTAKE_BROWSER_TESTS") == "1",
                     "Opt in with KFM_INTAKE_BROWSER_TESTS=1 and provision Playwright/Chromium")
class DatasetBrowserTests(unittest.TestCase):
    def test_native_intake_handoff_history_and_exact_evidence_navigation(self):
        from playwright.sync_api import expect, sync_playwright
        from tests.local_data.test_intake_acceptance import observation, receipt
        from tests.local_data.test_intake_studio_handoff import PNG, fake_extract as handoff_extract
        from tools.local_data.intake_studio import acceptance, intake_evidence

        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as playwright:
            base = Path(tmp).resolve()
            working = base / "working"
            manage.init_store(working)
            store = Store(base / "studio", base / "runtime", kfm_root=working, pipeline_lock=base / "pipeline.lock")
            with patch("tools.local_data.intake_studio.intake_server.subprocess.run", side_effect=handoff_extract):
                original, _ = store.ingest("synthetic-history.png", PNG)

            def ready(record):
                return store.review(record["id"], {"version":record["version"], **record["review"],
                    "source":"Generated evidence", "reviewer":"QA", "rights":"Owned by me",
                    "sensitivity":"Public", "domain":"archaeology", "surface":"Reference library",
                    "decision":"Ready for integration review"})

            initial = ready(original)
            first, _ = store.send(initial["id"], {"version":initial["version"]})
            changed = store.review(first["id"], {"version":first["version"], **first["review"],
                "source":"Corrected generated evidence"})
            later = ready(changed)
            second, _ = store.send(later["id"], {"version":later["version"]})
            first_transfer = first["transfer"]
            evidence = acceptance.EvidenceStore(store.root)
            identity = evidence.import_receipt(acceptance.canonical(receipt()))["id"]
            evidence.append(observation(identity, intakeFileId=original["id"]))
            server = Server(0, store)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                headers = signed_in_headers(self, server.accounts)
                executable = os.environ.get("KFM_INTAKE_TEST_CHROMIUM")
                with playwright.chromium.launch(**({"executable_path":executable} if executable else {})) as browser:
                    for viewport in ({"width":1365,"height":936}, {"width":390,"height":844}):
                        with self.subTest(viewport=viewport):
                            context = browser.new_context(viewport=viewport)
                            add_session_cookie(context, server.origin, headers)
                            page = context.new_page()
                            errors, external, session_reads = [], [], []
                            page.on("request", lambda request: session_reads.append(1)
                                    if urlsplit(request.url).path == "/api/session" else None)
                            page.on("pageerror", lambda error: errors.append(str(error)))
                            def route(request):
                                if urlsplit(request.request.url).hostname == "127.0.0.1":
                                    request.continue_()
                                else:
                                    external.append(request.request.url)
                                    request.abort()
                            context.route("**/*", route)
                            page.goto(server.origin + "/?file=" + original["id"])
                            page.get_by_role("link", name="Inspect Intake evidence (admin)").click()
                            expect(page.locator("#intake-evidence-status")).to_contain_text("Requested original and saved review revision match")
                            expect(page.locator("#intake-evidence-heading")).to_have_text("synthetic-history.png")
                            expect(page.locator(".intake-handoff-selected")).to_contain_text("Current recorded capture")
                            expect(page.locator(".intake-handoff-selected")).to_contain_text("Saved handoff receipt, review snapshot digest and indexed edition match")
                            page.get_by_role("button", name=f"Review {first_transfer['reviewVersion']} · Historical capture").click()
                            expect(page.locator(".intake-handoff-selected")).to_contain_text(first_transfer["reviewSha256"])
                            expect(page.locator("#intake-evidence-heading")).to_be_focused()
                            expect(page.locator(".intake-handoff-selected")).to_contain_text("Historical capture")
                            expect(page.locator("#intake-integrity-preview")).to_contain_text("NOT CHECKED")
                            expect(page.locator("#intake-integrity-preview")).to_contain_text("execution is disabled")
                            preview_requests = []
                            page.on("request", lambda request: preview_requests.append(request.method)
                                    if "/integrity/" in request.url else None)
                            page.locator("#intake-integrity-scope").select_option("complete-chain")
                            expect(page.locator("#intake-integrity-plan-status")).to_contain_text("Exact selection metadata matched")
                            self.assertEqual(preview_requests, [])
                            old_link = page.get_by_role("link", name="Inspect exact Working Data edition and Qwen evidence")
                            expect(old_link).to_have_attribute("href", research.acceptance_link(first_transfer["itemId"], original["sha256"]))
                            old_link.click()
                            expect(page.locator("#dataset-fields")).to_contain_text("Native Intake handoff")
                            expect(page.locator("#dataset-fields")).to_contain_text("Matches receipt, saved review and index")
                            page.get_by_role("link", name="Inspect captured Intake review").click()
                            expect(page.locator("#intake-evidence-status")).to_contain_text("Original digest matches")
                            expect(page.locator(".intake-handoff-selected")).to_contain_text(first_transfer["reviewSha256"])
                            expect(page.locator(".intake-handoff-selected")).to_contain_text("Historical capture")
                            self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"), viewport["width"] + 1)
                            # An old Inbox bookmark must not silently reveal a newer review.
                            stale = intake_evidence.inspection_href(original["id"], original["sha256"], revision=first["version"])
                            before = len(session_reads)
                            page.goto(server.origin + stale)
                            expect(page.locator("#intake-evidence-access")).to_have_text("Connected to the private Intake record store.", timeout=10000)
                            expect(page.locator("#intake-evidence-status")).to_contain_text("saved Intake review revision changed", timeout=10000)
                            self.assertEqual(len(session_reads) - before, 1)
                            expect(page.get_by_role("link", name="Inspect exact Working Data edition and Qwen evidence")).to_have_count(0)
                            expect(page.locator("#intake-integrity-preview")).to_have_count(0)
                            # The old software ledger reference only carries a file ID.
                            history_link = page.get_by_role("link", name="Inspect referenced Intake record (current only · new tab)")
                            expect(history_link).to_have_attribute("href", intake_evidence.inspection_href(original["id"]))
                            expect(history_link).to_have_attribute("target", "_blank")
                            self.assertEqual(errors, [])
                            self.assertEqual(external, [])
                            context.close()
            finally:
                server.shutdown()
                server.server_close()
                thread.join(2)
                research.clear_cache()

    def test_overview_research_and_indexed_evidence_journey(self):
        from playwright.sync_api import expect, sync_playwright

        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as playwright:
            base = Path(tmp).resolve()
            drought, air = synthetic_archive(base / "working")
            store = Store(base / "studio", base / "runtime", kfm_root=base / "working")
            server = Server(0, store)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                headers = signed_in_headers(self, server.accounts)
                executable = os.environ.get("KFM_INTAKE_TEST_CHROMIUM")
                with playwright.chromium.launch(**({"executable_path": executable} if executable else {})) as browser:
                    for viewport in ({"width":1365,"height":936}, {"width":390,"height":844}):
                        with self.subTest(viewport=viewport):
                            context = browser.new_context(viewport=viewport)
                            add_session_cookie(context, server.origin, headers)
                            page = context.new_page()
                            errors, external = [], []
                            page.on("pageerror", lambda error: errors.append(str(error)))
                            def route(request):
                                if urlsplit(request.request.url).hostname == "127.0.0.1":
                                    request.continue_()
                                else:
                                    external.append(request.request.url)
                                    request.abort()
                            context.route("**/*", route)

                            page.goto(server.origin + "/studio")
                            expect(page.get_by_role("heading", name="Dev operations")).to_be_visible()
                            page.get_by_role("link", name="Inspect acceptance evidence").click()
                            expect(page.get_by_role("heading", name="Dataset evidence")).to_be_visible()
                            expect(page.locator("#dataset-list-status")).to_contain_text("2 indexed records")
                            expect(page.get_by_role("button", name="Find records")).to_be_enabled()
                            page.locator("#dataset-query").fill("synthetic-air")
                            page.get_by_role("button", name="Find records").click()
                            expect(page.locator("#dataset-list-status")).to_contain_text("1 indexed record")
                            page.get_by_role("button", name="Inspect synthetic-air.csv").click()
                            expect(page.locator("#dataset-detail-heading")).to_have_text("synthetic-air.csv")
                            expect(page.locator("#dataset-detail-heading")).to_be_focused()
                            expect(page.locator("#dataset-detail-status")).to_contain_text("Requested edition matches")
                            expect(page.locator("#dataset-fields")).to_contain_text("Matching SQL capture receipt unavailable")
                            page.get_by_role("button", name="Clear filters").click()
                            expect(page.locator("#dataset-list-status")).to_contain_text("2 indexed records")

                            # Use a real Research response over the two generated
                            # county observation tables, including a missing feed.
                            page.goto(server.origin + "/research?fips=20045&year=2025#county-year")
                            page.get_by_text("Monthly values, coverage and source receipts", exact=True).click()
                            source_link = page.locator("#research-methods a").filter(has_text="Inspect dataset evidence")
                            expect(source_link.first).to_be_visible()
                            drought_link = page.locator(f'#research-methods a[href^="/api/workspace/acceptance/page"][href*="item={drought["id"]}"]').first
                            drought_link.click()
                            expect(page.locator("#dataset-detail-heading")).to_have_text("synthetic-drought.csv")
                            expect(page.locator("#dataset-fields")).to_contain_text("Receipt matches indexed record")
                            expect(page.locator("#dataset-fields")).to_contain_text("No current indexed Qwen result")
                            page.get_by_text("Edition identity", exact=True).click()
                            expect(page.locator("#dataset-fields")).to_contain_text(drought["sha256"])
                            self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"), viewport["width"] + 1)

                            page.go_back()
                            expect(page.locator("#research-place")).to_contain_text("Synthetic QA County · 2025")
                            disclosure = page.get_by_text("Monthly values, coverage and source receipts", exact=True)
                            air_link = page.locator(f'#research-methods a[href^="/api/workspace/acceptance/page"][href*="item={air["id"]}"]').first
                            if not air_link.is_visible():
                                disclosure.click()
                            air_link.click()
                            expect(page.locator("#dataset-detail-heading")).to_have_text("synthetic-air.csv")
                            page.get_by_role("link", name="Open native Working Data detail").click()
                            expect(page.locator("#d-title")).to_have_text("synthetic-air.csv")
                            page.get_by_role("link", name="Inspect dataset acceptance evidence (admin)").click()
                            expect(page.locator("#dataset-detail-heading")).to_have_text("synthetic-air.csv")
                            page.get_by_role("button", name="Refresh local evidence").click()
                            expect(page.locator("#dataset-detail-status")).to_contain_text("Requested edition matches")

                            page.goto(server.origin + research.acceptance_link(air["id"], "0" * 64))
                            expect(page.locator("#dataset-detail-status")).to_contain_text("indexed digest differs")
                            expect(page.locator("#dataset-fields")).not_to_contain_text("Local Qwen evidence")
                            self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"), viewport["width"] + 1)
                            self.assertEqual(errors, [])
                            self.assertEqual(external, [])
                            context.close()
            finally:
                server.shutdown()
                server.server_close()
                thread.join(2)
                research.clear_cache()


if __name__ == "__main__":
    unittest.main()
