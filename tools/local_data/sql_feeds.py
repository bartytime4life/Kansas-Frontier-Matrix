"""Keep the pipeline PC's local SQL database growing from new public source data.

Each feed fetches only what is new for its source, keeps a Kansas-only raw copy with a receipt
(the original download's URL, size and SHA-256 included), and loads rows additively into
``observations.sqlite``: one transaction per source file, keyed by SHA-256 in ``kfm_sql_sources``,
so a rerun skips what is already loaded and an interrupted load leaves nothing behind. Downloads
run outside the pipeline lock; only database writes take it. The 85 GB aggregate ceiling and the
100 GB free-space floor of the original SQL build still apply.

    python -m tools.local_data.sql_feeds --root STORE --db observations.sqlite \
        [--tiger kansas-tiger-2025.gpkg] [--nwm-gpkg kansas-nwm.gpkg] [--lock pipeline.lock] \
        [--bulk-db kfm-bulk.sqlite] run FEED | status | recovery-report | snapshot --dest DIR [--keep 2] [--lock-held] \
        | snapshot-check --dest DIR

Feeds: captures, iem-wind, ghcnd, storm-events, asos-5min, prism, nwm; and, from 2026-11-02,
usgs-daily, usgs-peaks, usgs-groundwater, water-quality, climdiv, drought, air-quality, nass,
kgs-oil-gas, fema, earthquakes, tornadoes, nws-warnings, cdc-places, census-acs, census-decennial,
eia-seds. ``BULK_FEEDS`` load a second database, ``--bulk-db``, kept outside the per-file
backup; both count against the ceiling. ``snapshot`` and ``snapshot-check`` back up the
database itself (``sql_snapshot.py``).
"""
from __future__ import annotations

import argparse
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import datetime, timezone
import email.utils
import fcntl
import gzip
import hashlib
import http.client
import importlib
import json
import os
from pathlib import Path
import sqlite3
import stat
import sys
import tempfile
import time
from typing import Callable
import urllib.error
import urllib.request

from tools.local_data.file_io import fsync_directory

