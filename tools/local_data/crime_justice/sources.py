"""Read and normalize bounded official source artifacts."""
import csv
from datetime import datetime, timezone
import hashlib
from html.parser import HTMLParser
import io
import json
import re
import resource
import subprocess
import tempfile
from urllib.parse import urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


KBI_INDEX = 'https://www.kbi.ks.gov/information-center/statistics/crime-statistics-by-year/'
BJS_CSV = 'https://bjs.ojp.gov/document/ji24stt02.csv'
MAX_BYTES = 8 * 1024**2
MAX_PDF_TEXT_BYTES = 16 * 1024**2


def sha(body):
    return hashlib.sha256(body).hexdigest()


def json_bytes(value):
    return (json.dumps(value, sort_keys=True, indent=2, allow_nan=False) + '\n').encode()


def check_url(url, host):
    parts = urlsplit(url)
    if parts.scheme != 'https' or parts.netloc != host:
        raise ValueError(f'Unexpected publisher URL: {url}')


def fetch(url, host, limit=MAX_BYTES):
    check_url(url, host)

    class OfficialRedirect(HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            check_url(newurl, host)
            return super().redirect_request(req, fp, code, msg, headers, newurl)

    request = Request(url, headers={'User-Agent': 'KFM archive research/1.0'})
    with build_opener(OfficialRedirect()).open(request, timeout=30) as response:
        body = response.read(limit + 1)
        if not body or len(body) > limit:
            raise ValueError(f'Publisher response outside byte budget: {url}')
        return body, {'source_url': response.geturl(), 'media_type': response.headers.get_content_type(),
                      'etag': response.headers.get('ETag'), 'last_modified': response.headers.get('Last-Modified'),
                      'retrieved_at': datetime.now(timezone.utc).isoformat()}


def crime_report_url(year):
    class Downloads(HTMLParser):
        def __init__(self):
            super().__init__()
            self.matches = set()

        def handle_starttag(self, tag, attributes):
            link = dict(attributes)
            if tag == 'a' and link.get('data-kbi-download') == f'Crime-Index-{year}.pdf':
                self.matches.add(urljoin(KBI_INDEX, link['href']))

    index, _ = fetch(KBI_INDEX, 'www.kbi.ks.gov', 512 * 1024)
    downloads = Downloads()
    downloads.feed(index.decode('utf-8'))
    if len(downloads.matches) != 1:
        raise ValueError(f'Expected one KBI Crime Index download for {year}')
    return downloads.matches.pop()


def pdf_layout(path):
    def cap_output():
        resource.setrlimit(resource.RLIMIT_FSIZE, (MAX_PDF_TEXT_BYTES, MAX_PDF_TEXT_BYTES))

    with tempfile.TemporaryFile() as layout, tempfile.TemporaryFile() as diagnostics:
        subprocess.run(['pdftotext', '-enc', 'UTF-8', '-layout', str(path), '-'],
                       stdout=layout, stderr=diagnostics, check=True, timeout=30, preexec_fn=cap_output)
        if not 0 < layout.tell() < MAX_PDF_TEXT_BYTES:
            raise ValueError(f'PDF text outside byte budget: {path.name}')
        layout.seek(0)
        return layout.read().decode('utf-8')


def parse_jails(body, year):
    table = list(csv.reader(io.StringIO(body.decode('cp1252'))))
    if not any(row and row[0].startswith('Table 2. Persons held in jail at midyear')
               and row[0].endswith(f'by state, {year}') for row in table):
        raise ValueError('Unexpected BJS jail release title')
    columns = ['Confined population/a', 'Average daily population/b', 'Annual admissions/c',
               'Jail incarceration rate per 100,000 U.S. residents/d']
    if sum(row[2:6] == columns for row in table) != 1:
        raise ValueError('Unexpected BJS jail table headers')
    matches = [row[2:6] for row in table if len(row) >= 6 and row[:2] == ['', 'Kansas']]
    if len(matches) != 1:
        raise ValueError('Expected one Kansas jail row')
    counts = [int(value.replace(',', '')) if re.fullmatch(r'[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+', value) else None
              for value in matches[0]]
    if any(value is None for value in counts):
        raise ValueError('Kansas jail row contains an unreviewed published marker')
    names = ['confined_midyear', 'average_daily_population', 'annual_admissions', 'incarceration_rate_per_100000']
    return [{'year': year, 'geography_level': 'state', 'geography_name': 'Kansas', 'source_table': 2,
             **dict(zip(names, counts, strict=True))}]


def store_table(db, table, rows):
    fields = list(rows[0])
    if not all(re.fullmatch(r'[a-z][a-z0-9_]*', name) for name in (table, *fields)):
        raise ValueError('Invalid SQLite identifier')
    if not all(set(row) == set(fields) for row in rows):
        raise ValueError(f'Column drift in {table}')
    types = {int: 'INTEGER', float: 'REAL', str: 'TEXT', dict: 'TEXT', list: 'TEXT'}
    schema = []
    for field in fields:
        domain = {types[type(row[field])] for row in rows if row[field] is not None}
        if len(domain) > 1 and domain != {'INTEGER', 'REAL'}:
            raise ValueError(f'Mixed values for {table}.{field}')
        sql_type = 'REAL' if 'REAL' in domain else next(iter(domain), 'TEXT')
        schema.append(f'"{field}" {sql_type}')
    db.execute(f'CREATE TABLE "{table}" ({", ".join(schema)}) STRICT')
    placeholders = ','.join('?' for _ in fields)
    db.executemany(f'INSERT INTO "{table}" VALUES ({placeholders})',
                   ([json_bytes(row[key]).decode().strip() if isinstance(row[key], (dict, list)) else row[key]
                     for key in fields] for row in rows))
