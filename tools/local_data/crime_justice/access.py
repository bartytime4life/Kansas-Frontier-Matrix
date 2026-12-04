#!/usr/bin/env python3
"""Explore Kansas crime and justice aggregates through a private CLI or browser."""

import argparse
from contextlib import closing
import csv
from dataclasses import dataclass
from datetime import date
from html import escape
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
from pathlib import Path
import re
import sqlite3
import sys
from urllib.parse import parse_qsl, urlencode, urlsplit


PORT = 8786
PAGE_ROWS = 100
MAX_ROWS = 5000


@dataclass(frozen=True)
class Dataset:
    table: str
    label: str
    title: str
    note: str
    columns: tuple[str, ...]
    order: str
    filters: tuple[tuple[str, str, str], ...]


# SQL identifiers and expressions are operator-defined. All user selections are values.
DATASETS = {
    'crime-index': Dataset(
        'kbi_crime_index', 'Crime index', 'Kansas Bureau of Investigation Crime Index',
        'Offenses reported by participating agencies, by calendar year. State totals include agencies outside '
        'the county aggregates. A dash marks an unavailable value. Check agency coverage before interpreting counts.',
        ('year', 'geography_name', 'estimated_population', 'index_offenses', 'index_rate_per_1000',
         'violent_offenses', 'property_offenses', 'reporting_coverage'),
        'year DESC, geography_level DESC, geography_name',
        (('year', 'Calendar year', 'year'), ('county', 'County name', 'geography_name COLLATE NOCASE'),
         ('scope', 'Scope', 'geography_level')),
    ),
    'courts': Dataset(
        'kansas_criminal_dispositions', 'Courts', 'Kansas Judicial Branch criminal dispositions',
        'Fiscal-year felony and misdemeanor dispositions. Trial verdicts and disposition counts are separate measures.',
        ('fiscal_year', 'scope', 'district', 'case_type', 'disposition_count', 'dismissals', 'guilty_pleas',
         'measurement_basis'),
        'fiscal_year DESC, district, case_type',
        (('year', 'Fiscal year', 'fiscal_year'), ('district', 'Judicial district', 'district'),
         ('case_type', 'Case type', 'case_type'), ('scope', 'Scope', 'scope')),
    ),
    'jails': Dataset(
        'bjs_kansas_jails', 'Local jails', 'Bureau of Justice Statistics Kansas local jails',
        'Statewide local-jail census measures. Midyear confinement is a count at a point in time. '
        'Annual admissions can include repeat bookings.',
        ('year', 'geography_name', 'confined_midyear', 'average_daily_population', 'annual_admissions',
         'incarceration_rate_per_100000'),
        'year DESC, geography_name',
        (('year', 'Census year', 'year'),),
    ),
    'fbi-monthly': Dataset(
        'fbi_kansas_monthly', 'FBI monthly crime', 'FBI Kansas monthly crime and reporting coverage',
        'Monthly offenses and clearances reported by participating agencies. Recent months may have very '
        'low or unavailable population coverage. Use the coverage column when comparing periods.',
        ('series_month', 'offense_group', 'reported_offenses', 'reported_clearances',
         'offenses_per_100000', 'population_coverage_percent'),
        'series_month DESC, offense_group',
        (('year', 'Calendar year', 'substr(series_month, 1, 4)'),
         ('month', 'Month', 'series_month'), ('offense_group', 'Offense group', 'offense_group COLLATE NOCASE')),
    ),
    'prisons': Dataset(
        'kdoc_population', 'Prisons', 'Kansas Department of Corrections population',
        'Statewide custody aggregates for the stated population date. The report generation date is shown separately.',
        ('snapshot_date', 'report_generated_date', 'custody_measure', 'count'),
        'snapshot_date DESC, custody_measure',
        (('year', 'Calendar year', 'substr(snapshot_date, 1, 4)'),
         ('snapshot_date', 'Population date', 'snapshot_date'),
         ('custody_measure', 'Custody measure', 'custody_measure COLLATE NOCASE')),
    ),
    'wichita': Dataset(
        'wichita_monthly_features', 'Wichita', 'Wichita rolling public-safety feature counts',
        'Features grouped by month and category within the city’s rolling window. Categories include crime '
        'and noncrime reports. A blank source category is shown as Unclassified. Window snapshots can overlap.',
        ('snapshot_date', 'series_month', 'category', 'feature_count', 'first_feature_date', 'last_feature_date'),
        'snapshot_date DESC, series_month DESC, category',
        (('year', 'Calendar year', 'substr(series_month, 1, 4)'), ('month', 'Month', 'series_month'),
         ('snapshot_date', 'Snapshot date', 'snapshot_date'), ('category', 'Category', 'category COLLATE NOCASE')),
    ),
}

