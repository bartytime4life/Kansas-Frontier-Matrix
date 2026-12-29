# Local SQL data relay

Update, 2026-11-24: compact public first pages can now also persist on GoDaddy. Full databases remain on dev. See [resource placement](resource-placement.md) for the bounded cache policy, current scope and validation.

The owner decided on 2026-11-01 that pipeline data stays on the pipeline PC (dev)
and that the hosting SQL database is not used for it. This relay lets the public
site answer fixed, read-only questions from the PC's local SQL databases without
copying them to hosting and without any inbound route to the PC.

- **Phase 1** (PR #5688, live since 2026-11-01 21:02 UTC): Kansas Storm Events.
- **Phase 2** (PR #5691, live since about 2026-11-01 22:00 UTC): every other
  dataset the owner approved for public release on 2026-11-01, listed below,
  through one shared query engine.

## How it works

```
visitor ──GET /api/local-data/{dataset}──▶ site (cache, 15 min fresh / 7 days stale)
                                            │ in-memory queue, signed with the gateway key
PC worker ──POST /api/local-data-worker/v1/lease (long poll, worker key)──▶ site
PC worker ──▶ 127.0.0.1:8788 gateway (verifies request, reads SQLite read-only, signs reply)
PC worker ──POST /api/local-data-worker/v1/result──▶ site (verifies the gateway signature)
```

- It is the same outbound-only relay as home inference (`server/home-relay.mjs`),
  run as a second, separate instance with its own routes, keys, limits and
  global (`Symbol.for('kfm.local-data')`). Neither relay can carry the other's
  routes, and neither worker key is accepted by the other relay.
- The worker holds no gateway key. It cannot create, change or replay a request
  or a reply; the site checks the gateway's signature over the exact request,
  status and bytes before parsing anything.
- The gateway listens on loopback only and opens a database with
  `readOnly: true` for each question. It answers only `GET /v1/health` and one
  `POST /v1/data/{dataset}` route per dataset in
  `scripts/local-data/datasets.mjs`.
- Every question is normalized by the dataset's `parse()` on the site and again
  on the PC: unknown parameters, malformed values and unbounded requests are
  `400 QUERY_INVALID`. Only values, never names, reach SQL as parameters.
- Each dataset names the indexes it relies on. Until they exist the gateway
  refuses the dataset (`DATASET_NOT_READY`) rather than scan a large table. The
  database operations execute in a bounded process pool, so a slow native
  SQLite read cannot block parent authentication or unrelated queries.
- If the worker has not polled for 30 s the PC is treated as away: a visitor gets
  the last cached answer marked `"cache":{"state":"stale"}`, or
  `503 {"state":"local-data-offline"}`. A job handed to a poll whose connection
  had already died still waits out its 15 s lease once.
- The site's cache holds at most 500 answers and 64 MB.

## Public API

`GET /api/local-data` lists every dataset with its parameters and source, and
whether the PC is connected (`online`). It is answered by the site alone.

`GET /api/local-data/{dataset}?…` answers one question. Replies carry `format`
(`kfm-local-data-v1`), `dataset`, the normalized `query`, `total`, `count`,
`rows`, `source` (provider, URL, coverage, notes), `generatedAt` and `cache`
(`live`, `fresh` or `stale`, with its time). Storm Events keeps its phase 1 shape
(`kfm-local-data-storm-events-v1`, `events`). A page over 1,000,000 bytes is
`413 REPLY_TOO_LARGE`; ask for fewer rows.

| Dataset | Source | Required | Other parameters | Rows per page |
|---|---|---|---|---|
| `storm-events` | NOAA NCEI Storm Events | — | `county`, `from`, `to`, `type` | 1–200 (50) |
| `ghcn-stations` | NOAA GHCN-Daily, 2,519 stations | — | `name`, `bbox`, `element` | 1–500 (100) |
| `ghcn-daily` | NOAA GHCN-Daily, 51.5M values | `station` | `from`, `to`, `element` (list) | 1–2000 (500) |
| `ghcndex-indices` | NOAA GHCNDEX (beta) | — | — | 26 |
| `ghcndex` | NOAA GHCNDEX (beta), 2.6M values | `station` | `index`, `from`, `to` (years), `period` | 1–2000 (500) |
| `asos-5min` | NOAA ASOS 5-minute, 5 airports, 2000 | `station` | `from`, `to` (local standard time) | 1–2000 (288) |
| `wind-stations` | IEM, 68 stations | — | `name` | 1–100 (100) |
| `wind-observations` | IEM, 10.4M readings, 1932–2026 | `station` | `from`, `to` (UTC) | 1–2000 (500) |
| `wind-daily` | IEM daily summaries | `station` | `from`, `to` | 1–2000 (366) |
| `prism-county` | PRISM (Oregon State), 37.9M county rows | `variable` | `county`, `step`, `resolution`, `product`, `from`, `to` | 1–2000 (500) |
| `tiger-features` | Census TIGER/Line 2025, 34 layers | `layer` | `id`, `name`, `county`, `bbox`, `geometry` | 1–200 (50); 1–20 (5) with shapes |
| `nwm-reaches` | NWM v3.0 reaches, 101,599 | one of `feature`, `name`, `huc6`, `bbox` | `geometry` | 1–200 (50); 1–50 (10) with shapes |
| `nwm-streamflow` | NWM v3.1, 2026-10-07 run | `feature` | `product` | 1–100 (100) |
| `nws-alerts` | captured NWS alerts | — | `event`, `area` | 1–50 (20) |
| `usgs-earthquakes` | captured USGS earthquakes | — | — | 1–50 (50) |
| `usgs-streamflow-sites` | captured USGS gauges, 181 | — | — | 1–500 (500) |
| `usgs-streamflow` | captured USGS readings, 35k | `site` | `parameter`, `from`, `to` (UTC) | 1–1000 (500) |
| `recovered-observations`, `recovered-bulk` | 186 public recovered collections (`scripts/local-data/recovered-catalog.json`) | `collection` | `after` (cursor), `record` + `field` + `start` (one long field in parts) | 1–50 (20) |
| `near-observations`, `near-bulk` | the 55 public geometry collections, through the pipeline's R-tree sidecars (`tools/local_data/sql_spatial.py`) | `collection`, `bbox` (≤ 2° a side) | `name` (collections with a name column) | 1–200 (50); offset to 5,000; refused `DATASET_NOT_READY` while a sidecar is missing or stale; `totalCapped` qualifies totals above 10,000, displayed as `10,000+` |
| `archive-search` | Chronicling America Kansas pages (OCR, 39,700 at first release) and Internet Archive Kansas texts, through the feeds' FTS5 indexes | `q`, `source` (`newspapers` or `texts`) | `from`, `to` (YYYY or YYYY-MM-DD), `title` (LCCN or IA identifier), `facets` | 1–50 (20); offset to 1,000 |
| `kansas-latest` | summaries the PC rebuilds each hour from its newest road, weather, crime, land and wildlife data (`KFM_LOCAL_DATA_PRODUCTS_DB`) | — | `product` (omit it to list every product with its findings), `county` | 1–250 (250) |

Except for `ghcndex-indices` (a fixed 26-entry dictionary), all take `limit` and `offset`. `GET /api/local-data` gives each parameter's exact
form. Notes that travel with each dataset's `source`:

- **GHCN-Daily:** values are converted from native units where the unit is
  known (PRCP mm, TMAX/TMIN °C, …); `raw` keeps the delivered value; −9999 is
  null.
- **GHCNDEX:** a beta product; period 1–12 is a month, `annual` the year.
- **IEM wind:** `M`/`None` are missing (null), not zero; the same reading captured
  in two exports appears once.
- **PRISM:** modeled cell-center county summaries, not observations or
  area-weighted statistics; citation required; per-file acquisition dates are not
  yet verified. Without `county`, one time-series period for every county.
- **TIGER:** NAD83 longitude/latitude rounded to 6 decimals. Large per-county
  layers (`block`, `block-suffix`, `roads`, `area-water`, `linear-water`,
  `address-ranges`, `edges`, `faces`) need `id`, `county` or `bbox`.
- **NWM:** model output, not gauge observations; values with a non-valid status
  are null. The pipeline has not admitted the source, and the review of v3.0
  reach geometry against v3.1 output is pending. Both caveats travel in the
  public source notes.
- **Captures:** provider properties as captured in October 2026; not live feeds.
  USGS values are mostly provisional.
- **Retry map drawing.** A drawing error leaves the loaded records, selected
  row and source details available. Expand the layer and choose **Retry map
  drawing** to reuse those records without repeating the archive query.
  After 10 seconds without map idle, Explorer offers the same action while
  allowing the original attempt to finish. This delay is a usability choice.
  Map idle alone cannot prove individual features are visible in the viewport.
  To check recovery in a test harness, throw once on repaint after loading
  a page, then retry. Verify the selected row stays selected and the archive
  request count stays at one. Separately delay idle beyond 10 seconds and
  confirm that a later idle clears the notice without a retry.
- **Geometry of loaded records.** The layer panel counts only the rows
  currently held by the browser. Its bar splits those rows into three
  mutually exclusive groups. Later occurrences of an identifier count as
  repeated even if their geometry is unusable. Each first occurrence has
  either usable geometry or no usable geometry under the layer rules.
  Geometry eligibility does not establish that a feature is visible in
  the viewport. For PRISM, a county with geometry can still lack a numeric
  value. A modeled zero remains distinct from missing data.
- **Historical storm dates.** Explorer requires both endpoints for a new
  storm search. Enter calendar dates from 1950-01-01 through 2100-12-31
  in order. Selecting the same day twice searches one day. These are input
  limits, not a guarantee of source coverage. The relay otherwise substitutes
  those outer bounds for empty dates. The collapsed layer identifies the
  loaded interval. While edits are pending, **Load next page** uses that
  interval and **Restore loaded dates** resets both inputs without a request.
  A successful new search updates the shared interval. Reported begin dates
  keep the source's local time convention.
- **PRISM controls.** The layer summary identifies the month and measure
  of the last successful query, even if that query returned no rows.
  Editing a control marks changes pending. **Restore loaded settings**
  resets both controls without a request. **Load selected data** submits
  the current selection. On failure the previous result and shared view
  remain in place. If you edit during a request, the result uses the
  submitted settings and any newer changes remain pending.
- **PRISM county legend.** Only numeric means on loaded, eligible shapes
  contribute to the scale. A single distinct mean uses one swatch in the
  layer color, including zero. A range uses the same two endpoints as the
  map. Labels retain extra digits when rounding would hide a difference
  or turn a nonzero value into zero. If numeric rows lack a common nonblank
  unit or do not match the loaded query month, Explorer keeps the records
  available and suppresses the fill. Changing the month input alone does
  not relabel a previous result. The client cannot independently validate
  the upstream unit or model quality.
- **Paging limits.** The layer stops at 1,000 rows. A notice appears when
  that limit is reached and the last page indicates additional matches.
  A larger capped source count such as 10,000+ is a lower bound. Neither
  count measures geographic coverage. For a control, load 20 fictional
  pages of 50 rows each with 35 usable, 10 unlocated and 5 repeated per
  page. Expect 700, 200 and 100. Inspect an unlocated row and a repeated
  one. Confirm that the values remain available and no substitute point
  is introduced.
- **Explorer record inspection.** If a loaded identifier repeats or is
  blank, the selector numbers the rows in delivery order. These positions
  apply only to the loaded list. Selecting a later occurrence shows its
  own fields and provenance. Only the first occurrence of a key is eligible
  for map geometry. A later row cannot supply a substitute location.
  Appending a page preserves the selected row. A successful reload clears
  the selection. To verify, load two fictional pages with the same ID but
  different values and source receipts. Select row two and check its receipt,
  then pick the mapped feature and check the first receipt. Repeated IDs
  alone cannot establish which edition is authoritative.
- **Archive search:** `q` is words, `"quoted phrases"`, `word*` prefixes (three
  or more letters) and `AND`/`OR`/`NOT` between terms, at most 8 terms; the
  gateway builds the FTS5 expression itself, so column filters, `NEAR` and
  parentheses are refused as `QUERY_INVALID`. Results are ranked by bm25 over
  uncorrected OCR; each snippet marks matched terms between `⟦` and `⟧`.
  `total` stops at 10,000 (`totalCapped`). `facets=1` adds hits by year and by
  title. Newspaper coordinates are each title's place of publication from the
  newspaper directory, not an event location. The pages and texts are the same
  rows `recovered-bulk` already serves (`bulk-newspaper-pages`, `bulk-ia-texts`).

**Publication approvals (owner, 2026-11-01):**

- **Storm Events:** each event's NCEI identifiers, type, county/zone, office,
  begin/end date and time with time zone, direct/indirect injuries and deaths,
  property/crop damage strings as published, magnitude, flood cause, category,
  tornado scale/length/width, begin/end location and coordinates, source,
  episode and event narratives, and data source. The fatalities table (age, sex,
  location of each death) is not exposed.
- **Phase 2:** GHCN-Daily, GHCNDEX (beta), ASOS 5-minute, IEM wind, TIGER 2025,
  NWM streamflow (its record says "source not admitted"), PRISM county climate
  (acquisition dates unverified), and the captured alerts, earthquakes and
  streamflow. Approved knowing those notes.

## Kept current

Since 2026-11-01 the PC's SQL feeds add new data on timers. They are documented
in the pipeline repo's `docs/runbooks/sql-feeds.md`.

| Data | How it's kept current |
|---|---|
| Captures | reviewed by an automatic policy and loaded hourly |
| IEM wind | readings and daily summaries daily, with readings 2003–2026 backfilled a year at a time |
| GHCN-Daily | NOAA's daily update files, as a revision overlay |
| PRISM | new and revised 4 km and 800 m grids, as Kansas county summaries |
| NWM | one 12Z analysis a day, Kansas reaches only |
| Storm Events | newer NCEI yearly files, checked weekly |
| ASOS 5-minute | backfilled a year at a time to 2022, where NCEI's archive ends |

The gateway shows each update as follows:

- **GHCN-Daily:** `ghcn-daily` overlays the revisions on the archived station
  file. The newest insert or update wins, a delete removes the value, and
  `updated` marks a value from an update.
- **PRISM:** `prism-county` serves the newest version of a revised grid.
- **NWM:** `nwm-streamflow` takes `from`/`to` on valid time.

## Indexes

`scripts/local-data/indexes.mjs check|apply [INDEX]` lists or adds the indexes the
datasets name. They are additive, with no row changes.
`pc-pipeline-data/run/add-local-data-indexes.sh SOURCE_CHECKOUT` builds the
missing ones one at a time, each under `run/pipeline.lock`. Captures skip, as
designed, while an index is being built.

The Storm Events file indexes support bounded load-date lookups for the details,
fatalities and locations collections. Check or apply each one by name with the
same observations database configuration as the gateway. Unnamed runs retain
their usual index list.

| Collection | Index name |
| --- | --- |
| Storm Events details | `kfm_storm_event_details_file` |
| Storm Events fatalities | `kfm_storm_event_fatalities_file` |
| Storm Events locations | `kfm_storm_event_locations_file` |

`kfm_storm_filter_cover` is also built by name. It is optional: `storm-events`
answers without it, but counting or filtering then opens every matching event.
With the table out of memory on the PC's spinning disk that took 20 to 45
seconds, past the gateway's 7-second limit. With the index, only the events on
the requested page are opened.

Two more optional indexes are built by name. `kfm_sql_sources_source_url` finds a
GHCN station's archived file in one step; without it every station's receipt is
read first. `kfm_prism_grids_path` holds one PRISM series in one range, so a
question reads that series rather than every grid path.

### Search copy

Newspaper and book searches read about 4.6 GB of index pages, which on a spinning
disk means thousands of separate reads for a common word. `search-copy.mjs refresh`
copies those indexes (no page text) to the file named by `KFM_LOCAL_DATA_SEARCH_DB`,
which should be on a solid-state drive. It never writes the bulk database.

The copy records the state of each text table it came from. A search uses its part
only while that table is unchanged, so a books update leaves newspaper searches on
the copy; otherwise, or when the file is missing or damaged, the search reads the
bulk database as before. A refresh takes unchanged parts from the previous copy. Run the refresh on a timer, clear of
the nightly backups: an unchanged source is left alone. Unset the variable and
restart the gateway to stop using the copy.

### Quick copies

`quick-copy.mjs refresh` keeps two small files in the directory named by
`KFM_LOCAL_DATA_QUICK_DIR`, also on a solid-state drive: one summary row per USGS
streamflow site with the captured NWS alerts and yearly GHCN-Daily counts, and the
map indexes and record names of the bulk geometry tables. It opens the pipeline's
databases read-only.

As with the search copy, each part records what it was made from and is used only
while that still matches; otherwise the question reads the pipeline's database.
Streamflow is different because readings are only ever added: the answer takes
the copied summaries and adds the readings that arrived since, so it is always
current. A changed or removed older reading would show after the next rebuild,
about once a day. Run the refresh every few minutes; it writes nothing when
nothing changed. Record names are the slow part, so each run adds some for up to four
minutes and the next carries on; until a table's names are complete, a name search
reads the pipeline's database. Unset the variable and restart the gateway to stop using it.

Use the pipeline lock for each approved index build. A gateway that caches
index checks until restart needs a reload after a schema change. Gateways
that monitor SQLite's schema version pick up the new indexes automatically.
After the public catalog refreshes, verify the three collection load dates.
They come from the newest referenced file's receipt. Historical receipts
without dates remain undated. Record reads and dataset readiness are
independent of the freshness lookup. Rollback can drop the named indexes
under the same lock.

## Site settings

Off unless all are set. `KFM_LOCAL_DATA_ORIGIN` must be one of the controlled
hosting origins in `server/hosted-ai-origins.mjs`; Live is
`https://kansasfrontiermatrix.com` (`www` redirects there, so a worker polling
`www` would never connect).

| Variable | Value |
|---|---|
| `KFM_LOCAL_DATA` | `1` |
| `KFM_LOCAL_DATA_ORIGIN` | exact origin the worker polls |
| `KFM_LOCAL_DATA_GATEWAY_KEY_ID` / `KFM_LOCAL_DATA_GATEWAY_SECRET` | the PC gateway key |
| `KFM_LOCAL_DATA_WORKER_KEY_ID` / `KFM_LOCAL_DATA_WORKER_SECRET` | the PC worker key; must differ |

## PC services (dev)

`pc-pipeline-data/run/install-local-data.sh SOURCE_CHECKOUT [WORKER_SITE]`:

- copies every `scripts/local-data/*.mjs` file, plus the four shared
  home-inference modules, into
  `pc-pipeline-data/runtime/releases/local-data-<digest>/`, with a
  `release.json` (source commit, branch, whether the source was uncommitted,
  file digests);
- makes the two owner-only keys once, in `pc-pipeline-data/transfer-access/`;
- writes `pc-pipeline-data/runtime/local-data.env`: the observations database,
  the TIGER and NWM GeoPackages, the key files and the worker's site;
- installs two user units:
  - `kfm-local-data-gateway.service`, enabled; it mounts the data disk first;
  - `kfm-local-data-worker.service`, enabled since Live was switched on.

`node pc-pipeline-data/run/check-local-data.mjs` makes a signed health check
(datasets ready, and any that are not, with the reason) and one sample query. It
prints only the result.

The site and the PC must agree on the routes. Update the PC first: a phase 1
site never asks the new routes, but a phase 2 site's new datasets would be
refused by a phase 1 worker.

## Verification

### Phase 1 — 2026-11-01

- **Tests:** `tests/local-data.test.mjs` with the home-relay and home-inference
  suites, 73/73. Full `npm test`: 2,454 pass, 24 skipped, 0 fail.
- **Local production build** behind a stand-in proxy:
  - live answers in 0.2–0.3 s and cached answers in 7 ms;
  - a 407 KB page passed;
  - the offline, stale and reconnect behavior was checked.
- **Live, 2026-11-01 21:02–21:07 UTC** (`53d527d` published; the dev worker
  polling `https://kansasfrontiermatrix.com`):
  - Sedgwick tornadoes: 91 events, live in 1.0 s, then from cache in 0.4 s;
  - Sedgwick since 2020: 200 events, 261 KB, in 1.3 s;
  - blizzards: 200 events, 407 KB, in 2.7 s;
  - a bad query was refused (400);
  - `www` returned 308 to the apex.

  So the long poll works through Cloudflare and the GoDaddy proxy, and the
  worker key and gateway key on Live match the PC's.

### Phase 2 — 2026-11-01

- **Indexes:** 24 indexes added on dev, one at a time under the pipeline lock;
  captures kept running in between. The ASOS index already existed.

  | Index | Time to build |
  |---|---|
  | GHCN-Daily, 51.5M rows | 74 s |
  | PRISM, 37.9M rows | 58 s |
  | IEM wind, 10.4M rows | 23 s |
  | every other index | under 8 s each |

  `observations.sqlite` grew from 5.3 GB to 7.4 GB; the TIGER GeoPackage grew
  by 0.1 GB.
- **Tests:** `tests/local-data-datasets.test.mjs` uses fixture databases shaped
  like the PC's. It covers:
  - every dataset's answers;
  - refusal until indexes exist;
  - parameter refusal;
  - GeoPackage geometry decoding;
  - PRISM path parsing;
  - the site's catalog and dataset routing.

  With `tests/local-data.test.mjs`, 16/16 pass. Full `npm test` (build and
  2,495 tests): 2,471 pass, 24 skipped, 0 fail.
- **Real databases, through the gateway:** all 17 datasets ready.
  - Most first answers took 0.02–0.4 s.
  - A few cold-disk first reads took 2.5–4 s; PRISM's first question also loads
    its 361k-grid catalog. The gateway's limit is 10 s.
  - The largest pages:

    | Page | Size |
    |---|---|
    | 2,000 PRISM daily rows | 399 KB |
    | the state outline | 307 KB |
    | 2,000 GHCN-Daily values | 284 KB |
    | 2,000 wind readings | 283 KB |
- **Local production build** behind the stand-in proxy, with a phase 2 gateway
  and worker on dev:
  - the catalog listed 17 datasets with `online: true`;
  - every dataset answered live, most in 0.02–0.3 s, and PRISM's first in 3.1 s;
  - a repeated question was served from cache in 18 ms;
  - a whole-state query of the roads layer, an unknown dataset and an
    over-limit page were refused.
- **Rollout, PC first:**
  1. Dev's services were reinstalled from the merged commit `59dae87` at
     21:53 UTC: release `local-data-06e549a9b1fade9b`, no uncommitted source,
     17/17 datasets ready.
  2. The phase 1 site, still on Live, answered a new Storm Events question
     through it in 0.7 s.
  3. Preview was updated to `59dae87`.
  4. The owner published Live at about 22:00 UTC.
- **Live, 2026-11-01 22:02 UTC** (`59dae87`):
  - `/api/local-data` listed 17 datasets with `online: true`.
  - Every dataset answered live from dev, most in 0.4–1.1 s, and PRISM's first
    question, which loads its catalog, in 5.0 s:

    | Question | Answer |
    |---|---|
    | Riley County storm events | 852 |
    | Wichita GHCN-Daily since 2025-07-01 | 500 of 1,377 values |
    | Wichita yearly TXx | 72 |
    | Topeka ASOS, 2000-12-25 | 288 readings |
    | Wichita wind, June 2025 | 287 readings, 30 daily summaries |
    | Riley County 2024 monthly maximum temperature | 12 months |
    | May 2024 precipitation | 105 counties |
    | Lawrence | outline, 56 KB |
    | Riley County | TIGER attributes |
    | Smoky Hill reaches | 608 |
    | One reach's NWM flow | 19 values |
    | NWS warnings | 20 |
    | Earthquakes | 3 |
    | USGS gauges | 181 |
    | One gauge's readings | 194 |

  - A whole-state roads query and an unknown dataset were refused.
  - The dev worker relayed every question successfully.
- **CI:** two of the three checks on `59dae87` passed. `verify-core-delivery`
  was still running when Live was published and at the 22:02 UTC check. It had
  passed for phase 1 (#5688).


### Focused acceptance follow-up — 2026-11-01

See [the acceptance report](local-data-acceptance-2026-11-01.md) for exact
production requests, application digest, limitations and controlled failure tests.
Reproduce the public check with `node scripts/verify-local-data.mjs`; it issues
sequential GET requests with small pages and exits nonzero for discrepancies.

The follow-up candidate rejects repeated URL parameters and impossible calendar
dates, and measures the final public reply (including cache metadata) against
the 1,000,000-byte ceiling. Captured-feed source metadata adds
`temporalMode: historical-capture`. `cache.state: live` means a fresh relay
exchange; it never establishes a current observation, forecast or warning.
`generatedAt` is reply-generation time; use row observation, valid, sent and
expiry timestamps for the scientific time. No numerical uncertainty interval is
implied by a null quality flag or a successful response.

Deployment remains a separate owner-controlled step. Update PC gateway modules
first using the existing release installer, then verify Preview and obtain the
owner's publication decision. In-memory site caches can retain old signed source
notes until refreshed or restarted; acceptance must confirm the new temporalMode
on both the catalog and actual dataset responses. No database migration, index
change, source-admission decision or broader publication approval is included.
Rollback: restore the prior PC runtime release and site application together;
retain all databases and existing records.

## Bounded query execution (2026-11-24)

The gateway keeps signing keys, replay protection and file/terrain routes in the
parent. Two outbound data-worker lanes match two lazily started child processes. A slow
archive read cannot monopolize the outbound lease connection. Children receive only database paths and
allowlisted operations, with an empty environment. Each opens SQLite read-only.
Four jobs may wait; execution is capped at 7 s and total queue plus execution at
8.5 s, below the relay deadline. Over-budget native calls are killed at process
level. Client cancellation retires the queued or active read. Each child has a
256 MiB JavaScript heap limit; this is not a total process-memory guarantee.
Health reuses one handle per database within its operation.

Signed QUERY_TIMEOUT and QUERY_BUSY replies become distinct public slow/busy
states, rather than falsely reporting an online PC as disconnected. A cached
answer may still be served with its existing stale qualification. Archive search
streams native FTS5 rank order and stops after the requested page, retaining
exact filtered facets and the existing 10,000+ count cap.

Before installing this gateway on dev, apply the additive partial index
`kfm_environmental_usgs_site_minute_cover` from `water.mjs` under the existing pipeline
lock. It indexes only USGS captures, with site/time/parameter/geometry expressions and
the original JSON for covering reads; no observations
are changed. Both captured-water datasets require it. Keep all gateway
EnvironmentFile overlays when switching the immutable release.

The optional **3D terrain cells** layer appears in Layers and the Terrain topic
bar. It starts off, independently of the continuous DEM. Ground output keeps its
96×96 budget as the viewport changes; Surface/Canopy retain their native support
and 1 km² analysis limits. During navigation or preparation, one previous
georeferenced footprint remains visible until the replacement is ready. Picking
is paused during that handoff; terminal missing-support responses remove the
previous native grid. No cells are stretched into new coverage, no surface or
canopy is extrapolated from sparse returns, and source readings remain unscaled.

**Base landscape only** switches off all LiDAR cells and raw point overlays,
cancels their in-flight reads, and keeps the continuous terrain and camera
unchanged. The last Ground/Surface/Canopy choice remains available to re-enable.
The direct Terrain topic toggle also restores this base-only state when turned
off. No LiDAR request starts until its optional layer is enabled.

Archive snippets bind the selected FTS row IDs as native SQLite INTEGER values
using JavaScript BigInt. JavaScript Number binds as REAL; the installed FTS5
engine can then read every matching OCR document for a `rowid IN (...)` snippet
query instead of only the selected page. Integer binding preserves the original
FTS ranking, exact facets, snippets and public response schema while avoiding
that unrelated disk I/O. Both newspaper and archive-text paths have tests that
reject any external-content read outside the requested result page. The existing
query time, queue, process and response-size limits remain unchanged.


Archive search navigation exposes the form when a welcome/deep link targets a
query. Accepted queries retain words, source, years and the title filter in the
address; drafts, failures and cancelled responses cannot replace that address.
“Link to this search” opens the first ranked page for those filters. Pagination
moves focus to the newly accepted results unless the reader has moved outside
the search workspace. Collection-finder parameters and explicit collection/hash
destinations remain independent. These links preserve a query, not a frozen data
snapshot: later archive loads may change the matches.


AI context keeps its server clock date at question acceptance throughout that
reply's generation and retention window. A UTC calendar rollover alone therefore
does not withdraw an otherwise unchanged reply. New questions receive the current
date. Each recheck still resolves the current source content, release, policy and
references; changed or unavailable evidence remains withheld. No credential,
model, queue, time or resource allowance changes are required.


### Paging captured streamflow stations

Use the existing source and station index to enumerate distinct IDs. Filter
invalid station IDs before computing the total and applying offsets. Summarize
only the requested stations unless the page includes every station. Keep the
two reads in one SQLite savepoint, including when a caller owns a transaction.
This preserves provisional labels and the existing readings API. No new index,
capture, or publication is required. To roll back, revert the reader change
and its tests together. Check the installed reader separately from hosted Git.

## Nearby page payloads (2026-11-27)

The initial nearby pagination change selects, sorts and paginates packed spatial record IDs
before fetching the full record columns. The inner selector retains the source
row existence join and optional name filter, so orphan sidecar IDs do not consume
page slots. The outer primary-key join loads only the selected page's payloads.
Record identities stay inside SQLite, including packed IDs above JavaScript's
safe integer range. Original row order, values, provenance and long-field handling
remain unchanged.

This bounds full-row projection to returned records rather than intermediate
entries in SQLite's top-N sorter. The 200-row page limit, 5,000 offset limit,
10,000 count cap, spatial/freshness guards, signed transport and deadlines are
unchanged. No index or data migration is needed. Nameless totals still count
sidecar entries, including orphans, while named totals keep the existing row join.
This count behavior is preserved deliberately; totals are not silently redefined.

A bounded read-only bridge comparison returned identical full rows: a 50-row
page at offset 50 took about 2.15 s before and 58 ms with identity pagination in
one native run. A two-row first page changed only slightly (about 30 to 28 ms).
In a later alternating-order, fully warm run, both queries were much faster:
about 36.5–37.7 ms before and 33.8–35.5 ms after. Initial sequential timing can
include cache-warming effects. These are workload-specific observations, not a
controlled cold-cache or disk-contention speedup; the earlier 7.5-second public
timeout was not reproduced. Tests count
payload evaluations directly, including offsets, names, empty pages, orphan IDs
and packed identities above the JavaScript safe range.

The dev gateway may carry a derivative of its exact installed release with only
`near.mjs` changed. Preserve every other installed file, its custom gateway entry,
all environment overlays and the worker runtime. Bind the complete derivative
file map explicitly; do not claim its digest follows an unknown historical
bundler. Keep the previous release and executable overrides for rollback. This
source change does not publish the hosted application or admit additional data.

### Ordered identity lookup for unnamed pages

Without a name filter, the reader now sorts matching R-tree identities before
looking up source rows. It walks that ordered iterator only until it has skipped
the requested number of existing records and filled the page. Orphan extents
consume neither the offset nor a page slot. Skipped records need only a source
primary-key existence check; full payloads are fetched for returned records.
This removes the spatial-first source-index join across every matching extent.
Named queries retain their existing filtered selector and count behavior.

Packed-ID shifts and masks remain in SQLite. Only the two original 32-bit key
components cross into JavaScript for bound lookups. Native Node 22.13 or newer
provides the [statement iterator](https://nodejs.org/download/release/latest-jod/docs/api/sqlite.html#statementiteratenamedparameters-anonymousparameters).
Breaking after a filled page closes the iterator so the connection can be reused.

Synthetic tests count the consumed identity prefix, existence checks and payload
lookups with an orphan ahead of a page and many later matching records. Exact
native comparisons preserve all rows, columns, totals and provenance for first,
offset, maximum-offset and empty pages. Cache effects remain substantial: one
fully warm maximum-offset comparison took 58 ms with the previous reader and
68 ms with this reader; a cold standalone prototype still took about 21 seconds.
This bounds source lookup work, not cold storage latency. Existing query deadlines,
request/page/count limits, freshness checks and read-only access remain intact.

### Check the storm and bridge queries after intake

The read-only warmer covers a county-only storm query in Riley County and a
bounded NBI bridge window alongside the existing Sedgwick tornado and bulk
collection questions. The storm row count comes from the internal reader before
the gateway renames the array to `events`. The log carries counts and timings.

Record the first public response and any retry separately. Check the cache
state even on HTTP 200. A stale response or a failed local query remains a
freshness incident. Warming cannot establish source currency or guarantee
cache residency after a large scan. Keep the existing query deadlines.
A hosted merge alone does not replace the workstation's pinned warmer.
For rollback, restore the previous local warmer and its matching dependencies.

ASOS and wind warm-ups use fixed historical windows because their counts
cover the full requested date range even for small pages. These samples do
not measure the latest observation. Keep the separate feed receipt checks.
