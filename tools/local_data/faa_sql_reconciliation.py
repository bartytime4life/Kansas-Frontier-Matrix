"""Offline bridge from an existing private NASR SQL cohort to geometry qualification.

Caller supplies an already opened query-only SQLite snapshot connection and
the exact retained compressed cuts for the three geometry-bearing tables.
Never opens a database, reads a source path from a receipt, captures data,
writes rows, exports contact fields, or authorizes release.
"""
from datetime import date
import csv
import gzip
import hashlib
import io
import json
import math
import re

from tools.local_data import sql_feed_structures as structures


MAX_MEMBER_BYTES = 16 * 1024 * 1024
MAX_ROWS = 30000
KEYS = tuple(structures.NASR_FILES)
PROJECTIONS = {
    "APT_BASE": ("eff_date", "site_no", "site_type_code", "state_code", "arpt_id",
                 "arpt_status", "facility_use_code", "lat_decimal", "long_decimal", "elev"),
    "APT_RWY": ("eff_date", "site_no", "site_type_code", "state_code", "rwy_id", "rwy_len"),
    "APT_RWY_END": ("eff_date", "site_no", "site_type_code", "state_code", "rwy_id", "rwy_end_id",
                    "lat_decimal", "long_decimal"),
}
OUTPUT_KEYS = {"APT_BASE": "apt_rows", "APT_RWY": "runway_rows", "APT_RWY_END": "end_rows"}
SOURCE = structures.NASR_SOURCE


def _require(ok, code):
    if not ok:
        raise ValueError(code)


def _digest(data):
    return hashlib.sha256(data).hexdigest()


def _hex(value):
    return isinstance(value, str) and re.fullmatch(r"[0-9a-f]{64}", value) is not None