CAP = None   # the owner, 2026-11-02: "ignore all data caps and floors". Set a byte count to bring the ceiling back.
RESERVE = 5_000_000_000
FREE_FLOOR = 0
USER_AGENT = "KFM-pipeline-sql-feeds/1 (Kansas Frontier Matrix local research database)"
FEEDS = {
    "captures": "tools.local_data.sql_feed_sources:captures",
    "iem-wind": "tools.local_data.sql_feed_sources:iem_wind",
    "ghcnd": "tools.local_data.sql_feed_sources:ghcnd",
    "storm-events": "tools.local_data.sql_feed_sources:storm_events",
    "asos-5min": "tools.local_data.sql_feed_sources:asos_fivemin",
    "prism": "tools.local_data.sql_feed_prism:prism",
    "nwm": "tools.local_data.sql_feed_nwm:nwm",
    # Kansas sources the owner added on 2026-11-02, for the local database only.
    "usgs-daily": "tools.local_data.sql_feed_water:usgs_daily",
    "usgs-peaks": "tools.local_data.sql_feed_water:usgs_peaks",
    "usgs-groundwater": "tools.local_data.sql_feed_water:usgs_groundwater",
    "water-quality": "tools.local_data.sql_feed_water:water_quality",
    "climdiv": "tools.local_data.sql_feed_climate:climdiv",
    "drought": "tools.local_data.sql_feed_climate:drought",
    "air-quality": "tools.local_data.sql_feed_air:air_quality",
    "nass": "tools.local_data.sql_feed_nass:nass",
    "kgs-oil-gas": "tools.local_data.sql_feed_kgs:kgs_oil_gas",
    "fema": "tools.local_data.sql_feed_fema:fema",
    "earthquakes": "tools.local_data.sql_feed_hazards:earthquakes",
    "tornadoes": "tools.local_data.sql_feed_hazards:tornadoes",
    "nws-warnings": "tools.local_data.sql_feed_hazards:nws_warnings",
    "cdc-places": "tools.local_data.sql_feed_hazards:cdc_places",
    "census-acs": "tools.local_data.sql_feed_census:census_acs",
    "census-decennial": "tools.local_data.sql_feed_census:census_decennial",
    "eia-seds": "tools.local_data.sql_feed_census:eia_seds",
    # Recovered feeds: preserve the tables and receipt identities from the existing store.
    "airports": "tools.local_data.sql_feed_structures:airports",
    "obstacles": "tools.local_data.sql_feed_structures:obstacles",
    "dams": "tools.local_data.sql_feed_structures:dams",
    "mines": "tools.local_data.sql_feed_structures:mines",
    "grade-crossings": "tools.local_data.sql_feed_structures:grade_crossings",
    "rail-lines": "tools.local_data.sql_feed_structures:rail_lines",
    "gnis-names": "tools.local_data.sql_feed_places:gnis_names",
    "post-offices": "tools.local_data.sql_feed_places:post_offices",
    "county-boundaries": "tools.local_data.sql_feed_places:county_boundaries",
    "ceded-lands": "tools.local_data.sql_feed_places:ceded_lands",
    "railroads-history": "tools.local_data.sql_feed_places:railroads_history",
    "congress-kansas": "tools.local_data.sql_feed_places:congress_kansas",
    "nps-places": "tools.local_data.sql_feed_places:nps_places",
    "nrhp": "tools.local_data.sql_feed_places:nrhp",
    "pbdb": "tools.local_data.sql_feed_deeptime:pbdb",
    "macrostrat": "tools.local_data.sql_feed_deeptime:macrostrat",
    "radiocarbon": "tools.local_data.sql_feed_deeptime:radiocarbon",
    "neotoma": "tools.local_data.sql_feed_deeptime:neotoma",
    "idigbio-fossils": "tools.local_data.sql_feed_deeptime:idigbio_fossils",
    "banks": "tools.local_data.sql_feed_institutions:banks",
    "exempt-orgs": "tools.local_data.sql_feed_institutions:exempt_orgs",
    "museums-libraries": "tools.local_data.sql_feed_institutions:museums_libraries",
    "schools": "tools.local_data.sql_feed_institutions:schools",
    "historical-topo-maps": "tools.local_data.sql_feed_institutions:historical_topo_maps",
    "usgs-samples": "tools.local_data.sql_feed_institutions:usgs_samples",
    "wikidata-kansas": "tools.local_data.sql_feed_wikidata_plss:wikidata_kansas",
    "plss-grid": "tools.local_data.sql_feed_wikidata_plss:plss_grid",
    "bridges": "tools.local_data.sql_feed_bulk:bridges",
    "epa-facilities": "tools.local_data.sql_feed_bulk:epa_facilities",
    "newspaper-text": "tools.local_data.sql_feed_bulk:newspaper_text",
    "newspaper-text-rebuild": "tools.local_data.sql_feed_bulk:newspaper_text_rebuild",
    "osm-kansas": "tools.local_data.sql_feed_bulk:osm_kansas",
    "archive-texts": "tools.local_data.sql_feed_texts:archive_texts",
    "newspaper-directory": "tools.local_data.sql_feed_texts:newspaper_directory",
    "towers": "tools.local_data.sql_feed_texts:towers",
    "census-acs-full": "tools.local_data.sql_feed_census:census_acs_full",
    "census-decennial-full": "tools.local_data.sql_feed_census:census_decennial_full",
    "gbif": "tools.local_data.sql_feed_biodiversity:gbif",
    "loc-kansas": "tools.local_data.sql_feed_heritage:loc_kansas",
}
# Large feeds load a separately snapshotted database (--bulk-db).
BULK_FEEDS: frozenset[str] = frozenset({"archive-texts", "bridges", "census-acs-full", "census-decennial-full", "epa-facilities", "gbif", "newspaper-text", "newspaper-text-rebuild", "osm-kansas"})
BULK_SCHEMA = """
CREATE TABLE IF NOT EXISTS kfm_sql_sources (
 file_id INTEGER PRIMARY KEY, source_id TEXT NOT NULL, source_path TEXT NOT NULL,
 sha256 TEXT NOT NULL UNIQUE, source_bytes INTEGER NOT NULL, source_url TEXT NOT NULL,
 receipt_json TEXT NOT NULL, imported_rows INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS kfm_sql_build (
 name TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
"""
SCHEMA = """
CREATE TABLE IF NOT EXISTS kfm_feed_state (
  feed TEXT PRIMARY KEY, state_json TEXT NOT NULL, updated_at TEXT NOT NULL) WITHOUT ROWID;
"""


class FeedError(RuntimeError):
    """A fixed, loggable reason a feed stopped."""

    retry_after: float | None = None   # seconds the provider asked for in Retry-After, on an HTTP_<code> reason
    provider_message: str | None = None  # bounded JSON error description; not included in logs


@dataclass
class Fetched:
    url: str
    body: bytes
    last_modified: str | None = None
    etag: str | None = None


def retry_after_seconds(value: str | None, now: datetime | None = None) -> float | None:
    """Seconds asked for by a Retry-After header (a delay in seconds or an HTTP date), or None when absent or unreadable."""
    if value is None:
        return None
    text = value.strip()
    if text.isdigit():
        return float(text)
    try:
        moment = email.utils.parsedate_to_datetime(text)
    except (TypeError, ValueError, IndexError):
        return None
    if moment is None:
        return None
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return max(0.0, (moment - (now or utc_now())).total_seconds())


def _http_error(error: urllib.error.HTTPError, url: str) -> FeedError:
    failure = FeedError(f"HTTP_{error.code} {url}")
    failure.retry_after = retry_after_seconds(error.headers.get("Retry-After") if error.headers else None)
    if error.code == 400:
        try:
            payload = json.loads(error.read(4096))
            if isinstance(payload, dict) and isinstance(payload.get("description"), str):
                failure.provider_message = payload["description"]
        except (OSError, ValueError, http.client.HTTPException):
            pass
    return failure