CATALOG = {
    'crime-index': ('year', 'Calendar year', 'Statewide and county crime reported to KBI.'),
    'courts': ('fiscal_year', 'Fiscal year', 'Statewide and judicial district felony and misdemeanor dispositions.'),
    'jails': ('year', 'Census year', 'Kansas local-jail populations, admissions, and incarceration rate.'),
    'fbi-monthly': ('series_month', 'Reporting month', 'Kansas violent and property crime with participation coverage.'),
    'prisons': ('snapshot_date', 'Population date', 'Statewide prison and parole population measures.'),
    'wichita': ('series_month', 'Window month', 'Wichita rolling-window category counts, including noncrime reports.'),
}


def connect(path):
    path = path.resolve(strict=True)
    db = sqlite3.connect(path.as_uri() + '?mode=ro&immutable=1', uri=True, timeout=3)
    try:
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA query_only = ON')
        db.execute('PRAGMA trusted_schema = OFF')
    except sqlite3.Error:
        db.close()
        raise
    return db


def integer(value, lower, upper, label):
    if not re.fullmatch(r'[0-9]{1,6}', value) or not lower <= int(value) <= upper:
        raise ValueError(f'{label} must be between {lower} and {upper}')
    return int(value)


def filter_value(dataset, name, value, expression):
    if name == 'year':
        year = integer(value, 1800, 2100, 'Year')
        return str(year) if expression.startswith('substr(') else year
    if name == 'district':
        return integer(value, 1, 99, 'Judicial district')
    if name == 'case_type':
        if value not in {'felony', 'misdemeanor'}:
            raise ValueError('Case type must be felony or misdemeanor')
        return value
    if name == 'scope':
        options = ('state', 'county') if dataset.table == 'kbi_crime_index' else ('statewide', 'judicial_district')
        if value not in options:
            raise ValueError('Scope must be ' + ' or '.join(options))
        return value
    if name == 'month':
        if not re.fullmatch(r'[0-9]{4}-(0[1-9]|1[0-2])', value):
            raise ValueError('Month must use YYYY-MM')
        return value
    if name == 'snapshot_date':
        if not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', value):
            raise ValueError('The date filter must use YYYY-MM-DD')
        return date.fromisoformat(value).isoformat()
    if not value or len(value) > 80 or not all(c.isprintable() for c in value):
        raise ValueError('Filter text must contain 1 to 80 printable characters')
    if name == 'county' and not value.casefold().endswith(' county'):
        value += ' County'
    if name == 'custody_measure':
        value = '_'.join(value.split())
    return value


def fetch_rows(db, dataset, params):
    known = {name: expr for name, _, expr in dataset.filters}
    unknown = set(params) - known.keys() - {'limit'}
    if unknown:
        raise ValueError('Unsupported filter for this dataset: ' + ', '.join(sorted(unknown)))
    parameters = []
    predicates = []
    for name, expression in known.items():
        if value := params.get(name, '').strip():
            predicates.append(expression + ' = ?')
            parameters.append(filter_value(dataset, name, value, expression))
    where = (' WHERE ' + ' AND '.join(predicates)) if predicates else ''
    limit = integer(params.get('limit', str(PAGE_ROWS)), 1, MAX_ROWS, 'Row limit')
    cursor = db.execute(f'SELECT * FROM {dataset.table}{where} ORDER BY {dataset.order} LIMIT ?',
                        (*parameters, limit + 1))
    result = cursor.fetchall()
    return tuple(item[0] for item in cursor.description), result[:limit], len(result) > limit


