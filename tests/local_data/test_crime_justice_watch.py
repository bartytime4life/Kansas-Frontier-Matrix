"""Exercise the publication watcher with deterministic catalog fragments."""

import unittest
from urllib.error import HTTPError

from tools.local_data.crime_justice import annual_watch as watch


KBI = 'kbi_crime_index'
COURTS = 'kansas_criminal_dispositions'
BJS = 'bjs_kansas_jails'


def kbi(year, asset='/?kbi-file=18'):
    return (f'<h3>{year} Kansas Crime Index</h3>'
            f'<a data-kbi-download="Crime-Index-{year}.pdf" href="{asset}">Download</a>')


def courts(year):
    return (f'<a href="/KSCourts/media/KsCourts/Case%20Statistics/Annual%20Reports/{year}/'
            f'Table-of-Contents-for-Web-{year}.pdf">{year} Annual Report</a>')


def bjs(year):
    path = f'/library/publications/jail-inmates-{year}-statistical-tables'
    title = f'Jail Inmates in {year} – Statistical Tables'
    return f'<a href="{path}" aria-label="{title}"></a><h3><a href="{path}">{title}</a></h3>'


class AnnualWatchTests(unittest.TestCase):
    def setUp(self):
        self.catalogs = {KBI: kbi(2025), COURTS: courts(2026), BJS: bjs(2024)}
        self.requests = []

    def fetch(self, url, host, limit):
        feed = next(name for name, catalog in watch.CATALOGS.items() if catalog[0] == url)
        self.requests.append((feed, host, limit))
        value = self.catalogs[feed]
        if isinstance(value, Exception):
            raise value
        return value.encode(), {'media_type': 'text/html'}

    def check(self, configured_years=None):
        return watch.check(self.fetch, configured_years)['sources']

    def test_no_newer_editions_when_each_configured_edition_is_visible(self):
        results = self.check()
        self.assertEqual([name for name, _, _ in self.requests], [KBI, COURTS, BJS])
        self.assertTrue(all(limit == watch.MAX_CATALOG_BYTES for _, _, limit in self.requests))
        for feed, result in results.items():
            with self.subTest(feed=feed):
                self.assertEqual(result['status'], 'not_found')
                self.assertTrue(result['checked'])
                self.assertEqual(result['configured_year'], result['newest_observed_year'])
                self.assertTrue(result['evidence_url'].startswith('https://'))
                self.assertEqual(len(result['catalog_sha256']), 64)

    def test_candidates_expose_only_linked_official_evidence(self):
        self.catalogs[KBI] += kbi(2026, '/?kbi-file=19')
        self.catalogs[COURTS] += courts(2027)
        self.catalogs[BJS] += bjs(2025)
        results = self.check()
        self.assertEqual([row['status'] for row in results.values()], ['candidate'] * 3)
        self.assertEqual(results[KBI]['newest_observed_year'], 2026)
        self.assertEqual(results[COURTS]['evidence_kind'], 'annual_report_contents_pdf')
        self.assertIn('annex', results[COURTS]['detail'])
        self.assertEqual(results[BJS]['evidence_kind'], 'statistical_tables_publication')
        self.assertIn('comparable Kansas state table', results[BJS]['detail'])
        self.assertEqual(len(self.requests), 3)

    def test_does_not_treat_a_preliminary_bjs_release_as_the_final_series(self):
        self.catalogs[BJS] += ('<a href="/library/publications/jails-report-series-2025-preliminary">'
                               'Jails Report Series: 2025 Preliminary Data Release</a>')
        self.assertEqual(self.check()[BJS]['status'], 'not_found')

    def test_missing_wrong_host_or_ambiguous_links_are_unknown(self):
        self.catalogs[KBI] += kbi(2026, 'https://not-kbi.example/?kbi-file=19')
        self.catalogs[COURTS] = '<h1>Case Statistics</h1>'
        self.catalogs[BJS] += ('<a href="/library/publications/jail-inmates-2025-statistical-tables">'
                               'Jail Inmates in 2026 – Statistical Tables</a>')
        results = self.check()
        self.assertEqual([row['status'] for row in results.values()], ['unknown'] * 3)
        self.assertTrue(all(row['evidence_url'] is None for row in results.values()))

    def test_network_failure_is_isolated_and_configured_year_is_input(self):
        self.catalogs[KBI] = HTTPError(watch.CATALOGS[KBI][0], 503, 'test', None, None)
        results = self.check({COURTS: 2025})
        self.assertEqual(results[KBI]['status'], 'unknown')
        self.assertIn('HTTP 503', results[KBI]['detail'])
        self.assertEqual(results[COURTS]['status'], 'candidate')
        self.assertEqual(results[BJS]['status'], 'not_found')


if __name__ == '__main__':
    unittest.main()