def _get(url: str, read: Callable, *, timeout: int, missing_ok: bool, attempts: int, data: bytes | None = None):
    """Fetch url and pass the response to read; supplied data is a form POST.

    A 404 is None when missing_ok; other failures retry, then raise.

    A 4xx raises at once; the FeedError of a 429 (or any refused answer) carries the provider's Retry-After
    as ``retry_after`` seconds, for feeds that wait it out with a Throttle."""
    for attempt in range(attempts):
        try:
            # EIA's API answered our name with HTTP 403 and the library's own with data (2026-12-29). The key in the URL says who asks.
            headers = {} if url.startswith("https://api.eia.gov/v2/seds/data/") else {"User-Agent": USER_AGENT}
            if data is not None:
                headers["Content-Type"] = "application/x-www-form-urlencoded; charset=utf-8"
            request = urllib.request.Request(url, data=data, headers=headers)
            with urllib.request.urlopen(request, timeout=timeout) as response:
                return read(response)
        except urllib.error.HTTPError as error:
            if error.code == 404 and missing_ok:
                return None
            if error.code < 500 or attempt == attempts - 1:
                raise _http_error(error, url) from None
        # IncompleteRead (a connection dropped mid-transfer, as IEM did on 2026-11-02) is an HTTPException,
        # not a ConnectionError: retried like the others.
        except (urllib.error.URLError, TimeoutError, ConnectionError, http.client.HTTPException) as error:
            if attempt == attempts - 1:
                raise FeedError(f"FETCH_FAILED {url}: {error}") from None
        time.sleep(5 * 4 ** attempt)
    raise FeedError(f"FETCH_FAILED {url}")


def http_fetch(url: str, *, limit: int, timeout: int = 120, missing_ok: bool = False, attempts: int = 3,
               data: bytes | None = None) -> Fetched | None:
    """Fetch into memory with a byte ceiling; supplied data is a form POST."""
    def read(response):
        expected = getattr(response, "length", None)
        body = response.read(limit + 1)
        if len(body) > limit:
            raise FeedError(f"RESPONSE_TOO_LARGE {url}")
        # A sized read can end quietly on a dropped connection, even with parseable JSON.
        if expected is not None and len(body) != expected:
            raise http.client.HTTPException(f"Incomplete download: expected {expected} bytes, received {len(body)}")
        return Fetched(url, body, response.headers.get("Last-Modified"), response.headers.get("ETag"))
    return _get(url, read, timeout=timeout, missing_ok=missing_ok, attempts=attempts, data=data)


def http_download(url: str, dest: Path, *, limit: int, timeout: int = 600, missing_ok: bool = False, attempts: int = 3) -> Fetched | None:
    """GET url into the file dest (replaced), with a byte ceiling, for downloads too large to hold in memory.
    The returned Fetched has an empty body."""
    def read(response):
        expected = getattr(response, "length", None)
        total = 0
        with open(dest, "wb") as out:
            while chunk := response.read(1 << 20):
                total += len(chunk)
                if total > limit:
                    raise FeedError(f"RESPONSE_TOO_LARGE {url}")
                out.write(chunk)
        # HTTPResponse.read(size) can return early EOF without raising IncompleteRead.
        if expected is not None and total != expected:
            raise http.client.HTTPException(f"Incomplete download: expected {expected} bytes, received {total}")
        return Fetched(url, b"", response.headers.get("Last-Modified"), response.headers.get("ETag"))
    return _get(url, read, timeout=timeout, missing_ok=missing_ok, attempts=attempts)


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        while chunk := handle.read(1 << 20):
            digest.update(chunk)
    return digest.hexdigest()


def canonical(value) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


# --- Provider throttling: wait, then continue, within a per-run budget ------------------------------

_sleep = time.sleep                 # replaced in tests
THROTTLE_CODES = ("HTTP_429",)      # a 503 counts too when it carries Retry-After (a provider using it to throttle)
THROTTLE_FIRST_WAIT = 60.0          # seconds, the first wait of a run without a Retry-After
THROTTLE_LONGEST_WAIT = 900.0       # the backoff doubles per consecutive refusal up to this
THROTTLE_BUDGET = 2700.0            # seconds of waiting one run may spend in all (the feed services allow 6 h)


class Throttle:
    """A run's patience with a provider's throttling: a refused request is waited out, then made again.

    A refusal is an HTTP_429 (or another code in ``codes``), or an HTTP_503 that carries Retry-After, where a
    provider uses it to throttle. The wait is what Retry-After asks when present, else a bounded backoff:
    ``first`` seconds, doubled per consecutive refusal, at most ``longest``. The waits of one run are bounded
    by ``budget`` seconds: a refusal whose wait would pass it is not waited out, ``wait`` answers False, and the
    feed stops with its existing reason code, keeping what loaded, so the next run continues from its saved
    state. Every wait is noted in the journal as ``feed_throttled``.
    """

    def __init__(self, ctx, feed: str, *, codes=THROTTLE_CODES, first: float = THROTTLE_FIRST_WAIT,
                 longest: float = THROTTLE_LONGEST_WAIT, budget: float = THROTTLE_BUDGET):
        self.ctx, self.feed, self.codes, self.first, self.longest, self.budget = ctx, feed, tuple(codes), first, longest, budget
        self.refusals, self.consecutive, self.waited, self.requests = 0, 0, 0.0, 0

    def throttled(self, error: BaseException) -> bool:
        """Whether error is a provider's refusal that this throttle waits out."""
        if not isinstance(error, FeedError):
            return False
        code = str(error).split(" ", 1)[0]
        return code in self.codes or (code == "HTTP_503" and error.retry_after is not None)

    def wait(self, error: BaseException) -> bool:
        """True after waiting out a refusal; False when error is not one, or when the run's budget is spent."""
        if not self.throttled(error):
            return False
        asked = error.retry_after
        seconds = max(1.0, asked) if asked is not None else min(self.first * 2 ** self.consecutive, self.longest)
        if self.waited + seconds > self.budget:
            self.ctx.note("feed_throttled", feed=self.feed, status=str(error).split(" ", 1)[0], wait_seconds=round(seconds),
                          waited_seconds=round(self.waited), refusals=self.refusals + 1, budget_seconds=round(self.budget), stopped=True)
            return False
        self.refusals += 1
        self.consecutive += 1
        self.ctx.note("feed_throttled", feed=self.feed, status=str(error).split(" ", 1)[0], wait_seconds=round(seconds),
                      waited_seconds=round(self.waited), refusals=self.refusals, retry_after=asked is not None)
        _sleep(seconds)
        self.waited += seconds
        return True

    def fetch(self, url: str, **options):
        """ctx.fetch(url, ...), made again after each refusal the budget allows; other failures raise as they are."""
        while True:
            self.requests += 1
            try:
                fetched = self.ctx.fetch(url, **options)
            except FeedError as error:
                if self.wait(error):
                    continue
                raise
            self.consecutive = 0
            return fetched

    def summary(self) -> dict:
        return {"throttled": self.refusals, "waited_seconds": round(self.waited)}


