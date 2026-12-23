"""Synthetic SQLite snapshots only; no native database or network."""
import csv
import gzip
import hashlib
import io
import json
import sqlite3

import pytest

from tools.local_data import faa_sql_reconciliation as bridge
from tools.local_data import sql_feed_structures as structures


EDITION = "2026-11-26"
ARCHIVE = "a" * 64


@pytest.fixture
def fixture():
    db = sqlite3.connect(":memory:")
    db.executescript("""
        CREATE TABLE kfm_feed_state(feed TEXT PRIMARY KEY,state_json TEXT,updated_at TEXT);
        CREATE TABLE kfm_sql_sources(file_id INTEGER PRIMARY KEY,source_id TEXT,sha256 TEXT,
            imported_rows INTEGER,receipt_json TEXT,state TEXT);
    """)
    db.executescript(structures.NASR_DDL)
    members, blobs = {}, {}
    for i, stem in enumerate(structures.NASR_FILES, 1):
        cols = structures.NASR_COLUMNS[stem]
        row = {col: "" for col in cols}
        row.update(eff_date="2026/11/26",site_no="99999.01",site_type_code="A",state_code="KS",arpt_id="ZZZ")
        for key, val in {"arpt_status":"O","facility_use_code":"PU","lat_decimal":"38.75",
                         "long_decimal":"-97.65","elev":"1288","rwy_id":"17/35","rwy_len":"6000",
                         "rwy_end_id":"17","phone_no":"SYNTHETIC_DO_NOT_EXPORT"}.items():
            if key in row:
                row[key] = val
        fields = [row[col] for col in cols]
        out = io.StringIO(newline="")
        csv.writer(out).writerows([[col.upper() for col in cols], fields])
        blob = gzip.compress(out.getvalue().encode(), mtime=0)
        members[stem] = hashlib.sha256(blob).hexdigest()
        if stem in bridge.PROJECTIONS:
            blobs[stem] = blob
        values = structures._nasr_values(stem)(fields)
        # Add the SQL loader's final malformed_line field.
        args = (i, 1, *values, None)
        db.execute(f"INSERT INTO {structures.NASR_TABLES[stem]} VALUES ({','.join('?' for _ in args)})", args)
        receipt = {"key": stem, "edition": EDITION, "archive": {"sha256": ARCHIVE}}
        db.execute("INSERT INTO kfm_sql_sources VALUES (?,?,?,?,?,?)",
                   (i, structures.NASR_SOURCE, members[stem], 1, json.dumps(receipt), "complete"))
    state = {"edition": EDITION, "archive": {"sha256": ARCHIVE, "bytes": 100}, "members": members}
    db.execute("INSERT INTO kfm_feed_state VALUES ('airports',?,'synthetic')", (json.dumps(state),))
    db.commit()
    db.execute("PRAGMA query_only=ON")
    try:
        yield db, blobs
    finally:
        db.close()


def inspect(fixture, **changes):
    db, blobs = fixture
    return bridge.inspect_cohort(db, **{"expected_cycle": EDITION, "expected_archive_sha256": ARCHIVE,
                                       "retained_geometry_members": blobs, **changes})


def test_exact_geometry_projection_is_held_and_deterministic(fixture):
    result = inspect(fixture)
    assert result == inspect(fixture)
    assert result["receipt"]["release_state"] == "HOLD"
    assert not result["receipt"]["publication_authorized"]
    assert result["receipt"]["archive_authentication"] == "NOT_VERIFIED"
    assert result["receipt"]["other_members"] == "METADATA_AND_COUNTS_ONLY"
    assert result["apt_rows"][0]["lat_decimal"] == 38.75
    assert result["runway_rows"][0]["rwy_len"] == "6000"
    assert result["end_rows"][0]["rwy_end_id"] == "17"
    assert "SYNTHETIC_DO_NOT_EXPORT" not in json.dumps(result)
    assert not fixture[0].in_transaction


@pytest.mark.parametrize("changes,reason", [
    ({"expected_cycle":"2026-10-29"}, "COHORT_EDITION_MISMATCH"),
    ({"expected_archive_sha256":"b"*64}, "COHORT_ARCHIVE_UNBOUND"),
    ({"retained_geometry_members":{}}, "GEOMETRY_MEMBER_SET_INVALID"),
])
def test_unbound_cohort_is_rejected(fixture, changes, reason):
    with pytest.raises(ValueError, match=reason):
        inspect(fixture, **changes)
    assert not fixture[0].in_transaction


def test_tampered_retained_cut_rejected(fixture):
    _, blobs = fixture
    with pytest.raises(ValueError, match="MEMBER_DIGEST_MISMATCH"):
        inspect(fixture, retained_geometry_members={**blobs, "APT_BASE": blobs["APT_BASE"] + b"x"})


@pytest.mark.parametrize("sql,reason", [
    ("UPDATE kfm_nasr_airports SET lat_decimal=37.2", "ACTIVE_GEOMETRY_PROJECTION_MISMATCH"),
    ("UPDATE kfm_nasr_runways SET eff_date='2026/10/29'", "ACTIVE_GEOMETRY_PROJECTION_MISMATCH"),
    ("DELETE FROM kfm_nasr_runway_ends", "ACTIVE_MEMBER_ROW_COUNT_MISMATCH"),
    ("UPDATE kfm_sql_sources SET sha256='wrong' WHERE file_id=1", "ACTIVE_MEMBER_DIGEST_MISMATCH"),
    ("UPDATE kfm_nasr_airports SET malformed_line='synthetic'", "ACTIVE_GEOMETRY_ROW_MALFORMED"),
])
def test_db_mutations_are_not_qualified(fixture, sql, reason):
    db, _ = fixture
    db.execute("PRAGMA query_only=OFF")
    db.execute(sql)
    db.commit()
    db.execute("PRAGMA query_only=ON")
    with pytest.raises(ValueError, match=reason):
        inspect(fixture)
    assert not db.in_transaction


def test_query_only_required(fixture):
    db, _ = fixture
    db.execute("PRAGMA query_only=OFF")
    with pytest.raises(ValueError, match="QUERY_ONLY_SNAPSHOT_REQUIRED"):
        inspect(fixture)


def test_contact_values_never_read(fixture):
    db, _ = fixture
    def authorizer(action, table, column, *_):
        if action == sqlite3.SQLITE_READ and table == "kfm_nasr_contacts" and column not in ("", "file_id"):
            return sqlite3.SQLITE_DENY
        return sqlite3.SQLITE_OK
    db.set_authorizer(authorizer)
    try:
        assert inspect(fixture)["receipt"]["other_members"] == "METADATA_AND_COUNTS_ONLY"
    finally:
        db.set_authorizer(None)


def test_autocommit_connection_transaction_is_closed(fixture):
    db, _ = fixture
    if not hasattr(db, "autocommit"):
        pytest.skip("sqlite3.Connection.autocommit requires Python 3.12+")
    db.autocommit = True
    assert inspect(fixture)["receipt"]["release_state"] == "HOLD"
    assert not db.in_transaction
    with pytest.raises(ValueError, match="COHORT_ARCHIVE_UNBOUND"):
        inspect(fixture, expected_archive_sha256="b" * 64)
    assert not db.in_transaction
