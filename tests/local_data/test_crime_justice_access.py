"""Offline SQLite, HTTP and export checks for the private browse interface."""

from contextlib import closing, redirect_stderr
import csv
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
import io
import json
import os
from pathlib import Path
import sqlite3
import tempfile
from threading import Thread
import unittest

from tools.local_data.crime_justice.access import (
    DATASETS,
    Handler,
    args_parser,
    connect,
    csv_text,
    dataset_page,
    fetch_rows,
    metadata,
)


class JusticeAccessTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.database = Path(self.folder.name) / 'crime-justice.sqlite'
        with closing(sqlite3.connect(self.database)) as db:
            db.executescript('''
                CREATE TABLE kbi_crime_index (year, geography_level, geography_name, estimated_population,
                    index_offenses, index_rate_per_1000, violent_offenses, property_offenses, reporting_coverage);
                INSERT INTO kbi_crime_index VALUES (2025, 'county', 'Allen County', 1000, NULL, NULL, 2, 10,
                    '{"agencies_with_reported_months": 1, "listed_agencies": 2}');
                INSERT INTO kbi_crime_index VALUES (2025, 'state', 'Kansas', 2000, 15, 7.5, 4, 11, NULL);
                CREATE TABLE kansas_criminal_dispositions (fiscal_year, scope, district, case_type, disposition_count,
                    dismissals, guilty_pleas, measurement_basis);
                INSERT INTO kansas_criminal_dispositions VALUES (2026, 'judicial_district', 3, 'felony', 7, 1, 5, 'published');
                CREATE TABLE fbi_kansas_monthly (series_month, offense_group, reported_offenses, reported_clearances,
                    offenses_per_100000, population_coverage_percent);
                INSERT INTO fbi_kansas_monthly VALUES ('2025-11', 'violent', NULL, NULL, NULL, NULL);
                INSERT INTO fbi_kansas_monthly VALUES ('2025-11', 'property', NULL, NULL, NULL, NULL);
                INSERT INTO fbi_kansas_monthly VALUES ('2024-11', 'violent', 3, 1, 60, 90.1);
                INSERT INTO fbi_kansas_monthly VALUES ('2024-11', 'property', 9, 1, 80, 90.1);
                CREATE TABLE bjs_kansas_jails (year, geography_name, confined_midyear, average_daily_population,
                    annual_admissions, incarceration_rate_per_100000);
                INSERT INTO bjs_kansas_jails VALUES (2024, 'Kansas', 3, 5, 9, 10);
                CREATE TABLE kdoc_population (snapshot_date, report_generated_date, custody_measure, count);
                INSERT INTO kdoc_population VALUES ('2026-12-03', '2026-12-04', 'total', 10);
                CREATE TABLE wichita_monthly_features (snapshot_date, series_month, category, feature_count,
                    first_feature_date, last_feature_date);
                INSERT INTO wichita_monthly_features VALUES ('2026-12-04', '2026-12', 'Traffic', 5, '2026-12-01', '2026-12-03');
                CREATE TABLE source_releases (id, feed, period, period_basis, source_url, source_index_url, retrieved_at,
                    source_sha256, artifact_path, row_count, selected);
                INSERT INTO source_releases VALUES ('current', 'kbi', '2025', 'year', 'https://www.kbi.ks.gov/',
                    'https://www.kbi.ks.gov/statistics', '2026-12-04T12:00:00Z', 'hash-public', '/private/raw.pdf', 2, 1);
                INSERT INTO source_releases VALUES ('prior', 'kbi', '2025', 'year', 'https://www.kbi.ks.gov/',
                    'https://www.kbi.ks.gov/statistics', '2026-12-03T12:00:00Z', 'old-hash', '/private/prior.pdf', 1, 0);
                CREATE TABLE feed_status (feed, last_attempt_at, last_success_at, state, detail);
                INSERT INTO feed_status VALUES ('kbi_crime_index', '2026-12-04T12:00:00Z', '2026-12-04T12:00:00Z',
                    'stale', '<publisher ready>');
            ''')

    def test_cli_requires_an_explicit_database(self):
        parser = args_parser()
        stderr = io.StringIO()
        with redirect_stderr(stderr), self.assertRaises(SystemExit) as error:
            parser.parse_args(['sources'])
        self.assertEqual(2, error.exception.code)
        self.assertIn('required: --database', stderr.getvalue())
        args = parser.parse_args(['--database', str(self.database), 'sources'])
        self.assertEqual(self.database, args.database)
        self.assertEqual('sources', args.action)

    def test_read_only_scope_filters_and_null(self):
        with closing(connect(self.database)) as db:
            fields, rows, truncated = fetch_rows(db, DATASETS['crime-index'], {'county': 'allen', 'year': '2025'})
            self.assertEqual(1, len(rows))
            self.assertIsNone(rows[0]['index_offenses'])
            self.assertFalse(truncated)
            self.assertEqual('Allen County', rows[0]['geography_name'])
            self.assertEqual('', next(csv.DictReader(io.StringIO(csv_text(fields, rows))))['index_offenses'])
            with self.assertRaisesRegex(sqlite3.OperationalError, 'readonly'):
                db.execute("DELETE FROM kbi_crime_index")

    def test_filters_do_not_become_sql(self):
        with closing(connect(self.database)) as db:
            _, rows, _ = fetch_rows(db, DATASETS['crime-index'], {'county': "Allen' OR 1=1 --"})
            self.assertEqual([], rows)
            with self.assertRaisesRegex(ValueError, 'Unsupported filter'):
                fetch_rows(db, DATASETS['jails'], {'district': '3'})
            for kind, params in [('courts', {'district': 'three'}), ('fbi-monthly', {'month': '2025-99'}),
                                 ('prisons', {'snapshot_date': '2026-02-30'}), ('jails', {'limit': '5001'})]:
                with self.subTest(kind=kind), self.assertRaises(ValueError):
                    fetch_rows(db, DATASETS[kind], params)

    def test_headline_datasets_and_truncation(self):
        with closing(connect(self.database)) as db:
            _, rows, truncated = fetch_rows(db, DATASETS['crime-index'], {'limit': '1'})
            self.assertEqual(1, len(rows))
            self.assertTrue(truncated)
            for dataset, filters, field, expected in [
                ('courts', {'district': '3', 'case_type': 'felony'}, 'disposition_count', 7),
                ('jails', {'year': '2024'}, 'confined_midyear', 3),
                ('fbi-monthly', {'year': '2025', 'offense_group': 'violent'}, 'population_coverage_percent', None),
                ('prisons', {'snapshot_date': '2026-12-03'}, 'count', 10),
                ('wichita', {'category': 'traffic'}, 'feature_count', 5),
            ]:
                with self.subTest(dataset=dataset):
                    _, rows, _ = fetch_rows(db, DATASETS[dataset], filters)
                    self.assertEqual(1, len(rows))
                    self.assertEqual(expected, rows[0][field])

    def test_source_projection_and_safe_spreadsheet_cells(self):
        with closing(connect(self.database)) as db:
            state = metadata(db)
        self.assertEqual(['current'], [x['id'] for x in state['releases']])
        self.assertEqual('https://www.kbi.ks.gov/statistics', state['releases'][0]['source_index_url'])
        self.assertNotIn('artifact_path', state['releases'][0])
        self.assertEqual('stale', state['feeds'][0]['state'])
        encoded = csv_text(('label', 'change'), [{'label': '=1+2', 'change': -2}])
        self.assertEqual({'label': "'=1+2", 'change': '-2'}, next(csv.DictReader(io.StringIO(encoded))))

    def test_filtered_overflow_links_keep_filters_and_focus_results(self):
        slug = 'crime-index'
        dataset = DATASETS[slug]
        params = {'year': '2025', 'limit': '1'}
        with closing(connect(self.database)) as db:
            fields, rows, truncated = fetch_rows(db, dataset, params)
        page = dataset_page(slug, dataset, params, fields, rows, truncated)
        self.assertIn('<form action="/#dataset-results" method="get">', page)
        self.assertIn('<section id="dataset-results" tabindex="-1" aria-label="Dataset results">', page)
        self.assertIn('/?dataset=crime-index#dataset-results">Clear filters</a>', page)
        self.assertIn('/?dataset=crime-index&amp;year=2025&amp;limit=2#dataset-results">Show up to 2 rows</a>', page)
        self.assertIn('/download.csv?dataset=crime-index&amp;year=2025&amp;limit=1', page)
        uncapped = dataset_page(slug, dataset, params, fields, rows, False)
        self.assertNotIn('Show up to', uncapped)
        capped = dataset_page(slug, dataset, {'year': '2025', 'limit': '5000'}, fields, rows, True)
        self.assertNotIn('Show up to', capped)
        self.assertIn('Results capped. Refine the filters.', capped)

    @unittest.skipIf(
        os.environ.get('KFM_NO_NETWORK') == '1',
        'Loopback HTTP is tested separately by the local-data-store workflow',
    )
    def test_loopback_pages_exports_and_error_paths(self):
        server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self.addCleanup(server.server_close)
        server.database = self.database
        worker = Thread(target=server.serve_forever, daemon=True)
        self.addCleanup(worker.join, 2)
        self.addCleanup(server.shutdown)
        worker.start()

        def get(path, headers=None):
            with closing(HTTPConnection('127.0.0.1', server.server_port, timeout=2)) as client:
                client.request('GET', path, headers=headers or {})
                received = client.getresponse()
                return received.status, dict(received.getheaders()), received.read().decode()

        code, headers, page = get('/?dataset=crime-index&county=Allen')
        self.assertEqual(200, code)
        self.assertEqual('no-store', headers['Cache-Control'])
        self.assertIn("frame-ancestors 'none'", headers['Content-Security-Policy'])
        self.assertIn('<caption>Crime index results</caption>', page)
        self.assertIn('<label>County name', page)
        self.assertIn('1 of 2 agencies with reported months', page)
        self.assertIn('A dash marks an unavailable value', page)
        self.assertIn('<td>2025</td>', page)
        self.assertNotIn('<td>Kansas</td>', page)

        code, headers, body = get('/download.csv?dataset=courts&district=3')
        self.assertEqual(200, code)
        self.assertEqual('attachment; filename="kfm-courts.csv"', headers['Content-Disposition'])
        self.assertEqual('7', next(csv.DictReader(io.StringIO(body)))['disposition_count'])
        self.assertEqual(10, json.loads(get('/data.json?dataset=prisons')[2])['rows'][0]['count'])
        self.assertIn('&lt;publisher ready&gt;', get('/sources')[2])
        self.assertNotIn('/private/raw.pdf', get('/sources')[2])
        code, _, overview = get('/')
        self.assertEqual(200, code)
        self.assertIn('<h1>Kansas Crime and Justice</h1>', overview)
        self.assertEqual(6, overview.count('<article class="dataset-card">'))
        self.assertIn('2025-11 has no Kansas offense counts in either series.', overview)
        self.assertIn('Kansas population coverage for 2024-11 was 90.10% in both series.', overview)
        self.assertIn('Showing last valid data', overview)
        self.assertIn('Census year 2024 · 1 row', overview)
        self.assertEqual(200, get('/healthz')[0])
        self.assertEqual(403, get('/', {'Host': 'untrusted.example'})[0])
        self.assertEqual(400, get('/?dataset=courts&district=3&district=4')[0])
        self.assertEqual(400, get('/?dataset=crime-index&county=%3Cscript%3E%0AAllen')[0])
        self.assertEqual(404, get('/unknown')[0])
        replacement = self.database.with_name('next.sqlite')
        with closing(connect(self.database)) as before, closing(sqlite3.connect(replacement)) as after:
            before.backup(after)
            after.execute('UPDATE kdoc_population SET count = 11')
            after.commit()
        os.replace(replacement, self.database)
        self.assertEqual(11, json.loads(get('/data.json?dataset=prisons')[2])['rows'][0]['count'])
        server.database = self.database.with_name('unavailable.sqlite')
        self.assertEqual(503, get('/')[0])


if __name__ == '__main__':
    unittest.main()