@dataclass
class Context:
    root: Path
    db_path: Path
    tiger: Path | None = None
    nwm_gpkg: Path | None = None
    lock: Path | None = None
    fetch: Callable[..., Fetched | None] = http_fetch
    download: Callable[..., Fetched | None] | None = None   # None: http_download, or ctx.fetch when that is replaced
    now: Callable[[], datetime] = utc_now
    log: Callable[[dict], None] = lambda line: print(json.dumps(line, sort_keys=True), flush=True)
    catalogs: list[Path] = field(default_factory=list)
    floor: int = FREE_FLOOR
    shared_dirs: list[Path] = field(default_factory=list)   # the other database's folder, counted against the ceiling
    bulk_db: Path | None = None
    lock_depth: int = 0
    throttle: Throttle | None = None   # the run's patience with the provider's refusals, set by the feeds that wait them out

    def note(self, event: str, **fields) -> None:
        self.log({"at": self.now().strftime("%Y-%m-%dT%H:%M:%SZ"), "event": event, **fields})


def download(ctx: Context, url: str, dest: Path, *, limit: int, timeout: int = 600, missing_ok: bool = False) -> Fetched | None:
    """Stream url into dest (see http_download). Where a test replaced ctx.fetch, the download goes through it."""
    if ctx.download is not None:
        return ctx.download(url, dest, limit=limit, timeout=timeout, missing_ok=missing_ok)
    if ctx.fetch is http_fetch:
        return http_download(url, dest, limit=limit, timeout=timeout, missing_ok=missing_ok)
    fetched = ctx.fetch(url, limit=limit, timeout=timeout, missing_ok=missing_ok)
    if fetched is None:
        return None
    Path(dest).write_bytes(fetched.body)
    return Fetched(fetched.url, b"", fetched.last_modified, fetched.etag)


def temp_path(ctx: Context, name: str) -> Path:
    """A scratch file on the store's filesystem but outside data/, so the per-file backup never sees it."""
    if "/" in name or name.startswith("."):
        raise FeedError("TEMP_NAME_UNSAFE")
    folder = ctx.root / "tmp-sql-feeds"
    folder.mkdir(mode=0o700, exist_ok=True)
    return folder / f"{os.getpid()}-{name}"


def store_raw(ctx: Context, feed: str, name: str, body: bytes | Path, *, url: str, fetched: Fetched | None = None,
              original: bytes | Path | None = None, extra: dict | None = None) -> tuple[Path, str]:
    """Write one immutable raw object and its receipt under data/raw/sql-feeds/<feed>/.

    body is what is kept (for curated sources, the Kansas-only subset): bytes, or a file from
    temp_path() that is moved into place. original, when given, is the full download (bytes or a
    file, left where it is), recorded only by size and SHA-256.
    """
    if "/" in feed or ".." in Path(name).parts or name.startswith("/"):
        raise FeedError("RAW_NAME_UNSAFE")
    path = ctx.root / "data/raw/sql-feeds" / feed / name
    receipt_path = ctx.root / "data/receipts/ingest/sql-feeds" / feed / (name + ".json")
    is_file = isinstance(body, Path)
    digest, size = (file_sha256(body), body.stat().st_size) if is_file else (sha256(body), len(body))
    identity = {"format": "kfm-sql-feed-receipt-v1", "feed": feed, "path": str(path.relative_to(ctx.root)),
                "sha256": digest, "bytes": size}
    recovered = _check_feed_raw(path, name, size, digest)
    has_receipt = _check_feed_receipt(receipt_path, identity)
    if not recovered:
        try:
            _publish_feed_object(path, body)
        except FileExistsError:
            if not _check_feed_raw(path, name, size, digest):
                raise FeedError(f"RAW_OBJECT_CHANGED {name}") from None
            recovered = True
    if not has_receipt:
        receipt = {**(extra or {}), **identity, "source_url": url,
                   "retrieved_at": ctx.now().strftime("%Y-%m-%dT%H:%M:%SZ"),
                   "last_modified": fetched.last_modified if fetched else None, "etag": fetched.etag if fetched else None}
        if recovered:
            receipt["receipt_recovered"] = True
        if original is not None:
            content = ({"sha256": file_sha256(original), "bytes": original.stat().st_size} if isinstance(original, Path)
                       else {"sha256": sha256(original), "bytes": len(original)})
            receipt["original"] = {**content, "kept": False}
        try:
            _publish_feed_object(receipt_path, (json.dumps(receipt, indent=1, sort_keys=True) + "\n").encode())
        except FileExistsError:
            if not _check_feed_receipt(receipt_path, identity):
                raise FeedError("RAW_RECEIPT_CHANGED") from None
    if is_file and body.resolve() != path.resolve():
        body.unlink()
    return path, digest


