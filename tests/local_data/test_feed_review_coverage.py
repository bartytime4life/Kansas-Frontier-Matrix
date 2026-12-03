"""Every SQL feed's raw shape reaches the local Qwen reviewer with a provider hint and a known outcome."""
import gzip
import io
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

from tools.local_data import ai_acceptance as ai, grounded_review, intake, intake_review, manage, sql_feed_kgs
from tools.local_data.smart_intake import CAPTURE_LANES, FEED_FOLDERS, PROVIDERS, Packets, SmartManager, provider
from tools.local_data.sql_feeds import FEEDS
from tests.local_data.test_ai_acceptance import FakeQwen

CSV = b"station,datetime,value,unit\nQA-1,2026-11-30T00:00:00Z,12.4,ft3/s\nQA-1,2026-11-30T00:15:00Z,12.6,ft3/s\n"
JSONL = b'{"id":"a1","name":"Synthetic river reach","lat":39.06,"lon":-95.67}\n{"id":"a2","name":"Synthetic creek","lat":39.2,"lon":-96.6}\n'
FIXED = b"STATION      NAME                 STATE\nQA00140001   SYNTHETIC ONE        KS\nQA00140002   SYNTHETIC TWO        KS\n"
PIPE = b"GEO_ID|B01003_E001|B01003_M001\n0500000US20001|12345|100\n0500000US20003|6789|88\n"


def zipped(members):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as bundle:
        for name, body in members.items():
            bundle.writestr(name, body)
    return out.getvalue()


def kgs(kind):
    """A KGS file as the provider writes it: every value quoted, CRLF, the feed's own header."""
    header = getattr(sql_feed_kgs, kind)
    row = ",".join('"QA"' for _ in header)
    return (",".join(f'"{column}"' for column in header) + "\r\n" + row + "\r\n").encode()


# (feed folder, name as the feed's store_raw call writes it, bytes, holds KFM itself must keep)
SHAPES = [
    ("usgs-daily", "records/06/06892350-20261130-0123456789ab.csv.gz", gzip.compress(CSV), []),
    ("climdiv", "2026-11/climdiv-pcpndv-kansas-0123456789ab.txt.gz", gzip.compress(FIXED), []),
    ("gbif", "segments/2026-0123456789ab.jsonl.gz", gzip.compress(JSONL), []),
    ("census-acs", "acs5/2024/kansas-acsdt5y2024-b01003-0123456789ab.dat.gz", gzip.compress(PIPE), []),
    ("obstacles", "dof-KS-0123456789ab.dat.gz", gzip.compress(FIXED), []),
    ("towers", "RA-KS-0123456789ab.dat.gz", gzip.compress(PIPE), []),
    ("asos-5min", "6401-2026/64010KTOP202611.dat.gz", gzip.compress(FIXED), []),
    ("kgs-oil-gas", "ks_wells/ks_wells-20261009-0123456789ab.zip", zipped({"ks_wells.txt": kgs("WELLS")}), []),
    ("kgs-oil-gas", "ks_tops/ks_tops-20261009-0123456789ab.zip", zipped({"ks_tops.txt": kgs("TOPS")}), []),
    ("kgs-oil-gas", "wwc5_wells_full/wwc5_wells_full-20261009-0123456789ab.zip",
     zipped({"wwc5_wells_full.txt": kgs("WWC5")}), ["SENSITIVITY_REVIEW_REQUIRED"]),
    ("census-decennial", "dhc/2020_DHC-0123456789ab.xlsx",
     zipped({"[Content_Types].xml": b"<Types/>", "xl/workbook.xml": b"<workbook/>"}), ["ARCHIVE_CONTENT_NOT_INSPECTED"]),
    ("county-boundaries", "chronology/KS_Individual_County_Chronologies-0123456789ab.htm.gz",
     gzip.compress(b"<html><body>Synthetic chronology</body></html>"), ["ARCHIVE_CONTENT_NOT_INSPECTED"]),
    ("osm-kansas", "pbf/kansas-latest-0123456789ab.osm.pbf", b"\x00\x00\x00\x0d\x0a\x09OSMHeader" + b"\x00" * 64,
     ["FORMAT_UNRECOGNIZED"]),
]


