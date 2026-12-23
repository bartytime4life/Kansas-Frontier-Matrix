"""Scope the private intake catalog to the approved hourly capture sources."""

CAPTURE_SOURCE_IDS = ("usgs-streamflow", "nws-alerts", "usgs-earthquakes")
_CAPTURE_SOURCE_SQL = ", ".join(repr(source) for source in CAPTURE_SOURCE_IDS)

# SQLite matches a partial index predicate to the query's terms syntactically.
# Keep this expression identical for the migration and the two intake lookups.
CAPTURE_ITEM_SCOPE = (
    "present=1 AND substr(relative_path, 1, instr(relative_path || '/', '/') - 1) "
    f"IN ({_CAPTURE_SOURCE_SQL})"
)
CAPTURE_ITEM_INDEX_SQL = f"""
CREATE INDEX IF NOT EXISTS items_capture_status
    ON items(status, present, relative_path, id, store_path, sha256)
    WHERE {CAPTURE_ITEM_SCOPE}
"""
