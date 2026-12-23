"""Read-only research across KFM's installed Kansas archives."""
from calendar import monthrange
from collections import defaultdict
from contextlib import closing
from datetime import date, datetime, timedelta, timezone
import hashlib
import json
from math import erfc, fsum, isfinite, sqrt
from pathlib import Path
import re
import sqlite3
import threading
from statistics import StatisticsError, correlation, median
import time
from urllib.parse import parse_qs, urlencode, urlsplit

from tools.local_data.file_io import read_regular
from tools.local_data.intake import item_id
from tools.local_data.sql_feeds import BULK_FEEDS, FEEDS

ASSETS = {"/workspace/research.js": ("research.js", "application/javascript"),
          "/workspace/research.css": ("research.css", "text/css"),
          "/workspace/research-icon.svg": ("icon.svg", "image/svg+xml")}
OBS = Path("data/work/sql-enrichment/20261031/observations.sqlite")
TIGER = OBS.with_name("kansas-tiger-2025.gpkg")
BULK = Path("bulk-sql/kfm-bulk.sqlite")
INDEX = Path("data/work/intake/index.sqlite")
PREFIX = "data/raw/sql-feeds/"
FIRST_YEAR = 2000
PRISM_NORMAL_YEARS = "1991–2020"
PRISM_NORMALS = "https://prism.oregonstate.edu/normals/"
GAUGE_REFERENCE = (1991, 2020)
GAUGE_TABLES = {"kfm_usgs_sites", "kfm_usgs_series", "kfm_usgs_daily_values"}
GAUGE_METHODS = {
    "flow": "USGS discharge (00060), daily mean (00003), in cubic feet per second. Each displayed month needs valid daily means for every calendar day. "
            "Provisional daily values can enter the current monthly median and remain labeled.",
    "reference": "The reference is the median of the complete same-month medians from 1991 through 2020 at the selected gauge. "
                 "It uses approved daily values and gives each qualifying year equal weight.",
    "standing": "The percentile places the month's median among the complete same-month medians from 1991 through 2020 at this gauge; "
                "a tie counts as half. Classes follow the percentile bands USGS uses for streamflow conditions: below the 10th much below "
                "normal, 10th to 24th below normal, 25th to 75th normal, 76th to 90th above normal, above the 90th much above normal. "
                "A month is classed only when its median is complete and at least 10 reference years qualify. "
                "A month inside 1991–2020 is part of its own reference.",
    "place": "The gauge is located in the selected county. Its flow reflects the upstream drainage area and can be influenced by storage, diversions and releases. "
             "PRISM describes precipitation falling within the county boundary.",
}
SAMPLE_PARAMETERS = {
    "63680": ("Turbidity", "FNU"),
    "00618": ("Nitrate as nitrogen", "mg/L"),
    "00300": ("Dissolved oxygen", "mg/L"),
    "00095": ("Specific conductance", "uS/cm"),
    "00608": ("Ammonia and ammonium as nitrogen", "mg/L"),
    "00671": ("Orthophosphate as phosphorus", "mg/L"),
}
SAMPLE_METHOD = (
    "Routine USGS surface-water samples align with mean daily discharge at the exact same monitoring location and calendar date. "
    "The flow represents the day and the sample represents a collection time. The comparison describes those observations."
)
SAMPLE_DOC = "https://waterdata.usgs.gov/download-samples"

TOPICS = {
    "Weather, water & land": ("captures iem-wind ghcnd asos-5min prism nwm usgs-daily usgs-peaks usgs-groundwater "
                             "water-quality climdiv drought nass dams usgs-samples"),
    "Air, hazards & energy": ("air-quality kgs-oil-gas fema earthquakes tornadoes nws-warnings storm-events "
                             "eia-seds epa-facilities"),
    "People, places & infrastructure": ("cdc-places census-acs census-decennial census-acs-full census-decennial-full "
                                        "airports obstacles grade-crossings rail-lines bridges towers banks exempt-orgs "
                                        "museums-libraries schools osm-kansas"),
    "History & cultural records": ("gnis-names post-offices county-boundaries ceded-lands railroads-history "
                                    "congress-kansas nps-places nrhp historical-topo-maps wikidata-kansas plss-grid "
                                    "newspaper-text newspaper-text-rebuild archive-texts newspaper-directory loc-kansas"),
    "Fossils, geology & biodiversity": "mines pbdb macrostrat radiocarbon neotoma idigbio-fossils gbif",
}
LABELS = {
    "air-quality": "EPA AirData", "drought": "U.S. Drought Monitor", "storm-events": "NOAA Storm Events",
    "nwm": "NOAA National Water Model", "ghcnd": "NOAA GHCN-Daily", "climdiv": "NOAA Climate Divisions",
    "pbdb": "Paleobiology Database", "gbif": "GBIF biodiversity records", "nass": "USDA Quick Stats",
    "mines": "Mine and mineral inventories", "towers": "FCC antenna registrations",
    "loc-kansas": "Library of Congress Kansas catalogs", "archive-texts": "Internet Archive books and OCR",
    "newspaper-text": "Chronicling America pages", "census-acs": "American Community Survey (selected fields)",
    "census-acs-full": "American Community Survey (full extract)", "eia-seds": "EIA State Energy Data System",
    "historical-topo-maps": "USGS historical topographic maps", "osm-kansas": "OpenStreetMap Kansas",
    "usgs-groundwater": "USGS groundwater and monitoring wells",
    "usgs-daily": "USGS river and stream observations", "usgs-peaks": "USGS historical peak streamflow",
    "kgs-oil-gas": "Kansas Geological Survey oil and gas wells", "water-quality": "Water Quality Portal stations and samples",
    "prism": "PRISM precipitation grids", "usgs-samples": "USGS surface-water samples", "banks": "FDIC bank locations",
    "grade-crossings": "FRA highway-rail crossings", "newspaper-directory": "Library of Congress newspaper directory",
}

# All evidence queries use fixed tables and typed parameters. Request data never
# supplies SQL, local paths or provider URLs.
TIMELINE = {
    "drought": {
        "label": "Land in severe drought or worse", "unit": "% land area",
        "provider": "U.S. Drought Monitor", "url": "https://droughtmonitor.unl.edu/DmData/DataDownload/WebServiceInfo.aspx",
        "method": "Mean of the available weekly cumulative D2 percentages, grouped by the map's Tuesday date. Coverage is observed Tuesdays out of calendar Tuesdays.",
    },
    "air": {
        "label": "Reported days above AQI 100", "unit": "% monitored days",
        "provider": "EPA AirData", "url": "https://www.epa.gov/outdoor-air-quality-data/about-airdata-reports",
        "method": "Number of county-days above AQI 100 divided by days that reported a valid AQI. Monitoring coverage is reported days out of calendar days.",
    },
    "flood": {
        "label": "Flood and flash flood reports", "unit": "NOAA event records",
        "provider": "NOAA Storm Events", "url": "https://www.ncei.noaa.gov/access/storm-events-database/",
        "method": "Distinct event IDs whose records use this county code and begin in the month. Weather-zone records are outside this selection. A zero counts reports between the first and last recorded months of the retained statewide archive.",
    },
}
PRISM_MEASURE = {
    "label": "Precipitation above or below normal", "unit": "mm from normal",
    "provider": "PRISM Group, Oregon State University", "url": "https://prism.oregonstate.edu/data/",
    "normalUrl": PRISM_NORMALS, "normalPeriod": PRISM_NORMAL_YEARS,
    "method": "Subtract the same month's 1991–2020 normal from the latest retained 800 m all-networks monthly precipitation grid. "
              "County values average valid grid-cell centers inside 2025 TIGER/Line boundaries. An anomaly requires matching valid-cell counts. "
              "Monthly precipitation includes rain and melted snow. Recent grids may be revised.",
}

INVENTORIES = (
    ("Fossil occurrences", "pbdb", "PBDB collection identity and exact modern county name",
     "An occurrence is a reported fossil identification. Counts reflect collection and reporting effort.",
     """SELECT o.file_id,o.occurrence_no FROM kfm_pbdb_occurrences o
        JOIN (SELECT DISTINCT c.collection_no FROM kfm_pbdb_collections c JOIN kfm_sql_sources s USING(file_id)
              WHERE s.state='complete' AND c.state='Kansas' AND c.cc='US' AND lower(c.county)=lower(:name)) c USING(collection_no)
        JOIN kfm_sql_sources s ON s.file_id=o.file_id
        WHERE s.state='complete' AND o.occurrence_no<>''""",
     ("pbdb-occurrences", "pbdb-collections")),
    ("Newspaper titles", "newspaper-directory", "Exact modern county name in the Library of Congress directory",
     "Distinct cataloged title IDs. A title may be linked to multiple places or have few digitized issues.",
     """SELECT n.file_id,n.lccn FROM kfm_loc_newspaper_directory n JOIN kfm_sql_sources s USING(file_id)
        WHERE s.state='complete' AND lower(n.county)=lower(:name) AND n.lccn<>''""", ("loc-newspaper-directory",)),
    ("Registered mines", "mines", "MSHA Kansas state and county codes",
     "Distinct mine IDs across the registry's operating statuses, including abandoned mines.",
     """SELECT m.file_id,m.mine_id FROM kfm_msha_mines m JOIN kfm_sql_sources s USING(file_id)
        WHERE s.state='complete' AND m.state='KS' AND m.fips_cnty_cd=:county AND m.mine_id<>''""", ("msha-mines-kansas",)),
    ("Bank offices", "banks", "FDIC five-digit county code",
     "Distinct branch identifiers in the retained FDIC locations inventory.",
     """SELECT b.file_id,b.uninum FROM kfm_fdic_locations b JOIN kfm_sql_sources s USING(file_id)
        WHERE s.state='complete' AND b.stcnty=:fips AND b.uninum IS NOT NULL""", ("fdic-locations",)),
    ("Rail crossings", "grade-crossings", "FRA Kansas state and county codes",
     "Distinct crossing IDs across statuses in the retained FRA Form 71 inventory.",
     """SELECT f.file_id,f.crossingid FROM kfm_fra_crossings f JOIN kfm_sql_sources s USING(file_id)
        WHERE s.state='complete' AND f.statecode='20' AND f.countycode=:fips AND f.crossingid<>''""", ("fra-crossings-kansas",)),
    ("Mapped antenna registrations", "towers", "Reported coordinates within the TIGER county boundary",
     "Distinct constructed and granted registrations from Esri's FCC snapshot with KFM-validated geometry.",
     """SELECT t.file_id,t.registration_number FROM kfm_asr_active_snapshot t JOIN kfm_sql_sources s USING(file_id)
        WHERE s.state='complete' AND t.coordinate_county_fips=:fips AND t.geometry_geojson IS NOT NULL""", ("esri-fcc-asr-active",)),
    ("Stream monitoring sites", "usgs-daily", "USGS monitoring inventory state and county codes",
     "Distinct stream-site IDs. The inventory includes sites with different periods and types of measurement.",
     """SELECT a.file_id,a.monitoring_location_id FROM kfm_usgs_sites a JOIN kfm_sql_sources s USING(file_id)
        WHERE s.state='complete' AND a.state_code='20' AND a.county_code=:county AND a.site_type_code='ST'
        AND a.monitoring_location_id<>''""", ("usgs-sites",)),
    ("Groundwater monitoring sites", "usgs-groundwater", "USGS monitoring inventory state and county codes",
     "Distinct groundwater-site IDs in the shared monitoring inventory. Coverage varies over time and by parameter.",
     """SELECT a.file_id,a.monitoring_location_id FROM kfm_usgs_sites a JOIN kfm_sql_sources s USING(file_id)
        WHERE s.state='complete' AND a.state_code='20' AND a.county_code=:county AND a.site_type_code='GW'
        AND a.monitoring_location_id<>''""", ("usgs-sites",)),
)

# Statewide versions of the inventory queries: the same filters and distinct
# identifiers, grouped by the key each per-county query matches on. "name" keys
# are lower-case county names, "county" keys three-digit county codes and "fips"
# keys five-digit codes.
INVENTORY_GROUPS = {
    "Fossil occurrences": ("name", """SELECT c.place,count(DISTINCT o.occurrence_no) FROM kfm_pbdb_occurrences o
        JOIN (SELECT DISTINCT c.collection_no,lower(c.county) AS place FROM kfm_pbdb_collections c JOIN kfm_sql_sources s USING(file_id)
              WHERE s.state='complete' AND c.state='Kansas' AND c.cc='US') c USING(collection_no)
        JOIN kfm_sql_sources s ON s.file_id=o.file_id
        WHERE s.state='complete' AND o.occurrence_no<>'' GROUP BY c.place"""),
    "Newspaper titles": ("name", """SELECT lower(n.county),count(DISTINCT n.lccn) FROM kfm_loc_newspaper_directory n JOIN kfm_sql_sources s USING(file_id)
        WHERE s.state='complete' AND n.lccn<>'' GROUP BY lower(n.county)"""),
    "Registered mines": ("county", """SELECT m.fips_cnty_cd,count(DISTINCT m.mine_id) FROM kfm_msha_mines m JOIN kfm_sql_sources s USING(file_id)
        WHERE s.state='complete' AND m.state='KS' AND m.mine_id<>'' GROUP BY m.fips_cnty_cd"""),
    "Bank offices": ("fips", """SELECT b.stcnty,count(DISTINCT b.uninum) FROM kfm_fdic_locations b JOIN kfm_sql_sources s USING(file_id)
        WHERE s.state='complete' AND b.uninum IS NOT NULL GROUP BY b.stcnty"""),
    "Rail crossings": ("fips", """SELECT f.countycode,count(DISTINCT f.crossingid) FROM kfm_fra_crossings f JOIN kfm_sql_sources s USING(file_id)
        WHERE s.state='complete' AND f.statecode='20' AND f.crossingid<>'' GROUP BY f.countycode"""),
    "Mapped antenna registrations": ("fips", """SELECT t.coordinate_county_fips,count(DISTINCT t.registration_number)
        FROM kfm_asr_active_snapshot t JOIN kfm_sql_sources s USING(file_id)
        WHERE s.state='complete' AND t.geometry_geojson IS NOT NULL GROUP BY t.coordinate_county_fips"""),
    "Stream monitoring sites": ("county", """SELECT a.county_code,count(DISTINCT a.monitoring_location_id) FROM kfm_usgs_sites a JOIN kfm_sql_sources s USING(file_id)
        WHERE s.state='complete' AND a.state_code='20' AND a.site_type_code='ST' AND a.monitoring_location_id<>'' GROUP BY a.county_code"""),
    "Groundwater monitoring sites": ("county", """SELECT a.county_code,count(DISTINCT a.monitoring_location_id) FROM kfm_usgs_sites a JOIN kfm_sql_sources s USING(file_id)
        WHERE s.state='complete' AND a.state_code='20' AND a.site_type_code='GW' AND a.monitoring_location_id<>'' GROUP BY a.county_code"""),
}