def _check_feed_raw(path: Path, name: str, size: int, digest: str) -> bool:
    try:
        info = path.lstat()
    except FileNotFoundError:
        return False
    if not stat.S_ISREG(info.st_mode) or info.st_size != size or file_sha256(path) != digest:
        raise FeedError(f"RAW_OBJECT_CHANGED {name}")
    return True


def _check_feed_receipt(path: Path, identity: dict) -> bool:
    try:
        info = path.lstat()
    except FileNotFoundError:
        return False
    try:
        if not stat.S_ISREG(info.st_mode):
            raise ValueError("not an ordinary receipt file")
        receipt = json.loads(path.read_bytes())
        if not isinstance(receipt, dict) or any(
            type(receipt.get(key)) is not type(value) or receipt[key] != value for key, value in identity.items()
        ):
            raise ValueError("receipt identity mismatch")
    except (OSError, ValueError) as error:
        raise FeedError("RAW_RECEIPT_CHANGED") from error
    return True


def _publish_feed_object(target: Path, data: bytes | Path) -> None:
    """Make a fully written file visible without replacing an existing generation."""
    target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    if isinstance(data, Path):
        os.chmod(data, 0o600)
        with data.open("rb") as handle:
            os.fsync(handle.fileno())
        os.link(data, target)
    else:
        fd, name = tempfile.mkstemp(prefix=".feed-part-", dir=target.parent)
        temporary = Path(name)
        try:
            with os.fdopen(fd, "wb") as handle:
                handle.write(data)
                handle.flush()
                os.fsync(handle.fileno())
            os.link(temporary, target)
        finally:
            temporary.unlink(missing_ok=True)
    fsync_directory(target.parent)


def receipt_for(ctx: Context, path: Path) -> dict:
    relative = path.relative_to(ctx.root / "data/raw/sql-feeds")
    return json.loads((ctx.root / "data/receipts/ingest/sql-feeds" / (str(relative) + ".json")).read_text())


def gz(data: bytes) -> bytes:
    return gzip.compress(data, mtime=0)


def guard(ctx: Context) -> None:
    out = ctx.db_path.parent
    if CAP is not None:
        files = {p.resolve() for d in [out, *ctx.shared_dirs] for p in d.glob("*") if p.is_file()}
        files.update(p.resolve() for p in ctx.catalogs if p.is_file())
        used = sum(p.stat().st_size for p in files)
        if used >= CAP - RESERVE:
            raise FeedError("CEILING_85GB_HEADROOM_STOP")
    stat = os.statvfs(out)
    if stat.f_bavail * stat.f_frsize < ctx.floor:
        raise FeedError("FREE_SPACE_FLOOR_REACHED")


def init_bulk(ctx: Context) -> None:
    """Create the bulk database (outside the per-file backup) with the base tables the feeds expect."""
    if ctx.db_path.is_file():
        return
    ctx.db_path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with pipeline_lock(ctx):
        db = sqlite3.connect(ctx.db_path, isolation_level=None)
        try:
            db.executescript(BULK_SCHEMA)
            db.execute("INSERT OR IGNORE INTO kfm_sql_build VALUES ('bulk-policy', ?)", (canonical({
                "created_at": ctx.now().strftime("%Y-%m-%dT%H:%M:%SZ"),
                "scope": "Large Kansas feeds kept apart from observations.sqlite; same receipts and ceilings",
                "backup": "Separate verified SQLite snapshot (sql_snapshot.py)"}),))
        finally:
            db.close()
    os.chmod(ctx.db_path, 0o600)


def open_db(ctx: Context) -> sqlite3.Connection:
    if not ctx.db_path.is_file():
        raise FeedError("DATABASE_MISSING")
    db = sqlite3.connect(ctx.db_path, timeout=120, isolation_level=None)
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("PRAGMA synchronous=NORMAL")
    db.execute("PRAGMA busy_timeout=120000")
    if not db.execute("SELECT 1 FROM sqlite_master WHERE name='kfm_sql_sources'").fetchone():
        db.close()
        raise FeedError("BASE_BUILD_MISSING")
    with pipeline_lock(ctx):
        db.executescript(SCHEMA)
    return db


def get_state(db: sqlite3.Connection, feed: str) -> dict:
    row = db.execute("SELECT state_json FROM kfm_feed_state WHERE feed=?", (feed,)).fetchone()
    return json.loads(row[0]) if row else {}


