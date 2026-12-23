"""Verify refresh and reader workflows with disposable, offline fixtures."""
from contextlib import redirect_stdout, closing
import io
import json
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import patch


from tools.local_data.crime_justice import pipeline


FIXTURES = {
    'kbi_crime_index': {'year': 2025, 'geography_level': 'county', 'geography_name': 'Sample County'},
    'kansas_criminal_dispositions': {'fiscal_year': 2026, 'scope': 'statewide', 'district': None, 'case_type': 'felony'},
    'bjs_kansas_jails': {'year': 2024, 'geography_name': 'Kansas'},
    'fbi_kansas_monthly': {'series_month': '2025-01', 'offense_group': 'violent'},
    'kdoc_population': {'snapshot_date': '2025-01-01', 'custody_measure': 'adult_population_total'},
    'wichita_monthly_features': {'snapshot_date': '2025-01-31', 'series_month': '2025-01', 'category': ''},
}


class RefreshWorkflow(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix='kfm-justice-workflow-')
        self.addCleanup(temp.cleanup)
        directory = Path(temp.name)
        self.store = directory / 'store'
        self.scratch = directory / 'staging'
        self.fixture_data = {key: [{**values, 'reported_count': 27}] for key, values in FIXTURES.items()}
        self.publications = {'checked_at': '2025-02-01T10:00:00+00:00', 'sources': {}}

    def editions(self, feed, _):
        return [pipeline.Edition('fixture', '2025', 'fixture', f'https://publisher.example/{feed}',
                                 'https://publisher.example/', 'publisher.example', 'json',
                                 lambda body, *_: json.loads(body))]

    def fetch(self, url, host, limit):
        data = self.fixture_data[url.rsplit('/', 1)[1]]
        body = pipeline.json_bytes(data)
        self.assertLess(len(body), limit)
        return body, {'source_url': url, 'retrieved_at': '2025-02-01T10:00:00+00:00'}

    def refresh(self):
        with (patch.object(pipeline, 'source_editions', side_effect=self.editions),
              patch.object(pipeline, 'fetch', side_effect=self.fetch),
              patch.object(pipeline.annual_watch, 'check', return_value=self.publications), redirect_stdout(io.StringIO())):
            return pipeline.refresh(self.store, self.scratch)

    def test_idempotent_refresh_and_corrected_release(self):
        self.assertEqual(set(self.refresh()['feeds'].values()), {'ready'})
        first = pipeline.verify_store(self.store)
        self.assertEqual(first['rows'], dict.fromkeys(FIXTURES, 1))
        self.refresh()
        self.assertEqual(pipeline.verify_store(self.store)['artifacts_verified'], len(FIXTURES))
        self.fixture_data['kbi_crime_index'][0]['reported_count'] = 99
        self.refresh()
        with closing(pipeline.read_only(self.store / pipeline.DATABASE)) as db:
            self.assertEqual(db.execute('SELECT reported_count FROM kbi_crime_index').fetchone()[0], 99)
            self.assertEqual(tuple(db.execute('SELECT count(*),sum(selected) FROM source_releases WHERE feed=?',
                                              ('kbi_crime_index',)).fetchone()), (2, 1))

    def test_one_bad_feed_does_not_erase_rows_or_block_other_updates(self):
        self.refresh()
        self.fixture_data['kbi_crime_index'] = []
        self.fixture_data['bjs_kansas_jails'][0]['reported_count'] = 44
        report = self.refresh()
        self.assertEqual(report['feeds']['kbi_crime_index'], 'stale')
        self.assertEqual(report['feeds']['bjs_kansas_jails'], 'ready')
        with closing(pipeline.read_only(self.store / pipeline.DATABASE)) as db:
            self.assertEqual(db.execute('SELECT reported_count FROM kbi_crime_index').fetchone()[0], 27)
            self.assertEqual(db.execute('SELECT reported_count FROM bjs_kansas_jails').fetchone()[0], 44)
            self.assertIsNotNone(db.execute('SELECT last_success_at FROM feed_status WHERE feed=?',
                                            ('kbi_crime_index',)).fetchone()[0])

    def test_copy_can_be_verified_offline_and_mismatched_artifact_is_rejected(self):
        self.refresh()
        copy = self.store.with_name('restored-copy')
        shutil.copytree(self.store, copy)
        self.assertEqual(pipeline.verify_store(copy), pipeline.verify_store(self.store))
        artifact = next((copy / 'sources').iterdir())
        artifact.write_bytes(b'tampered')
        with self.assertRaisesRegex(ValueError, 'artifact failed verification'):
            pipeline.verify_store(copy)

    def test_backup_requires_a_separate_volume(self):
        self.refresh()
        copy = self.store.with_name('restored-copy')
        shutil.copytree(self.store, copy)
        lock = copy / '.backup.lock'
        lock.touch()
        with self.assertRaisesRegex(ValueError, 'separate volumes'):
            pipeline.verify_backup(copy, self.store, lock)

    def test_watch_stores_candidates_without_changing_loaded_edition(self):
        self.refresh()
        self.publications['sources']['kbi_crime_index'] = {
            'status': 'candidate', 'checked': True, 'configured_year': 2025, 'newest_observed_year': 2026,
            'catalog_url': 'https://publisher.example/catalog', 'catalog_sha256': 'verified-catalog-hash',
            'evidence_url': 'https://publisher.example/2026.pdf', 'evidence_kind': 'crime_index_pdf',
            'detail': 'Review this edition.',
        }
        self.refresh()
        with closing(pipeline.read_only(self.store / pipeline.DATABASE)) as db:
            record = db.execute('SELECT status, evidence_url FROM annual_release_watch').fetchone()
            self.assertEqual([(2025,)], [tuple(row) for row in db.execute('SELECT year FROM kbi_crime_index')])
        self.assertEqual(('candidate', 'https://publisher.example/2026.pdf'), tuple(record))
