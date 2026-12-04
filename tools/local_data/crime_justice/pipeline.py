"""Refresh, verify, and monitor KFM's private Kansas crime and justice database."""
import argparse
from contextlib import closing
from dataclasses import dataclass
from datetime import datetime, timezone
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
import tempfile
from zoneinfo import ZoneInfo


from . import annual_watch, fbi_crime, kansas_courts, kbi_crime, kdoc_population, wichita_crime
from .sources import BJS_CSV, KBI_INDEX, crime_report_url, fetch, json_bytes, parse_jails, pdf_layout, sha, store_table


FORMAT = 'kfm-crime-justice-v1'
DATABASE = 'crime-justice.sqlite'
LOCAL = ZoneInfo('America/Chicago')
FEEDS = ('kbi_crime_index', 'kansas_criminal_dispositions', 'bjs_kansas_jails',
         'fbi_kansas_monthly', 'kdoc_population', 'wichita_monthly_features')
KBI_YEAR = 2025
BJS_YEAR = 2024
BJS_INDEX = 'https://bjs.ojp.gov/library/publications/jail-inmates-2024-statistical-tables/web-report'
SCHEMA = '''
CREATE TABLE IF NOT EXISTS catalog_metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS feed_status (
    feed TEXT PRIMARY KEY, last_attempt_at TEXT NOT NULL, last_success_at TEXT,
    state TEXT NOT NULL CHECK (state IN ('ready','stale','unavailable')), detail TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS source_releases (
    id TEXT PRIMARY KEY, feed TEXT NOT NULL, partition_key TEXT NOT NULL, period TEXT NOT NULL, period_basis TEXT NOT NULL,
    source_url TEXT NOT NULL, source_index_url TEXT NOT NULL, retrieved_at TEXT NOT NULL,
    source_sha256 TEXT NOT NULL, normalized_sha256 TEXT NOT NULL, bytes INTEGER NOT NULL CHECK(bytes > 0),
    artifact_path TEXT NOT NULL, row_count INTEGER NOT NULL CHECK(row_count > 0),
    selected INTEGER NOT NULL CHECK(selected IN (0,1))
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS release_selection ON source_releases(feed,partition_key) WHERE selected=1;
CREATE TABLE IF NOT EXISTS refresh_runs (
    started_at TEXT PRIMARY KEY, finished_at TEXT NOT NULL, ready INTEGER NOT NULL, stale INTEGER NOT NULL, unavailable INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS annual_release_watch (
    feed TEXT PRIMARY KEY, checked_at TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('candidate','not_found','unknown')),
    checked INTEGER NOT NULL CHECK(checked IN (0,1)), configured_year INTEGER NOT NULL,
    newest_observed_year INTEGER, catalog_url TEXT NOT NULL, catalog_sha256 TEXT,
    evidence_url TEXT, evidence_kind TEXT, detail TEXT NOT NULL
) STRICT;
'''
NATURAL_KEYS = {
    'kbi_crime_index': 'year, geography_level, geography_name',
    'kansas_criminal_dispositions': 'fiscal_year, scope, COALESCE(district, 0), case_type',
    'bjs_kansas_jails': 'year, geography_name',
    'fbi_kansas_monthly': 'series_month, offense_group',
    'kdoc_population': 'snapshot_date, custody_measure',
    'wichita_monthly_features': "snapshot_date, series_month, category IS NULL, COALESCE(category, '')",
}


@dataclass(frozen=True)
class Edition:
    partition: str
    period: str
    basis: str
    url: str
    index: str
    host: str
    extension: str
    parse: object
    limit: int = 8 * 1024**2


