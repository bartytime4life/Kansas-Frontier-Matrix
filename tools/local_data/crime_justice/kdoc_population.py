"""Read statewide custody and parole aggregates from KDOC's adult population report."""
from datetime import date, timedelta
from html.parser import HTMLParser
import re
from urllib.parse import unquote, urljoin, urlsplit


INDEX = 'https://www.doc.ks.gov/publications/publications/population-report'
HOST = 'www.doc.ks.gov'
HEADER = re.compile(r'^\s*(\d{1,2})/(\d{1,2})/(\d{4})\s+[\d:]+\s+KANSAS DEPARTMENT OF CORRECTIONS\s+PGM - ISR0333\s+PAGE\s+([12])\s*$', re.M)
LINK = re.compile(r'/publications/pop/POP (\d{2})-(\d{2})-(\d{4})\.pdf/view')
CUSTODY = {
    'TOTAL (KDOC & NON-KDOC FACILITIES)': 'adult_population_total',
    'SUBTOTAL: KDOC FACILITIES': 'in_kdoc_facilities',
    'SUBTOTAL: NON-KDOC FACILITIES': 'in_non_kdoc_facilities',
}
PAROLE = {
    'IN-STATE CASELOAD TOTAL': 'parole_in_state_caseload',
    'OUT-OF-STATE CASELOAD TOTAL': 'parole_out_of_state_caseload',
    'ABSCONDER WARRANTS TOTAL': 'parole_absconder_warrants',
    'TOTAL': 'parole_total',
}


def discover(body, today):
    """Locate the recent editions linked on KDOC's current report page."""
    editions = {}

    class Links(HTMLParser):
        def handle_starttag(self, tag, attributes):
            if tag != 'a' or not (href := dict(attributes).get('href')):
                return
            url = urljoin(INDEX, href)
            parts = urlsplit(url)
            match = LINK.fullmatch(unquote(parts.path))
            if match is None:
                return
            if parts.scheme != 'https' or parts.netloc != HOST or parts.query or parts.fragment:
                raise ValueError('Unexpected KDOC population report URL')
            month, day, year = map(int, match.groups())
            when = date(year, month, day)
            if today - timedelta(days=13) <= when <= today:
                if when in editions and editions[when] != url:
                    raise ValueError('Duplicate KDOC population report date')
                editions[when] = url

    Links().feed(body.decode('utf-8'))
    if not editions or max(editions) < today - timedelta(days=5):
        raise ValueError('KDOC index does not show a current population report')
    return [(when.isoformat(), url) for when, url in sorted(editions.items())[-8:]]


def current_count(text, label, parole=False):
    matches = re.findall(r'^\s*' + re.escape(label) + r'\s{2,}(\S[^\n]*)$', text, re.M)
    if len(matches) != 1:
        raise ValueError(f'Missing or ambiguous KDOC total: {label}')
    cells = matches[0].split()
    prefix = cells[:3]
    if (len(cells) != 16 or (parole and prefix != ['----'] * 3)
            or any(re.fullmatch(r'[0-9]+', cell) is None for cell in cells[3:] if parole)
            or (not parole and any(re.fullmatch(r'[0-9]+', cell) is None for cell in cells))):
        raise ValueError(f'Unexpected KDOC cells for {label}')
    male, female, total = map(int, cells[3:6])
    if male + female != total:
        raise ValueError(f'KDOC population total does not reconcile: {label}')
    return total


def parse(layout, edition):
    pages = layout.split('\f')
    snapshot = date.fromisoformat(edition)
    if len(pages) < 2:
        raise ValueError('KDOC population report is missing required pages')
    generated = []
    for number in (1, 2):
        page = pages[number - 1]
        matches = HEADER.findall(page)
        if len(matches) != 1 or matches[0][3] != str(number):
            raise ValueError('Unexpected KDOC population report header')
        month, day, year = map(int, matches[0][:3])
        generated.append(date(year, month, day))
        observed = re.search(r'-{3}\s*(\d{2}) (\d{2}) (\d{4})\s*-{3}', page)
        if observed is None:
            raise ValueError('Missing KDOC current as-of date')
        month, day, year = map(int, observed.groups())
        if date(year, month, day) != snapshot:
            raise ValueError('KDOC report date disagrees with its index entry')
    if generated[0] != generated[1] or not 0 <= (generated[0] - snapshot).days <= 7:
        raise ValueError('Inconsistent KDOC generation date')
    prison_page = pages[0].split('KDOC FACILITIES:', 1)[0]
    _, header, parole_page = pages[1].partition('PAROLE POPULATION')
    if not header:
        raise ValueError('Missing KDOC parole population section')
    parole_page = parole_page.split('***PRE-REVOCATION CASES ARE INCLUDED', 1)[0]
    counts = {name: current_count(prison_page, label) for label, name in CUSTODY.items()}
    counts.update({name: current_count(parole_page, label, parole=True) for label, name in PAROLE.items()})
    if counts['in_kdoc_facilities'] + counts['in_non_kdoc_facilities'] != counts['adult_population_total']:
        raise ValueError('KDOC facility totals do not reconcile')
    if sum(counts[name] for name in PAROLE.values() if name != 'parole_total') != counts['parole_total']:
        raise ValueError('KDOC parole totals do not reconcile')
    return [{'snapshot_date': edition, 'report_generated_date': generated[0].isoformat(), 'state': 'KS',
             'custody_measure': name, 'count': value} for name, value in counts.items()]
