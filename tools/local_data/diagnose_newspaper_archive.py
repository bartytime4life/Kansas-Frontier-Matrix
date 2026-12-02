#!/usr/bin/env python3
"""Bounded read-only metadata diagnostic for an explicitly selected KFM SQLite archive.

No downloads, admission, rebuilds, migrations, OCR output, or referenced-file reads.
The owner database is never opened with immutable=1: live WAL remains visible.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import date, datetime, timezone
import json
import os
from pathlib import Path
import re
import sqlite3
import stat
import time


FORMAT = "kfm-newspaper-archive-diagnostic-v1"
SOURCE_IDS = (
    "chronam-kansas-titles", "chronam-ocr-batches", "chronam-ocr-pages",
    "loc-gov-kansas-items", "loc-gov-chronam-kansas-titles",
    "loc-newspaper-directory", "ia-kansas-items", "ia-kansas-texts",
)
TABLES = {
    "kfm_sql_sources": {"file_id", "source_id", "sha256", "source_bytes", "receipt_json", "imported_rows", "state"},
    "kfm_sql_build": {"name", "value"},
    "kfm_feed_state": {"feed", "state_json", "updated_at"},
    "kfm_sql_source_metadata": {"file_id", "source_sha256", "state"},
    "kfm_newspaper_titles": {"file_id", "row_number", "lccn"},
    "kfm_newspaper_batches": {"file_id", "row_number", "batch", "sha256"},
    "kfm_newspaper_pages": {"file_id", "row_number", "page_rowid", "lccn", "issue_date", "edition", "sequence", "char_count"},
    "kfm_loc_newspaper_titles": {"file_id", "row_number", "lccn"},
    "kfm_loc_items": {"file_id", "row_number", "bucket"},
    "kfm_loc_newspaper_directory": {"file_id", "row_number", "lccn"},
    "kfm_ia_items": {"file_id", "row_number", "identifier"},
    "kfm_ia_texts": {"file_id", "row_number", "text_rowid", "identifier"},
}
MAX_RECEIPT_CHARS = 8192
MAX_SOURCE_ROWS = 100
DIGEST = re.compile(r"[a-f0-9]{64}\Z")
LCCN = re.compile(r"[a-z0-9]{1,40}\Z")
ISSUE_DATE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}\Z")


class Hold(Exception):
    """A stable error code; never includes database text or private file paths."""


def _positive_int(value, default=None):
    return value if type(value) is int and value >= 0 else default


def _unique_json(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON field")
        result[key] = value
    return result


def _ordinary_file(path: Path) -> bool:
    try:
        return stat.S_ISREG(path.lstat().st_mode)
    except OSError:
        return False


def _preflight(database: str | Path) -> tuple[Path, bool]:
    # The caller must name one database. No globs, directory walk or URI is accepted.
    supplied = os.fspath(database)
    if not supplied or supplied.startswith("file:"):
        raise Hold("EXPLICIT_FILESYSTEM_PATH_REQUIRED")
    path = Path(supplied).expanduser().absolute()
    if not path.exists():
        raise Hold("DATABASE_NOT_FOUND")
    if not _ordinary_file(path):
        raise Hold("DATABASE_MUST_BE_REGULAR_NON_SYMLINK_FILE")
    try:
        with path.open("rb") as handle:
            header = handle.read(100)
    except OSError as exc:
        raise Hold("DATABASE_UNREADABLE") from exc
    if len(header) < 100 or header[:16] != b"SQLite format 3\x00":
        raise Hold("NOT_A_SQLITE_DATABASE")
    wal = header[18] == 2 or header[19] == 2
    if Path(str(path) + "-journal").exists():
        raise Hold("ROLLBACK_JOURNAL_PRESENT_NO_RECOVERY_ATTEMPTED")
    if wal:
        # mode=ro can otherwise create a missing shared-memory sidecar. Require both
        # pre-existing sidecars; leave checkpoint/recovery/permission work to the owner.
        for suffix in ("-wal", "-shm"):
            if not _ordinary_file(Path(str(path) + suffix)):
                raise Hold("WAL_SIDECARS_REQUIRED_NO_FILES_CREATED")
    return path, wal


def _deny_mutations(action, first, second, database, trigger):
    del database, trigger
    writes = {
        sqlite3.SQLITE_INSERT, sqlite3.SQLITE_UPDATE, sqlite3.SQLITE_DELETE,
        sqlite3.SQLITE_CREATE_INDEX, sqlite3.SQLITE_CREATE_TABLE,
        sqlite3.SQLITE_CREATE_TEMP_INDEX, sqlite3.SQLITE_CREATE_TEMP_TABLE,
        sqlite3.SQLITE_CREATE_TEMP_TRIGGER, sqlite3.SQLITE_CREATE_TEMP_VIEW,
        sqlite3.SQLITE_CREATE_TRIGGER, sqlite3.SQLITE_CREATE_VIEW,
        sqlite3.SQLITE_DROP_INDEX, sqlite3.SQLITE_DROP_TABLE,
        sqlite3.SQLITE_DROP_TEMP_INDEX, sqlite3.SQLITE_DROP_TEMP_TABLE,
        sqlite3.SQLITE_DROP_TEMP_TRIGGER, sqlite3.SQLITE_DROP_TEMP_VIEW,
        sqlite3.SQLITE_DROP_TRIGGER, sqlite3.SQLITE_DROP_VIEW,
        sqlite3.SQLITE_ALTER_TABLE, sqlite3.SQLITE_REINDEX, sqlite3.SQLITE_ANALYZE,
        sqlite3.SQLITE_ATTACH, sqlite3.SQLITE_DETACH,
        sqlite3.SQLITE_CREATE_VTABLE, sqlite3.SQLITE_DROP_VTABLE,
    }
    if action in writes:
        return sqlite3.SQLITE_DENY
    if action == sqlite3.SQLITE_PRAGMA:
        # PRAGMA table_info(table) has an argument but is a read.
        return sqlite3.SQLITE_OK if first in {"table_info", "user_version", "application_id", "query_only"} and (second is None or first == "table_info") else sqlite3.SQLITE_DENY
    if action == sqlite3.SQLITE_FUNCTION and (second or first or "").lower() == "load_extension":
        return sqlite3.SQLITE_DENY
    return sqlite3.SQLITE_OK


def _open_readonly(path: Path) -> sqlite3.Connection:
    # Path.as_uri percent-encodes '?' and '#' in real filenames before adding mode.
    connection = sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=0.25)
    try:
        connection.execute("PRAGMA query_only=ON")
        connection.execute("PRAGMA trusted_schema=OFF")
        connection.execute("PRAGMA temp_store=MEMORY")
        connection.execute("PRAGMA busy_timeout=250")
        connection.set_authorizer(_deny_mutations)
        connection.row_factory = sqlite3.Row
        connection.execute("BEGIN")
        return connection
    except BaseException:
        connection.close()
        raise


class Budget:
    def __init__(self, connection, seconds, query_seconds):
        self.connection = connection
        self.deadline = time.monotonic() + seconds
        self.query_seconds = query_seconds
        self.exhausted = False
        self.failures = []

    def query(self, label, sql, parameters=()):
        if self.exhausted or time.monotonic() >= self.deadline:
            self.exhausted = True
            self.failures.append({"check": label, "code": "BUDGET_EXHAUSTED"})
            return None
        deadline = min(self.deadline, time.monotonic() + self.query_seconds)
        self.connection.set_progress_handler(lambda: int(time.monotonic() >= deadline), 1000)
        try:
            # Every result query below has a SQL bound or returns fixed aggregate rows.
            return [dict(row) for row in self.connection.execute(sql, parameters).fetchall()]
        except sqlite3.DatabaseError as exc:
            interrupted = "interrupt" in str(exc).lower()
            self.failures.append({"check": label, "code": "QUERY_BUDGET_EXHAUSTED" if interrupted else "READ_QUERY_UNAVAILABLE"})
            # An interruption must not silently restart a different read snapshot.
            self.exhausted = True
            return None
        finally:
            self.connection.set_progress_handler(None, 0)


def _schema(budget):
    result = {}
    for table, required in TABLES.items():
        entries = budget.query("schema:" + table,
            "SELECT type, upper(substr(sql,1,40)) AS prefix FROM sqlite_schema WHERE name=? LIMIT 1", (table,))
        if entries is None:
            result[table] = {"state": "unavailable"}
            continue
        if not entries:
            result[table] = {"state": "missing"}
            continue
        if entries[0]["type"] != "table" or (entries[0]["prefix"] or "").startswith("CREATE VIRTUAL"):
            result[table] = {"state": "unsupported_object_type"}
            continue
        columns = budget.query("columns:" + table, f'PRAGMA table_info("{table}")')
        if columns is None:
            result[table] = {"state": "unavailable"}
            continue
        names = {row["name"] for row in columns}
        missing = sorted(required - names)
        result[table] = {"state": "ready" if not missing else "columns_missing", "required_columns_present": sorted(required & names), "missing_required_columns": missing}
        if not missing:
            count = budget.query("count:" + table, f'SELECT COUNT(*) AS rows FROM "{table}"')
            result[table]["row_count"] = count[0]["rows"] if count else None
            result[table]["count_status"] = "exact_in_read_snapshot" if count else "unavailable"
    return result


def _receipt_facts(row):
    digest = row["sha256"]
    facts = {
        "file_id": _positive_int(row["file_id"]), "source_id": row["source_id"],
        "source_sha256": digest if isinstance(digest, str) and DIGEST.fullmatch(digest) else None,
        "source_bytes": _positive_int(row["source_bytes"]),
        "imported_rows": _positive_int(row["imported_rows"]),
        "retained_receipt_verification": "NOT_RUN_NO_TRUSTED_FILE_REFERENCES",
        "retained_source_verification": "NOT_RUN_NO_TRUSTED_FILE_REFERENCES",
        "rights_decision": "UNKNOWN_NOT_ASSESSED", "admission_decision": "UNKNOWN_NOT_ASSESSED",
    }
    raw = row["receipt_preview"]
    if row["receipt_chars"] is None or row["receipt_chars"] > MAX_RECEIPT_CHARS:
        facts["database_receipt_check"] = "UNAVAILABLE_SIZE_BOUND"
        return facts
    try:
        receipt = json.loads(raw, object_pairs_hook=_unique_json)
        if not isinstance(receipt, dict):
            raise ValueError
    except (ValueError, TypeError, RecursionError):
        facts["database_receipt_check"] = "INVALID_JSON"
        return facts
    consistent = (receipt.get("format") == "kfm-sql-feed-receipt-v1"
        and facts["source_sha256"] is not None and receipt.get("sha256") == digest
        and type(receipt.get("bytes")) is int and receipt["bytes"] == facts["source_bytes"])
    facts["database_receipt_check"] = "RECORDED_IDENTITY_FIELDS_CONSISTENT" if consistent else "RECORDED_IDENTITY_FIELDS_MISMATCH"
    facts["rights_fields_recorded"] = {key: isinstance(receipt.get(key), str) and bool(receipt[key].strip()) for key in ("license", "rights", "terms", "citation")}
    stamp = receipt.get("retrieved_at")
    try:
        parsed = datetime.fromisoformat(stamp.replace("Z", "+00:00")) if isinstance(stamp, str) and len(stamp) <= 40 else None
        facts["retrieved_at"] = parsed.isoformat() if parsed and parsed.tzinfo else None
    except ValueError:
        facts["retrieved_at"] = None
    # Deliberately discard source_path, receipt.path, source_url, keys and raw JSON.
    return facts


def _sources(budget, schema, limit):
    if schema["kfm_sql_sources"]["state"] != "ready":
        return {"state": "unavailable", "reason": "SOURCE_TABLE_NOT_READY"}
    placeholders = ",".join("?" for _ in SOURCE_IDS)
    groups = budget.query("source-version-counts",
        f"SELECT source_id, CASE WHEN state IN ('complete','superseded','loading','imported') THEN state ELSE 'other' END AS state, COUNT(*) AS versions, SUM(imported_rows) AS recorded_imported_rows FROM kfm_sql_sources WHERE source_id IN ({placeholders}) GROUP BY 1, 2 LIMIT 64", SOURCE_IDS)
    rows = budget.query("active-source-receipt-sample",
        f"SELECT file_id, source_id, substr(sha256,1,65) AS sha256, source_bytes, imported_rows, length(receipt_json) AS receipt_chars, substr(receipt_json,1,?) AS receipt_preview FROM kfm_sql_sources WHERE source_id IN ({placeholders}) AND state='complete' ORDER BY file_id LIMIT ?", (MAX_RECEIPT_CHARS, *SOURCE_IDS, limit + 1))
    return {
        "state": "available" if groups is not None and rows is not None else "partial",
        "scope": "known newspaper, LOC directory and IA source IDs only",
        "version_counts": groups,
        "active_receipts": [_receipt_facts(row) for row in (rows or [])[:limit]],
        "active_receipt_limit": limit,
        "active_receipts_truncated": len(rows) > limit if rows is not None else None,
        "limitation": "Complete means a recorded SQL load. Receipt files, raw files, rights, admission, publication and present availability were not verified.",
    }


def _page_scan(budget, schema, limit):
    if schema["kfm_newspaper_pages"]["state"] != "ready":
        return {"state": "unavailable", "reason": "PAGE_TABLE_NOT_READY"}
    rows = budget.query("page-metadata-sample", "SELECT file_id, page_rowid, substr(lccn,1,41) AS lccn, substr(issue_date,1,16) AS issue_date, edition, sequence, char_count FROM kfm_newspaper_pages ORDER BY page_rowid LIMIT ?", (limit + 1,))
    if rows is None:
        return {"state": "unavailable", "reason": "PAGE_SCAN_BUDGET_OR_READ_FAILURE"}
    truncated = len(rows) > limit
    rows = rows[:limit]
    canonical = defaultdict(list)
    issue_sequences = defaultdict(set)
    title_dates = defaultdict(set)
    years = Counter()
    invalid = 0
    nonpositive_chars = 0
    unknown_chars = 0
    valid_dates = []
    for row in rows:
        chars = row["char_count"]
        if type(chars) is not int:
            unknown_chars += 1
        elif chars <= 0:
            nonpositive_chars += 1
        try:
            # fromisoformat also accepts compact and ISO week dates on Python 3.11.
            # Do not silently convert those into the archive's canonical date shape.
            if not isinstance(row["issue_date"], str) or not ISSUE_DATE.fullmatch(row["issue_date"]):
                raise ValueError
            day = date.fromisoformat(row["issue_date"])
            if not isinstance(row["lccn"], str) or not LCCN.fullmatch(row["lccn"]):
                raise ValueError
            if type(row["edition"]) is not int or row["edition"] < 1 or type(row["sequence"]) is not int or row["sequence"] < 1:
                raise ValueError
        except (ValueError, TypeError):
            invalid += 1
            continue
        key = (row["lccn"], day.isoformat(), row["edition"], row["sequence"])
        canonical[key].append(row)
        issue_sequences[key[:3]].add(row["sequence"])
        title_dates[row["lccn"]].add(day)
        years[str(day.year)] += 1
        valid_dates.append(day)
    duplicates = []
    duplicate_groups = 0
    duplicate_rows = 0
    for key, matches in sorted(canonical.items()):
        if len(matches) <= 1:
            continue
        duplicate_groups += 1
        duplicate_rows += len(matches) - 1
        if len(duplicates) < 30:
            duplicates.append({"lccn": key[0], "issue_date": key[1], "edition": key[2], "sequence": key[3], "rows": len(matches), "source_file_count": len({r["file_id"] for r in matches}), "distinct_recorded_character_counts": len({r["char_count"] for r in matches}), "ocr_identity_conflict": "UNKNOWN_TEXT_NOT_READ"})
    gaps = []
    gap_issue_count = 0
    for (lccn, day, edition), values in sorted(issue_sequences.items()):
        ordered = sorted(values)
        missing = sum(max(0, after - before - 1) for before, after in zip(ordered, ordered[1:]))
        if missing:
            gap_issue_count += 1
            if len(gaps) < 30:
                gaps.append({"lccn": lccn, "issue_date": day, "edition": edition, "observed_min_sequence": ordered[0], "observed_max_sequence": ordered[-1], "unobserved_sequence_values_between_observed_pages": missing})
    spans = []
    for lccn, days in sorted(title_dates.items())[:50]:
        ordered = sorted(days)
        spans.append({"lccn": lccn, "observed_issue_dates": len(days), "first_observed_date": ordered[0].isoformat(), "last_observed_date": ordered[-1].isoformat(), "largest_interval_days_between_observed_dates": max(((b-a).days for a,b in zip(ordered,ordered[1:])),default=None)})
    return {
        "state": "available", "rows_examined": len(rows), "row_limit": limit,
        "truncated": truncated, "entire_page_table_examined": not truncated,
        "selection": "first page_rowid values; operational sample, not a representative historical sample",
        "scope": "all following counts describe only examined rows in one read snapshot",
        "canonical_page_count": len(canonical), "title_count": len(title_dates), "issue_count": len(issue_sequences),
        "first_observed_date": min(valid_dates).isoformat() if valid_dates else None,
        "last_observed_date": max(valid_dates).isoformat() if valid_dates else None,
        "rows_by_year": dict(sorted(years.items())), "invalid_page_metadata_rows": invalid,
        "nonpositive_recorded_char_count_rows": nonpositive_chars,
        "unknown_recorded_char_count_rows": unknown_chars,
        "whitespace_only_or_inaccurate_ocr": "UNKNOWN_TEXT_NOT_READ",
        "duplicate_canonical_groups": duplicate_groups, "extra_rows_with_duplicate_identity": duplicate_rows,
        "duplicate_examples": duplicates, "duplicate_examples_truncated": duplicate_groups > len(duplicates),
        "issues_with_observed_sequence_gaps": gap_issue_count, "sequence_gap_examples": gaps,
        "sequence_gap_examples_truncated": gap_issue_count > len(gaps),
        "title_date_spans": spans, "title_date_spans_truncated": len(title_dates) > len(spans),
        "missing_issues": "UNKNOWN_WITHOUT_COMPLETE_ISSUE_INVENTORIES_AND_PUBLICATION_SCHEDULES",
        "gap_caveat": "Unobserved sequences or date intervals may reflect the bounded sample, supplements, missing digitization, missing OCR or source inventory errors; they do not establish missing printed pages or nonpublication.",
        "rights_and_admission": "UNKNOWN_NOT_ASSESSED",
    }


def diagnose(database, *, seconds=10.0, query_seconds=2.0, row_limit=5000, scan_pages=False):
    if not (0.01 <= seconds <= 60 and 0.01 <= query_seconds <= 10 and type(row_limit) is int and 1 <= row_limit <= 50000):
        raise ValueError("Bounds: seconds 0.01..60, query_seconds 0.01..10, row_limit 1..50000")
    report = {
        "format": FORMAT, "generated_at": datetime.now(timezone.utc).isoformat(),
        "status": "HOLD", "authority": "diagnostic only; no source admission or publication decision",
        "budgets": {"total_seconds": seconds, "query_seconds": query_seconds, "page_rows": row_limit, "source_receipt_rows": min(row_limit, MAX_SOURCE_ROWS), "receipt_characters_per_row": MAX_RECEIPT_CHARS},
        "privacy": "No OCR, receipt body, private path, source URL or arbitrary referenced file is returned or opened.",
        "rights_and_admission": "UNKNOWN_NOT_ASSESSED",
        "installed_repository_revision": "UNKNOWN_NOT_READ_FROM_HOST",
    }
    connection = None
    try:
        path, wal = _preflight(database)
        connection = _open_readonly(path)
        budget = Budget(connection, seconds, query_seconds)
        report["access"] = {"uri_mode": "ro", "query_only": True, "immutable": False, "wal_header": wal, "no_application_file_writes": True, "wal_note": "Existing WAL is included. SQLite may maintain locks/read marks in an existing shared-memory sidecar; no sidecars are created by the diagnostic."}
        identity = budget.query("sqlite-identity", "SELECT sqlite_version() AS sqlite_version")
        report["sqlite"] = identity[0] if identity else None
        schema = _schema(budget)
        report["tables"] = schema
        report["source_versions"] = _sources(budget, schema, min(row_limit, MAX_SOURCE_ROWS))
        report["page_scan"] = _page_scan(budget, schema, row_limit) if scan_pages else {"state": "not_requested", "next_step": "Use --scan-pages for a bounded page-metadata scan; no OCR text is read."}
        report["read_failures"] = budget.failures
        available = any(schema[t]["state"] == "ready" for t in ("kfm_sql_sources", "kfm_newspaper_pages"))
        requested_unavailable = (report["source_versions"]["state"] != "available"
            or (scan_pages and report["page_scan"]["state"] != "available"))
        if budget.failures:
            report["status"] = "PARTIAL"
        elif not available:
            report["status"] = "NO_ARCHIVE_TABLES"
        else:
            report["status"] = "PARTIAL" if requested_unavailable else "COMPLETE_WITHIN_DECLARED_SCOPE"
        report["cohort_eligibility"] = "UNDETERMINED_RETAINED_EVIDENCE_AND_RIGHTS_NOT_VERIFIED"
    except Hold as exc:
        report["reason"] = str(exc)
    except (sqlite3.DatabaseError, OSError):
        report["reason"] = "READ_ONLY_OPEN_OR_TRANSACTION_UNAVAILABLE"
    finally:
        if connection is not None:
            # Roll back the read transaction; never commit or checkpoint a source database.
            try:
                connection.rollback()
            finally:
                connection.close()
    return report


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", help="One existing SQLite file; no path discovery or database creation")
    parser.add_argument("--scan-pages", action="store_true", help="Inspect bounded page metadata, never OCR text")
    parser.add_argument("--row-limit", type=int, default=5000)
    parser.add_argument("--seconds", type=float, default=10.0)
    parser.add_argument("--query-seconds", type=float, default=2.0)
    args = parser.parse_args(argv)
    try:
        report = diagnose(args.database, seconds=args.seconds, query_seconds=args.query_seconds, row_limit=args.row_limit, scan_pages=args.scan_pages)
    except ValueError as exc:
        parser.error(str(exc))
    print(json.dumps(report, indent=2, sort_keys=True))
    return 0 if report["status"] == "COMPLETE_WITHIN_DECLARED_SCOPE" else 2


if __name__ == "__main__":
    raise SystemExit(main())