def metadata(db):
    releases = db.execute('SELECT id, feed, period, period_basis, source_url, source_index_url, '
                          'retrieved_at, source_sha256, row_count '
                          'FROM source_releases WHERE selected = 1 ORDER BY feed, period DESC').fetchall()
    statuses = db.execute('SELECT feed, last_attempt_at, last_success_at, state, detail '
                          'FROM feed_status ORDER BY feed').fetchall()
    watch_exists = db.execute("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='annual_release_watch'").fetchone()
    watch = db.execute('SELECT * FROM annual_release_watch ORDER BY feed').fetchall() if watch_exists else ()
    return {'releases': [dict(row) for row in releases], 'feeds': [dict(row) for row in statuses],
            'annual_release_watch': [dict(row) for row in watch]}


def csv_text(fields, rows):
    def cell(value):
        if isinstance(value, str) and value.lstrip().startswith(('=', '+', '-', '@')):
            return "'" + value
        return value

    buffer = io.StringIO(newline='')
    writer = csv.writer(buffer)
    writer.writerow(fields)
    writer.writerows(tuple(cell(row[field]) for field in fields) for row in rows)
    return buffer.getvalue()


def display(value):
    if value is None:
        return '—'
    if isinstance(value, (int, float)):
        return f'{value:,}'
    return str(value)


def display_cell(field, value):
    if field in {'year', 'fiscal_year', 'district'} and isinstance(value, int):
        return str(value)
    if field == 'category' and value == '':
        return 'Unclassified'
    if field in {'custody_measure', 'measurement_basis', 'scope'} and isinstance(value, str):
        return value.replace('_', ' ').capitalize().replace('kdoc', 'KDOC')
    if field == 'reporting_coverage' and value:
        coverage = json.loads(value)
        return (f'{coverage["agencies_with_reported_months"]} of {coverage["listed_agencies"]} agencies '
                'with reported months')
    return display(value)


LABELS = {
    'geography_name': 'Geography', 'index_rate_per_1000': 'Index rate per 1,000',
    'incarceration_rate_per_100000': 'Jail rate per 100,000', 'offenses_per_100000': 'Offenses per 100,000',
    'population_coverage_percent': 'Population coverage %',
    'source_url': 'Retrieved file or query', 'source_index_url': 'Publisher data page',
    'catalog_url': 'Publisher catalog', 'evidence_url': 'Edition evidence',
}
LINK_TEXT = {'source_url': 'Retrieved source', 'source_index_url': 'Publisher page',
             'catalog_url': 'Search catalog', 'evidence_url': 'View evidence'}


def field_label(field):
    return LABELS.get(field, field.replace('_', ' ').capitalize())