class Store(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / "store"
        manage.init_store(self.root)
        self.client = FakeQwen()

    def put(self, relative, body):
        path = self.root / "data/raw" / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(body)
        return intake.item_id("raw", relative)

    def item(self, identity):
        return intake.get_item(self.root, identity)

    def run_job(self):
        manager = SmartManager(self.root, self.client)
        manager.start({"admin": "Test owner", "filters": {}, "limit": 100, "retryHeld": False})
        manager.thread.join(20)
        self.assertFalse(manager.thread.is_alive())
        return manager.status()["job"]


class ProviderRegistryTests(unittest.TestCase):
    def test_every_registered_feed_has_a_hint_or_a_named_folder(self):
        self.assertEqual(sorted(set(FEEDS) - set(PROVIDERS) - set(FEED_FOLDERS)), [])
        self.assertEqual(sorted(set(PROVIDERS) - set(FEEDS) - set(CAPTURE_LANES)), [])
        self.assertEqual(sorted(set(FEED_FOLDERS) & set(PROVIDERS)), [])
        self.assertLessEqual(set(FEED_FOLDERS), set(FEEDS))
        for feed, folder in FEED_FOLDERS.items():
            with self.subTest(feed=feed):
                self.assertTrue(folder is None or folder in PROVIDERS)

    def test_hints_use_known_domains_and_labels_the_renderer_accepts(self):
        for name, (domain, label) in PROVIDERS.items():
            with self.subTest(provider=name):
                self.assertIn(domain, ("", *intake_review.DOMAINS))
                self.assertEqual(label, label.strip())
                # grounded_review.choices offers a collection title only for labels of 4-95 characters.
                self.assertTrue(4 <= len(label) <= 95, len(label))

    def test_a_file_is_named_for_its_feed_folder_or_capture_lane(self):
        self.assertEqual(provider({"relative_path": "sql-feeds/census-acs/acs5/2024/x.dat.gz"}), "census-acs")
        self.assertEqual(provider({"relative_path": "usgs-streamflow/2026/x.geojson"}), "usgs-streamflow")


class FeedShapeTests(Store):
    def test_each_feed_shape_is_read_hinted_and_held_only_by_its_expected_gate(self):
        identities = [self.put(f"sql-feeds/{feed}/{name}", body) for feed, name, body, _ in SHAPES]
        intake.analyze(self.root)
        packets = Packets(self.root)
        for identity, (feed, name, _, expected) in zip(identities, SHAPES):
            with self.subTest(feed=feed, name=name):
                item = self.item(identity)
                packet = packets(self.root, item)
                context = json.loads(next(f["text"] for f in packet["facts"] if f["id"] == "provider_context"))
                self.assertEqual((context["provider_hint"], context["collection_hint"]), (feed, PROVIDERS[feed][1]))
                self.assertLessEqual(len(manage.canonical(packet)), 65536)
                review, _ = self.client.review(packet)
                review = ai.validate_output(review, packet)
                self.assertEqual(ai.gates(item, review, packet), expected)
                read = any(f["id"].startswith(("gzip_text_", "zip_text_")) and f["text"].strip() for f in packet["facts"])
                self.assertEqual(read, "ARCHIVE_CONTENT_NOT_INSPECTED" not in expected and "FORMAT_UNRECOGNIZED" not in expected)
                if read:
                    self.assertEqual(packet["description_policy"], grounded_review.VERSION)
                    self.assertIn("Capture collection: " + PROVIDERS[feed][1], grounded_review.choices(packet)[0].values())

    def test_scheduled_review_accepts_the_readable_shapes_and_holds_the_rest(self):
        identities = [self.put(f"sql-feeds/{feed}/{name}", body) for feed, name, body, _ in SHAPES]
        intake.analyze(self.root)
        held = sum(bool(expected) for *_, expected in SHAPES)
        self.assertEqual(self.run_job()["counts"], {"accepted": len(SHAPES) - held, "held": held})
        for identity, (feed, name, _, expected) in zip(identities, SHAPES):
            with self.subTest(feed=feed, name=name):
                item = self.item(identity)
                self.assertEqual(item["status"], "review" if expected else "reviewed")
                self.assertEqual(item["ai_review"]["holds"], expected)
                self.assertEqual(item["ai_review"]["authority"], {"source_admission": False, "release": False, "publication": False})


class ZipReviewTests(Store):
    def review(self, relative, body):
        identity = self.put(relative, body)
        intake.analyze(self.root)
        job = self.run_job()
        return job, self.item(identity)

    def test_single_table_zip_is_quoted_with_measured_member_scope(self):
        job, item = self.review("sql-feeds/kgs-oil-gas/ks_tops/ks_tops-20261009-0123456789ab.zip", zipped({"ks_tops.txt": kgs("TOPS")}))
        self.assertEqual(job["counts"], {"accepted": 1})
        result = item["ai_review"]
        extraction = result["attribution"]["text_extraction"]
        self.assertEqual((extraction["format"], extraction["member_name"], extraction["member_count"]), ("zip-text-member", "ks_tops.txt", 1))
        self.assertTrue(extraction["crc_validated"])
        self.assertEqual(extraction["name_review_flags"], [])
        self.assertIn("one plain-text zip member", result["attribution"]["coverage"])
        self.assertIn("the only file in the zip", result["description"])
        self.assertIn("That member's CRC was validated.", result["description"])
        self.assertIn('"KID"', result["description"])
        self.assertEqual(result["attribution"]["description_rendering"]["version"], grounded_review.VERSION)

    def test_zip_with_other_members_is_described_but_stays_held(self):
        job, item = self.review("bundle.zip", zipped({"a.csv": CSV, "b.csv": b"hidden,second\n1,2\n"}))
        self.assertEqual(job["counts"], {"held": 1})
        self.assertEqual(item["ai_review"]["holds"], ["ZIP_EXTRACTION_REQUIRES_ADMIN"])
        self.assertIn("one of 2 files in the zip; the others were not read", item["ai_review"]["description"])
        self.assertEqual(item["review_history"], [])

    def test_zipped_table_with_person_columns_is_held_like_the_same_plain_csv(self):
        table = b"well_id,owner,first_name\n1,Synthetic,QA\n"
        plain = self.put("wells.csv", table)
        packed = self.put("wells-export.zip", zipped({"table.csv": table}))
        intake.analyze(self.root)
        self.assertEqual(self.run_job()["counts"], {"held": 2})
        self.assertIn("possible_living_persons", self.item(plain)["decision"]["review_flags"])
        for identity in (plain, packed):
            self.assertIn("SENSITIVITY_REVIEW_REQUIRED", self.item(identity)["ai_review"]["holds"])
        flags = self.item(packed)["ai_review"]["attribution"]["text_extraction"]["name_review_flags"]
        self.assertEqual(flags, ["possible_living_persons"])

    def test_zip_whose_local_header_names_another_file_is_held_and_never_quoted(self):
        # The directory says notes.txt; the local header says owner.txt. The standard reader refuses it.
        valid = zipped({"notes.txt": b"owner,address\nSynthetic,QA only\n"})
        job, item = self.review("renamed.zip", valid[:30] + b"owner.txt" + valid[39:])
        self.assertEqual(job["counts"], {"held": 1})
        self.assertIn("ZIP_EXTRACTION_REQUIRES_ADMIN", item["ai_review"]["holds"])
        self.assertNotIn("Synthetic,QA only", item["ai_review"]["description"])
        self.assertEqual(item["review_history"], [])

    def test_corrupt_member_stays_held_even_if_some_text_was_extracted(self):
        valid = zipped({"notes.txt": "Synthetic Kansas water notes, QA only. " * 40})
        start = 30 + len("notes.txt")
        job, item = self.review("notes.zip", valid[:start + 5] + bytes([valid[start + 5] ^ 255]) + valid[start + 6:])
        self.assertEqual(job["counts"], {"held": 1})
        self.assertIn("ZIP_EXTRACTION_REQUIRES_ADMIN", item["ai_review"]["holds"])

    def test_zipped_shapefile_keeps_its_own_vector_profile(self):
        identity = self.put("parcels.zip", zipped({"parcels.shp": b"\0" * 100, "parcels.csv": CSV}))
        intake.analyze(self.root)
        item = self.item(identity)
        self.assertEqual(item["profile"]["format"]["kind"], "zipped-shapefile")
        self.assertFalse(any(f["id"].startswith("zip_") for f in ai.packet_for(self.root, item)["facts"]))


class SampledKindTests(Store):
    def test_point_csv_and_kml_supply_a_bounded_sample(self):
        points = self.put("stations.csv", b"station,latitude,longitude,value\nQA-1,39.05,-95.68,2.4\nQA-2,38.90,-97.10,1.1\n")
        kml = self.put("reach.kml", b'<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Placemark><name>Synthetic reach</name>'
                                    b"<Point><coordinates>-95.68,39.05</coordinates></Point></Placemark></kml>")
        intake.analyze(self.root)
        for identity, kind, text in ((points, "csv-points", "QA-1,39.05"), (kml, "kml", "Synthetic reach")):
            with self.subTest(kind=kind):
                item = self.item(identity)
                self.assertEqual(item["profile"]["format"]["kind"], kind)
                packet = ai.packet_for(self.root, item)
                self.assertIn(text, next(f["text"] for f in packet["facts"] if f["id"] == "sample"))
                self.assertEqual(packet["coverage"], "metadata plus the first bounded text bytes; not every record")
                self.assertNotIn("description_policy", packet)


if __name__ == "__main__":
    unittest.main()