def stamp():
    return datetime.now(timezone.utc).isoformat()


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def source_editions(feed, today):
    if feed == 'kbi_crime_index':
        return [Edition(str(KBI_YEAR), str(KBI_YEAR), 'calendar_year', crime_report_url(KBI_YEAR), KBI_INDEX,
                        'www.kbi.ks.gov', 'pdf', lambda layout: kbi_crime.parse(layout, KBI_YEAR))]
    if feed == 'kansas_criminal_dispositions':
        return [Edition(str(year), str(year), 'fiscal_year_ending_june_30', url, kansas_courts.SOURCE_INDEX,
                        'www.kscourts.gov', 'pdf', lambda layout, year=year: kansas_courts.parse(layout, year))
                for year, url in sorted(kansas_courts.SOURCE_URLS.items())]
    if feed == 'bjs_kansas_jails':
        return [Edition(str(BJS_YEAR), str(BJS_YEAR), 'census_year', BJS_CSV, BJS_INDEX, 'bjs.ojp.gov',
                        'csv', lambda body: parse_jails(body, BJS_YEAR), 512 * 1024)]
    if feed == 'fbi_kansas_monthly':
        return [Edition(req.offense_group, f'{req.start_month} to {req.end_month}', 'calendar_month', req.url,
                        fbi_crime.SOURCE_INDEX, fbi_crime.SOURCE_HOST, 'json',
                        lambda body, req=req: fbi_crime.parse(body, req), fbi_crime.MAX_BYTES)
                for req in fbi_crime.source_requests(today)]
    if feed == 'kdoc_population':
        index, _ = fetch(kdoc_population.INDEX, kdoc_population.HOST, 512 * 1024)
        return [Edition(day, day, 'daily_snapshot', url, kdoc_population.INDEX, kdoc_population.HOST, 'pdf',
                        lambda layout, day=day: kdoc_population.parse(layout, day))
                for day, url in kdoc_population.discover(index, today)]
    if feed != 'wichita_monthly_features':
        raise ValueError(f'Unknown feed: {feed}')
    return [Edition('visible_window', today.isoformat(), 'rolling_window_snapshot', wichita_crime.SOURCE_URL,
                    wichita_crime.LAYER, wichita_crime.HOST, 'json', wichita_crime.parse,
                    wichita_crime.MAX_RESPONSE_BYTES)]


def atomic_bytes(path, body, staging):
    with tempfile.NamedTemporaryFile(dir=staging, prefix='.justice-', delete=False) as stream:
        partial = Path(stream.name)
        try:
            stream.write(body)
            stream.flush()
            os.fsync(stream.fileno())
            os.replace(partial, path)
            directory = os.open(path.parent, os.O_DIRECTORY)
            try:
                os.fsync(directory)
            finally:
                os.close(directory)
        finally:
            partial.unlink(missing_ok=True)


def read_only(path):
    db = sqlite3.connect(path.as_uri() + '?mode=ro&immutable=1', uri=True)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA query_only=ON')
    return db


def table_exists(db, feed):
    return bool(db.execute('SELECT 1 FROM sqlite_schema WHERE type=\'table\' AND name=?', (feed,)).fetchone())


def stored_release(db, feed, edition, store, staging):
    body, response = fetch(edition.url, edition.host, edition.limit)
    if edition.extension == 'pdf':
        if not body.startswith(b'%PDF-'):
            raise ValueError('Expected a PDF from the publisher')
        temporary = staging / 'source.pdf'
        temporary.write_bytes(body)
        rows = edition.parse(pdf_layout(temporary))
    elif feed == 'wichita_monthly_features':
        rows = edition.parse(body, response['retrieved_at'])
    else:
        rows = edition.parse(body)
    if not rows:
        raise ValueError('Publisher supplied no validated rows')
    raw_sha = sha(body)
    normalized = sha(json_bytes(rows))
    identity = sha(json_bytes([feed, edition.partition, raw_sha, normalized]))
    relative = Path('sources') / f'{raw_sha}.{edition.extension}'
    target = store / relative
    if target.exists():
        if target.resolve() != target or digest(target) != raw_sha:
            raise ValueError('Retained source hash mismatch')
    else:
        atomic_bytes(target, body, staging)

    previous = db.execute('SELECT id FROM source_releases WHERE feed=? AND partition_key=? AND selected=1',
                          (feed, edition.partition)).fetchone()
    if previous and previous[0] == identity:
        return len(rows), False
    if previous:
        db.execute(f'DELETE FROM "{feed}" WHERE source_release_id=?', previous)
        db.execute('UPDATE source_releases SET selected=0 WHERE id=?', previous)
    db.execute('''INSERT INTO source_releases (id,feed,partition_key,period,period_basis,source_url,source_index_url,
                  retrieved_at,source_sha256,normalized_sha256,bytes,artifact_path,row_count,selected)
                  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1)
                  ON CONFLICT(id) DO UPDATE SET selected=1''',
               (identity, feed, edition.partition, edition.period, edition.basis, response['source_url'], edition.index,
                response['retrieved_at'], raw_sha, normalized, len(body), str(relative), len(rows)))
    tagged = [{**row, 'source_release_id': identity} for row in rows]
    if table_exists(db, feed):
        fields = [r[1] for r in db.execute(f'PRAGMA table_info("{feed}")')]
        if not all(set(fields) == set(row) for row in tagged):
            raise ValueError(f'Column drift for {feed}')
        db.executemany(f'INSERT INTO "{feed}" VALUES ({", ".join("?" for _ in fields)})',
                       ([json_bytes(row[key]).decode().strip() if isinstance(row[key], (dict, list)) else row[key]
                         for key in fields] for row in tagged))
    else:
        store_table(db, feed, tagged)
        db.execute(f'CREATE UNIQUE INDEX "{feed}_key" ON "{feed}" ({NATURAL_KEYS[feed]})')
        db.execute(f'CREATE INDEX "{feed}_receipt" ON "{feed}" (source_release_id)')
    return len(rows), True