CSS = '''
*{box-sizing:border-box}body{margin:0;background:#f5f7fa;color:#18283a;font:16px/1.55 system-ui,sans-serif}
main,nav{max-width:78rem;margin:auto;padding:1rem clamp(1rem,4vw,2.5rem)}
nav{display:flex;flex-wrap:wrap;gap:.35rem .9rem}header{background:#183253;color:#fff}header a{color:#e7f2ff}
a{color:#06447c;text-underline-offset:.18em}nav a{padding:.25rem .1rem}nav a[aria-current=page]{font-weight:750}
main h1{font-size:clamp(1.6rem,4vw,2.3rem);line-height:1.18;margin:.4em 0}h2{margin-top:1.6em}
form{display:flex;flex-wrap:wrap;align-items:end;gap:.8rem;padding:1rem;background:white;border:1px solid #b7c5d4;border-radius:.4rem}
label{display:grid;gap:.2rem;font-weight:620}input,select,button{font:inherit;padding:.42rem .55rem;min-height:2.45rem;border:1px solid #627891;border-radius:.3rem}
input{max-width:15rem}button{background:#183253;color:white;cursor:pointer}button:hover{background:#294b72}
table{border-collapse:collapse;width:100%;background:white}th,td{vertical-align:top;text-align:left;padding:.5rem .7rem;border:1px solid #c9d3df}
th{background:#e3eaf4}caption{text-align:left;font-weight:650;padding:.45rem 0}.scroll{overflow:auto}.muted{color:#385069}
.skip{position:absolute;left:-100rem}.skip:focus{left:1rem;top:1rem;background:white;color:black;padding:.4rem;z-index:1}
:focus-visible{outline:3px solid #bb5911;outline-offset:3px}footer{padding:1rem 0;color:#385069}
.coverage-note{background:#eef3fa;border-left:.3rem solid #46658b;padding:.8rem 1rem;margin:1.25rem 0}
.coverage-note h2,.coverage-note p{margin:.25rem 0}.coverage-note h2{font-size:1.1rem}
.catalog{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr));gap:.9rem;margin:1rem 0}
.dataset-card{padding:1rem;background:white;border:1px solid #b7c5d4;border-radius:.4rem}
.dataset-card h2,.dataset-card p{margin:0 0 .45rem}.dataset-card h2{font-size:1.17rem}
.dataset-card p:last-child{margin:0}.dataset-card .muted{font-size:.9rem}
'''


def page(title, body, active=''):
    navigation = [('overview', '/', 'Overview')]
    navigation += [(slug, f'/?dataset={slug}', item.label) for slug, item in DATASETS.items()]
    navigation.append(('sources', '/sources', 'Sources and refresh status'))
    links = ''.join(f'<a href="{path}"' + (' aria-current="page"' if slug == active else '') + f'>{label}</a>'
                    for slug, path, label in navigation)
    return ('<!doctype html><html lang="en"><head><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width, initial-scale=1">'
            f'<title>{escape(title)} · KFM Crime and Justice</title><style>{CSS}</style></head><body>'
            '<a class="skip" href="#content">Skip to content</a>'
            f'<header><nav aria-label="Dataset navigation">{links}</nav></header>'
            f'<main id="content">{body}<footer>KFM Crime and Justice · private dev workspace</footer></main></body></html>')


def fbi_coverage_note(db):
    rows = db.execute('''SELECT series_month, count(reported_offenses), count(population_coverage_percent),
                        min(population_coverage_percent), max(population_coverage_percent)
                        FROM fbi_kansas_monthly GROUP BY series_month ORDER BY series_month DESC''').fetchall()
    if not rows:
        return ''
    latest = rows[0]
    if latest[1] == 0:
        summary = f'{latest[0]} has no Kansas offense counts in either series.'
    elif latest[1] == 1:
        summary = f'{latest[0]} has Kansas offense counts in only one series.'
    else:
        summary = f'The latest reporting month is {latest[0]}.'
    measured = next((row for row in rows if row[1] and row[2]), None)
    if measured:
        month, _, count, low, high = measured
        coverage = f'{low:.2f}%' if low == high else f'{low:.2f}%–{high:.2f}%'
        scope = 'in both series' if count == 2 else 'in one series'
        summary += f' Kansas population coverage for {month} was {coverage} {scope}.'
    return ('<aside class="coverage-note" aria-labelledby="fbi-coverage">'
            '<h2 id="fbi-coverage">FBI reporting coverage</h2>'
            f'<p>{escape(summary)} <a href="/?dataset=fbi-monthly">See coverage by month</a>.</p></aside>')


