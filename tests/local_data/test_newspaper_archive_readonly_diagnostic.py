"""Synthetic-only acceptance of the bounded read-only archive diagnostic."""
import hashlib
import importlib.util
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

SPEC = importlib.util.spec_from_file_location("diagnose_archive", Path(__file__).resolve().parents[2] / "tools" / "local_data" / "diagnose_newspaper_archive.py")
DIAG = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(DIAG)

SCHEMA = """
CREATE TABLE kfm_sql_sources (
 file_id INTEGER PRIMARY KEY, source_id TEXT NOT NULL, source_path TEXT NOT NULL,
 sha256 TEXT NOT NULL UNIQUE, source_bytes INTEGER NOT NULL, source_url TEXT NOT NULL,
 receipt_json TEXT NOT NULL, imported_rows INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL);
CREATE TABLE kfm_newspaper_pages (
 file_id INTEGER NOT NULL, row_number INTEGER NOT NULL, page_rowid INTEGER PRIMARY KEY,
 lccn TEXT NOT NULL, issue_date TEXT NOT NULL, edition INTEGER NOT NULL, sequence INTEGER NOT NULL,
 page_url TEXT NOT NULL, ocr_text TEXT NOT NULL, char_count INTEGER NOT NULL);
CREATE INDEX kfm_newspaper_pages_lccn_issue ON kfm_newspaper_pages(lccn,issue_date,edition,sequence);
CREATE TABLE kfm_newspaper_titles (file_id INTEGER NOT NULL,row_number INTEGER NOT NULL,lccn TEXT NOT NULL);
"""


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def seed(connection):
    receipt = {"format": "kfm-sql-feed-receipt-v1", "feed": "newspaper-text", "path": "/PRIVATE_PATH_NEVER_PRINT/raw",
        "sha256": "a" * 64, "bytes": 80, "rights": "Fixture only", "terms": "https://example.invalid/terms",
        "citation": "Synthetic diagnostic fixture", "source_url": "https://secret:password@example.invalid/private?token=NEVER_PRINT_TOKEN",
        "retrieved_at": "2026-12-02T00:00:00Z"}
    connection.execute("INSERT INTO kfm_sql_sources VALUES (1,?,?,?,?,?,?,?,?)",
        ("chronam-ocr-pages", "/PRIVATE_PATH_NEVER_PRINT/raw", "a" * 64, 80, receipt["source_url"], json.dumps(receipt), 4, "complete"))
    connection.execute("INSERT INTO kfm_newspaper_titles VALUES (1,1,'sn84029386')")
    connection.executemany("INSERT INTO kfm_newspaper_pages VALUES (?,?,?,?,?,?,?,?,?,?)", [
        (1,1,1,"sn84029386","1890-01-02",1,1,"https://example.invalid/page/1","NEVER_PRINT_OCR",15),
        (1,2,2,"sn84029386","1890-01-02",1,3,"https://example.invalid/page/3","NEVER_PRINT_OCR",15),
        (1,3,3,"sn84029386","1890-01-02",1,3,"https://example.invalid/page/3","NEVER_PRINT_OCR DIFFERENT",25),
        (1,4,4,"sn84029386","1900-01-04",1,1,"https://example.invalid/page/4","",0),
    ])
    connection.commit()


class ArchiveDiagnosticTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.database = self.root / "archive ? fixture.sqlite"

    def tearDown(self):
        self.temporary.cleanup()

    def fixture(self):
        connection = sqlite3.connect(self.database)
        connection.executescript(SCHEMA)
        seed(connection)
        connection.close()

    def test_source_hash_and_rows_unchanged_with_real_schema_metadata(self):
        self.fixture()
        before = digest(self.database)
        names = {p.name for p in self.root.iterdir()}
        report = DIAG.diagnose(self.database, scan_pages=True)
        self.assertEqual(report["status"], "COMPLETE_WITHIN_DECLARED_SCOPE")
        self.assertEqual(report["tables"]["kfm_newspaper_pages"]["row_count"], 4)
        self.assertEqual(report["page_scan"]["canonical_page_count"], 3)
        self.assertEqual(report["page_scan"]["issue_count"], 2)
        self.assertEqual(report["page_scan"]["duplicate_canonical_groups"], 1)
        self.assertEqual(report["page_scan"]["issues_with_observed_sequence_gaps"], 1)
        self.assertEqual(report["page_scan"]["nonpositive_recorded_char_count_rows"], 1)
        self.assertEqual(digest(self.database), before)
        self.assertEqual({p.name for p in self.root.iterdir()}, names)
        with sqlite3.connect(self.database.as_uri()+"?mode=ro", uri=True) as connection:
            self.assertEqual(connection.execute("SELECT COUNT(*) FROM kfm_newspaper_pages").fetchone()[0], 4)

    def test_default_metadata_report_omits_content_and_referenced_paths(self):
        self.fixture()
        report = DIAG.diagnose(self.database)
        self.assertEqual(report["page_scan"]["state"], "not_requested")
        receipt = report["source_versions"]["active_receipts"][0]
        self.assertEqual(receipt["database_receipt_check"], "RECORDED_IDENTITY_FIELDS_CONSISTENT")
        self.assertEqual(receipt["retained_source_verification"], "NOT_RUN_NO_TRUSTED_FILE_REFERENCES")
        self.assertEqual(receipt["rights_decision"], "UNKNOWN_NOT_ASSESSED")
        output = json.dumps(report)
        for private in ("NEVER_PRINT_OCR", "PRIVATE_PATH_NEVER_PRINT", "NEVER_PRINT_TOKEN", "password", "example.invalid/page"):
            self.assertNotIn(private, output)

    def test_wal_rows_visible_without_source_or_wal_byte_changes(self):
        writer = sqlite3.connect(self.database)
        try:
            self.assertEqual(writer.execute("PRAGMA journal_mode=WAL").fetchone()[0], "wal")
            writer.execute("PRAGMA wal_autocheckpoint=0")
            writer.executescript(SCHEMA)
            writer.execute("PRAGMA wal_checkpoint(TRUNCATE)")
            seed(writer)
            wal = Path(str(self.database)+"-wal")
            shm = Path(str(self.database)+"-shm")
            self.assertTrue(wal.is_file() and shm.is_file())
            self.assertGreater(wal.stat().st_size, 0)
            names = {p.name for p in self.root.iterdir()}
            before = {"database": digest(self.database), "wal": digest(wal)}
            report = DIAG.diagnose(self.database, scan_pages=True)
            self.assertEqual(report["status"], "COMPLETE_WITHIN_DECLARED_SCOPE")
            self.assertTrue(report["access"]["wal_header"])
            self.assertFalse(report["access"]["immutable"])
            self.assertEqual(report["tables"]["kfm_newspaper_pages"]["row_count"], 4)
            self.assertEqual(report["page_scan"]["rows_examined"], 4)
            self.assertEqual(digest(self.database), before["database"])
            self.assertEqual(digest(wal), before["wal"])
            self.assertEqual({p.name for p in self.root.iterdir()}, names)
            self.assertEqual(writer.execute("SELECT COUNT(*) FROM kfm_newspaper_pages").fetchone()[0], 4)
        finally:
            writer.close()

    def test_wal_without_existing_sidecars_holds_without_creating_files(self):
        writer = sqlite3.connect(self.database)
        writer.execute("PRAGMA journal_mode=WAL")
        writer.executescript(SCHEMA)
        seed(writer)
        writer.close()  # SQLite checkpoints and removes sidecars; WAL header persists.
        names = {p.name for p in self.root.iterdir()}
        before = digest(self.database)
        report = DIAG.diagnose(self.database)
        self.assertEqual(report["status"], "HOLD")
        self.assertEqual(report["reason"], "WAL_SIDECARS_REQUIRED_NO_FILES_CREATED")
        self.assertEqual({p.name for p in self.root.iterdir()}, names)
        self.assertEqual(digest(self.database), before)

    def test_missing_file_is_not_created_and_missing_schema_is_explicit(self):
        absent = DIAG.diagnose(self.database)
        self.assertEqual(absent["reason"], "DATABASE_NOT_FOUND")
        self.assertFalse(self.database.exists())
        connection = sqlite3.connect(self.database)
        connection.execute("CREATE TABLE unrelated (id INTEGER)")
        connection.close()
        before = digest(self.database)
        report = DIAG.diagnose(self.database, scan_pages=True)
        self.assertEqual(report["status"], "NO_ARCHIVE_TABLES")
        self.assertEqual(report["tables"]["kfm_sql_sources"]["state"], "missing")
        self.assertEqual(report["page_scan"]["reason"], "PAGE_TABLE_NOT_READY")
        self.assertEqual(digest(self.database), before)

    def test_row_limit_never_implies_complete_coverage(self):
        self.fixture()
        report = DIAG.diagnose(self.database, scan_pages=True, row_limit=2)
        pages = report["page_scan"]
        self.assertEqual(report["tables"]["kfm_newspaper_pages"]["row_count"], 4)
        self.assertEqual(pages["rows_examined"], 2)
        self.assertTrue(pages["truncated"])
        self.assertFalse(pages["entire_page_table_examined"])
        self.assertEqual(pages["missing_issues"], "UNKNOWN_WITHOUT_COMPLETE_ISSUE_INVENTORIES_AND_PUBLICATION_SCHEDULES")

    def test_requested_page_scan_with_unavailable_schema_is_partial(self):
        self.fixture()
        with sqlite3.connect(self.database) as connection:
            connection.execute("ALTER TABLE kfm_newspaper_pages RENAME COLUMN char_count TO old_char_count")
        before = digest(self.database)
        report = DIAG.diagnose(self.database, scan_pages=True)
        self.assertEqual(report["status"], "PARTIAL")
        self.assertEqual(report["tables"]["kfm_newspaper_pages"]["state"], "columns_missing")
        self.assertEqual(report["page_scan"]["reason"], "PAGE_TABLE_NOT_READY")
        self.assertEqual(digest(self.database), before)

    def test_missing_source_schema_cannot_report_complete_metadata(self):
        self.fixture()
        with sqlite3.connect(self.database) as connection:
            connection.execute("DROP TABLE kfm_sql_sources")
        report = DIAG.diagnose(self.database)
        self.assertEqual(report["status"], "PARTIAL")
        self.assertEqual(report["source_versions"]["reason"], "SOURCE_TABLE_NOT_READY")

    def test_noncanonical_and_invalid_issue_dates_are_not_normalized(self):
        self.fixture()
        dates = ("18900102", "1890-W01-4", "1890-02-30", "1890-01-02suffix")
        with sqlite3.connect(self.database) as connection:
            connection.executemany("INSERT INTO kfm_newspaper_pages VALUES (?,?,?,?,?,?,?,?,?,?)", [
                (1, index, index, "sn84029386", day, 1, index, "https://example.invalid/page", "NEVER_PRINT_OCR", 15)
                for index, day in enumerate(dates, start=5)
            ])
        report = DIAG.diagnose(self.database, scan_pages=True)
        self.assertEqual(report["status"], "COMPLETE_WITHIN_DECLARED_SCOPE")
        self.assertEqual(report["page_scan"]["rows_examined"], 8)
        self.assertEqual(report["page_scan"]["canonical_page_count"], 3)
        self.assertEqual(report["page_scan"]["invalid_page_metadata_rows"], 4)

    def test_unexpected_text_identifier_does_not_leak_database_content(self):
        self.fixture()
        with sqlite3.connect(self.database) as connection:
            connection.execute("DROP TABLE kfm_sql_sources")
            connection.execute("CREATE TABLE kfm_sql_sources (file_id TEXT, source_id TEXT, sha256 TEXT, source_bytes INTEGER, receipt_json TEXT, imported_rows INTEGER, state TEXT)")
            connection.execute("INSERT INTO kfm_sql_sources VALUES (?,?,?,?,?,?,?)",
                ("PRIVATE_IDENTIFIER_NEVER_PRINT", "chronam-ocr-pages", "a" * 64, 80, "{}", 4, "complete"))
        report = DIAG.diagnose(self.database)
        self.assertIsNone(report["source_versions"]["active_receipts"][0]["file_id"])
        self.assertNotIn("PRIVATE_IDENTIFIER_NEVER_PRINT", json.dumps(report))

    def test_readonly_connection_denies_mutations_and_query_only_changes(self):
        self.fixture()
        before = digest(self.database)
        connection = DIAG._open_readonly(self.database)
        try:
            with self.assertRaises(sqlite3.DatabaseError):
                connection.execute("DELETE FROM kfm_newspaper_pages")
            with self.assertRaises(sqlite3.DatabaseError):
                connection.execute("PRAGMA query_only=OFF")
            with self.assertRaises(sqlite3.DatabaseError):
                connection.execute("ATTACH DATABASE ':memory:' AS other")
        finally:
            connection.rollback()
            connection.close()
        self.assertEqual(digest(self.database), before)

    def test_progress_budget_interrupts_expensive_query(self):
        self.fixture()
        connection = DIAG._open_readonly(self.database)
        try:
            budget = DIAG.Budget(connection, 0.1, 0.01)
            rows = budget.query("synthetic-expensive-read", "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<100000000) SELECT SUM(x) FROM n")
            self.assertIsNone(rows)
            self.assertTrue(budget.exhausted)
            self.assertIn(budget.failures[0]["code"], ("QUERY_BUDGET_EXHAUSTED", "BUDGET_EXHAUSTED"))
        finally:
            connection.rollback()
            connection.close()


if __name__ == "__main__":
    unittest.main()