def set_state(db: sqlite3.Connection, ctx: Context, feed: str, value: dict) -> None:
    db.execute("INSERT OR REPLACE INTO kfm_feed_state VALUES (?,?,?)",
               (feed, canonical(value), ctx.now().strftime("%Y-%m-%dT%H:%M:%SZ")))


def loaded(db: sqlite3.Connection, digest: str) -> bool:
    row = db.execute("SELECT state FROM kfm_sql_sources WHERE sha256=?", (digest,)).fetchone()
    if row and row[0] not in ("complete", "imported", "superseded"):
        raise FeedError("INCOMPLETE_SOURCE_RECORD")
    return row is not None


def begin_source(db: sqlite3.Connection, ctx: Context, source_id: str, path: Path, digest: str, url: str, receipt: dict, *, manage_transaction: bool = True) -> int | None:
    """Open the one transaction for a source file. None if this exact file is already loaded."""
    if loaded(db, digest):
        return None
    guard(ctx)
    if manage_transaction:
        db.execute("BEGIN IMMEDIATE")
    elif not db.in_transaction:
        raise FeedError("COHORT_TRANSACTION_REQUIRED")
    return db.execute("INSERT INTO kfm_sql_sources(source_id,source_path,sha256,source_bytes,source_url,receipt_json,state) VALUES (?,?,?,?,?,?,?)",
                      (source_id, str(path), digest, path.stat().st_size, url, canonical(receipt), "loading")).lastrowid


def finish_source(db: sqlite3.Connection, file_id: int, rows: int, *, manage_transaction: bool = True) -> None:
    db.execute("UPDATE kfm_sql_sources SET imported_rows=?, state='complete' WHERE file_id=?", (rows, file_id))
    if manage_transaction:
        db.execute("COMMIT")


def load_version(db: sqlite3.Connection, ctx: Context, *, source_id: str, key: str, path: Path, digest: str, url: str,
                 table: str, rows, width: int, manage_transaction: bool = True) -> dict:
    """Load one version of a provider file that is published again over time (a year's file, a bulk
    export), replacing the version loaded before: in one transaction its rows are deleted and its
    source record is marked superseded. key names the file across versions and is recorded in the
    receipt (store_raw extra={"key": key}). rows yields tuples of width values; each is stored as
    (file_id, row_number, *values), so table needs file_id as the first column of an index.
    Call with the pipeline lock held. With manage_transaction=False, an outer
    caller owns one already-open cohort transaction, including rollback."""
    if not manage_transaction and not db.in_transaction:
        raise FeedError("COHORT_TRANSACTION_REQUIRED")
    receipt = receipt_for(ctx, path)
    if receipt.get("key") != key:
        raise FeedError(f"RECEIPT_KEY_MISMATCH {key}")
    previous = db.execute("SELECT file_id, sha256 FROM kfm_sql_sources WHERE source_id=? AND state='complete' "
                          "AND json_extract(receipt_json,'$.key')=?", (source_id, key)).fetchall()
    if digest in {sha for _, sha in previous}:
        return {"state": "unchanged", "rows": 0, "superseded": 0}
    if loaded(db, digest):
        # The same bytes are already recorded for another key, or for an older version of this one.
        raise FeedError(f"SOURCE_CONTENT_SHARED {key}")
    file_id = begin_source(db, ctx, source_id, path, digest, url, receipt, manage_transaction=manage_transaction)
    try:
        for old, _ in previous:
            db.execute(f"DELETE FROM {table} WHERE file_id=?", (old,))
            db.execute("UPDATE kfm_sql_sources SET state='superseded' WHERE file_id=?", (old,))
        sql, batch, count = f"INSERT INTO {table} VALUES ({','.join('?' * (width + 2))})", [], 0
        for row in rows:
            if len(row) != width:
                raise FeedError(f"ROW_SHAPE {key} {count + len(batch) + 1}")
            batch.append((file_id, count + len(batch) + 1, *row))
            if len(batch) == 20000:
                db.executemany(sql, batch)
                count += len(batch)
                batch = []
        db.executemany(sql, batch)
        count += len(batch)
        finish_source(db, file_id, count, manage_transaction=manage_transaction)
    except BaseException:
        if manage_transaction:
            db.execute("ROLLBACK")
        raise
    return {"state": "loaded", "rows": count, "superseded": len(previous)}


# The hourly working-data analysis holds the lock while it runs; on the dev PC it took 15 min 18 s and 15 min 34 s
# on 2026-11-22, and feeds that waited the former 15 minutes gave up just before it finished (PIPELINE_LOCK_BUSY).
PIPELINE_LOCK_WAIT = 1800


@contextmanager
def pipeline_lock(ctx: Context, wait_seconds: int | None = None):
    """The PC pipeline's exclusive lock (captures, analysis, backups). No-op when not configured.

    Re-entrant within one run: flock is held per open file, so a nested take would wait on itself.
    """
    if ctx.lock is None or ctx.lock_depth:
        ctx.lock_depth += 1
        try:
            yield
        finally:
            ctx.lock_depth -= 1
        return
    with open(ctx.lock, "a") as handle:
        deadline = time.monotonic() + (PIPELINE_LOCK_WAIT if wait_seconds is None else wait_seconds)
        while True:
            try:
                fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                if time.monotonic() > deadline:
                    raise FeedError("PIPELINE_LOCK_BUSY") from None
                time.sleep(5)
        ctx.lock_depth = 1
        try:
            yield
        finally:
            ctx.lock_depth = 0
            fcntl.flock(handle, fcntl.LOCK_UN)