def check_db(db):
    if db.execute('PRAGMA quick_check').fetchone()[0] != 'ok':
        raise ValueError('Crime and justice database failed SQLite integrity check')
    record = db.execute("SELECT value FROM catalog_metadata WHERE key='format'").fetchone()
    if record is None or record[0] != FORMAT:
        raise ValueError('Unexpected crime and justice database format')
    counts = {}
    for feed in FEEDS:
        expected = dict(db.execute('SELECT id,row_count FROM source_releases WHERE feed=? AND selected=1', (feed,)))
        actual = dict(db.execute(f'SELECT source_release_id,count(*) FROM "{feed}" GROUP BY source_release_id')) if table_exists(db, feed) else {}
        if expected != actual:
            raise ValueError(f'SQL rows and selected receipts disagree for {feed}')
        counts[feed] = sum(actual.values())
    return counts


def verify_store(store):
    path = store / DATABASE
    if path.resolve() != path or not path.is_file():
        raise ValueError('Crime and justice database is missing')
    before = path.stat()
    with closing(read_only(path)) as db:
        rows = check_db(db)
        receipts = list(db.execute('SELECT DISTINCT artifact_path,source_sha256,bytes FROM source_releases'))
        for relative, expected, size in receipts:
            match = re.fullmatch(r'sources/([0-9a-f]{64})\.(?:pdf|csv|json)', relative)
            artifact = store / relative
            if (match is None or match[1] != expected or artifact.resolve() != artifact or not artifact.is_file()
                    or artifact.stat().st_size != size or digest(artifact) != expected):
                raise ValueError(f'Source artifact failed verification: {relative}')
        states = [dict(row) for row in db.execute('SELECT * FROM feed_status ORDER BY feed')]
    checksum = digest(path)
    if not os.path.samestat(before, path.stat()):
        raise ValueError('The database changed during verification')
    return {'database_sha256': checksum, 'rows': rows, 'artifacts_verified': len(receipts), 'feeds': states}


def refresh(store, scratch):
    store.mkdir(mode=0o700, parents=True, exist_ok=True)
    (store / 'sources').mkdir(mode=0o700, exist_ok=True)
    scratch.mkdir(mode=0o700, exist_ok=True)
    if scratch.stat().st_dev != store.stat().st_dev:
        raise ValueError('Refresh staging and database must share the same volume')
    target = store / DATABASE
    with (store / '.refresh.lock').open('ab') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        with tempfile.TemporaryDirectory(prefix='crime-justice-', dir=scratch) as temp:
            staging = Path(temp)
            candidate = staging / DATABASE
            if target.exists():
                if target.resolve() != target:
                    raise ValueError('Unexpected crime and justice database alias')
                shutil.copyfile(target, candidate)
            return build_database(candidate, target, store, staging)