def _stable(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8")


def _source_rows(stem, blob, expected_digest, row_date):
    """Replay only the three contact-free projections from exact kept cuts."""
    _require(isinstance(blob, bytes) and 0 < len(blob) <= MAX_MEMBER_BYTES, "MEMBER_COMPRESSED_BUDGET")
    _require(_digest(blob) == expected_digest, "MEMBER_DIGEST_MISMATCH")
    try:
        with gzip.GzipFile(fileobj=io.BytesIO(blob)) as stream:
            raw = stream.read(MAX_MEMBER_BYTES + 1)
        _require(len(raw) <= MAX_MEMBER_BYTES, "MEMBER_EXPANDED_BUDGET")
        lines = raw.splitlines()
        _require(bool(lines) and len(lines) - 1 <= MAX_ROWS, "MEMBER_ROW_BUDGET")
        header = [col.upper() for col in structures.NASR_COLUMNS[stem]]
        _require(next(csv.reader([lines[0].decode("utf-8")], strict=True)) == header, "MEMBER_HEADER_MISMATCH")
        result = []
        cols = structures.NASR_COLUMNS[stem]
        for line in lines[1:]:
            fields = next(csv.reader([line.decode("utf-8")], strict=True))
            _require(len(fields) == len(cols), "MEMBER_ROW_MALFORMED")
            row = dict(zip(cols, fields))
            _require(row["eff_date"] == row_date and row["state_code"] == "KS", "MEMBER_ROW_SCOPE_MISMATCH")
            projected = {key: row[key] for key in PROJECTIONS[stem]}
            for key in ("lat_decimal", "long_decimal"):
                if key in projected:
                    val = projected[key]
                    if val == "":
                        projected[key] = None
                    else:
                        try:
                            numeric = float(val)
                        except (ValueError, OverflowError):
                            raise ValueError("MEMBER_COORDINATE_INVALID") from None
                        _require(math.isfinite(numeric) and abs(numeric) <= (90 if key == "lat_decimal" else 180),
                                 "MEMBER_COORDINATE_INVALID")
                        projected[key] = numeric
            result.append(projected)
        return result
    except (OSError, EOFError, UnicodeError, csv.Error, StopIteration):
        raise ValueError("MEMBER_BYTES_INVALID") from None


def inspect_cohort(db, *, expected_cycle, expected_archive_sha256, retained_geometry_members):
    """Return held private in-memory inputs for existing reconcile_kansas_airports.

    The caller is responsible for independent archive authentication and for
    selecting a disposable verified snapshot. Only the three geometry cuts
    are compared row-for-row; the other four tables are metadata/count-only,
    including APT_CON. No full SQL-row or contact export is made.
    """
    _require(not db.in_transaction and db.execute("PRAGMA query_only").fetchone() == (1,),
             "QUERY_ONLY_SNAPSHOT_REQUIRED")
    effective = date.fromisoformat(expected_cycle)
    _require(effective.isoformat() == expected_cycle and _hex(expected_archive_sha256), "EXPECTED_SOURCE_INVALID")
    _require(set(retained_geometry_members) == set(PROJECTIONS), "GEOMETRY_MEMBER_SET_INVALID")
    db.execute("BEGIN")
    try:
        row = db.execute("SELECT state_json FROM kfm_feed_state WHERE feed='airports'").fetchone()
        _require(row is not None, "COHORT_STATE_MISSING")
        state = json.loads(row[0])
        _require(isinstance(state, dict) and state.get("edition") == expected_cycle, "COHORT_EDITION_MISMATCH")
        archive, members = state.get("archive"), state.get("members")
        _require(isinstance(archive, dict) and archive.get("sha256") == expected_archive_sha256
                 and type(archive.get("bytes")) is int and 0 < archive["bytes"] <= MAX_MEMBER_BYTES,
                 "COHORT_ARCHIVE_UNBOUND")
        _require(isinstance(members, dict) and set(members) == set(KEYS)
                 and all(_hex(value) for value in members.values()), "COHORT_MEMBERS_UNBOUND")
        sources = db.execute(
            "SELECT file_id,sha256,imported_rows,json_extract(receipt_json,'$.key'),"
            "json_extract(receipt_json,'$.edition'),json_extract(receipt_json,'$.archive.sha256') "
            "FROM kfm_sql_sources WHERE source_id=? AND state='complete' ORDER BY file_id", (SOURCE,)
        ).fetchall()
        _require(len(sources) == len(KEYS) and {r[3] for r in sources} == set(KEYS), "ACTIVE_MEMBER_SET_INVALID")
        result, counts = {}, {}
        row_date = effective.strftime("%Y/%m/%d")
        for file_id, digest, imported, stem, receipt_cycle, receipt_archive in sources:
            _require(digest == members[stem], "ACTIVE_MEMBER_DIGEST_MISMATCH")
            _require(type(imported) is int and 0 <= imported <= MAX_ROWS, "MEMBER_ROW_BUDGET")
            # A header-only kept cut may legitimately be reused across cycles.
            # Nonempty cuts must be bound to the current source archive.
            _require(imported == 0 or (receipt_cycle == expected_cycle and receipt_archive == expected_archive_sha256),
                     "ACTIVE_MEMBER_RECEIPT_MISMATCH")
            table = structures.NASR_TABLES[stem]  # fixed repository mapping, not caller input
            total, owned = db.execute(
                f"SELECT COUNT(*),COALESCE(SUM(CASE WHEN file_id=? THEN 1 ELSE 0 END),0) FROM {table}", (file_id,)
            ).fetchone()
            _require(total == owned == imported, "ACTIVE_MEMBER_ROW_COUNT_MISMATCH")
            counts[stem] = total
            if stem not in PROJECTIONS:
                continue
            columns = PROJECTIONS[stem]
            actual = db.execute(
                f"SELECT {','.join(columns)},row_number,malformed_line IS NOT NULL FROM {table} "
                "WHERE file_id=? ORDER BY row_number", (file_id,)
            ).fetchall()
            _require(all(r[-2] == i and r[-1] == 0 for i, r in enumerate(actual, 1)),
                     "ACTIVE_GEOMETRY_ROW_MALFORMED")
            projected = [dict(zip(columns, r[:-2])) for r in actual]
            expected = _source_rows(stem, retained_geometry_members[stem], digest, row_date)
            _require(projected == expected, "ACTIVE_GEOMETRY_PROJECTION_MISMATCH")
            result[OUTPUT_KEYS[stem]] = projected
        _require(bool(result["apt_rows"]), "ACTIVE_KANSAS_AIRPORTS_EMPTY")
        cohort = {"edition": expected_cycle, "archive": {"sha256": expected_archive_sha256, "bytes": archive["bytes"]},
                  "members": dict(members)}
        receipt = {"profile": "kfm.faa-sql-projection-review/draft-v1", "edition": expected_cycle,
                   "cohort_sha256": _digest(_stable(cohort)), "projection_sha256": _digest(_stable(result)),
                   "member_row_counts": counts, "geometry_cuts": "EXACT_DIGEST_AND_PROJECTED_ROWS_MATCH",
                   "other_members": "METADATA_AND_COUNTS_ONLY", "archive_authentication": "NOT_VERIFIED",
                   "release_state": "HOLD", "publication_authorized": False}
        receipt["receipt_sha256"] = _digest(_stable(receipt))
        return {"sql_cohort": cohort, **result, "receipt": receipt}
    finally:
        # Explicit SQL rollback works for both legacy and Python 3.12+
        # autocommit=True connections; Connection.rollback() can be a no-op.
        if db.in_transaction:
            db.execute("ROLLBACK")