def resolve(feed: str):
    if feed not in FEEDS:
        raise FeedError(f"FEED_UNKNOWN {feed}")
    module, name = FEEDS[feed].split(":")
    return getattr(importlib.import_module(module), name)


def status(ctx: Context) -> dict:
    db = sqlite3.connect(f"file:{ctx.db_path}?mode=ro", uri=True)
    try:
        states = {feed: json.loads(body) | {"updated_at": at} for feed, body, at in
                  db.execute("SELECT feed,state_json,updated_at FROM kfm_feed_state")} \
            if db.execute("SELECT 1 FROM sqlite_master WHERE name='kfm_feed_state'").fetchone() else {}
        rows = db.execute("SELECT COALESCE(SUM(imported_rows),0), COUNT(*) FROM kfm_sql_sources WHERE state='complete'").fetchone()
    finally:
        db.close()
    return {"feeds": states, "source_rows": rows[0], "source_files": rows[1], "database_bytes": ctx.db_path.stat().st_size}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--db", type=Path, required=True)
    parser.add_argument("--tiger", type=Path)
    parser.add_argument("--nwm-gpkg", type=Path)
    parser.add_argument("--lock", type=Path)
    parser.add_argument("--catalog", type=Path, action="append", default=[], help="Other databases counted against the 85 GB ceiling")
    parser.add_argument("--bulk-db", type=Path, help="Database for the BULK_FEEDS, also counted against the ceiling")
    sub = parser.add_subparsers(dest="command", required=True)
    run = sub.add_parser("run")
    run.add_argument("feed", choices=sorted(FEEDS))
    sub.add_parser("status")
    from tools.local_data import sql_feed_recovery

    recovery = sub.add_parser("recovery-report", help="Report feed attempts and checkpoint timestamps from journal messages on stdin")
    recovery.add_argument("--feed", action="append", choices=sorted(FEEDS),
                          help="Replace the 19-feed primary hourly/daily profile; repeat to select several")
    recovery.add_argument("--max-age-hours", type=sql_feed_recovery.positive_hours,
                          help="Override the successful-execution age limit for every selected feed")
    recovery.add_argument("--run-timeout-hours", type=sql_feed_recovery.positive_hours, default=8)
    recovery.add_argument("--hold-age-hours", type=sql_feed_recovery.positive_hours, default=24)
    snap = sub.add_parser("snapshot", help="Verified copy of the database on the backup volume, keeping the newest --keep")
    snap.add_argument("--dest", type=Path, required=True)
    snap.add_argument("--keep", type=int, default=2)
    snap.add_argument("--lock-held", action="store_true", help="The caller already holds --lock (runtime/backup.sh)")
    check = sub.add_parser("snapshot-check", help="Re-read the newest copy for the monthly restore test")
    check.add_argument("--dest", type=Path, required=True)
    spatial = sub.add_parser("spatial", help="Build or check the R-tree sidecars of every geometry table (sql_spatial.py)")
    spatial.add_argument("action", choices=["build", "check"])
    spatial.add_argument("--table", help="One table instead of all")
    metadata = sub.add_parser("review-metadata", help="Index exact completed feed receipts and draft private metadata")
    metadata.add_argument("--database", choices=("observations", "bulk"), default="observations")
    metadata.add_argument("--limit", type=int, default=5, help="Maximum new evidence records and new drafts per run (1–50 each)")
    metadata.add_argument("--since", metavar="UTC_TIMESTAMP", help="Oldest eligible receipt retrieval time")
    metadata.add_argument("--source-sha256", help="Process one exact source file")
    metadata.add_argument("--retry-held", action="store_true", help="Recheck a held source after repair; requires --source-sha256")
    metadata.add_argument("--qwen-model", help="Installed local Qwen model for optional private annotation drafts")
    metadata.add_argument("--qwen-digest", help="Full pinned digest of the installed model")
    args = parser.parse_args(argv)
    os.umask(0o077)
    bulk = args.command == "run" and args.feed in BULK_FEEDS
    if bulk and not args.bulk_db:
        parser.error(f"{args.feed} loads the bulk database: pass --bulk-db")
    if args.bulk_db and args.bulk_db.resolve() == args.db.resolve():
        parser.error("--bulk-db must be different from --db")
    shared = [p.parent for p in ([args.db] if bulk else [args.bulk_db] if args.bulk_db else [])]
    ctx = Context(root=args.root, db_path=args.bulk_db if bulk else args.db, tiger=args.tiger, nwm_gpkg=args.nwm_gpkg,
                  lock=args.lock, catalogs=args.catalog, shared_dirs=shared, bulk_db=args.bulk_db)
    if args.command == "status":
        result = status(ctx)
        if ctx.bulk_db and ctx.bulk_db.is_file():
            result["bulk"] = status(Context(root=ctx.root, db_path=ctx.bulk_db))
        print(json.dumps(result, indent=1, sort_keys=True))
        return 0
    if args.command == "recovery-report":
        try:
            result = sql_feed_recovery.report(
                sys.stdin.buffer, selected=args.feed or sql_feed_recovery.DEFAULT_RECOVERY_FEEDS, observations=args.db,
                bulk=args.bulk_db, bulk_feeds=BULK_FEEDS, now=ctx.now(), max_age_hours=args.max_age_hours,
                run_timeout_hours=args.run_timeout_hours, hold_age_hours=args.hold_age_hours,
            )
        except ValueError as error:
            print(f"Cannot read feed recovery evidence: {error}", file=sys.stderr)
            return 2
        print(json.dumps(result, indent=1, sort_keys=True))
        return 0
    if args.command == "spatial":
        from tools.local_data import sql_spatial

        code, report = 0, {}
        databases = [(name, path) for name, path in (("observations", args.db), ("bulk", args.bulk_db)) if path is not None]
        # An omitted optional bulk path is different from a requested database that is absent.
        # Preflight every path before a build can write any sidecar.
        for name, path in databases:
            if not path.is_file():
                report[name] = "SPATIAL_DATABASE_MISSING " + str(path)
                ctx.note("spatial_failed", database=name, reason=report[name])
                code = 1
        if code:
            print(json.dumps(report, indent=1, sort_keys=True))
            return code
        matched = False
        for name, path in databases:
            try:
                if args.table:
                    db = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)
                    try:
                        present = args.table in sql_spatial.geometry_tables(db)
                    finally:
                        db.close()
                    if not present:
                        report[name] = []
                        continue
                    matched = True
                part, report[name] = sql_spatial.command(Context(root=ctx.root, db_path=path, lock=ctx.lock, log=ctx.log), args.action, args.table)
            except (FeedError, sqlite3.Error) as error:
                ctx.note("spatial_failed", database=name, reason=str(error))
                part, report[name] = 1, str(error)
            code = max(code, part)
        if args.table and not matched and not code:
            report["table"] = "SPATIAL_TABLE_UNKNOWN " + args.table
            ctx.note("spatial_failed", reason=report["table"])
            code = 1
        print(json.dumps(report, indent=1, sort_keys=True))
        return code
    if args.command in ("snapshot", "snapshot-check"):
        from tools.local_data import sql_snapshot

        try:
            result = (sql_snapshot.snapshot(ctx, args.dest, keep=args.keep, lock_held=args.lock_held)
                      if args.command == "snapshot" else sql_snapshot.check(ctx, args.dest))
        except FeedError as error:
            ctx.note("snapshot_failed", command=args.command, reason=str(error))
            return 1
        print(json.dumps(result, sort_keys=True))
        if "retained_mismatch" in result:
            # A kept copy no longer has its recorded bytes: the new copy is published, but the backup volume needs a look.
            ctx.note("snapshot_failed", command=args.command, reason="SNAPSHOT_RETAINED_MISMATCH " + result["retained_mismatch"])
            return 1
        return 0
    if args.command == "review-metadata":
        from tools.local_data import ai_acceptance, sql_feed_metadata

        if args.database == "bulk":
            if args.bulk_db is None:
                parser.error("review-metadata --database bulk requires --bulk-db")
            ctx.db_path = args.bulk_db
        if bool(args.qwen_model) != bool(args.qwen_digest):
            parser.error("--qwen-model and --qwen-digest must be supplied together")
        try:
            client = ai_acceptance.Qwen(args.qwen_model, args.qwen_digest) if args.qwen_model else None
            result = sql_feed_metadata.review_metadata(ctx, limit=args.limit, since=args.since, source_sha=args.source_sha256,
                                                       retry_held=args.retry_held, client=client)
        except (ValueError, OSError, sqlite3.Error, FeedError) as error:
            reason = str(error) if isinstance(error, (ValueError, FeedError)) else "SQL_METADATA_DATABASE_UNAVAILABLE"
            ctx.note("sql_metadata_failed", database=args.database, reason=reason)
            return 1
        ctx.note("sql_metadata_done", database=args.database, **result)
        return int(bool(result.get("model_pause") or result["evidence_held"] or result["draft_held"]))
    started = time.monotonic()
    started_at = ctx.now().isoformat(timespec="microseconds").replace("+00:00", "Z")
    ctx.note("feed_started", feed=args.feed, started_at=started_at)
    try:
        if bulk:
            init_bulk(ctx)
        summary = resolve(args.feed)(ctx)
    except FeedError as error:
        ctx.note("feed_failed", feed=args.feed, started_at=started_at, reason=str(error),
                 seconds=round(time.monotonic() - started))
        return 1
    except Exception:
        ctx.note("feed_failed", feed=args.feed, started_at=started_at, reason="UNEXPECTED_FEED_ERROR",
                 seconds=round(time.monotonic() - started))
        raise
    ctx.note("feed_done", feed=args.feed, started_at=started_at, seconds=round(time.monotonic() - started), **(summary or {}))
    # The geometry tables' R-tree sidecars follow the rows just written (sql_spatial.py); a failure here is
    # noted and leaves the feed's own result standing.
    from tools.local_data import sql_spatial

    sql_spatial.refresh_after_feed(ctx, args.feed)
    return 0


if __name__ == "__main__":
    # Run the importable module, not this __main__ copy, so FeedError raised by a feed is the class caught here.
    from tools.local_data import sql_feeds

    sys.exit(sql_feeds.main())