def overview_page(db):
    tables = {row[0] for row in db.execute("SELECT name FROM sqlite_schema WHERE type='table'")}
    states = dict(db.execute('SELECT feed,state FROM feed_status'))
    labels = {'ready': 'Validated', 'stale': 'Showing last valid data', 'unavailable': 'Unavailable'}
    cards = []
    for slug, (period, unit, description) in CATALOG.items():
        dataset = DATASETS[slug]
        state = labels.get(states.get(dataset.table), 'Awaiting first check')
        span = 'No records loaded'
        if dataset.table in tables:
            first, last, count = db.execute(f'SELECT min({period}), max({period}), count(*) FROM {dataset.table}').fetchone()
            if count:
                dates = str(first) if first == last else f'{first} to {last}'
                span = f'{unit} {dates} · {count:,} ' + ('row' if count == 1 else 'rows')
        cards.append(f'<article class="dataset-card"><h2><a href="/?dataset={slug}">'
                     f'{escape(dataset.label)}</a></h2><p>{escape(description)}</p>'
                     f'<p class="muted">{escape(span)}</p><p class="muted">{state}</p></article>')
    note = fbi_coverage_note(db) if DATASETS['fbi-monthly'].table in tables else ''
    return page('Overview', '<h1>Kansas Crime and Justice</h1>'
                '<p>Choose a dataset to filter records and export CSV or JSON. '
                '<a href="/sources">Check publisher releases and refresh status</a>.</p>'
                f'{note}<section class="catalog" aria-label="Datasets">{"".join(cards)}</section>', 'overview')


def html_table(title, columns, rows, *, links=False):
    heading = ''.join(f'<th scope="col">{escape(field_label(field))}</th>' for field in columns)
    output = []
    for row in rows:
        values = []
        for field in columns:
            value = row[field]
            if links and field in LINK_TEXT and value and urlsplit(value).scheme == 'https':
                rendered = f'<a href="{escape(value, quote=True)}" rel="noreferrer">{LINK_TEXT[field]}</a>'
            else:
                rendered = escape(display_cell(field, value))
            values.append(f'<td>{rendered}</td>')
        output.append('<tr>' + ''.join(values) + '</tr>')
    return (f'<div class="scroll" role="region" aria-label="{escape(title, quote=True)}" tabindex="0">'
            f'<table><caption>{escape(title)}</caption><thead><tr>{heading}</tr></thead>'
            '<tbody>' + ''.join(output) + '</tbody></table></div>')


def dataset_page(slug, dataset, params, fields, rows, truncated):
    controls = []
    for name, label, _ in dataset.filters:
        choice = params.get(name, '')
        if name == 'scope' or name == 'case_type':
            if name == 'case_type':
                options = ('felony', 'misdemeanor')
            elif slug == 'crime-index':
                options = ('state', 'county')
            else:
                options = ('statewide', 'judicial_district')
            menu = ['<option value="">All</option>']
            for option in options:
                selected = ' selected' if option == choice else ''
                menu.append(f'<option value="{option}"{selected}>{field_label(option)}</option>')
            control = f'<select name="{name}">{"".join(menu)}</select>'
        else:
            kind = {'month': 'month', 'snapshot_date': 'date', 'year': 'number', 'district': 'number'}.get(name, 'text')
            value = escape(choice, quote=True)
            control = f'<input type="{kind}" name="{name}" maxlength="80" value="{value}">'
        controls.append(f'<label>{escape(label)}{control}</label>')
    links = urlencode({'dataset': slug, **params})
    columns = tuple(field for field in dataset.columns if field in fields)
    count = f'{len(rows):,} shown'
    limit = int(params.get('limit', PAGE_ROWS))
    more = ''
    if truncated and limit < MAX_ROWS:
        increased = min(limit * 2, MAX_ROWS)
        next_query = urlencode({'dataset': slug, **params, 'limit': increased})
        more = f' · <a href="/?{escape(next_query, quote=True)}#dataset-results">Show up to {increased:,} rows</a>'
    elif truncated:
        count += ' · Results capped. Refine the filters.'
    table = html_table(dataset.label + ' results', columns, rows) if rows else '<p>No matching records.</p>'
    return page(dataset.label, f'<h1>{escape(dataset.title)}</h1><p>{escape(dataset.note)}</p>'
                f'<form action="/#dataset-results" method="get"><input type="hidden" name="dataset" value="{slug}">'
                + ''.join(controls) +
                f'<label>Row limit<input type="number" name="limit" min="1" max="{MAX_ROWS}" value="{limit}"></label>'
                f'<button>Apply filters</button><a href="/?dataset={slug}#dataset-results">Clear filters</a></form>'
                '<section id="dataset-results" tabindex="-1" aria-label="Dataset results">'
                f'<p class="muted">{count}{more} · <a href="/download.csv?{escape(links, quote=True)}">Download CSV</a>'
                f' · <a href="/data.json?{escape(links, quote=True)}">View JSON</a></p>{table}</section>', slug)