def inventory_counts(db, area, label):
    """Count every Kansas county's records for one inventory, zero where none."""
    kind, query = INVENTORY_GROUPS[label]
    names = {name.lower(): code for code, name in area.items()}
    counts = dict.fromkeys(area, 0)
    for key, value in db.execute(query):
        key = str(key) if key is not None else ""
        code = names.get(key) if kind == "name" else "20" + key if kind == "county" else key
        if code in counts:
            counts[code] = value
    return counts


def inventory_standing(counts, fips):
    """Place one county among all Kansas counties: 1 is the most records."""
    values = sorted(counts.values())
    own = counts[fips]
    middle = len(values) // 2
    statewide_median = values[middle] if len(values) % 2 else (values[middle - 1] + values[middle]) / 2
    return {"rank": 1 + sum(value > own for value in values), "of": len(values),
            "tiedWith": sum(value == own for value in values) - 1, "median": statewide_median,
            "max": values[-1], "total": sum(values), "countiesWithRecords": sum(value > 0 for value in values)}


WHEAT_YIELD = "WHEAT, WINTER - YIELD, MEASURED IN BU / ACRE"
WHEAT_ACRES = "WHEAT, WINTER - ACRES HARVESTED"
WHEAT_METHOD = {
    "yield": "Annual USDA NASS Survey estimate for winter wheat in bushels per harvested acre, all production and utilization practices.",
    "drought": "Mean share of county land in severe drought or worse (D2–D4), across every Tuesday in March through May of the harvest year.",
    "pairing": "Match five-digit Kansas county codes and the harvest year. Each county with a current yield estimate and complete drought weeks contributes one pair.",
    "interpretation": "Drought percentages cover all county land. Yield covers harvested winter-wheat acres. Irrigation, soils, fall and winter conditions, and acreage left unharvested can also affect the comparison.",
}
WHEAT_PROVIDERS = {
    "USDA NASS County Agricultural Production Survey": "https://www.nass.usda.gov/Surveys/Guide_to_NASS_Surveys/County_Agricultural_Production/",
    "U.S. Drought Monitor county statistics": TIMELINE["drought"]["url"],
}


def readonly(path):
    if not path.is_file():
        raise FileNotFoundError(path)
    db = sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=2)
    db.execute("PRAGMA query_only=ON")
    deadline = time.monotonic() + 8
    db.set_progress_handler(lambda: time.monotonic() > deadline, 10_000)
    return closing(db)


def checked_at():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


CACHE_ENTRIES = 48
_cache = {}
_cache_lock = threading.Lock()


def _stamp(path):
    try:
        info = path.stat()
    except FileNotFoundError:
        return None
    counter = None
    if path.is_file() and info.st_size >= 100:
        # SQLite's file change counter (header bytes 24-27) advances on every
        # rollback-journal commit, even within one filesystem timestamp tick.
        with path.open("rb") as handle:
            header = handle.read(100)
        if header.startswith(b"SQLite format 3\0"):
            counter = int.from_bytes(header[24:28], "big")
    return info.st_ino, info.st_mtime_ns, info.st_size, counter


def snapshot(root, *names):
    """Identify the archive versions a response reads, including SQLite WAL pages."""
    parts = [str(root), date.today().isoformat()]
    for name in names:
        path = root / name
        parts.append((str(name), _stamp(path), _stamp(path.with_name(path.name + "-wal"))))
    return tuple(parts)


def cached(kind, key, signature, build, *, refresh=False, cache_if=None):
    """Reuse a read-only result until a database, index or feed folder changes.

    Entries are shared between requests and must not be mutated by callers.
    Errors and explicitly unavailable scopes are never cached. A requested
    refresh rebuilds even when the recorded identity has not changed.
    """
    entry = (kind, key)
    with _cache_lock:
        hit = _cache.pop(entry, None)
        if not refresh and hit is not None and hit[0] == signature:
            _cache[entry] = hit
            return hit[1]
    value = build()
    if cache_if is not None and not cache_if(value):
        return value
    with _cache_lock:
        _cache.pop(entry, None)
        _cache[entry] = (signature, value)
        while len(_cache) > CACHE_ENTRIES:
            _cache.pop(next(iter(_cache)))
    return value


def clear_cache():
    with _cache_lock:
        _cache.clear()


def counties(root):
    def build():
        with readonly(root / TIGER) as db:
            return dict(db.execute("SELECT geoid,name FROM us_county WHERE geoid LIKE '20%' ORDER BY name"))
    return dict(cached("counties", None, snapshot(root, TIGER), build))


def location_options(root):
    return {"counties": [{"fips": code, "name": name} for code, name in counties(root).items()],
            "firstYear": FIRST_YEAR, "latestYear": date.today().year}


def working_search(feed):
    return "/working-data?" + urlencode({"text": "sql-feeds/" + feed + "/"})


def acceptance_link(identity, digest):
    """Link to the exact indexed edition, not the next capture at that path."""
    return "/api/workspace/acceptance/page?" + urlencode({"item": identity, "sha256": digest}) + "#dataset-evidence"


def archive_inventory(root):
    # Keep configuration, observed state records and retained folder names
    # distinct. A state timestamp is not provider freshness or a successful
    # import, and a directory alone proves neither bytes nor playable data.
    states = defaultdict(dict)
    available, state_stores = [], []
    for name, label in ((OBS, "Observations"), (BULK, "Bulk data")):
        status = "not-present"
        try:
            if (root / name).is_file():
                with readonly(root / name) as db:
                    if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='kfm_feed_state'").fetchone():
                        status = "no-state-table"
                    else:
                        rows = list(db.execute("SELECT feed,updated_at FROM kfm_feed_state"))
                        for feed, checked in rows:
                            if not isinstance(feed, str) or not feed:
                                continue
                            stamp = checked if isinstance(checked, str) and checked else None
                            previous = states[feed].get(label)
                            states[feed][label] = max((value for value in (previous, stamp) if value), default=None)
                        available.append(label)
                        status = "read"
        except (OSError, sqlite3.Error):
            status = "unavailable"
        state_stores.append({"store": label, "status": status})
    with readonly(root / INDEX) as db:
        indexed = dict(db.execute("SELECT status,count(*) FROM items WHERE present=1 GROUP BY status"))
    feed_root = root / PREFIX
    folders = set()
    folder_status = "not-present"
    try:
        if feed_root.is_symlink():
            folder_status = "unavailable"
        elif feed_root.is_dir():
            folders = {path.name for path in feed_root.iterdir() if not path.is_symlink() and path.is_dir()}
            folder_status = "read"
        elif feed_root.exists():
            folder_status = "unavailable"
    except OSError:
        folder_status = "unavailable"
    topics = {feed: title for title, ids in TOPICS.items() for feed in ids.split()}
    views = defaultdict(list)
    for question in QUESTIONS:
        for feed in sorted({need[3] for need in question["needs"]}):
            views[feed].append({"label": question["view"], "section": question["section"]})
    entries = []
    for feed in sorted(set(FEEDS) | states.keys() | folders):
        registered = feed in FEEDS
        state_entries = [{"store": label, "updatedAt": stamp} for label, stamp in sorted(states.get(feed, {}).items())]
        configured_store = ("Bulk data" if feed in BULK_FEEDS else "Observations") if registered else None
        entries.append({
            "id": feed, "label": LABELS.get(feed, feed.replace("-", " ").capitalize()),
            "topic": topics.get(feed, "Other sources"),
            "registered": registered,
            # Retain the old key as the configured target, not inference from
            # an unregistered directory or an observation in a different DB.
            "store": configured_store,
            "hasArchive": feed in folders, "stateEntries": state_entries,
            "lastChecked": max((row["updatedAt"] for row in state_entries if row["updatedAt"]), default=None),
            "researchViews": views.get(feed, []),
            "href": working_search(feed),
        })
    observed = [entry for entry in entries if entry["hasArchive"] or entry["stateEntries"]]
    scope = {"registeredCommands": len(FEEDS), "observedEntries": len(observed),
             "unregisteredObserved": sum(not entry["registered"] for entry in observed),
             "mappedEntries": sum(bool(entry["researchViews"]) for entry in entries),
             "stateStores": state_stores, "archiveFolders": folder_status}
    return {"checkedAt": checked_at(), "counties": [{"fips": key, "name": value} for key, value in counties(root).items()],
            "topics": list(TOPICS), "feeds": entries, "indexed": indexed, "availableStores": available,
            "scope": scope, "firstYear": FIRST_YEAR, "latestYear": date.today().year}


def stable_catalog_scope(scope):
    # A missing file/table has an observable signature. A transient read
    # failure must be retried even when timestamps and WAL have not changed.
    return scope["archiveFolders"] != "unavailable" and all(
        record["status"] != "unavailable" for record in scope["stateStores"])


DROUGHT_NEED = ("U.S. Drought Monitor county statistics", "kfm_usdm_county_stats", ("usdm-county-statistics",), "drought")
GAUGE_NEEDS = (
    ("USGS monitoring locations", "kfm_usgs_sites", ("usgs-sites",), "usgs-daily"),
    ("USGS daily time series", "kfm_usgs_series", ("usgs-series",), "usgs-daily"),
    ("USGS daily discharge values", "kfm_usgs_daily_values", ("usgs-daily-record", "usgs-daily-modified"), "usgs-daily"),
)
# Each starting question names the tables and complete provider captures its
# Research view reads. Example links open a curated county, year or gauge.
QUESTIONS = (
    {"id": "county-year", "section": "county-year", "view": "County timeline",
     "question": "Did drought, bad-air days and floods line up?",
     "summary": "Weekly drought, monitored AQI and county flood reports on one monthly calendar.",
     "example": ("Sedgwick County, 2025", "/research?fips=20173&year=2025#county-year"),
     "needs": (DROUGHT_NEED,
               ("EPA daily county AQI", "kfm_aqs_daily_aqi_county", ("epa-aqs-daily-aqi-county",), "air-quality"),
               ("NOAA Storm Events details", "kfm_storm_event_details", ("noaa-storm-events-details",), "storm-events"))},
    {"id": "precipitation", "section": "county-year", "view": "Precipitation",
     "question": "Was the county wetter or drier than normal?",
     "summary": "Monthly PRISM precipitation against the 1991–2020 normal for the same county boundary.",
     "example": ("Finney County, 2026", "/research?fips=20055&year=2026#county-year"),
     "needs": (("PRISM 800 m monthly precipitation", "kfm_prism_grids", "prism-monthly", "prism"),
               ("PRISM 1991–2020 monthly normals", "kfm_prism_grids", "prism-normal", "prism"))},
    {"id": "groundwater", "section": "county-year", "view": "Groundwater",
     "question": "Is the water table falling?",
     "summary": "Winter depth to water at the county's USGS wells, with each well's trend and how many are falling.",
     "example": ("Finney County, 2026", "/research?fips=20055&year=2026#county-year"),
     "needs": (("USGS monitoring locations", "kfm_usgs_sites", ("usgs-sites",), "usgs-daily"),
               ("USGS groundwater field measurements", "kfm_usgs_field_measurements", ("usgs-field-measurements",), "usgs-groundwater"))},
    {"id": "river-gauge", "section": "river-gauge", "view": "River gauge",
     "question": "How did river flow compare with its own record?",
     "summary": "Monthly median discharge at a county gauge beside its 1991–2020 same-month reference.",
     "example": ("Douglas County, 2026", "/research?fips=20045&year=2026#river-gauge"),
     "needs": GAUGE_NEEDS},
    {"id": "river-samples", "section": "river-gauge", "view": "Water samples",
     "question": "What did water samples show at that day's flow?",
     "summary": "Nitrate, turbidity, oxygen and other routine samples paired with same-day discharge.",
     "example": ("Big Blue River, 2026",
                 "/research?fips=20161&year=2026&gauge=9e9a1f0a82fe4f06b00341a990d58b1e#river-samples"),
     "needs": GAUGE_NEEDS + (("USGS discrete samples", "kfm_usgs_samples_results", ("usgs-samples-results",), "usgs-samples"),)},
    {"id": "harvest", "section": "harvest", "view": "Wheat & drought",
     "question": "Did spring drought track winter-wheat yields?",
     "summary": "County yields from the NASS survey plotted against March–May drought, every county at once.",
     "example": ("Kansas, 2025 harvest", "/research?wheatYear=2025#harvest"),
     "needs": (("USDA NASS Quick Stats", "kfm_nass_quickstats", ("usda-nass-quickstats",), "nass"), DROUGHT_NEED)},
    {"id": "county-inventories", "section": "county-inventories", "view": "Place records",
     "question": "What records describe this place?",
     "summary": "Fossils, newspapers, mines, banks, rail crossings, towers and monitoring sites that share the county.",
     "example": ("Douglas County, 2025", "/research?fips=20045&year=2025#county-inventories"),
     "needs": tuple((label, query.split("FROM ", 1)[1].split()[0], ids, feed)
                    for label, feed, _, _, query, ids in INVENTORIES)},
)


# The precipitation view reads only these PRISM products (see add_precipitation).
# Daily, 4 km, annual or failed grids do not make it answerable.
PRISM_PROBES = {
    "prism-monthly": ("time_series/us/an/800m/ppt/monthly/", "%/prism\\_ppt\\_us\\_30s\\_______.zip%"),
    "prism-normal": ("normals/us/800m/ppt/monthly/", "%/prism\\_ppt\\_us\\_30s\\_2020__\\_avg\\_30y.zip%"),
}


