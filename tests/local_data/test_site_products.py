"""Build the website's summary file from small, made-up inputs. No network and no real records."""

from datetime import datetime, timezone
import gzip
import hashlib
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

from tools.local_data import site_products as sp

NOW = datetime(2026, 1, 2, 12, tzinfo=timezone.utc)


def pick(*ids):
    return tuple(p for p in sp.PRODUCTS if p.id in ids)


class Case(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name) / "domain"
        self.crime = Path(folder.name) / "crime.sqlite"
        self.output = Path(folder.name) / "site.sqlite"
        (self.root / "latest").mkdir(parents=True)

    def put(self, name, product, state="data", digest=None):
        body = gzip.compress(json.dumps({"product": product}).encode())
        path = f"products/{name}.json.gz"
        (self.root / "products").mkdir(exist_ok=True)
        (self.root / path).write_bytes(body)
        receipt = {"state": state, "productPath": path, "finishedAt": "2026-01-02T06:00:00+00:00",
                   "sha256": digest or hashlib.sha256(body).hexdigest()}
        (self.root / "latest" / f"{name}.json").write_text(json.dumps({"attempt": receipt, "lastSuccess": receipt}))

    def fires(self, count=2, day="2026-01-01"):
        self.put("hazards.nasa-firms", {"metadata": {"source_date_range": ["2025-12-26", day]}, "rows": [
            {"acquisition_date": day, "acquisition_time_utc": f"08{i:02d}", "confidence": "nominal", "daynight": "N",
             "frp_mw": 1.5 + i, "latitude": 38.12345, "longitude": -97.1, "satellite": "N20", "secret": "x"} for i in range(count)]})

    def build(self, *ids):
        return sp.build(self.root, self.crime, self.output, NOW, pick(*ids))

    def read(self, sql, *args):
        with sp.closing(sp.open_readonly(self.output)) as db:
            return [tuple(r) for r in db.execute(sql, args)]


class DomainTests(Case):
    def test_only_reviewed_fields_reach_the_file(self):
        self.fires()
        self.assertEqual(self.build("fire-detections")["updated"], ["fire-detections"])
        rows = [json.loads(r[0]) for r in self.read("SELECT row_json FROM product_rows ORDER BY position")]
        self.assertEqual([r["time_utc"] for r in rows], ["08:01", "08:00"])
        self.assertEqual(set(rows[0]), {k for k, _ in pick("fire-detections")[0].columns})
        self.assertEqual(self.read("SELECT value_json, unit FROM findings WHERE position=0"), [("2", "detections")])

    def test_a_damaged_or_missing_source_keeps_the_last_edition_and_says_so(self):
        self.fires()
        self.build("fire-detections")
        self.put("hazards.nasa-firms", {"rows": []}, digest="0" * 64)
        self.put("hazards.noaa-hms-smoke", {"metadata": {"analysis_date": "2026-01-01"}, "rows": []}, state="empty")
        report = self.build("fire-detections", "smoke")
        self.assertEqual(report["stale"], {"fire-detections": "SOURCE_CHECKSUM"})
        self.assertEqual(self.read("SELECT id, stale, row_count FROM products ORDER BY id"), [("fire-detections", 1, 2), ("smoke", 0, 1)])
        self.assertEqual(self.read("SELECT value_json FROM findings WHERE product_id='smoke'"), [("0",)])

    def test_a_failed_attempt_shows_the_last_success_as_stale_and_an_unchanged_source_as_current(self):
        self.fires()
        path = self.root / "latest" / "hazards.nasa-firms.json"
        value = json.loads(path.read_text())
        for state, stale in (("failed", 1), ("no_action", 0)):
            with self.subTest(state):
                value["attempt"] = {"state": state, "finishedAt": "2026-01-02T11:00:00+00:00"}
                path.write_text(json.dumps(value))
                report = self.build("fire-detections")
                self.assertEqual(report["stale"], {"fire-detections": "SOURCE_ATTEMPT_FAILED"} if stale else {})
                self.assertEqual(self.read("SELECT stale, row_count FROM products"), [(stale, 2)])

    def test_a_corrupt_compressed_block_only_affects_its_own_product(self):
        self.fires(40)
        self.put("hazards.noaa-hms-smoke", {"metadata": {"analysis_date": "2026-01-01"}, "rows": []}, state="empty")
        self.build("fire-detections", "smoke")
        path = self.root / "products" / "hazards.nasa-firms.json.gz"
        body = bytearray(path.read_bytes())
        body[10] = 0xFF  # an invalid deflate block type
        path.write_bytes(body)
        report = self.build("fire-detections", "smoke")
        self.assertEqual((report["updated"], report["stale"]), (["smoke"], {"fire-detections": "SOURCE_MISSING"}))

    def test_road_counts_use_exact_times(self):
        def event(start, end):
            return {"direction": "northbound", "end_date": end, "event_type": "work-zone", "id": start, "road_names": ["K 1"],
                    "start_date": start, "vehicle_impact": "all-lanes-closed"}
        self.put("roads-rail-trade.wzdx-v4", {"metadata": {"feed_updated_at": "2026-01-02T12:00:00Z"}, "rows": [
            event("2026-01-02T23:00:00Z", None), event("2026-01-01T00:00:00Z", "2026-01-02T01:00:00Z"), event("2026-01-02T06:00:00Z", "2026-01-02T18:00:00.5Z")]})
        self.build("road-events")
        self.assertEqual([v for v, in self.read("SELECT value_json FROM findings ORDER BY position")][:3], ["1", "1", "1"])

    def test_nothing_readable_leaves_the_old_file_alone(self):
        self.fires()
        self.build("fire-detections")
        before = self.output.read_bytes()
        (self.root / "latest" / "hazards.nasa-firms.json").unlink()
        with self.assertRaisesRegex(sp.ProductError, "NOTHING_UPDATED"):
            self.build("fire-detections")
        self.assertEqual(self.output.read_bytes(), before)
        self.assertEqual(list(self.output.parent.glob(".site-products-*")), [])

    def test_an_unrelated_file_is_never_replaced(self):
        self.fires()
        self.output.write_text("something else")
        with self.assertRaisesRegex(sp.ProductError, "OUTPUT_NOT_A_PRODUCTS_FILE"):
            self.build("fire-detections")
        self.assertEqual(self.output.read_text(), "something else")

    def test_a_product_path_cannot_leave_the_folder(self):
        self.fires()
        path = self.root / "latest" / "hazards.nasa-firms.json"
        value = json.loads(path.read_text())
        value["attempt"]["productPath"] = "../../outside.json.gz"
        path.write_text(json.dumps(value))
        with self.assertRaisesRegex(sp.ProductError, "SOURCE_PATH_INVALID"):
            sp.read_domain(self.root, "hazards.nasa-firms")

    def test_history_grows_by_period_and_a_repeat_run_does_not_duplicate(self):
        self.fires(2, "2026-01-01")
        self.build("fire-detections")
        self.build("fire-detections")
        self.fires(5, "2026-01-02")
        self.build("fire-detections")
        self.assertEqual(self.read("SELECT period, value FROM history ORDER BY period"), [("2026-01-01", 2.0), ("2026-01-02", 5.0)])


