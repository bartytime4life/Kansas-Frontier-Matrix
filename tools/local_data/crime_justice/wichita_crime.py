"""Read grouped feature counts from the city’s rolling Wichita crime layer."""

from datetime import datetime, timezone
import json
from urllib.parse import urlencode
from zoneinfo import ZoneInfo


HOST = 'gismaps.wichita.gov'
LAYER = f'https://{HOST}/ageweb/rest/services/OpenData/Crime/FeatureServer/0'
MAX_RESPONSE_BYTES = 512 * 1024
MAX_RESULT_ROWS = 2000  # The city's advertised ArcGIS layer query limit.
STATISTICS = (
    ('count', 'OBJECTID', 'feature_count'),
    ('min', 'STARTDATETIME', 'first_date'),
    ('max', 'STARTDATETIME', 'last_date'),
)
SOURCE_URL = LAYER + '/query?' + urlencode({
    'where': "UPPER(CITY) = 'WICHITA'",
    'groupByFieldsForStatistics': 'EXTRACT(YEAR FROM STARTDATETIME),EXTRACT(MONTH FROM STARTDATETIME),CATEGORY',
    'outStatistics': json.dumps([
        {'statisticType': method, 'onStatisticField': field, 'outStatisticFieldName': alias}
        for method, field, alias in STATISTICS
    ], separators=(',', ':')),
    'returnGeometry': 'false',
    'f': 'json',
})
FIELD_TYPES = {
    'Expr1': 'esriFieldTypeInteger', 'Expr2': 'esriFieldTypeInteger',
    'CATEGORY': 'esriFieldTypeString', 'feature_count': 'esriFieldTypeInteger',
    'first_date': 'esriFieldTypeDate', 'last_date': 'esriFieldTypeDate',
}


def feature_date(milliseconds):
    # ArcGIS JSON date fields are milliseconds since the Unix epoch.
    if type(milliseconds) is not int or not 946684800000 <= milliseconds < 7258118400000:
        raise ValueError('Unexpected date in Wichita grouped statistics')
    return datetime.fromtimestamp(milliseconds / 1000, timezone.utc)


def parse(body: bytes, retrieved_at: str) -> list[dict]:
    """Return city feature counts by provider month and category for one snapshot.

    The layer includes noncrime categories. Counts measure feature rows, and the
    first and last feature dates describe the observed rows within each bucket.
    The rolling 90-day source can include partial calendar months at either end.
    """
    if not 0 < len(body) <= MAX_RESPONSE_BYTES:
        raise ValueError('Unexpected byte size for Wichita grouped statistics')
    retrieved = datetime.fromisoformat(retrieved_at)
    if retrieved.utcoffset() is None:
        raise ValueError('Wichita retrieval time requires a timezone')
    snapshot = retrieved.astimezone(ZoneInfo('America/Chicago')).date().isoformat()
    data = json.loads(body)
    allowed = {'displayFieldName', 'fieldAliases', 'fields', 'features', 'exceededTransferLimit'}
    if (not isinstance(data, dict) or set(data) - allowed
            or data.get('displayFieldName') not in ('', None)
            or data.get('exceededTransferLimit', False) is not False):
        raise ValueError('Wichita did not return complete aggregate statistics')
    fields = data.get('fields')
    if (not isinstance(fields, list) or len(fields) != len(FIELD_TYPES)
            or any(not isinstance(field, dict) for field in fields)
            or {field.get('name'): field.get('type') for field in fields} != FIELD_TYPES
            or data.get('fieldAliases') != {field: field for field in FIELD_TYPES}):
        raise ValueError('Unexpected Wichita grouped-statistics columns')
    features = data.get('features')
    if not isinstance(features, list) or not 0 < len(features) < MAX_RESULT_ROWS:
        raise ValueError('Wichita grouped statistics are empty or reached the provider limit')

    records = {}
    for feature in features:
        if not isinstance(feature, dict) or set(feature) != {'attributes'}:
            raise ValueError('Expected attribute-only Wichita grouped statistics')
        row = feature['attributes']
        if not isinstance(row, dict) or set(row) != FIELD_TYPES.keys():
            raise ValueError('Unexpected Wichita grouped-statistics row')
        year, month, category, count = (row[key] for key in ('Expr1', 'Expr2', 'CATEGORY', 'feature_count'))
        if type(year) is not int or not 2000 <= year < 2200 or type(month) is not int or not 1 <= month <= 12:
            raise ValueError('Invalid Wichita reporting month')
        if category is not None and (not isinstance(category, str) or len(category) > 50
                                     or (category and not category.isprintable())):
            raise ValueError('Invalid Wichita grouped category')
        if type(count) is not int or count < 1:
            raise ValueError('Invalid Wichita feature count')
        first, last = feature_date(row['first_date']), feature_date(row['last_date'])
        period = f'{year:04d}-{month:02d}'
        if first > last or first.strftime('%Y-%m') != period or last.strftime('%Y-%m') != period:
            raise ValueError('Wichita feature dates disagree with the reported month')
        key = period, category
        if key in records:
            raise ValueError('Duplicate Wichita year, month, and category group')
        records[key] = {
            'snapshot_date': snapshot, 'series_month': period, 'category': category, 'feature_count': count,
            'first_feature_date': first.date().isoformat(), 'last_feature_date': last.date().isoformat(),
        }
    return [records[key] for key in sorted(records, key=lambda key: (key[0], key[1] is None, key[1] or ''))]
