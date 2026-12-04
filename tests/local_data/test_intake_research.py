"""Check the county comparison's date support, joins and access boundary."""
from pathlib import Path
import sqlite3
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock
from urllib.parse import urlsplit

from tools.local_data.intake_studio import research
from tools.local_data.intake_studio.workspace import page


class ResearchTests(unittest.TestCase):
    def test_county_months_require_active_county_coded_records(self):
        with sqlite3.connect(":memory:") as db:
            db.executescript("""
                CREATE TABLE kfm_sql_sources(file_id,state,source_id,source_url);
                INSERT INTO kfm_sql_sources VALUES
                    (1,'complete','usdm-county-statistics',''),
                    (2,'complete','epa-aqs-daily-aqi-county',''),
                    (3,'complete','noaa-storm-events-details','https://example.test/StormEvents_details-ftp_v1.0_d2025_c20261001.csv.gz'),
                    (4,'superseded','usdm-county-statistics','');
                CREATE TABLE kfm_usdm_county_stats(file_id,map_date,d2,fips,measure,statistic_format_id);
                INSERT INTO kfm_usdm_county_stats VALUES
                    (1,'20250107',50,'20045','area_percent',1),
                    (4,'20250107',100,'20045','area_percent',1),
                    (1,'20250114',0,'20045','area_percent',1),
                    (1,'20250114',75,'20045','area_percent',1),
                    (1,'20250107',95,'20045','population_percent',1);
                CREATE TABLE kfm_aqs_daily_aqi_county(file_id,date,aqi,state_code,county_code);
                INSERT INTO kfm_aqs_daily_aqi_county VALUES
                    (2,'2025-01-03',100,'20','045'),(2,'2025-01-03',100,'20','045'),
                    (2,'2025-01-04',101,'20','045'),(2,'2025-01-05',200,'29','045');
                CREATE TABLE kfm_storm_event_details(file_id,begin_yearmonth,event_id,cz_type,cz_fips,event_type,state_fips,year);
                INSERT INTO kfm_storm_event_details VALUES
                    (3,'202501','f1','C','045','Flash Flood','20','2025'),
                    (3,'202501','f1','C','045','Flash Flood','20','2025'),
                    (3,'202501','f2','Z','045','Flood','20','2025'),
                    (3,'202503','h1','C','173','Hail','20','2025');
            """)
            rows, excluded, sources = research.timeline(db, "20045", 2025)
        self.assertEqual(excluded, {"drought": ["20250114"], "air": []})
        self.assertEqual(sources, {"drought": {1}, "air": {2}, "flood": {3}})
        self.assertEqual((rows[0]["drought"], rows[0]["droughtWeeks"], rows[0]["calendarWeeks"]), (50, 1, 4))
        self.assertEqual((rows[0]["air"], rows[0]["airElevated"], rows[0]["airDays"], rows[0]["calendarDays"]), (50, 1, 2, 31))
        self.assertEqual([row["flood"] for row in rows[:4]], [1, 0, 0, None])
        self.assertIsNone(rows[1]["air"])
        self.assertIsNone(rows[1]["drought"])

    def test_catalog_retains_registered_and_discovered_sources(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / research.PREFIX / "new-example").mkdir(parents=True)
            (root / research.OBS).parent.mkdir(parents=True)
            (root / research.INDEX).parent.mkdir(parents=True)
            for path, sql in [
                (research.OBS, "CREATE TABLE kfm_feed_state(feed,updated_at); INSERT INTO kfm_feed_state VALUES ('drought','2026-12-04');"),
                (research.TIGER, "CREATE TABLE us_county(geoid,name); INSERT INTO us_county VALUES ('20045','Douglas'),('29047','Clay');"),
                (research.INDEX, "CREATE TABLE items(status,present); INSERT INTO items VALUES ('reviewed',1),('review',0);"),
            ]:
                with sqlite3.connect(root / path) as db:
                    db.executescript(sql)
            data = research.archive_inventory(root)
        feeds = {f["id"]: f for f in data["feeds"]}
        self.assertTrue(set(research.FEEDS) <= feeds.keys())
        self.assertEqual(data["counties"], [{"fips": "20045", "name": "Douglas"}])
        self.assertEqual(data["indexed"], {"reviewed": 1})
        self.assertTrue(feeds["new-example"]["hasArchive"])
        self.assertEqual(feeds["new-example"]["topic"], "Other sources")
        self.assertEqual(feeds["drought"]["lastChecked"], "2026-12-04")

    def test_research_uses_workspace_guard_and_rejects_writes(self):
        request = SimpleNamespace(guard=Mock(return_value=False), respond=Mock())
        store = SimpleNamespace(kfm_root=Path("/unused"), check_volume=Mock())
        path = urlsplit("/api/workspace/research/county?fips=20045&year=2025")
        research.dispatch(request, "GET", store, path)
        request.guard.assert_called_once_with(header="X-KFM-Session")
        request.respond.assert_not_called()
        store.check_volume.assert_not_called()
        request.guard.return_value = True
        research.dispatch(request, "POST", store, path)
        self.assertEqual(request.respond.call_args.args[0], 405)
        store.check_volume.assert_not_called()

    def test_research_uses_the_shared_workspace_and_normal_links(self):
        html = page("research")
        self.assertIn('aria-current="page" id="research-nav"', html)
        self.assertIn('href="/working-data"', html)
        self.assertIn('href="/library"', html)
        self.assertIn('src="/workspace/research.js"', html)
        self.assertIn("https://kansasfrontiermatrix.com/labs/observatory", html)