class CrimeTests(Case):
    def setUp(self):
        super().setUp()
        with sp.closing(sqlite3.connect(self.crime)) as db:
            db.executescript("""
            CREATE TABLE feed_status(feed, last_success_at);
            CREATE TABLE source_releases(id, feed, selected);
            CREATE TABLE fbi_kansas_monthly(series_month, offense_group, reported_offenses, reported_clearances, offenses_per_100000, population_coverage_percent);
            INSERT INTO feed_status VALUES('fbi_kansas_monthly','2026-01-01T00:00:00+00:00');
            INSERT INTO source_releases VALUES('a','fbi_kansas_monthly',1);
            INSERT INTO fbi_kansas_monthly VALUES
             ('2025-10','violent',100,50,40.0,95.0),('2026-10','violent',90,40,30.0,96.0),('2026-11','violent',5,1,2.0,38.0);
            """)
            db.commit()

    def test_a_month_most_agencies_have_not_reported_is_never_the_headline(self):
        self.build("crime-monthly")
        self.assertEqual(self.read("SELECT label, value_json, note FROM findings"),
                         [("Violent crimes per 100,000 people, 2026-10", "30.0", "25% lower than a year earlier.")])
        self.assertEqual(self.read("SELECT label, period FROM history"), [("Violent crimes per 100,000 people", "2026-10")])


class DefinitionTests(unittest.TestCase):
    def test_every_product_is_described_and_county_names_are_kansas(self):
        self.assertEqual(len({p.id for p in sp.PRODUCTS}), len(sp.PRODUCTS))
        for product in sp.PRODUCTS:
            with self.subTest(product.id):
                self.assertTrue(product.url.startswith("https://") and product.provider and product.note)
        self.assertEqual(len(sp.COUNTIES), 105)
        self.assertEqual([sp.county(v) for v in ("ALLEN", "Mc Pherson County", "Wyandotte County", "Cass")],
                         ["Allen", "McPherson", "Wyandotte", None])
        self.assertEqual((sp.COUNTY_BY_FIPS["20001"], sp.COUNTY_BY_FIPS["20113"], sp.COUNTY_BY_FIPS["20209"]),
                         ("Allen", "McPherson", "Wyandotte"))


if __name__ == "__main__":
    unittest.main()