def build_database(candidate, target, store, staging):
    started = stamp()
    today = datetime.now(LOCAL).date()
    status = {}
    with closing(sqlite3.connect(candidate)) as db, db:
        if target.exists():
            check_db(db)
        db.executescript(SCHEMA)
        for feed in FEEDS:
            attempted = stamp()
            db.execute('SAVEPOINT refresh_feed')
            try:
                editions = source_editions(feed, today)
                if not editions or len({spec.partition for spec in editions}) != len(editions):
                    raise ValueError('Missing or repeated source edition')
                results = [stored_release(db, feed, spec, store, staging) for spec in editions]
                changed = sum(changed for _, changed in results)
                line = f'{sum(n for n, _ in results)} rows validated across {len(results)} releases, {changed} changed'
                state = 'ready'
            except (OSError, ValueError, sqlite3.Error, subprocess.SubprocessError) as error:
                db.execute('ROLLBACK TO refresh_feed')
                previous = db.execute('SELECT last_success_at FROM feed_status WHERE feed=?', (feed,)).fetchone()
                state = 'stale' if previous and previous[0] else 'unavailable'
                line = f'{type(error).__name__}: {error}'[:300]
            finally:
                db.execute('RELEASE refresh_feed')
            db.execute('''INSERT INTO feed_status VALUES (?,?,?,?,?) ON CONFLICT(feed) DO UPDATE SET
                          last_attempt_at=excluded.last_attempt_at,
                          last_success_at=COALESCE(excluded.last_success_at,feed_status.last_success_at),
                          state=excluded.state,detail=excluded.detail''',
                       (feed, attempted, stamp() if state == 'ready' else None, state, line))
            status[feed] = state
            print(json.dumps({'feed': feed, 'state': state, 'detail': line}), flush=True)
        refresh_annual_watch(db)
        db.execute("INSERT OR REPLACE INTO catalog_metadata VALUES ('format',?)", (FORMAT,))
        db.execute('INSERT INTO refresh_runs VALUES (?,?,?,?,?)',
                   (started, stamp(), *(list(status.values()).count(key) for key in ('ready', 'stale', 'unavailable'))))
        counts = check_db(db)
    os.replace(candidate, target)
    directory = os.open(store, os.O_DIRECTORY)
    try:
        os.fsync(directory)
    finally:
        os.close(directory)
    return {'database': str(target), 'rows': counts, 'feeds': status}


def refresh_annual_watch(db):
    years = {'kbi_crime_index': KBI_YEAR, 'kansas_criminal_dispositions': max(kansas_courts.SOURCE_URLS),
             'bjs_kansas_jails': BJS_YEAR}
    result = annual_watch.check(fetch, years)
    db.executemany('''INSERT OR REPLACE INTO annual_release_watch (
        feed, checked_at, status, checked, configured_year, newest_observed_year, catalog_url, catalog_sha256,
        evidence_url, evidence_kind, detail
        ) VALUES (:feed, :checked_at, :status, :checked, :configured_year, :newest_observed_year, :catalog_url,
                  :catalog_sha256, :evidence_url, :evidence_kind, :detail)''',
                   ({**record, 'feed': feed, 'checked_at': result['checked_at']}
                    for feed, record in result['sources'].items()))
    print(json.dumps({'publication_watch': {feed: row['status'] for feed, row in result['sources'].items()}}),
          flush=True)


def verify_backup(store, live_store, lock_path):
    with lock_path.open('rb') as lock:
        fcntl.flock(lock, fcntl.LOCK_SH)
        device = store.stat().st_dev
        if device == live_store.stat().st_dev:
            raise ValueError('Backup and live stores must be on separate volumes')
        if os.fstat(lock.fileno()).st_dev != device:
            raise ValueError('The backup lock must be on the backup volume')
        report = verify_store(store)
        report['matches_live_database'] = report['database_sha256'] == digest(live_store / DATABASE)
        return report


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--store', type=Path, required=True, help='Private directory holding the database and source receipts')
    commands = parser.add_subparsers(dest='command', required=True)
    update = commands.add_parser('refresh', help='Fetch, validate and seal a new snapshot')
    update.add_argument('--scratch', type=Path, required=True, help='Staging directory on the same volume as the store')
    commands.add_parser('verify', help='Verify the database and retained source files')
    backup = commands.add_parser('verify-backup', help='Verify a backup copy while sharing the backup writer lock')
    backup.add_argument('--live-store', type=Path, required=True)
    backup.add_argument('--lock', type=Path, required=True, help='Existing lock used by the backup writer')
    args = parser.parse_args()
    store = args.store.resolve()
    try:
        if args.command == 'refresh':
            report = refresh(store, args.scratch.resolve())
        elif args.command == 'verify':
            report = verify_store(store)
        else:
            report = verify_backup(store, args.live_store.resolve(), args.lock.resolve())
    except (OSError, ValueError, sqlite3.Error, RuntimeError) as error:
        parser.exit(1, f'crime-justice: {error}\n')
    print(json.dumps(report, indent=2))
    if args.command == 'refresh' and any(state != 'ready' for state in report['feeds'].values()):
        raise SystemExit(1)


if __name__ == '__main__':
    main()