def sources_page(records):
    status = html_table('Feed refresh status', ('feed', 'state', 'last_attempt_at', 'last_success_at', 'detail'),
                        records['feeds'])
    releases = html_table('Selected source releases', ('feed', 'period', 'period_basis', 'row_count', 'retrieved_at',
                                                        'source_index_url', 'source_url'), records['releases'], links=True)
    watch_labels = {'candidate': 'Review available', 'not_found': 'No newer edition found', 'unknown': 'Check inconclusive'}
    feed_labels = {item.table: item.label for item in DATASETS.values()}
    checks = [{**row, 'feed': feed_labels.get(row['feed'], row['feed']), 'status': watch_labels[row['status']]}
              for row in records['annual_release_watch']]
    watch = html_table('Annual edition checks', ('feed', 'configured_year', 'newest_observed_year', 'status',
                                                 'checked_at', 'catalog_url', 'evidence_url', 'detail'),
                       checks, links=True) if checks else '<p>Publication checks start with the next refresh.</p>'
    return page('Sources and refresh status', '<h1>Sources and refresh status</h1>' + status +
                '<h2 id="release-watch">Annual publication watch</h2>'
                '<p>Potential new editions appear here for review before they are loaded.</p>' + watch +
                releases, 'sources')


class Handler(BaseHTTPRequestHandler):
    def respond(self, status, media_type, text, *, extra=()):
        payload = text.encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', media_type + '; charset=utf-8')
        self.send_header('Content-Length', str(len(payload)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'")
        for name, value in extra:
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        port = self.server.server_port
        host = self.headers.get('Host', '').lower()
        if host not in {f'127.0.0.1:{port}', f'localhost:{port}', 'localhost', '127.0.0.1'}:
            self.respond(HTTPStatus.FORBIDDEN, 'text/plain', 'Use the loopback address.\n')
            return
        try:
            if len(self.path) > 2048:
                raise ValueError('Query is too long')
            url = urlsplit(self.path)
            pairs = parse_qsl(url.query, keep_blank_values=True, max_num_fields=12)
            params = dict(pairs)
            if len(params) != len(pairs):
                raise ValueError('Each filter may be sent once')
            if url.path in {'/sources', '/healthz'}:
                if params:
                    raise ValueError('This page does not accept filters')
                with closing(connect(self.server.database)) as db:
                    records = metadata(db)
                if url.path == '/healthz':
                    self.respond(HTTPStatus.OK, 'application/json', json.dumps({'status': 'ok'}))
                else:
                    self.respond(HTTPStatus.OK, 'text/html', sources_page(records))
                return
            if url.path not in {'/', '/download.csv', '/data.json'}:
                self.respond(HTTPStatus.NOT_FOUND, 'text/plain', 'Page not found.\n')
                return
            if url.path == '/' and not params:
                with closing(connect(self.server.database)) as db:
                    content = overview_page(db)
                self.respond(HTTPStatus.OK, 'text/html', content)
                return
            slug = params.pop('dataset', 'crime-index')
            if slug not in DATASETS:
                raise ValueError('Choose a supported dataset')
            dataset = DATASETS[slug]
            with closing(connect(self.server.database)) as db:
                fields, rows, truncated = fetch_rows(db, dataset, params)
            if url.path == '/download.csv':
                self.respond(HTTPStatus.OK, 'text/csv', csv_text(fields, rows),
                             extra=(('Content-Disposition', f'attachment; filename="kfm-{slug}.csv"'),
                                    ('X-Result-Truncated', str(truncated).lower())))
            elif url.path == '/data.json':
                self.respond(HTTPStatus.OK, 'application/json', json.dumps({
                    'dataset': slug, 'truncated': truncated, 'rows': [dict(row) for row in rows],
                }))
            else:
                self.respond(HTTPStatus.OK, 'text/html', dataset_page(slug, dataset, params, fields, rows, truncated))
        except ValueError as error:
            self.respond(HTTPStatus.BAD_REQUEST, 'text/html', page('Invalid filter',
                         f'<h1>Invalid filter</h1><p>{escape(str(error))}</p><p><a href="/">Return to data</a></p>'))
        except (OSError, sqlite3.Error):
            self.respond(HTTPStatus.SERVICE_UNAVAILABLE, 'text/html', page('Data unavailable',
                         '<h1>Data unavailable</h1><p>Check the latest pipeline run and try again.</p>'))

    def log_message(self, format, *args):
        # Avoid storing local search filters in the system journal.
        return


def serve(database, port):
    with ThreadingHTTPServer(('127.0.0.1', port), Handler) as server:
        server.database = database
        print(f'KFM Crime and Justice at http://127.0.0.1:{server.server_port}', flush=True)
        server.serve_forever()


def args_parser():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--database', type=Path, required=True, help='Read-only operational SQLite path')
    actions = parser.add_subparsers(dest='action', required=True)
    query = actions.add_parser('query', help='Filter and export one dataset')
    query.add_argument('dataset', choices=DATASETS)
    query.add_argument('--format', choices=('table', 'csv', 'json'), default='table')
    query.add_argument('--limit', default=str(PAGE_ROWS), help='Rows to return (1–5000)')
    filters = dict.fromkeys(name for dataset in DATASETS.values() for name, _, _ in dataset.filters)
    for name in filters:
        query.add_argument('--' + name.replace('_', '-'), dest=name, help=field_label(name))
    actions.add_parser('sources', help='Show selected releases and feed refresh status as JSON')
    browser = actions.add_parser('serve', help='Serve the browse interface on 127.0.0.1')
    browser.add_argument('--port', default=str(PORT), help='Loopback port')
    return parser


def main():
    parser = args_parser()
    args = parser.parse_args()
    try:
        if args.action == 'serve':
            serve(args.database, integer(args.port, 1, 65535, 'Port'))
            return
        with closing(connect(args.database)) as db:
            if args.action == 'sources':
                print(json.dumps(metadata(db), indent=2))
                return
            dataset = DATASETS[args.dataset]
            params = {key: value for key, value in vars(args).items()
                      if key not in {'action', 'database', 'dataset', 'format'} and value is not None}
            fields, rows, truncated = fetch_rows(db, dataset, params)
        if args.format == 'json':
            print(json.dumps({'dataset': args.dataset, 'truncated': truncated, 'rows': [dict(row) for row in rows]}, indent=2))
        elif args.format == 'csv':
            print(csv_text(fields, rows), end='')
        else:
            columns = tuple(field for field in dataset.columns if field in fields)
            if not rows:
                print('No matching records.')
            else:
                grid = [list(map(field_label, columns)),
                        *[[display_cell(field, row[field]) for field in columns] for row in rows]]
                widths = [max(map(len, values)) for values in zip(*grid, strict=True)]
                for line in grid:
                    print('  '.join(value.ljust(width) for value, width in zip(line, widths, strict=True)).rstrip())
        if truncated and args.format != 'json':
            print('Results capped. Refine the filters or raise --limit.', file=sys.stderr)
    except (OSError, ValueError, sqlite3.Error) as error:
        parser.exit(2, f'kfm-crime-justice: {error}\n')
    except KeyboardInterrupt:
        return


if __name__ == '__main__':
    main()
