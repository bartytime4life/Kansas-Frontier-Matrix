"""Normalize Kansas monthly aggregates from FBI Crime Data Explorer."""

from dataclasses import dataclass
from datetime import date, datetime
import json
import math
import re
from urllib.parse import urlencode
from zoneinfo import ZoneInfo


TABLE = 'fbi_ks_crime_monthly'
SOURCE_HOST = 'cde.ucr.cjis.gov'
SOURCE_INDEX = f'https://{SOURCE_HOST}/LATEST/webapp/'
MAX_BYTES = 1024 * 1024
WINDOW_MONTHS = 36
GROUP_CODES = {'violent': 'V', 'property': 'P'}


def _month_number(month):
    if not re.fullmatch(r'[0-9]{4}-(?:0[1-9]|1[0-2])', month):
        raise ValueError(f'Expected YYYY-MM, received {month!r}')
    year, number = map(int, month.split('-'))
    return year * 12 + number - 1


def _month_label(number):
    year, month = divmod(number, 12)
    return f'{year:04d}-{month + 1:02d}'


def _api_month(month):
    return f'{month[5:]}-{month[:4]}'


@dataclass(frozen=True)
class Request:
    offense_group: str
    start_month: str
    end_month: str

    def __post_init__(self):
        start, end = map(_month_number, (self.start_month, self.end_month))
        if self.offense_group not in GROUP_CODES or not 0 <= end - start < WINDOW_MONTHS:
            raise ValueError('Expected an approved FBI offense group and a window of 1 to 36 months')

    @property
    def url(self):
        query = urlencode({'from': _api_month(self.start_month), 'to': _api_month(self.end_month), 'type': 'counts'})
        return f'https://{SOURCE_HOST}/LATEST/summarized/state/KS/{GROUP_CODES[self.offense_group]}?{query}'


def source_requests(today: date | None = None):
    """Request both statewide groups through the most recent closed calendar month."""
    today = today or datetime.now(ZoneInfo('America/Chicago')).date()
    end = today.year * 12 + today.month - 2
    start = end - WINDOW_MONTHS + 1
    return tuple(Request(group, _month_label(start), _month_label(end)) for group in GROUP_CODES)


def _object(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError('Duplicate key in FBI response')
    return result


def _get(document, *path):
    value = document
    for key in path:
        if not isinstance(value, dict) or key not in value:
            raise ValueError(f"Missing FBI field {'.'.join(path)}")
        value = value[key]
    return value


def _metric(value, *, integer, maximum=None):
    if value is None:
        return None
    if (type(value) not in ((int,) if integer else (int, float)) or value < 0
            or (type(value) is float and not math.isfinite(value))
            or (maximum is not None and value > maximum)):
        raise ValueError('Invalid FBI numeric value')
    return value if integer else float(value)


def _ratio(count, population, published, factor):
    if published is not None and (count is None or not population
                                  or abs(published - factor * count / population) > 0.00501):
        raise ValueError('FBI published rate or coverage does not reconcile with its counts')


def parse(body: bytes, request: Request) -> list[dict]:
    """Validate exact monthly coverage and keep provider nulls alongside reported zeros."""
    if not 0 < len(body) <= MAX_BYTES:
        raise ValueError('FBI response exceeds its byte budget or is empty')
    document = json.loads(body, object_pairs_hook=_object)
    months = [_month_label(number) for number in range(_month_number(request.start_month),
                                                       _month_number(request.end_month) + 1)]
    labels = {_api_month(month) for month in months}
    paths = {
        'reported_offenses': ('offenses', 'actuals', 'Kansas Offenses'),
        'reported_clearances': ('offenses', 'actuals', 'Kansas Clearances'),
        'offenses_per_100000': ('offenses', 'rates', 'Kansas Offenses'),
        'clearances_per_100000': ('offenses', 'rates', 'Kansas Clearances'),
        'state_population': ('populations', 'population', 'Kansas'),
        'participating_population': ('populations', 'participated_population', 'Kansas'),
        'population_coverage_percent': ('tooltips', 'Percent of Population Coverage', 'Kansas'),
    }
    series = {field: _get(document, *path) for field, path in paths.items()}
    if any(not isinstance(metric, dict) or set(metric) != labels for metric in series.values()):
        raise ValueError('FBI metric months do not match the requested window')
    try:
        provider_month = datetime.strptime(_get(document, 'cde_properties', 'max_data_date', 'UCR'),
                                           '%m/%Y').date().isoformat()[:7]
        refreshed = datetime.strptime(_get(document, 'cde_properties', 'last_refresh_date', 'UCR'),
                                      '%m/%d/%Y').date().isoformat()
    except (TypeError, ValueError) as error:
        raise ValueError('Invalid FBI UCR release metadata') from error

    counts = {'reported_offenses', 'reported_clearances', 'state_population', 'participating_population'}
    rows = []
    for month in months:
        row = {field: _metric(values[_api_month(month)], integer=field in counts,
                              maximum=100 if field == 'population_coverage_percent' else None)
               for field, values in series.items()}
        population, participating = row['state_population'], row['participating_population']
        if participating is not None and (population is None or participating > population):
            raise ValueError('FBI participating population exceeds or lacks the state population')
        _ratio(participating, population, row['population_coverage_percent'], 100)
        _ratio(row['reported_offenses'], participating, row['offenses_per_100000'], 100000)
        _ratio(row['reported_clearances'], participating, row['clearances_per_100000'], 100000)
        if month > provider_month and any(row[field] is not None for field in paths if field != 'state_population'):
            raise ValueError('FBI response reports values after the provider data window')
        rows.append({'state': 'KS', 'series_month': month, 'offense_group': request.offense_group,
                     **row, 'provider_max_data_month': provider_month, 'provider_refreshed_on': refreshed,
                     'source_url': request.url})
    if all(row['reported_offenses'] is None for row in rows):
        raise ValueError('FBI response contains no Kansas reported offenses for the requested window')
    return rows
