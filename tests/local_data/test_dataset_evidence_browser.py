"""Opt-in Chromium journey from synthetic Research to local acceptance evidence."""
import json
import os
from pathlib import Path
import sqlite3
import tempfile
import threading
import unittest
from urllib.parse import urlsplit

from tests.local_data.studio_auth import signed_in_headers
from tests.local_data.test_intake_studio_browser import add_session_cookie
from tools.local_data import intake, manage
from tools.local_data.intake_studio import research
from tools.local_data.intake_studio.intake_server import Server, Store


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