def _need_ready(db, tables, active, need):
    _, table, source_ids, _ = need
    if table not in tables:
        return False
    if source_ids in PRISM_PROBES:
        if "kfm_prism_county_stats" not in tables:
            return False
        folder, pattern = PRISM_PROBES[source_ids]
        return db.execute("""
            SELECT 1 FROM kfm_prism_grids g JOIN kfm_prism_county_stats c ON c.grid_id=g.grid_id
            WHERE g.source_path>=? AND g.source_path<? AND g.source_path LIKE ? ESCAPE '\\'
              AND g.unit='Millimeters' AND g.state='complete' AND c.county_geoid LIKE '20%' AND c.valid_pixels>0
            LIMIT 1
        """, (folder, folder[:-1] + "0", pattern)).fetchone() is not None
    return bool(active & set(source_ids))


def research_overview(root, inventory=None):
    """Summarize which Research questions the installed archive can answer now.

    A question is ready when every table it reads exists and each provider has a
    complete capture. Partial means some, missing means none. Readiness is about
    installed sources, not about data for a particular county or year.
    """
    tables, active, updated = set(), set(), {}
    if (root / OBS).is_file():
        with readonly(root / OBS) as db:
            db.execute("BEGIN")
            tables = {name for (name,) in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            if "kfm_sql_sources" in tables:
                active = {sid for (sid,) in db.execute("SELECT DISTINCT source_id FROM kfm_sql_sources WHERE state='complete'")}
            ready = {need: _need_ready(db, tables, active, need) for q in QUESTIONS for need in q["needs"]}
    else:
        ready = {need: False for q in QUESTIONS for need in q["needs"]}
    inventory = inventory or archive_inventory(root)
    for feed in inventory["feeds"]:
        if feed["lastChecked"]:
            updated[feed["id"]] = feed["lastChecked"]
    questions = []
    for q in QUESTIONS:
        met = [need for need in q["needs"] if ready[need]]
        status = "ready" if len(met) == len(q["needs"]) else "partial" if met else "missing"
        feeds = sorted({need[3] for need in q["needs"]})
        stamps = [updated[feed] for feed in feeds if feed in updated]
        label, href = q["example"]
        questions.append({
            "id": q["id"], "section": q["section"], "view": q["view"], "question": q["question"],
            "summary": q["summary"], "status": status,
            "available": len(met), "required": len(q["needs"]),
            "missing": [need[0] for need in q["needs"] if not ready[need]],
            "sources": sorted({LABELS.get(feed, feed) for feed in feeds}),
            "pipelineUpdated": max(stamps) if stamps else None,
            "example": {"label": label, "href": href},
            "sourcesHref": "/research#local-sources",
        })
    indexed = inventory["indexed"]
    return {"schema": "kfm.research-overview/v1", "checkedAt": checked_at(), "questions": questions,
            "ready": sum(q["status"] == "ready" for q in questions),
            "feeds": len(inventory["feeds"]), "archivedFeeds": sum(f["hasArchive"] for f in inventory["feeds"]),
            "sourceScope": inventory["scope"],
            "indexedFiles": sum(indexed.values()), "heldForReview": indexed.get("review", 0),
            "counties": len(inventory["counties"]), "availableStores": inventory["availableStores"],
            "latestPipelineUpdate": max(updated.values(), default=None)}


def unique_values(rows, value_range):
    """Keep each date once, exclude conflicting or invalid measurements."""
    found = defaultdict(set)
    file_ids = set()
    for key, value, file_id in rows:
        found[key].add(value)
        file_ids.add(file_id)
    accepted = {}
    rejected = []
    for key, values in found.items():
        value = next(iter(values))
        if len(values) == 1 and type(value) in (int, float) and value_range[0] <= value <= value_range[1]:
            accepted[key] = value
        else:
            rejected.append(key)
    return accepted, sorted(rejected), file_ids


def source_rows(db, index, ids):
    if not ids:
        return []
    placeholders = ",".join("?" for _ in ids)
    result = []
    for file_id, path, sha, url, receipt in db.execute(
        f"SELECT file_id,source_path,sha256,source_url,receipt_json FROM kfm_sql_sources WHERE file_id IN ({placeholders}) ORDER BY source_id,source_path",
        sorted(ids),
    ):
        _, sep, relative = path.partition(PREFIX)
        if sep:
            ident = item_id("raw", "sql-feeds/" + relative)
            item = index.execute("SELECT id,status FROM items WHERE id=? AND sha256=? AND present=1", (ident, sha)).fetchone()
            feed = relative.split("/", 1)[0]
            href = "/working-data?" + urlencode({"item": item[0]}) if item else working_search(feed)
        else:
            item = None
            feed = "legacy-archive"
            href = "/library?" + urlencode({"text": Path(path).name})
        retrieved = json.loads(receipt or "{}").get("retrieved_at")
        acceptance_href = (acceptance_link(item[0], sha) if item and isinstance(sha, str)
                           and re.fullmatch(r"[a-f0-9]{64}", sha) else None)
        result.append({"fileId": file_id, "file": Path(path).name, "feed": feed, "sha256": sha,
                       "provider": urlsplit(url or "").hostname, "retrieved": retrieved,
                       "itemStatus": item[1] if item else None,
                       "acceptanceHref": acceptance_href,
                       "href": href})
    return result


def timeline(db, fips, year):
    start, end = f"{year:04d}-01-01", f"{year+1:04d}-01-01"
    drought, drought_rejected, drought_ids = unique_values(db.execute("""
        SELECT d.map_date,d.d2,d.file_id FROM kfm_usdm_county_stats d JOIN kfm_sql_sources s USING(file_id)
        WHERE s.state='complete' AND fips=? AND map_date>=? AND map_date<?
        AND measure='area_percent' AND statistic_format_id=1
    """, (fips, start.replace("-", ""), end.replace("-", ""))), (0, 100))
    air, air_rejected, air_ids = unique_values(db.execute("""
        SELECT a.date,a.aqi,a.file_id FROM kfm_aqs_daily_aqi_county a JOIN kfm_sql_sources s USING(file_id)
        WHERE s.state='complete' AND state_code='20' AND county_code=? AND a.date>=? AND a.date<?
    """, (fips[2:], start, end)), (0, 500))
    rows = storm_rows(db, year)
    tally = flood_tally(rows, year)
    flood, kansas_flood, flood_counties = tally["counties"].get(fips[2:], {}), tally["kansas"], tally["kansasCounties"]
    first, last = tally["first"], tally["last"]
    months = []
    for month in range(1, 13):
        key = f"{year}-{month:02d}"
        days = monthrange(year, month)[1]
        compact = key.replace("-", "")
        d2 = [v for day, v in drought.items() if day.startswith(compact)]
        aqi = [v for day, v in air.items() if day.startswith(key)]
        elevated = sum(value > 100 for value in aqi)
        months.append({"month": key, "drought": round(sum(d2) / len(d2), 2) if d2 else None,
                     "droughtWeeks": len(d2), "calendarWeeks": sum(date(year, month, day).weekday() == 1 for day in range(1, days + 1)),
                     "air": round(100 * elevated / len(aqi), 2) if aqi else None,
                     "airElevated": elevated if aqi else None, "airDays": len(aqi), "calendarDays": days,
                     "flood": flood.get(compact, 0) if first <= compact <= last else None,
                     "floodKansas": kansas_flood.get(compact, 0) if first <= compact <= last else None,
                     "floodKansasCounties": len(flood_counties.get(compact, ())) if first <= compact <= last else None})
    return months, {"drought": drought_rejected, "air": air_rejected}, {
        "drought": drought_ids, "air": air_ids, "flood": {r[0] for r in rows},
    }


def storm_rows(db, year):
    """Kansas Storm Events detail rows from the year's own complete details file."""
    return db.execute("""
        SELECT e.file_id,e.begin_yearmonth,e.event_id,e.cz_type,e.cz_fips,e.event_type
        FROM kfm_storm_event_details e
        WHERE e.file_id IN (SELECT file_id FROM kfm_sql_sources WHERE source_id='noaa-storm-events-details'
                            AND state='complete' AND source_url LIKE ?)
              AND e.state_fips='20' AND e.year=?
    """, (f"%StormEvents_details-ftp%_d{year}_c%", str(year))).fetchall()


def flood_tally(rows, year):
    """Flood and flash flood event IDs by beginning month, for each county code and for Kansas.

    An ID counts once, in the month it begins, and only when the records counted (the county's, or all of Kansas)
    begin in that month.
    The first and last months with any statewide record bound where a zero means no report.
    """
    valid_months = {f"{year}{month:02}" for month in range(1, 13)}
    # Use the latest recorded statewide month as an observed archive horizon.
    # An empty county selection alone says nothing about statewide coverage.
    available = {r[1] for r in rows} & valid_months
    event_months = defaultdict(set)
    county_months = defaultdict(set)
    event_counties = defaultdict(set)
    for _, key, identity, zone, code, kind in rows:
        if key in valid_months and identity and zone == "C" and code and kind in {"Flood", "Flash Flood"}:
            event_months[identity].add(key)
            county_months[identity, code].add(key)
            event_counties[identity].add(code)
    counties, kansas, kansas_counties = defaultdict(lambda: defaultdict(int)), defaultdict(int), defaultdict(set)
    # A county counts an ID when that county's own records begin in one month.
    for (identity, code), dates in county_months.items():
        if len(dates) == 1:
            counties[code][next(iter(dates))] += 1
    # Statewide, each event ID counts once in the month it begins; an ID that spans months is left out, as for a county.
    for identity, dates in event_months.items():
        if len(dates) == 1:
            key = next(iter(dates))
            kansas[key] += 1
            kansas_counties[key].update(event_counties[identity])
    return {"first": min(available, default="999999"), "last": max(available, default="000000"),
            "counties": counties, "kansas": kansas, "kansasCounties": kansas_counties}


KANSAS_DROUGHT = {
    "label": "Kansas statewide", "provider": "U.S. Drought Monitor state statistics",
    "method": "The same cumulative D2 share of land area, published by the Drought Monitor for Kansas as a whole. "
              "Monthly and annual values average the available weekly maps in the same way as the county.",
}
HISTORY_METHOD = ("Annual mean of the weekly cumulative D2 share of county land, from the first retained year through the latest map. "
                  "A year is complete when every Tuesday of the calendar year has a usable map. Only complete years are ranked; "
                  "the latest year's mean runs through its newest map date.")


def tuesdays(first, last):
    """Count Tuesdays from first through last, inclusive."""
    if last < first:
        return 0
    days = (last - first).days + 1
    lead = (1 - first.weekday()) % 7
    return 0 if lead >= days else 1 + (days - 1 - lead) // 7


def kansas_drought(db, first, last):
    """Weekly statewide D2+ area percent for Kansas, keyed by YYYYMMDD map date."""
    accepted, _, ids = unique_values(db.execute("""
        SELECT d.map_date,d.d2,d.file_id FROM kfm_usdm_state_stats d JOIN kfm_sql_sources s USING(file_id)
        WHERE s.state='complete' AND s.source_id='usdm-state-statistics' AND d.measure='area_percent'
          AND d.statistic_format_id=1 AND d.state_abbreviation='KS' AND d.map_date>=? AND d.map_date<?
    """, (first, last)), (0, 100))
    return accepted, ids


def add_kansas_drought(db, rows, year):
    weekly, ids = kansas_drought(db, f"{year:04d}0101", f"{year + 1:04d}0101")
    for row in rows:
        values = [v for day, v in weekly.items() if day.startswith(row["month"].replace("-", ""))]
        row["droughtKansas"] = round(sum(values) / len(values), 2) if values else None
        row["droughtKansasWeeks"] = len(values)
    return ids


KANSAS_AIR = {
    "label": "Kansas monitored counties", "provider": "EPA AirData daily AQI by county",
    "method": "All Kansas county-days with a valid daily AQI, pooled: county-days above AQI 100 divided by county-days reported. "
              "Only counties with monitors contribute, and each county-day counts once.",
}
KANSAS_FLOOD = {
    "label": "Kansas statewide", "provider": "NOAA Storm Events",
    "method": "Distinct flood and flash flood event IDs coded to any Kansas county and beginning in the month, under the same rules "
              "as the county count. Each event ID counts once statewide, and the reporting counties are the county codes it names.",
}


def kansas_air(db, area, year):
    """Monthly pooled Kansas county-days above AQI 100, with the counties that reported."""
    codes = sorted(fips[2:] for fips in area)
    marks = ",".join("?" for _ in codes)
    values, _, ids = unique_values(((f"{county}|{day}", aqi, file_id) for county, day, aqi, file_id in db.execute(f"""
        SELECT a.county_code,a.date,a.aqi,a.file_id FROM kfm_aqs_daily_aqi_county a JOIN kfm_sql_sources s USING(file_id)
        WHERE s.state='complete' AND s.source_id='epa-aqs-daily-aqi-county' AND a.state_code='20'
          AND a.county_code IN ({marks}) AND a.date>=? AND a.date<?
    """, (*codes, f"{year:04d}-01-01", f"{year + 1:04d}-01-01"))), (0, 500))
    months = defaultdict(lambda: {"days": 0, "elevated": 0, "counties": set()})
    for key, value in values.items():
        county, day = key.split("|", 1)
        month = months[day[:7]]
        month["days"] += 1
        month["elevated"] += value > 100
        month["counties"].add(county)
    summary = {key: {"airKansas": round(100 * item["elevated"] / item["days"], 2), "airKansasDays": item["days"],
                     "airKansasCounties": len(item["counties"])} for key, item in months.items()}
    return summary, ids


def add_kansas_air(rows, summary):
    for row in rows:
        row.update(summary.get(row["month"], {"airKansas": None, "airKansasDays": 0, "airKansasCounties": 0}))


AIR_COMPLETE_SHARE = 0.75
EVENTS_HISTORY_METHOD = {
    "air": "Each year's share is the county's days above AQI 100 divided by its days with a valid daily AQI. A year is "
           "complete when at least 75% of its calendar days report, the completeness level common in EPA annual summaries. "
           "Kansas pools every monitored county-day in the same way. The trend is the Sen slope of the complete years' shares "
           "with a two-sided, tie-corrected Mann–Kendall test, estimated with at least 8 complete years. Monitors open, close "
           "and move, so the record describes reported days, not exposure.",
    "flood": "Flood and flash flood event IDs counted under the monthly rules and summed over the year. A year is complete "
             "when the Storm Events file for that year has Kansas records from January through December. Reporting practice "
             "changed over the archive, so the counts compare reports rather than flood frequency, and no trend is estimated.",
}


def events_years(db, area, last_year):
    """Daily AQI and flood report totals for every Kansas county and year, computed once per archive version."""
    tables = {name for (name,) in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    codes = sorted(fips[2:] for fips in area)
    marks = ",".join("?" for _ in codes)
    air = defaultdict(lambda: [0, 0])
    kansas = defaultdict(lambda: {"days": 0, "elevated": 0, "counties": set()})
    air_ids = set()
    if "kfm_aqs_daily_aqi_county" in tables:
        values, _, air_ids = unique_values(((f"{county}|{day}", aqi, file_id) for county, day, aqi, file_id in db.execute(f"""
            SELECT a.county_code,a.date,a.aqi,a.file_id FROM kfm_aqs_daily_aqi_county a JOIN kfm_sql_sources s USING(file_id)
            WHERE s.state='complete' AND s.source_id='epa-aqs-daily-aqi-county' AND a.state_code='20'
              AND a.county_code IN ({marks}) AND a.date>=? AND a.date<?
        """, (*codes, f"{FIRST_YEAR:04d}-01-01", f"{last_year + 1:04d}-01-01"))), (0, 500))
        for key, value in values.items():
            county, day = key.split("|", 1)
            year = int(day[:4])
            air[county, year][0] += 1
            air[county, year][1] += value > 100
            kansas[year]["days"] += 1
            kansas[year]["elevated"] += value > 100
            kansas[year]["counties"].add(county)
    floods, flood_ids = {}, set()
    if "kfm_storm_event_details" in tables:
        for year in range(FIRST_YEAR, last_year + 1):
            rows = storm_rows(db, year)
            flood_ids |= {row[0] for row in rows}
            tally = flood_tally(rows, year)
            if tally["first"] > tally["last"]:
                continue
            floods[year] = {"months": int(tally["last"][4:]) - int(tally["first"][4:]) + 1,
                            "complete": (tally["first"], tally["last"]) == (f"{year}01", f"{year}12"),
                            "kansas": sum(tally["kansas"].values()),
                            "counties": {code: sum(months.values()) for code, months in tally["counties"].items()}}
    return {"air": {key: tuple(value) for key, value in air.items()},
            "kansasAir": {year: {"days": item["days"], "elevated": item["elevated"], "counties": len(item["counties"])}
                          for year, item in kansas.items()},
            "flood": floods, "airIds": air_ids, "floodIds": flood_ids}


def events_history(root, fips):
    """Air quality days and flood reports in one county for every retained year, beside Kansas."""
    area = counties(root)
    if fips not in area:
        raise ValueError("Choose a Kansas county.")
    statewide = snapshot(root, OBS, TIGER)
    last = date.today().year
    code = fips[2:]
    with readonly(root / OBS) as db, readonly(root / INDEX) as index:
        db.execute("BEGIN")
        index.execute("BEGIN")
        # Every county reads the same statewide pass, so it runs once per archive version.
        summary = cached("kansas-events", (str(root), last), statewide, lambda: events_years(db, area, last))
        sources = {"air": source_rows(db, index, summary["airIds"]), "flood": source_rows(db, index, summary["floodIds"])}
    years = []
    for year in range(FIRST_YEAR, last + 1):
        days, elevated = summary["air"].get((code, year), (0, 0))
        calendar = 366 if monthrange(year, 2)[1] == 29 else 365
        state = summary["kansasAir"].get(year)
        flood = summary["flood"].get(year)
        years.append({"year": year, "air": round(100 * elevated / days, 2) if days else None,
                      "airElevated": elevated if days else None, "airDays": days, "calendarDays": calendar,
                      "airComplete": days >= AIR_COMPLETE_SHARE * calendar,
                      "airKansas": round(100 * state["elevated"] / state["days"], 2) if state else None,
                      "airKansasDays": state["days"] if state else 0, "airKansasCounties": state["counties"] if state else 0,
                      "flood": flood["counties"].get(code, 0) if flood else None,
                      "floodKansas": flood["kansas"] if flood else None,
                      "floodMonths": flood["months"] if flood else 0, "floodComplete": bool(flood and flood["complete"])})
    points = [(entry["year"], entry["air"]) for entry in years if entry["airComplete"]]
    trend = mann_kendall(points) if len(points) >= TREND_MINIMUM_YEARS else None
    complete = [entry for entry in years if entry["floodComplete"]]
    county_total = sum(entry["flood"] for entry in complete)
    kansas_total = sum(entry["floodKansas"] for entry in complete)
    return {"schema": "kfm.county-events-history/v1", "checkedAt": checked_at(), "county": {"fips": fips, "name": area[fips]},
            "years": years,
            "air": {"completeYears": len(points), "trend": trend,
                    "trendNote": None if trend else (f"Needs {TREND_MINIMUM_YEARS} complete years; {len(points)} "
                                                     f"{'year is' if len(points) == 1 else 'years are'} complete."),
                    "method": EVENTS_HISTORY_METHOD["air"], "provider": TIMELINE["air"]["provider"],
                    "url": TIMELINE["air"]["url"], "sources": sources["air"]},
            "flood": {"completeYears": len(complete), "countyReports": county_total, "kansasReports": kansas_total,
                      "sharePercent": round(100 * county_total / kansas_total, 1) if kansas_total else None,
                      "meanPerYear": round(county_total / len(complete), 1) if complete else None,
                      "method": EVENTS_HISTORY_METHOD["flood"], "provider": TIMELINE["flood"]["provider"],
                      "url": TIMELINE["flood"]["url"], "sources": sources["flood"]}}


def drought_history(db, fips, state_table):
    """Annual county and statewide D2+ means across every retained year."""
    county, _, county_ids = unique_values(db.execute("""
        SELECT d.map_date,d.d2,d.file_id FROM kfm_usdm_county_stats d JOIN kfm_sql_sources s USING(file_id)
        WHERE s.state='complete' AND fips=? AND map_date>=? AND measure='area_percent' AND statistic_format_id=1
    """, (fips, f"{FIRST_YEAR:04d}0101")), (0, 100))
    kansas, kansas_ids = kansas_drought(db, f"{FIRST_YEAR:04d}0101", "99999999") if state_table else ({}, set())
    latest = max(county, default=None)
    if latest is None:
        return {"years": [], "through": None, "method": HISTORY_METHOD}, county_ids, kansas_ids
    horizon = date(int(latest[:4]), int(latest[4:6]), int(latest[6:]))
    years = []
    for year in range(FIRST_YEAR, horizon.year + 1):
        prefix = f"{year:04d}"
        values = [v for day, v in county.items() if day.startswith(prefix)]
        statewide = [v for day, v in kansas.items() if day.startswith(prefix)]
        expected = tuesdays(date(year, 1, 1), min(date(year, 12, 31), horizon))
        # Complete means every Tuesday of the calendar year, so a year still in
        # progress is never ranked against whole years.
        whole = tuesdays(date(year, 1, 1), date(year, 12, 31))
        years.append({"year": year, "drought": round(sum(values) / len(values), 2) if values else None,
                      "weeks": len(values), "expectedWeeks": expected,
                      "complete": bool(values) and len(values) == expected == whole,
                      "kansas": round(sum(statewide) / len(statewide), 2) if statewide else None})
    return ({"years": years, "through": f"{latest[:4]}-{latest[4:6]}-{latest[6:]}", "method": HISTORY_METHOD},
            county_ids, kansas_ids)


def prism_grids(db, fips, folder, filename, key=lambda match: int(match[1])):
    """Choose the newest retained grid first, then check the selected county row.

    ``key`` turns the filename match into the slot a grid fills (a month by default)."""
    latest = {}
    for ident, path, digest, size, raster, processed, mean, cells, flag in db.execute("""
        SELECT g.grid_id,g.source_path,g.source_sha256,g.source_bytes,g.raster_path,g.processed_at,c.mean,c.valid_pixels,c.quality_flag
        FROM kfm_prism_grids g LEFT JOIN kfm_prism_county_stats c ON c.grid_id=g.grid_id AND c.county_geoid=?
        WHERE g.source_path>=? AND g.source_path<? AND g.unit='Millimeters' AND g.state='complete'
    """, (fips, folder, folder[:-1] + "0")):
        match = re.fullmatch(filename + r"(?:#sha256=(?P<sha>[a-f0-9]{12}))?", path.removeprefix(folder))
        if not match or not re.fullmatch(r"[a-f0-9]{64}", digest) or (match["sha"] and match["sha"] != digest[:12]):
            continue
        try:
            timestamp = datetime.fromisoformat(processed)
            if timestamp.utcoffset() is None:
                continue
        except (ValueError, TypeError):
            continue
        slot = key(match)
        candidate = (timestamp, ident)
        if slot not in latest or candidate > latest[slot]["order"]:
            valid = type(mean) in (float, int) and isfinite(mean) and mean >= 0 and type(cells) is int and cells > 0 and flag == ""
            latest[slot] = {"order": candidate, "id": ident, "sourcePath": path, "sourceSha256": digest,
                           "sourceBytes": size, "raster": raster, "processed": processed,
                           "mean": mean if valid else None, "validPixels": cells if valid else None}
    return latest


def prism_source(root, index, grid, month, kind):
    raster = Path(grid["raster"])
    result = {"month": month, "product": kind, "gridId": grid["id"], "provider": "PRISM Group, Oregon State University",
              "sourcePath": grid["sourcePath"], "sha256": grid["sourceSha256"], "sourceBytes": grid["sourceBytes"],
              "processed": grid["processed"], "file": raster.name, "validPixels": grid["validPixels"],
              "href": "/library?" + urlencode({"text": raster.name})}
    if not raster.is_relative_to(PREFIX + "prism"):
        return result
    result["href"] = "/working-data?" + urlencode({"text": raster.name})
    receipt = root / "data/receipts/ingest" / raster.relative_to("data/raw")
    try:
        raw = read_regular(receipt.with_name(receipt.name + ".json"), 256 << 10)
        entry = json.loads(raw)
        if (entry["format"], entry["feed"], entry["path"], entry["original"]["sha256"], entry["original"]["bytes"]) != (
                "kfm-sql-feed-receipt-v1", "prism", raster.as_posix(), grid["sourceSha256"], grid["sourceBytes"]):
            return result
        clip_sha = entry["sha256"]
        if not re.fullmatch(r"[a-f0-9]{64}", clip_sha):
            return result
        key = item_id("raw", raster.relative_to("data/raw").as_posix())
        item = index.execute("SELECT id,status FROM items WHERE id=? AND sha256=? AND present=1", (key, clip_sha)).fetchone()
        result.update(clipSha256=clip_sha, receiptSha256=hashlib.sha256(raw).hexdigest(), retrieved=entry.get("retrieved_at"))
        if item:
            result.update(href="/working-data?" + urlencode({"item": item[0]}), itemStatus=item[1],
                          acceptanceHref=acceptance_link(item[0], clip_sha))
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return result


def add_precipitation(db, index, root, fips, year, months):
    normal = prism_grids(db, fips, PRISM_NORMAL_FOLDER, PRISM_NORMAL_FILE)
    actual = prism_grids(db, fips, f"{PRISM_MONTHLY}{year}/", rf"prism_ppt_us_30s_{year}(0[1-9]|1[0-2])\.zip")
    sources = []
    for number, month in enumerate(months, 1):
        baseline = normal.get(number)
        observed = actual.get(number)
        depth = observed["mean"] if observed else None
        reference = baseline["mean"] if baseline else None
        delta = depth - reference if depth is not None and reference is not None and observed["validPixels"] == baseline["validPixels"] else None
        month.update(precip=delta, precipDepthMm=depth, precipNormalMm=reference,
                     precipPixels=observed["validPixels"] if observed else None,
                     precipNormalPixels=baseline["validPixels"] if baseline else None)
        for grid, kind in ((observed, "Monthly precipitation"), (baseline, f"{PRISM_NORMAL_YEARS} normal")):
            if grid:
                sources.append(prism_source(root, index, grid, month["month"], kind))
    return {**PRISM_MEASURE, "sources": sources}


PRISM_MONTHLY = "time_series/us/an/800m/ppt/monthly/"
PRISM_NORMAL_FOLDER = "normals/us/800m/ppt/monthly/"
PRISM_NORMAL_FILE = r"prism_ppt_us_30s_2020(0[1-9]|1[0-2])_avg_30y\.zip"
PRECIP_HISTORY_METHOD = (
    "Each year adds the county mean of the PRISM 800 m monthly precipitation grids and compares the total with the sum of the "
    "1991–2020 monthly normals for the same months. A month counts only when its grid and normal both have a county value over "
    "the same number of cells. A year is complete with all 12 months; only complete years are ranked, with 1 the wettest. "
    "An incomplete year compares only its available months."
)


def precipitation_history(root, fips):
    """Annual county precipitation against the 1991–2020 normal for every retained year."""
    area = counties(root)
    if fips not in area:
        raise ValueError("Choose a Kansas county offered in this workspace.")
    with readonly(root / OBS) as db, readonly(root / INDEX) as index:
        db.execute("BEGIN")
        index.execute("BEGIN")
        tables = {name for (name,) in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if not {"kfm_prism_grids", "kfm_prism_county_stats"} <= tables:
            return {"schema": "kfm.precipitation-history/v1", "checkedAt": checked_at(),
                    "county": {"fips": fips, "name": area[fips]}, "years": [], "method": PRECIP_HISTORY_METHOD, "sources": []}
        normal = prism_grids(db, fips, PRISM_NORMAL_FOLDER, PRISM_NORMAL_FILE)
        # Each year's grids sit in a folder named for that year, and the file name repeats it.
        actual = prism_grids(db, fips, PRISM_MONTHLY, r"(?P<year>[0-9]{4})/prism_ppt_us_30s_(?P=year)(?P<month>0[1-9]|1[0-2])\.zip",
                             key=lambda match: (int(match["year"]), int(match["month"])))
        years = []
        sources = []
        for year in sorted({slot[0] for slot in actual if FIRST_YEAR <= slot[0] <= date.today().year}):
            total = expected = 0.0
            months = 0
            for number in range(1, 13):
                grid, baseline = actual.get((year, number)), normal.get(number)
                if not grid:
                    continue
                sources.append(prism_source(root, index, grid, f"{year}-{number:02}", "Monthly precipitation"))
                if (baseline and grid["mean"] is not None and baseline["mean"] is not None
                        and grid["validPixels"] == baseline["validPixels"]):
                    total += grid["mean"]
                    expected += baseline["mean"]
                    months += 1
            years.append({"year": year, "months": months, "complete": months == 12,
                          "totalMm": round(total, 1) if months else None, "normalMm": round(expected, 1) if months else None,
                          "departureMm": round(total - expected, 1) if months else None,
                          "percentOfNormal": round(100 * total / expected, 1) if months and expected > 0 else None})
        complete = sorted((entry for entry in years if entry["complete"] and entry["percentOfNormal"] is not None),
                          key=lambda entry: -entry["totalMm"])
        for rank, entry in enumerate(complete, 1):
            entry["rank"] = rank
        for number, grid in sorted(normal.items()):
            sources.append(prism_source(root, index, grid, f"{number:02}", f"{PRISM_NORMAL_YEARS} normal"))
    return {"schema": "kfm.precipitation-history/v1", "checkedAt": checked_at(), "county": {"fips": fips, "name": area[fips]},
            "years": years, "completeYears": len(complete), "method": PRECIP_HISTORY_METHOD, "normalUrl": PRISM_NORMALS,
            "sources": sources}


def river_gauges(db, fips, year):
    """Find county stream gauges with a primary mean-discharge series in the selected year."""
    gauges = {}
    conflicts = set()
    for row in db.execute("""
        SELECT s.site_no,s.name,s.drainage_area,s.contributing_drainage_area,s.hydrologic_unit_code,
               t.time_series_id,t.sublocation_identifier,s.file_id,t.file_id
        FROM kfm_usgs_sites s JOIN kfm_usgs_series t USING(monitoring_location_id)
        JOIN kfm_sql_sources a ON a.file_id=s.file_id JOIN kfm_sql_sources b ON b.file_id=t.file_id
        WHERE a.state='complete' AND b.state='complete' AND a.source_id='usgs-sites' AND b.source_id='usgs-series'
          AND s.state_code='20' AND s.county_code=? AND s.agency_code='USGS' AND s.site_type_code='ST'
          AND s.monitoring_location_id='USGS-' || s.site_no AND t.data_type='Daily values'
          AND t.primary_flag='Primary' AND t.parameter_code='00060' AND t.statistic_id='00003' AND t.unit_of_measure='ft^3/s'
          AND EXISTS (SELECT 1 FROM kfm_usgs_daily_values d
                      WHERE d.time_series_id=t.time_series_id AND d.time>=? AND d.time<?)
        ORDER BY s.name,s.site_no,t.time_series_id
    """, (fips[2:], f"{year}-01-01", f"{year+1}-01-01")):
        site, name, area, contributing, huc, series, section, site_file, series_file = row
        if not site or not series or not re.fullmatch(r"[0-9]{8,15}", site) or not re.fullmatch(r"[a-f0-9]{32}", series) or not name:
            continue
        gauge = {"site": site, "name": name, "series": series, "subLocation": section, "drainageSqMi": area,
                 "contributingSqMi": contributing, "subbasinCode": huc, "metadataFileIds": [site_file, series_file],
                 "url": f"https://waterdata.usgs.gov/monitoring-location/USGS-{site}/"}
        if series in gauges and gauges[series] != gauge:
            conflicts.add(series)
        gauges[series] = gauge
    return [gauge for series, gauge in gauges.items() if series not in conflicts]


def gauge_options(root, fips, year):
    area = counties(root)
    if fips not in area or not FIRST_YEAR <= year <= date.today().year:
        raise ValueError("County or year is out of range.")
    with readonly(root / OBS) as db:
        tables = {name for (name,) in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        gauges = river_gauges(db, fips, year) if GAUGE_TABLES <= tables else []
    return {"county": {"fips": fips, "name": area[fips]}, "year": year, "riverGauges": gauges}


def gauge_days(db, gauge, first, last, *, approved_only=False):
    values = defaultdict(dict)
    daily = []
    files = set()
    for time, raw, status, qualifier, file_id in db.execute("""
        SELECT d.time,d.value,d.approval_status,d.qualifier,d.file_id
        FROM kfm_usgs_daily_values d JOIN kfm_sql_sources s USING(file_id)
        WHERE d.time_series_id=? AND d.monitoring_location_id=? AND d.time>=? AND d.time<?
          AND d.parameter_code='00060' AND d.statistic_id='00003' AND d.unit_of_measure='ft^3/s'
          AND s.source_id IN ('usgs-daily-record','usgs-daily-modified') AND s.state='complete'
        ORDER BY d.time
    """, (gauge["series"], "USGS-" + gauge["site"], first, last)):
        try:
            day = date.fromisoformat(time)
        except (ValueError, TypeError):
            continue
        if day.isoformat() != time:
            continue
        try:
            value = float(raw)
        except (ValueError, TypeError):
            value = None
        usable = (value is not None and isfinite(value) and status in ("Approved", "Provisional")
                  and not any(code.strip() == "UNAVAIL" for code in (qualifier or "").split(",")))
        if approved_only and (not usable or status != "Approved"):
            continue
        record = {"date": time, "valueCfs": value if usable else None, "approval": status, "qualifier": qualifier, "fileId": file_id}
        files.add(file_id)
        if not approved_only:
            daily.append(record)
        if usable:
            values[day.year, day.month][day.day] = record
    return values, daily, files


GAUGE_MIN_REFERENCE_YEARS = 10
# Upper bound of each whole-number percentile band, inclusive.
FLOW_CLASSES = ((9, "Much below normal"), (24, "Below normal"), (75, "Normal"), (90, "Above normal"), (100, "Much above normal"))


def flow_standing(value, reference):
    """Mid-rank percentile of a monthly median among the same month's reference medians, and its condition class."""
    if value is None or len(reference) < GAUGE_MIN_REFERENCE_YEARS:
        return None, None
    below = sum(other < value for other in reference)
    equal = sum(other == value for other in reference)
    percentile = round(100 * (below + equal / 2) / len(reference), 1)
    whole = int(percentile + .5)
    return percentile, next(label for bound, label in FLOW_CLASSES if whole <= bound)


def gauge_months(observed, historical, year):
    def complete(record, y, m):
        return len(record) == monthrange(y, m)[1]

    months = []
    for number in range(1, 13):
        days = observed.get((year, number), {})
        amount = [row["valueCfs"] for row in days.values()]
        reference = []
        for y in range(GAUGE_REFERENCE[0], GAUGE_REFERENCE[1] + 1):
            dates = historical.get((y, number), {})
            if complete(dates, y, number):
                reference.append({"year": y, "medianCfs": median(row["valueCfs"] for row in dates.values())})
        full = complete(days, year, number)
        monthly = median(amount) if full else None
        percentile, condition = flow_standing(monthly, [row["medianCfs"] for row in reference])
        months.append({"month": f"{year}-{number:02}", "days": len(days), "calendarDays": monthrange(year, number)[1],
                       "provisionalDays": sum(row["approval"] == "Provisional" for row in days.values()),
                       "qualifiedDays": sum(bool(row["qualifier"]) for row in days.values()),
                       "medianCfs": monthly, "percentile": percentile, "flowClass": condition,
                       "highestDailyMeanCfs": max(amount) if full else None,
                       "referenceCfs": median(row["medianCfs"] for row in reference) if reference else None,
                       "referenceYears": reference})
    return months


def river_profile(root, fips, year, series):
    area = counties(root)
    if fips not in area or not FIRST_YEAR <= year <= date.today().year:
        raise ValueError("County or year is out of range.")
    with readonly(root / OBS) as db, readonly(root / INDEX) as index:
        db.execute("BEGIN")
        index.execute("BEGIN")
        gauge = next((gauge for gauge in river_gauges(db, fips, year) if gauge["series"] == series), None)
        if gauge is None:
            raise ValueError("Choose a gauge in the selected county and year.")
        values, daily, observed = gauge_days(db, gauge, f"{year}-01-01", f"{year+1}-01-01")
        historical, _, reference = gauge_days(db, gauge, f"{GAUGE_REFERENCE[0]}-01-01", f"{GAUGE_REFERENCE[1]+1}-01-01", approved_only=True)
        sources = {label: source_rows(db, index, ids) for label, ids in
                   (("values", observed), ("reference", reference), ("metadata", gauge["metadataFileIds"]))}
    return {"schema": "kfm.river-gauge/v1", "checkedAt": checked_at(), "year": year, "county": {"fips": fips, "name": area[fips]},
            "gauge": gauge, "unit": "ft³/s", "referencePeriod": GAUGE_REFERENCE,
            "methods": GAUGE_METHODS, "months": gauge_months(values, historical, year), "daily": daily, "sources": sources}


FLOW_HISTORY_METHOD = (
    "Each calendar year's flow is the mean of its daily mean discharges and needs a valid value for every day. Provisional days "
    "can enter a recent year and are counted. The reference is the median of the complete 1991–2020 annual means at this gauge, "
    "from approved values. The percentile and condition class compare a year's mean with those reference years, as for months, "
    "and need at least 10 of them. Calendar years are used to match the rest of this page; USGS also reports water years "
    "(October through September)."
)
LOW_FLOW_DAYS = 7
LOW_FLOW_METHOD = (
    "The low flow is the lowest mean of 7 consecutive daily mean discharges inside a complete calendar year, dated by the "
    "window's last day; zero-flow days are days reported at 0 ft³/s. Each year is placed among the complete 1991–2020 years' "
    "7-day lows from approved values with the same percentile bands, and needs at least 10 of them. A window does not cross "
    "into the next year. USGS low-flow statistics such as 7Q10 use climatic years (April through March) and a frequency fit; "
    "this view only ranks observed years."
)


def year_flow(values, year):
    """Annual mean, 7-day low and zero-flow days for a calendar year with every day reported, else None."""
    days = [values[year, month][day] for month in range(1, 13) for day in sorted(values.get((year, month), {}))]
    expected = 366 if monthrange(year, 2)[1] == 29 else 365
    if len(days) != expected:
        return None, days, expected
    flows = [row["valueCfs"] for row in days]
    # Each window is summed afresh: a running sum drifts, which can turn a dry week into -0 or move the date of a tie.
    low, end = min((fsum(flows[index + 1 - LOW_FLOW_DAYS:index + 1]), index) for index in range(LOW_FLOW_DAYS - 1, expected))
    return {"mean": fsum(flows) / expected, "low": low / LOW_FLOW_DAYS,
            "lowEnds": (date(year, 1, 1) + timedelta(days=end)).isoformat(),
            "zeroDays": sum(value == 0 for value in flows)}, days, expected


def gauge_years(observed, historical, first, last):
    """Annual mean and 7-day low flow for complete calendar years, placed among complete 1991–2020 years."""
    reference = [summary for year in range(GAUGE_REFERENCE[0], GAUGE_REFERENCE[1] + 1)
                 if (summary := year_flow(historical, year)[0]) is not None]
    means = [row["mean"] for row in reference]
    lows = [row["low"] for row in reference]
    baseline = median(means) if means else None
    low_baseline = median(lows) if lows else None
    years = []
    for year in range(first, last + 1):
        summary, days, expected = year_flow(observed, year)
        mean = summary["mean"] if summary else None
        low = summary["low"] if summary else None
        percentile, condition = flow_standing(mean, means)
        low_percentile, low_condition = flow_standing(low, lows)
        years.append({"year": year, "days": len(days), "calendarDays": expected,
                      "provisionalDays": sum(row["approval"] == "Provisional" for row in days),
                      "meanCfs": round(mean, 2) if mean is not None else None,
                      "percentOfReference": round(100 * mean / baseline, 1) if mean is not None and baseline else None,
                      "percentile": percentile, "flowClass": condition,
                      "lowFlowCfs": round(low, 2) if low is not None else None,
                      "lowFlowEnds": summary["lowEnds"] if summary else None,
                      "zeroDays": summary["zeroDays"] if summary else None,
                      "lowFlowPercentOfReference": round(100 * low / low_baseline, 1) if low is not None and low_baseline else None,
                      "lowFlowPercentile": low_percentile, "lowFlowClass": low_condition})
    return years, {"medianAnnualMeanCfs": round(baseline, 2) if baseline is not None else None,
                   "medianLowFlowCfs": round(low_baseline, 2) if low_baseline is not None else None,
                   "zeroFlowYears": sum(row["zeroDays"] > 0 for row in reference), "years": len(reference)}


def river_history(root, fips, year, series):
    """Every retained year of annual flow at the selected gauge."""
    area = counties(root)
    if fips not in area or not FIRST_YEAR <= year <= date.today().year:
        raise ValueError("County or year is out of range.")
    with readonly(root / OBS) as db, readonly(root / INDEX) as index:
        db.execute("BEGIN")
        index.execute("BEGIN")
        gauge = next((gauge for gauge in river_gauges(db, fips, year) if gauge["series"] == series), None)
        if gauge is None:
            raise ValueError("Choose a gauge in the selected county and year.")
        last = date.today().year
        observed, _, observed_files = gauge_days(db, gauge, f"{FIRST_YEAR}-01-01", f"{last + 1}-01-01")
        historical, _, reference_files = gauge_days(db, gauge, f"{GAUGE_REFERENCE[0]}-01-01", f"{GAUGE_REFERENCE[1] + 1}-01-01",
                                                    approved_only=True)
        years, reference = gauge_years(observed, historical, FIRST_YEAR, last)
        sources = {"values": source_rows(db, index, observed_files), "reference": source_rows(db, index, reference_files)}
    return {"schema": "kfm.river-history/v1", "checkedAt": checked_at(), "county": {"fips": fips, "name": area[fips]},
            "gauge": gauge, "unit": "ft³/s", "referencePeriod": GAUGE_REFERENCE, "reference": reference, "years": years,
            "method": FLOW_HISTORY_METHOD, "lowFlowMethod": LOW_FLOW_METHOD, "sources": sources}


PEAKS_METHOD = (
    "Each water year (October through September, named for the year it ends) has one annual peak: the highest instantaneous "
    "discharge USGS recorded at the gauge. Peaks are ranked from largest (1) over every water year in the retained record. The "
    "observed-record return interval is (n + 1) / rank and the annual exceedance probability is its inverse (Weibull plotting "
    "positions). These describe this record only; they are not a Bulletin 17C flood-frequency estimate, and the record can "
    "span changes such as upstream reservoirs. USGS qualification codes are shown with their meaning; peaks coded as "
    "affected by regulation or diversion (5, 6), historic (7) or bounded (4, 8) are ranked as reported and counted. A water "
    "year with conflicting peak values is left out and named."
)
PEAKS_DOC = "https://api.waterdata.usgs.gov/ogcapi/v1/collections/peaks"
# USGS peak streamflow qualification codes (peak_cd).
PEAK_CODES = {
    "1": "maximum daily average", "2": "estimate", "3": "affected by dam failure",
    "4": "less than the indicated value (minimum recordable)", "5": "affected to an unknown degree by regulation or diversion",
    "6": "affected by regulation or diversion", "7": "historic peak", "8": "greater than the indicated value",
    "9": "snowmelt, hurricane, ice-jam or debris-dam breakup", "A": "year of occurrence unknown or not exact",
    "Bd": "day of occurrence unknown or not exact", "Bm": "month of occurrence unknown or not exact",
    "C": "record affected by urbanization, mining, agricultural changes, channelization or other",
    "F": "supplied by another agency", "O": "opportunistic value outside systematic collection", "R": "revised",
}


def peak_codes(qualifier):
    """Known USGS peak codes in a qualifier, or None when it is not a list of codes."""
    tokens = re.split(r"[\s,;]+", (qualifier or "").strip())
    return tokens if tokens != [""] and all(token in PEAK_CODES for token in tokens) else None


def gauge_peaks(db, site):
    """Annual peak discharge by water year at one USGS site, with conflicting water years named."""
    found = defaultdict(list)
    files = set()
    for water_year, value, when, qualifier, file_id in db.execute("""
        SELECT p.water_year,p.value,p.time,p.qualifier,p.file_id FROM kfm_usgs_peaks p JOIN kfm_sql_sources s USING(file_id)
        WHERE s.state='complete' AND s.source_id='usgs-peaks' AND p.monitoring_location_id=?
          AND p.parameter_code='00060' AND p.unit_of_measure='ft^3/s'
    """, (f"USGS-{site}",)):
        try:
            number = float(value)
            water_year = int(water_year)
        except (TypeError, ValueError):
            continue
        if 1700 <= water_year <= date.today().year + 1 and isfinite(number) and number >= 0:
            found[water_year].append((number, (when or "")[:10] or None, qualifier or None))
            files.add(file_id)
    peaks, conflicts = [], []
    for water_year in sorted(found):
        values = {row[0] for row in found[water_year]}
        if len(values) > 1:
            conflicts.append(water_year)
            continue
        number, when, qualifier = min(found[water_year], key=lambda row: row[1] or "9999")
        codes = peak_codes(qualifier)
        peaks.append({"waterYear": water_year, "valueCfs": number, "date": when, "qualifier": qualifier,
                      "qualifierMeaning": "; ".join(PEAK_CODES[code] for code in codes) if codes else qualifier,
                      "regulated": bool(codes and {"5", "6"} & set(codes)), "historic": bool(codes and "7" in codes)})
    ordered = sorted(peaks, key=lambda row: -row["valueCfs"])
    total = len(peaks)
    rank, previous = 0, None
    for position, row in enumerate(ordered, 1):
        # Tied peaks share the best rank, as a tie cannot be ordered.
        if row["valueCfs"] != previous:
            rank, previous = position, row["valueCfs"]
        row["rank"] = rank
        row["returnIntervalYears"] = round((total + 1) / rank, 1)
        row["exceedancePercent"] = round(100 * rank / (total + 1), 1)
    return peaks, conflicts, files


def river_peaks(root, fips, year, series):
    """Every retained annual peak at the selected gauge, ranked over the record."""
    area = counties(root)
    if fips not in area or not FIRST_YEAR <= year <= date.today().year:
        raise ValueError("County or year is out of range.")
    with readonly(root / OBS) as db, readonly(root / INDEX) as index:
        db.execute("BEGIN")
        index.execute("BEGIN")
        gauge = next((gauge for gauge in river_gauges(db, fips, year) if gauge["series"] == series), None)
        if gauge is None:
            raise ValueError("Choose a gauge in the selected county and year.")
        available = db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='kfm_usgs_peaks'").fetchone()
        peaks, conflicts, files = gauge_peaks(db, gauge["site"]) if available else ([], [], set())
        sources = source_rows(db, index, files)
    return {"schema": "kfm.river-peaks/v1", "checkedAt": checked_at(), "county": {"fips": fips, "name": area[fips]},
            "gauge": gauge, "unit": "ft³/s", "peaks": peaks, "conflictingWaterYears": conflicts,
            "first": peaks[0]["waterYear"] if peaks else None, "last": peaks[-1]["waterYear"] if peaks else None,
            "regulatedYears": sum(row["regulated"] for row in peaks), "historicYears": sum(row["historic"] for row in peaks),
            "method": PEAKS_METHOD, "codes": PEAKS_DOC, "sources": sources}


GROUNDWATER_DEPTH = "72019"  # depth to water level, feet below land surface
GROUNDWATER_METHOD = (
    "Depth to water is USGS parameter 72019, feet below land surface, at USGS groundwater sites coded to the county. Each "
    "winter runs from December through March and is named for the year of its January; Kansas annual water-level programs "
    "measure in winter, when irrigation pumping has eased. A well's winter value is the median of that winter's unqualified "
    "readings; readings with a qualifier (for example pumping or dry) are counted and left out. The trend is the Sen slope of "
    "the winter values with a two-sided, tie-corrected Mann–Kendall test, estimated with at least 8 winters. A positive slope "
    "means the water is getting deeper. Wells measured at other times of year, and other parameters, are not shown."
)
NATIONAL_AQUIFERS = {"N100HGHPLN": "High Plains aquifer", "N100GLCIAL": "Glacial deposits", "N100ALLUVL": "Alluvial aquifers",
                     "N600DKOTKO": "Dakota aquifer"}


def winter(day):
    """The winter a reading belongs to (December counts toward the next January), or None outside December–March."""
    year, month = int(day[:4]), int(day[5:7])
    return year + 1 if month == 12 else year if month <= 3 else None


def county_wells(db, fips):
    """Winter depth to water for each USGS groundwater site in the county."""
    sites = {}
    for site, name, local, national, depth, file_id in db.execute("""
        SELECT a.site_no,a.name,a.aquifer_code,a.national_aquifer_code,a.well_constructed_depth,a.file_id
        FROM kfm_usgs_sites a JOIN kfm_sql_sources s USING(file_id)
        WHERE s.state='complete' AND s.source_id='usgs-sites' AND a.state_code='20' AND a.county_code=?
          AND a.site_type_code='GW' AND a.agency_code='USGS' AND a.monitoring_location_id='USGS-' || a.site_no
        ORDER BY a.site_no
    """, (fips[2:],)):
        if site and re.fullmatch(r"[0-9]{8,15}", site):
            try:
                depth = float(depth) if depth not in (None, "") else None
            except ValueError:
                depth = None
            sites[site] = {"site": site, "name": name or f"USGS {site}", "aquifer": NATIONAL_AQUIFERS.get(national, national or local),
                           "wellDepthFt": depth, "metadataFileId": file_id,
                           "url": f"https://waterdata.usgs.gov/monitoring-location/USGS-{site}/"}
    readings = defaultdict(lambda: defaultdict(list))
    qualified = defaultdict(int)
    files = set()
    if sites:
        marks = ",".join("?" for _ in sites)
        for location, value, when, qualifier, file_id in db.execute(f"""
            SELECT m.monitoring_location_id,m.value,m.time,m.qualifier,m.file_id
            FROM kfm_usgs_field_measurements m JOIN kfm_sql_sources s USING(file_id)
            WHERE s.state='complete' AND s.source_id='usgs-field-measurements' AND m.kind='groundwater_level'
              AND m.parameter_code=? AND m.unit_of_measure='ft' AND m.monitoring_location_id IN ({marks})
        """, (GROUNDWATER_DEPTH, *(f"USGS-{site}" for site in sites))):
            if not when or not re.match(r"[0-9]{4}-[0-9]{2}", when):
                continue
            season = winter(when)
            try:
                number = float(value)
            except (TypeError, ValueError):
                continue
            if season is None or not isfinite(number):
                continue
            site = location.removeprefix("USGS-")
            files.add(file_id)
            if qualifier:
                qualified[site, season] += 1
            else:
                readings[site][season].append(number)
    wells = []
    for site, info in sites.items():
        seasons = sorted(set(readings[site]) | {season for key, season in qualified if key == site})
        if not seasons:
            continue
        winters = [{"winter": season, "depthFt": round(median(readings[site][season]), 2) if readings[site][season] else None,
                    "readings": len(readings[site][season]), "qualified": qualified[site, season]} for season in seasons]
        points = [(entry["winter"], entry["depthFt"]) for entry in winters if entry["depthFt"] is not None]
        trend = mann_kendall(points) if len(points) >= TREND_MINIMUM_YEARS else None
        if trend:
            trend = {**trend, "senSlopePerYear": round(trend["senSlopePerYear"], 3), "intercept": round(trend["intercept"], 3)}
        valued = [entry for entry in winters if entry["depthFt"] is not None]
        wells.append({**info, "winters": winters, "trend": trend, "valuedWinters": len(points),
                      "first": valued[0] if valued else None, "latest": valued[-1] if valued else None})
    wells.sort(key=lambda well: (-well["valuedWinters"], well["site"]))
    return wells, files, {well["metadataFileId"] for well in wells}


def groundwater_profile(root, fips):
    """Winter groundwater levels and their trends at every USGS well in the county."""
    area = counties(root)
    if fips not in area:
        raise ValueError("Choose a Kansas county.")
    with readonly(root / OBS) as db, readonly(root / INDEX) as index:
        db.execute("BEGIN")
        index.execute("BEGIN")
        tables = {name for (name,) in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        wells, files, metadata = ([], set(), set())
        if {"kfm_usgs_sites", "kfm_usgs_field_measurements"} <= tables:
            wells, files, metadata = county_wells(db, fips)
        sources = {"readings": source_rows(db, index, files), "sites": source_rows(db, index, metadata)}
    trends = [well["trend"] for well in wells if well["trend"]]
    falling = sum(t["p"] < .05 and t["senSlopePerYear"] > 0 for t in trends)
    rising = sum(t["p"] < .05 and t["senSlopePerYear"] < 0 for t in trends)
    return {"schema": "kfm.groundwater-levels/v1", "checkedAt": checked_at(), "county": {"fips": fips, "name": area[fips]},
            "wells": wells, "summary": {"wells": len(wells), "withTrend": len(trends), "falling": falling, "rising": rising,
                                        "noTrend": len(trends) - falling - rising,
                                        "medianSlopeFtPerYear": round(median(t["senSlopePerYear"] for t in trends), 3) if trends else None},
            "method": GROUNDWATER_METHOD, "sources": sources}


SPEARMAN_MINIMUM = 10
RIVER_CLIMATE_METHOD = (
    "Years pair the gauge's complete calendar years with complete PRISM years for the county (all 12 comparable months) and "
    "complete Drought Monitor years (every Tuesday mapped). The association is Spearman's rank correlation with average ranks "
    "for ties; its two-sided p-value uses the large-sample normal approximation (z = ρ√(n−1)), and it is reported with at "
    "least 10 paired years. The gauge drains land beyond this county, so county precipitation and drought stand in for the "
    "basin, and an association between years does not show a cause. Reservoir releases, irrigation and groundwater pumping "
    "also shape flow."
)


def ranks(values):
    """Average ranks from 1, with ties sharing the mean of their positions."""
    order = sorted(range(len(values)), key=values.__getitem__)
    result = [0.0] * len(values)
    start = 0
    while start < len(order):
        stop = start
        while stop + 1 < len(order) and values[order[stop + 1]] == values[order[start]]:
            stop += 1
        for index in order[start:stop + 1]:
            result[index] = (start + stop) / 2 + 1
        start = stop + 1
    return result


def spearman(pairs):
    """Spearman's rho for [(year, x, y)] with a two-sided normal-approximation p-value, or None and the reason."""
    if len(pairs) < SPEARMAN_MINIMUM:
        return None, f"Needs {SPEARMAN_MINIMUM} paired years; {len(pairs)} {'year pairs' if len(pairs) == 1 else 'years pair'}."
    _, xs, ys = zip(*pairs)
    try:
        rho = correlation(ranks(list(xs)), ranks(list(ys)))
    except StatisticsError:
        return None, "One of the series does not vary across the paired years."
    z = rho * sqrt(len(pairs) - 1)
    return {"years": len(pairs), "first": pairs[0][0], "last": pairs[-1][0], "rho": round(rho, 3),
            "p": round(erfc(abs(z) / sqrt(2)), 4)}, None


def river_climate(root, fips, year, series):
    """The gauge's annual flow beside county precipitation and drought for the same years."""
    evidence = snapshot(root, OBS, INDEX, TIGER)
    # Both inputs reuse the answers their own routes cache.
    river = cached("/api/workspace/research/river-history", (fips, year, series), evidence,
                   lambda: river_history(root, fips, year, series))
    rain = cached("precipitation-history", fips, evidence, lambda: precipitation_history(root, fips))
    with readonly(root / OBS) as db, readonly(root / INDEX) as index:
        db.execute("BEGIN")
        index.execute("BEGIN")
        drought, drought_ids, _ = drought_history(db, fips, False)
        drought_sources = source_rows(db, index, drought_ids)
    precipitation = {entry["year"]: entry for entry in rain["years"] if entry["complete"] and entry["percentOfNormal"] is not None}
    dry = {entry["year"]: entry["drought"] for entry in drought["years"] if entry["complete"] and entry["drought"] is not None}
    years = []
    for entry in river["years"]:
        wet = precipitation.get(entry["year"])
        years.append({"year": entry["year"], "meanCfs": entry["meanCfs"], "flowPercent": entry["percentOfReference"],
                      "flowClass": entry["flowClass"], "lowFlowCfs": entry["lowFlowCfs"], "lowFlowClass": entry["lowFlowClass"],
                      "precipPercent": wet["percentOfNormal"] if wet else None, "drought": dry.get(entry["year"])})
    rain_flow, rain_note = spearman([(e["year"], e["precipPercent"], e["meanCfs"]) for e in years
                                     if e["precipPercent"] is not None and e["meanCfs"] is not None])
    drought_low, drought_note = spearman([(e["year"], e["drought"], e["lowFlowCfs"]) for e in years
                                          if e["drought"] is not None and e["lowFlowCfs"] is not None])
    return {"schema": "kfm.river-climate/v1", "checkedAt": checked_at(), "county": river["county"], "gauge": river["gauge"],
            "years": years, "rainFlow": rain_flow, "rainFlowNote": rain_note,
            "droughtLowFlow": drought_low, "droughtLowFlowNote": drought_note, "method": RIVER_CLIMATE_METHOD,
            "sources": {"precipitation": rain["sources"], "drought": drought_sources}}


def surface_samples(db, gauge, year, flows, last_year=None):
    """Keep methods, sample fractions and measurement bases separate."""
    groups = {}
    sample_files, flow_files = set(), set()
    args = (f"USGS-{gauge['site']}", f"{year}-01-01", f"{(last_year or year) + 1}-01-01", *SAMPLE_PARAMETERS)
    codes = ",".join("?" for _ in SAMPLE_PARAMETERS)
    rows = db.execute(f"""
        SELECT a.file_id,a.row_number,a.activity_start_date,a.activity_start_time,a.activity_start_time_zone,
               a.activity_activity_identifier,a.result_measure_identifier,a.usgs_pcode,a.result_characteristic,
               a.result_measure_unit,a.result_method_speciation,a.result_sample_fraction,a.result_analytical_method_identifier_context,
               a.result_analytical_method_identifier,a.result_measure,a.result_measure_status_identifier,
               a.result_measure_qualifier_code,a.result_result_detection_condition,a.detection_limit_type_a,
               a.detection_limit_measure_a,a.detection_limit_measure_unit_a,a.detection_limit_type_b,
               a.detection_limit_measure_b,a.detection_limit_measure_unit_b,a.result_measure_type
        FROM kfm_usgs_samples_results a JOIN kfm_sql_sources s USING(file_id)
        WHERE a.location_identifier=? AND a.activity_start_date>=? AND a.activity_start_date<?
          AND a.activity_media='Water' AND a.activity_media_subdivision='Surface water' AND a.activity_type_code='Sample-Routine'
          AND a.usgs_pcode IN ({codes}) AND s.source_id='usgs-samples-results' AND s.state='complete'
        ORDER BY a.activity_start_date,a.activity_start_time,a.file_id,a.row_number
    """, args)
    for (file, number, day, time, zone, activity, result, code, characteristic, unit, speciation, fraction, namespace, method,
         raw, status, qualifier, detection, kind_a, limit_a, unit_a, kind_b, limit_b, unit_b, measurement_type) in rows:
        try:
            if date.fromisoformat(day).isoformat() != day:
                continue
        except (TypeError, ValueError):
            continue
        limits = [{"type": kind, "value": value, "unit": units} for kind, value, units in
                  [(kind_a, limit_a, unit_a), (kind_b, limit_b, unit_b)] if kind or value or units]
        name, expected_unit = SAMPLE_PARAMETERS[code]
        units_from_limits = {limit["unit"] for limit in limits if limit["unit"]}
        # A nondetect can have a limit and units even when the result has no value.
        effective_unit = unit or (expected_unit if detection and units_from_limits == {expected_unit} else None)
        key = (code, characteristic, effective_unit, speciation, fraction, namespace, method, measurement_type)
        if key not in groups:
            groups[key] = {"label": name, "parameterCode": code, "characteristic": characteristic, "unit": effective_unit,
                           "speciation": speciation, "fraction": fraction, "methodContext": namespace,
                           "method": method, "measurementType": measurement_type, "rows": []}
        try:
            numeric = float(raw)
        except (TypeError, ValueError):
            numeric = None
        unqualified = (numeric is not None and isfinite(numeric) and numeric >= 0 and unit == expected_unit
                       and not qualifier and not detection and status in {"Accepted", "Provisional"})
        flow = flows.get(day)
        groups[key]["rows"].append({"date": day, "time": time, "timeZone": zone, "sampleId": activity,
                                    "resultId": result, "fileId": file, "rowNumber": number, "reportedValue": raw,
                                    "qualifier": qualifier, "detection": detection, "detectionLimits": limits,
                                    "status": status, "value": numeric if unqualified else None,
                                    "flow": flow})
        sample_files.add(file)
        if flow:
            flow_files.add(flow["fileId"])
    order = {code: rank for rank, code in enumerate(SAMPLE_PARAMETERS)}
    ranked = sorted(groups.values(), key=lambda group: (order[group["parameterCode"]],
                    -sum(row["value"] is not None and row["flow"] is not None for row in group["rows"])))
    return ranked, sample_files, flow_files


SAMPLE_YEAR_MINIMUM = 4
TREND_MINIMUM_YEARS = 8
TREND_CENSORED_LIMIT = 0.10
SAMPLE_HISTORY_METHOD = (
    "Each year's median uses unqualified numeric results only and needs at least 4 of them. Results below a detection limit "
    "or carrying a qualifier are counted but not given a value. The trend is the Sen slope of the annual medians with a "
    "two-sided Mann–Kendall test (normal approximation with a tie correction). It is estimated only with at least 8 annual "
    "medians and when no more than 10% of the group's results are below a detection limit. It does not adjust for streamflow "
    "or season, and the months sampled can differ between years."
)


def mann_kendall(points):
    """Sen slope and two-sided Mann–Kendall test for [(year, value)] with distinct years."""
    n = len(points)
    pairs = [(points[i], points[j]) for i in range(n) for j in range(i + 1, n)]
    score = sum((b > a) - (b < a) for (_, a), (_, b) in pairs)
    ties = defaultdict(int)
    for _, value in points:
        ties[value] += 1
    variance = (n * (n - 1) * (2 * n + 5) - sum(t * (t - 1) * (2 * t + 5) for t in ties.values())) / 18
    z = 0.0 if score == 0 or variance <= 0 else (score - (1 if score > 0 else -1)) / sqrt(variance)
    slope = median((b - a) / (y2 - y1) for (y1, a), (y2, b) in pairs)
    return {"years": n, "first": points[0][0], "last": points[-1][0], "senSlopePerYear": slope,
            "intercept": median(value - slope * year for year, value in points),
            "mannKendallS": score, "z": round(z, 3), "p": round(erfc(abs(z) / sqrt(2)), 4)}


def sample_history(groups):
    """Annual summaries and a trend for each measurement group across years."""
    histories = []
    for group in groups:
        values, results, censored = defaultdict(list), defaultdict(int), defaultdict(int)
        for row in group["rows"]:
            year = int(row["date"][:4])
            results[year] += 1
            censored[year] += bool(row["detection"])
            if row["value"] is not None:
                values[year].append(row["value"])
        years = [{"year": year, "results": results[year], "values": len(values[year]), "censored": censored[year],
                  "median": median(values[year]) if len(values[year]) >= SAMPLE_YEAR_MINIMUM else None,
                  "min": min(values[year], default=None), "max": max(values[year], default=None)} for year in sorted(results)]
        points = [(entry["year"], entry["median"]) for entry in years if entry["median"] is not None]
        total, below = sum(results.values()), sum(censored.values())
        trend = note = None
        if len(points) < TREND_MINIMUM_YEARS:
            note = (f"Needs {TREND_MINIMUM_YEARS} years with at least {SAMPLE_YEAR_MINIMUM} unqualified results; "
                    f"{len(points)} {'year qualifies' if len(points) == 1 else 'years qualify'}.")
        elif below > TREND_CENSORED_LIMIT * total:
            note = f"{below} of {total} results are below a detection limit, more than 10%."
        else:
            trend = mann_kendall(points)
        histories.append({**{key: value for key, value in group.items() if key != "rows"},
                          "years": years, "results": total, "censored": below, "trend": trend, "trendNote": note})
    return histories


def samples_history(root, fips, year, series):
    """Every retained year of routine samples at the selected gauge, summarized by measurement group."""
    if fips not in counties(root) or not FIRST_YEAR <= year <= date.today().year:
        raise ValueError("County or year is out of range.")
    with readonly(root / OBS) as db, readonly(root / INDEX) as index:
        db.execute("BEGIN")
        index.execute("BEGIN")
        gauge = next((g for g in river_gauges(db, fips, year) if g["series"] == series), None)
        if gauge is None:
            raise ValueError("Choose a gauge in the selected county and year.")
        available = db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='kfm_usgs_samples_results'").fetchone()
        groups, files = [], set()
        if available:
            groups, files, _ = surface_samples(db, gauge, FIRST_YEAR, {}, last_year=date.today().year)
        sources = source_rows(db, index, files)
    return {"schema": "kfm.river-sample-history/v1", "checkedAt": checked_at(), "countyFips": fips, "gauge": gauge,
            "firstYear": FIRST_YEAR, "groups": sample_history(groups), "sources": sources, "method": SAMPLE_HISTORY_METHOD,
            "documentation": SAMPLE_DOC}


def samples_profile(root, fips, year, series):
    if fips not in counties(root) or not FIRST_YEAR <= year <= date.today().year:
        raise ValueError("County or year is out of range.")
    with readonly(root / OBS) as db, readonly(root / INDEX) as index:
        db.execute("BEGIN")
        index.execute("BEGIN")
        gauge = next((g for g in river_gauges(db, fips, year) if g["series"] == series), None)
        if gauge is None:
            raise ValueError("Choose a gauge in the selected county and year.")
        available = db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='kfm_usgs_samples_results'").fetchone()
        groups, sample_files, flow_files = [], set(), set()
        if available:
            _, daily, _ = gauge_days(db, gauge, f"{year}-01-01", f"{year+1}-01-01")
            flows = {row["date"]: row for row in daily if row["valueCfs"] is not None}
            groups, sample_files, flow_files = surface_samples(db, gauge, year, flows)
        sources = {"samples": source_rows(db, index, sample_files), "dailyFlow": source_rows(db, index, flow_files)}
    return {"schema": "kfm.river-samples/v1", "checkedAt": checked_at(), "year": year, "countyFips": fips, "gauge": gauge,
            "groups": groups, "sources": sources, "method": SAMPLE_METHOD, "documentation": SAMPLE_DOC}


def county_profile(root, fips, year):
    area = counties(root)
    if fips not in area or not FIRST_YEAR <= year <= date.today().year:
        raise ValueError("Choose a Kansas county and a year in the offered range.")
    statewide = snapshot(root, OBS, TIGER)
    with readonly(root / OBS) as db, readonly(root / INDEX) as index:
        # A snapshot across all queries in a database keeps counts and receipts
        # on the same version during a scheduled import.
        db.execute("BEGIN")
        index.execute("BEGIN")
        rows, rejected, ids = timeline(db, fips, year)
        measures = {key: {**info, "sources": source_rows(db, index, ids[key])} for key, info in TIMELINE.items()}
        places = []
        available_tables = {name for (name,) in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        gauges = river_gauges(db, fips, year) if GAUGE_TABLES <= available_tables else []
        state_table = "kfm_usdm_state_stats" in available_tables
        history, history_ids, kansas_ids = drought_history(db, fips, state_table)
        if state_table:
            kansas_ids |= add_kansas_drought(db, rows, year)
            measures["drought"]["kansas"] = {**KANSAS_DROUGHT, "sources": source_rows(db, index, kansas_ids)}
        history["sources"] = source_rows(db, index, history_ids)
        if {"kfm_prism_grids", "kfm_prism_county_stats"} <= available_tables:
            measures["precip"] = add_precipitation(db, index, root, fips, year, rows)
        # Statewide air depends only on the archive version and year, so every county reuses it.
        air, air_ids = cached("kansas-air", (str(root), year), statewide, lambda: kansas_air(db, area, year))
        add_kansas_air(rows, air)
        measures["air"]["kansas"] = {**KANSAS_AIR, "sources": source_rows(db, index, air_ids)}
        if any(row["floodKansas"] is not None for row in rows):
            measures["flood"]["kansas"] = {**KANSAS_FLOOD, "sources": measures["flood"]["sources"]}
        for label, feed, key, method, query, provider_ids in INVENTORIES:
            allowed = ",".join("?" for _ in provider_ids)
            active = {fid for (fid,) in db.execute(
                f"SELECT file_id FROM kfm_sql_sources WHERE state='complete' AND source_id IN ({allowed})", provider_ids)}
            table = query.split("FROM ", 1)[1].split()[0]
            has_inventory = bool(active and table in available_tables)
            records = db.execute(query, {"fips": fips, "county": fips[2:], "name": area[fips]}).fetchall() if has_inventory else []
            standing = None
            if has_inventory:
                # The statewide counts depend only on the archive version, not on the county or year.
                counts = cached("inventory-counts", (str(root), label), statewide, lambda: inventory_counts(db, area, label))
                standing = inventory_standing(counts, fips)
            places.append({"label": label, "feed": feed, "count": len({r[1] for r in records}) if has_inventory else None,
                           "statewide": standing,
                           "relationship": key, "method": method, "sources": source_rows(db, index, active)})
    return {"schema": "kfm.county-research/v1", "checkedAt": checked_at(), "county": {"fips": fips, "name": area[fips]},
            "year": year, "months": rows, "measures": measures, "excludedDates": rejected, "inventories": places,
            "riverGauges": gauges, "droughtHistory": history}


def nass_number(values):
    """Keep publisher suppression and conflicting source values visible."""
    if not values:
        return None, "No estimate in this capture"
    if len(values) > 1:
        return None, "Conflicting estimates"
    value = next(iter(values))
    if value is None:
        return None, "Empty source value"
    value = value.strip()
    if not re.fullmatch(r"(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)(?:\.[0-9]+)?", value):
        return None, value if re.fullmatch(r"\([A-Z]{1,4}\)", value) else "Unusable source value"
    return float(value.replace(",", "")), "Reported"


def wheat_estimates(db, area, first, last):
    """Annual county survey values as {(year, fips, label): {values}} for a span of harvest years."""
    wheat = defaultdict(set)
    crop_ids = set()
    for year, county, label, value, file_id in db.execute("""
        SELECT n.year,n.county_ansi,n.short_desc,n.value,n.file_id
        FROM kfm_nass_quickstats n INDEXED BY kfm_nass_quickstats_commodity
        JOIN kfm_sql_sources s USING(file_id)
        WHERE n.commodity_desc='WHEAT' AND n.year BETWEEN ? AND ? AND n.state_fips_code='20'
          AND n.agg_level_desc='COUNTY' AND n.source_desc='SURVEY' AND n.freq_desc='ANNUAL'
          AND n.reference_period_desc='YEAR' AND n.domain_desc='TOTAL' AND n.domaincat_desc='NOT SPECIFIED'
          AND n.prodn_practice_desc='ALL PRODUCTION PRACTICES' AND n.util_practice_desc='ALL UTILIZATION PRACTICES'
          AND n.short_desc IN (?,?) AND s.state='complete' AND s.source_id='usda-nass-quickstats'
    """, (first, last, WHEAT_YIELD, WHEAT_ACRES)):
        fips = "20" + (county or "")
        if fips in area:
            wheat[int(year), fips, label].add(value)
            crop_ids.add(file_id)
    # A plain dict: callers read with .get, so a shared cached copy is never extended.
    return dict(wheat), crop_ids


def spring_weeks(year):
    """Every USDM map date (a Tuesday) from March through May of the harvest year."""
    return {date(year, month, day).strftime("%Y%m%d") for month in (3, 4, 5)
            for day in range(1, monthrange(year, month)[1] + 1) if date(year, month, day).weekday() == 1}


def spring_drought(db, codes, first, last):
    """Spring weekly D2+ rows as {(fips, year): [(day, value, file_id)]}."""
    keys = set().union(*(spring_weeks(year) for year in range(first, last + 1)))
    marks = ",".join("?" for _ in codes)
    weeks = defaultdict(list)
    for fips, day, value, file_id in db.execute(f"""
        SELECT d.fips,d.map_date,d.d2,d.file_id
        FROM kfm_usdm_county_stats d JOIN kfm_sql_sources s USING(file_id)
        WHERE d.fips IN ({marks}) AND d.map_date>=? AND d.map_date<?
          AND d.measure='area_percent' AND d.statistic_format_id=1
          AND s.state='complete' AND s.source_id='usdm-county-statistics'
    """, (*codes, f"{first}0301", f"{last}0601")):
        if day in keys:
            weeks[fips, int(day[:4])].append((day, value, file_id))
    return weeks


def spring_value(rows, year):
    """Mean spring D2+ share, only when every spring week has one consistent value."""
    keys = spring_weeks(year)
    valid, rejected, ids = unique_values(rows, (0, 100))
    value = sum(valid.values()) / len(keys) if valid.keys() == keys else None
    return {"drought": value, "droughtWeeks": len(valid), "expectedWeeks": len(keys), "rejectedWeeks": rejected}, ids


def wheat_rows(db, area, year):
    wheat, crop_ids = wheat_estimates(db, area, year, year)
    drought = spring_drought(db, tuple(area), year, year)
    rows = []
    drought_ids = set()
    for fips, name in area.items():
        spring, ids = spring_value(drought.get((fips, year), []), year)
        drought_ids.update(ids)
        estimate, status = nass_number(wheat.get((year, fips, WHEAT_YIELD)))
        acres, acres_status = nass_number(wheat.get((year, fips, WHEAT_ACRES)))
        rows.append({"fips": fips, "county": name, "yield": estimate, "yieldStatus": status,
                     "harvestedAcres": acres, "acresStatus": acres_status, **spring})
    return rows, {"yield": crop_ids, "drought": drought_ids}


WHEAT_HISTORY_METHOD = {
    "yield": WHEAT_METHOD["yield"],
    "standing": "Each year's rank orders every Kansas county with a reported survey yield, highest first. Relative yield divides the "
                "county's yield by the median of those counties, so conditions shared by most of Kansas largely cancel out.",
    "drought": WHEAT_METHOD["drought"] + " A year without every spring week is left blank.",
    "interpretation": "NASS does not publish a county estimate every year, and suppressed or missing years stay as gaps. "
                      "Year-to-year differences also reflect harvested acreage, irrigation, disease, freeze and survey revisions.",
    "contrast": "The spring comparison averages relative yield in years whose spring had any D2+ drought and in years whose spring had "
                "none, using only years with both values and at least three years on each side. It describes this county's record, not a cause.",
}


def spring_contrast(years):
    """Mean relative yield in drought springs and in drought-free springs."""
    groups = {"withDrought": [], "withoutDrought": []}
    for entry in years:
        if entry["relative"] is not None and entry["drought"] is not None:
            groups["withDrought" if entry["drought"] > 0 else "withoutDrought"].append(entry["relative"])
    if min(len(values) for values in groups.values()) < 3:
        return None
    return {key: {"years": len(values), "meanRelative": round(sum(values) / len(values), 1)} for key, values in groups.items()}


def wheat_history(root, fips):
    """One county's winter-wheat yield, statewide standing and spring drought for every retained harvest year."""
    area = counties(root)
    if fips not in area:
        raise ValueError("Choose a Kansas county offered in this workspace.")
    last = date.today().year
    statewide = snapshot(root, OBS, TIGER)
    with readonly(root / OBS) as db, readonly(root / INDEX) as index:
        db.execute("BEGIN")
        index.execute("BEGIN")
        # Statewide estimates are the same for every county, so moving between
        # counties reuses them until the archive changes.
        wheat, crop_ids = cached("wheat-estimates", (str(root), last), statewide,
                                 lambda: wheat_estimates(db, area, FIRST_YEAR, last))
        drought = spring_drought(db, (fips,), FIRST_YEAR, last)
        years = []
        drought_ids = set()
        for year in range(FIRST_YEAR, last + 1):
            reported = sorted(value for value, _ in (nass_number(wheat.get((year, code, WHEAT_YIELD))) for code in area)
                              if value is not None)
            estimate, status = nass_number(wheat.get((year, fips, WHEAT_YIELD)))
            acres, acres_status = nass_number(wheat.get((year, fips, WHEAT_ACRES)))
            spring, ids = spring_value(drought.get((fips, year), []), year)
            drought_ids.update(ids)
            middle = median(reported) if reported else None
            years.append({"year": year, "yield": estimate, "yieldStatus": status,
                          "harvestedAcres": acres, "acresStatus": acres_status,
                          "kansasMedian": middle, "countiesReporting": len(reported),
                          "rank": 1 + sum(value > estimate for value in reported) if estimate is not None else None,
                          "relative": round(100 * estimate / middle, 1) if estimate is not None and middle else None,
                          **spring})
        sources = {"yield": source_rows(db, index, crop_ids), "drought": source_rows(db, index, drought_ids)}
    return {"schema": "kfm.wheat-county-history/v1", "checkedAt": checked_at(),
            "county": {"fips": fips, "name": area[fips]}, "years": years, "springContrast": spring_contrast(years),
            "methods": WHEAT_HISTORY_METHOD, "providers": WHEAT_PROVIDERS, "sources": sources}


def wheat_profile(root, year):
    if not FIRST_YEAR <= year <= date.today().year:
        raise ValueError("Choose a year in the offered range.")
    area = counties(root)
    with readonly(root / OBS) as db, readonly(root / INDEX) as index:
        db.execute("BEGIN")
        index.execute("BEGIN")
        rows, ids = wheat_rows(db, area, year)
        sources = {key: source_rows(db, index, ids[key]) for key in ids}
    pairs = [(row["drought"], row["yield"]) for row in rows if row["drought"] is not None and row["yield"] is not None]
    association = None
    if len(pairs) >= 3:
        try:
            association = correlation(*zip(*pairs))
        except StatisticsError:
            pass
    return {"schema": "kfm.wheat-drought/v1", "checkedAt": checked_at(), "year": year, "counties": rows,
            "pairs": len(pairs), "pearson": association, "methods": WHEAT_METHOD,
            "providers": WHEAT_PROVIDERS, "sources": sources}


def dispatch(request, method, store, parsed):
    if not request.guard(header="X-KFM-Session"):
        return
    if method != "GET":
        return request.respond(405, {"error": "Research is read-only."})
    if store.kfm_root is None:
        return request.respond(503, {"error": "The local research archive is unavailable."})
    try:
        store.check_volume()
        root = store.kfm_root
        archive = snapshot(root, OBS, BULK, INDEX, TIGER) + (_stamp(root / PREFIX),)
        evidence = snapshot(root, OBS, INDEX, TIGER)
        def catalog(refresh=False):
            return cached("catalog", None, archive, lambda: archive_inventory(root),
                          refresh=refresh, cache_if=lambda result: stable_catalog_scope(result["scope"]))
        if parsed.path == "/api/workspace/research/catalog" and parsed.query in ("", "refresh=1"):
            return request.respond(200, catalog(refresh=bool(parsed.query)))
        if parsed.path == "/api/workspace/research/overview" and not parsed.query:
            def overview():
                return research_overview(root, catalog())
            return request.respond(200, cached("overview", None, archive, overview,
                                                cache_if=lambda result: stable_catalog_scope(result["sourceScope"])))
        if parsed.path == "/api/workspace/research/locations" and not parsed.query:
            return request.respond(200, cached("locations", None, snapshot(root, TIGER), lambda: location_options(root)))
        if parsed.path == "/api/workspace/research/wheat":
            params = parse_qs(parsed.query, max_num_fields=1, strict_parsing=True)
            if set(params) == {"year"} and re.fullmatch(r"[0-9]{4}", params["year"][0]):
                year = int(params["year"][0])
                return request.respond(200, cached("wheat", year, evidence, lambda: wheat_profile(root, year)))
        if parsed.path == "/api/workspace/research/precipitation-history":
            params = parse_qs(parsed.query, max_num_fields=1, strict_parsing=True)
            if set(params) == {"fips"} and re.fullmatch(r"20[0-9]{3}", params["fips"][0]):
                fips = params["fips"][0]
                return request.respond(200, cached("precipitation-history", fips, evidence, lambda: precipitation_history(root, fips)))
        if parsed.path == "/api/workspace/research/events-history":
            params = parse_qs(parsed.query, max_num_fields=1, strict_parsing=True)
            if set(params) == {"fips"} and re.fullmatch(r"20[0-9]{3}", params["fips"][0]):
                fips = params["fips"][0]
                return request.respond(200, cached("events-history", fips, evidence, lambda: events_history(root, fips)))
        if parsed.path == "/api/workspace/research/groundwater":
            params = parse_qs(parsed.query, max_num_fields=1, strict_parsing=True)
            if set(params) == {"fips"} and re.fullmatch(r"20[0-9]{3}", params["fips"][0]):
                fips = params["fips"][0]
                return request.respond(200, cached("groundwater", fips, evidence, lambda: groundwater_profile(root, fips)))
        if parsed.path == "/api/workspace/research/wheat-county":
            params = parse_qs(parsed.query, max_num_fields=1, strict_parsing=True)
            if set(params) == {"fips"} and re.fullmatch(r"20[0-9]{3}", params["fips"][0]):
                fips = params["fips"][0]
                return request.respond(200, cached("wheat-county", fips, evidence, lambda: wheat_history(root, fips)))
        river_routes = {"/api/workspace/research/river": river_profile,
                        "/api/workspace/research/river-samples": samples_profile,
                        "/api/workspace/research/river-sample-history": samples_history,
                        "/api/workspace/research/river-history": river_history,
                        "/api/workspace/research/river-climate": river_climate,
                        "/api/workspace/research/river-peaks": river_peaks}
        if parsed.path in river_routes:
            params = parse_qs(parsed.query, max_num_fields=3, strict_parsing=True)
            if (set(params) == {"fips", "year", "series"} and all(len(v) == 1 for v in params.values())
                    and re.fullmatch(r"[0-9]{4}", params["year"][0]) and re.fullmatch(r"[a-f0-9]{32}", params["series"][0])):
                key = (params["fips"][0], int(params["year"][0]), params["series"][0])
                profile = cached(parsed.path, key, evidence, lambda: river_routes[parsed.path](root, *key))
                return request.respond(200, profile)
        county_routes = {"/api/workspace/research/county": county_profile, "/api/workspace/research/gauges": gauge_options}
        if parsed.path in county_routes:
            params = parse_qs(parsed.query, max_num_fields=2, strict_parsing=True)
            if set(params) == {"fips", "year"} and all(len(v) == 1 for v in params.values()):
                key = (params["fips"][0], int(params["year"][0]))
                profile = cached(parsed.path, key, evidence, lambda: county_routes[parsed.path](root, *key))
                return request.respond(200, profile)
    except (ValueError, OverflowError):
        return request.respond(400, {"error": "Choose a Kansas county, year, or gauge offered in this workspace."})
    except (OSError, RuntimeError, sqlite3.Error):
        return request.respond(503, {"error": "Local sources are unavailable. Try again after the data drive or pipeline is ready."})
    return request.respond(404, {"error": "Research view was not found."})
