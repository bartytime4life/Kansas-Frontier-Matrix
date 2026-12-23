"""Discover new editions in official crime and justice publication catalogs."""

from collections import defaultdict
from datetime import datetime, timezone
import hashlib
from html.parser import HTMLParser
import re
from urllib.parse import parse_qs, unquote, urljoin, urlsplit


MAX_CATALOG_BYTES = 512 * 1024
CATALOGS = {
    'kbi_crime_index': (
        'https://www.kbi.ks.gov/information-center/statistics/crime-statistics-by-year/',
        2025, 'crime_index_pdf', 'Confirm the PDF layout, scope, and published totals.'),
    'kansas_criminal_dispositions': (
        'https://www.kscourts.gov/Cases-Decisions/Case-Statistics',
        2026, 'annual_report_contents_pdf', 'Confirm the criminal dispositions annex in the annual report.'),
    'bjs_kansas_jails': (
        'https://bjs.ojp.gov/library/publications/list?page=0&series_filter=Jail+Inmates'
        '&sort_by=field_date_published_value&sort_order=DESC',
        2024, 'statistical_tables_publication', 'Confirm a comparable Kansas state table in the published report.'),
}
KBI_FILE = re.compile(r'Crime-Index-(20[0-9]{2})\.pdf', re.I)
KBI_TITLE = re.compile(r'(20[0-9]{2}) Kansas Crime Index', re.I)
COURT_TITLE = re.compile(r'(?:(?:FY|Fiscal Year) )?(20[0-9]{2}) Annual Report', re.I)
COURT_FILE = re.compile(
    r'/KSCourts/media/KsCourts/Case Statistics/Annual Reports/(20[0-9]{2})/'
    r'Table-of-Contents-for-web-\1\.pdf', re.I)
BJS_TITLE = re.compile(r'Jail Inmates in (20[0-9]{2})\s*[-–—]\s*Statistical Tables', re.I)
BJS_PAGE = re.compile(r'/library/publications/jail-inmates-(20[0-9]{2})-statistical-tables/?')


class _Catalog(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
        self.headings = []
        self._link = None
        self._heading = None

    def handle_starttag(self, tag, attrs):
        if tag == 'a':
            self._link = (dict(attrs), [])
        elif re.fullmatch(r'h[1-6]', tag):
            self._heading = (tag, [])

    def handle_data(self, data):
        if self._link is not None:
            self._link[1].append(data)
        if self._heading is not None:
            self._heading[1].append(data)

    def handle_endtag(self, tag):
        if tag == 'a' and self._link is not None:
            attrs, label = self._link
            self.links.append((attrs, ' '.join(''.join(label).split())))
            self._link = None
        elif self._heading is not None and tag == self._heading[0]:
            self.headings.append(' '.join(''.join(self._heading[1]).split()))
            self._heading = None


def _catalog_editions(feed, catalog_url, body):
    parser = _Catalog()
    parser.feed(body.decode('utf-8-sig'))
    parser.close()
    host = urlsplit(catalog_url).netloc
    observed = set()
    matches = defaultdict(set)
    if feed == 'kbi_crime_index':
        observed.update(int(m[1]) for label in parser.headings if (m := KBI_TITLE.fullmatch(label)))
    for attrs, label in parser.links:
        if feed == 'kbi_crime_index':
            edition = KBI_FILE.fullmatch(attrs.get('data-kbi-download') or '')
            years = {int(edition[1])} if edition else set()
        else:
            title = COURT_TITLE if feed == 'kansas_criminal_dispositions' else BJS_TITLE
            labels = (label, ' '.join((attrs.get('aria-label') or '').split()))
            years = {int(m[1]) for text in labels if (m := title.fullmatch(text))}
        if not years:
            continue
        observed.update(years)
        href = attrs.get('href') or ''
        try:
            url = urljoin(catalog_url, href)
            parts = urlsplit(url)
        except ValueError:
            continue
        if not href or parts.scheme != 'https' or parts.netloc != host:
            continue
        path = unquote(parts.path)
        if feed == 'kbi_crime_index':
            file_id = parse_qs(parts.query).get('kbi-file', [])
            if path.lower().endswith('.pdf') or (len(file_id) == 1 and file_id[0].isdigit()):
                matches[next(iter(years))].add(url)
        else:
            asset = COURT_FILE if feed == 'kansas_criminal_dispositions' else BJS_PAGE
            if (link := asset.fullmatch(path)) and years == {int(link[1])}:
                matches[int(link[1])].add(url)
    return observed, matches


def _check_source(fetch, feed, catalog, configured_year):
    catalog_url, _, kind, review = catalog
    result = {'status': 'unknown', 'checked': False, 'configured_year': configured_year,
              'newest_observed_year': None, 'catalog_url': catalog_url, 'catalog_sha256': None,
              'evidence_url': None, 'evidence_kind': kind, 'detail': ''}
    try:
        body, receipt = fetch(catalog_url, urlsplit(catalog_url).netloc, MAX_CATALOG_BYTES)
        if not 0 < len(body) <= MAX_CATALOG_BYTES or receipt.get('media_type') not in {'text/html', 'application/xhtml+xml'}:
            raise ValueError('Expected a bounded HTML catalog')
        result['catalog_sha256'] = hashlib.sha256(body).hexdigest()
        observed, matches = _catalog_editions(feed, catalog_url, body)
    except OSError as error:
        code = getattr(error, 'code', None)
        cause = f'HTTP {code}' if type(code) is int else type(error).__name__
        result['detail'] = f'Catalog retrieval failed ({cause}).'
        return result
    except ValueError:
        result['detail'] = 'The official catalog did not return recognizable bounded HTML.'
        return result

    newest = max(observed, default=None)
    result['newest_observed_year'] = newest
    if newest is not None and newest >= configured_year and len(matches.get(newest, set())) != 1:
        result['detail'] = 'The catalog lists an edition without a single recognizable official link.'
        return result
    if newest is not None and newest > configured_year:
        result.update(status='candidate', checked=True, evidence_url=next(iter(matches[newest])),
                      detail=f'A newer edition is listed. {review}')
    elif configured_year in matches and len(matches[configured_year]) == 1:
        result.update(status='not_found', checked=True, evidence_url=next(iter(matches[configured_year])),
                      detail='The configured edition is listed. The checked catalog has no newer matching edition.')
    else:
        result['detail'] = 'The configured edition could not be identified in the catalog.'
    return result


def check(fetch, configured_years=None):
    """Inspect official catalog metadata without downloading or admitting data releases."""
    configured_years = {} if configured_years is None else configured_years
    return {'checked_at': datetime.now(timezone.utc).isoformat(), 'sources': {
        feed: _check_source(fetch, feed, catalog, configured_years.get(feed, catalog[1]))
        for feed, catalog in CATALOGS.items()
    }}
