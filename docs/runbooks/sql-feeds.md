# SQL feeds on the pipeline PC

## Diagnose a missing observation

1. Select the feed and the expected source period. A successful service can ingest zero revised rows, and a recent service start can precede a failed or deferred capture.
2. Read the [recovery report](#failure-and-recovery). The default group covers 19 hourly or daily feeds. Select weekly or other supported feeds explicitly. Look for a terminal event for the same invocation and inspect the SQL checkpoint.
3. For an hourly capture, follow its item registration and native receipt. The capture-specific registration path lets the job proceed independently of unrelated full-index maintenance. The installed unit and drop-in determine the actual ordering on a PC. [Registration implementation](../../tools/local_data/capture_registration.py) · [ordering helper](../../infra/systemd/update-hourly-capture-order.py)
4. If the source read failed, preserve the last successful edition and the failure reason. If data is held, inspect the file-level blockers. A retry, elapsed interval or release of a lock supplies no evidence that a subsequent capture completed.

The [cadence table and status logic](../../tools/local_data/sql_feed_recovery.py) define the reporting window. Use the [Studio acceptance desk](local-acceptance-evidence.md) to inspect an indexed edition after capture.

## When provider columns change

Use the [GNIS reader](../../tools/local_data/sql_feed_places.py), [PBDB reader](../../tools/local_data/sql_feed_deeptime.py) and [header fixtures](../../tests/local_data/test_provider_csv_headers.py) together. Preserve the original header and edition. Compare each required name and its projection into SQL before accepting a new layout. A recognized extra field in one product gives no assurance about another product.

For an unknown layout, retain the failed evidence and last good edition. Reproduce the change with a disposable fixture, including a case that must fail. Check values as well as column counts. After a repair, require a separate scheduled run receipt and the expected observation period before calling the feed recovered.

## Record recovery evidence without running a feed

The [browser-local recovery desk](../../apps/review-console/recovery-desk.md) records IEM wind, USGS daily and Wikidata Kansas recovery evidence. Its PR #5751 baseline is a dated source snapshot, with historical journal and test totals labelled author-reported. Current installed identity, preserved database state and after-change outcomes require separate evidence. The desk never starts ingestion, installs a release, fetches a provider or connects to operational tables. Export/import moves local working notes and preserves history; imported claims need fresh review.

A merged source change, a passing client test and an accepted local reviewer note each have narrower scope than installed-machine or actual feed recovery. Follow the guide to record observations already obtained under separate owner authorization.

`tools/local_data/sql_feeds.py` keeps the pipeline PC's local SQL database
(`observations.sqlite`, beside the TIGER and NWM GeoPackages) growing from new
public source data.

The owner asked for this on 2026-11-01, approving four things:

- automatic review of the three hourly capture sources;
- backfills of IEM wind readings (2003–2026) and ASOS 5-minute data (2001–);
- PRISM at both 4 km and 800 m, keeping only Kansas;
- a private NetCDF reader, so NWM loads one run a day.

The public local-data API serves these tables. The feeds add new data and apply
the provider revisions described below.

## Rules every feed follows

- **Only new data.** Each feed fetches what is new since its recorded state
  (`kfm_feed_state`). It also re-fetches what the provider revises, as the
  table below says.
- **Kansas only.** Providers that serve national files are cut to Kansas at
  once:
  - PRISM grids are clipped to the Kansas window.
  - The GHCN daily update files, Storm Events files and NWM runs are cut to
    Kansas rows.

  The kept raw copy, under `data/raw/sql-feeds/<feed>/`, is the Kansas part. Its
  receipt, under `data/receipts/ingest/sql-feeds/<feed>/`, records the URL, the
  retrieval time, `Last-Modified`, and the full download's size and SHA-256
  (`"kept": false`).
- **Source-file transactions**, keyed by SHA-256 in `kfm_sql_sources`. Most feeds
  load a file atomically; the full Census feeds use the bounded resumable batches
  described below. Reruns skip completed work, and interrupted transactions roll
  back without discarding earlier committed batches.
- **The lock covers writes only.** Downloads run outside `run/pipeline.lock`;
  only database writes take it. Captures and backups are held for seconds, not
  for a download.
- **No size ceiling and no free-space floor.** The owner asked on 2026-11-02 to
  ignore all data caps and floors. A full disk surfaces as an ordinary write
  failure, so watch the volume's free space.

## Feeds

| Feed | Source | What it adds | Revisions |
|---|---|---|---|
| `captures` | Hourly USGS streamflow, NWS alerts and USGS earthquake captures | Reviews new captures automatically, then loads features into `kfm_environmental_features` | — |
| `iem-wind` | IEM `asos.py` / `daily.py`, 68 Kansas stations | Readings to yesterday (31 days per request) and daily summaries; one backfill year of readings per run, 2003 → 2026-10-31 | — |
| `ghcnd` | NCEI `superghcnd_diff_*` daily update files | Kansas inserts, updates and deletes into `kfm_ghcnd_daily_revisions`; Kansas stations refreshed from `ghcnd-stations.txt` every 30 days | The API serves the newest revision over the archived station file |
| `storm-events` | NCEI Storm Events CSV files | A year whose details, locations or fatalities file is newer is reloaded | The newer file replaces that year's rows; the old source is marked `superseded`. Columns NCEI adds at the end are added as `TEXT` |
| `asos-5min` | NCEI TD-6401, KCNK KDDC KGLD KICT KTOP | One year per run from 2001 | NCEI's archive ends in 2022; afterwards the feed only checks for a newer folder |
| `prism` | PRISM `services.nacse.org` BIL grids, 9 variables, 4 km and 800 m | County cell-center summaries into `kfm_prism_grids` / `kfm_prism_county_stats` for each new day (up to 7 a run while catching up), month and year | Days are fetched again at 8 and 35 days, months at 3 months, years in July. A changed grid is stored as `…zip#sha256=<12 hex>`, and the API serves the newest |
| `nwm` | NWM 12Z analysis on `noaa-nwm-pds` | 101,599 Kansas reaches into `kfm_nwm_channel_rt`, up to 7 days a run | — |

**Captures review.** The automatic review applies the checks of the
2026-10-31 manual review:

- a matching capture receipt;
- SHA-256 and byte count;
- the GeoJSON structure.

It records reviewer `sql-feeds automatic capture policy`. A capture that fails a
check stays in review, and the feed reports why.

**PRISM counties.** County summaries use the cells whose centers fall in each
2025 TIGER county, with NODATA excluded. This reproduces the archived summaries'
cell counts for all 105 counties.

## Kansas sources added 2026-11-02

On 2026-11-02 the owner asked to "fatten the database with usable data on
Kansas" and chose these sources. They go into this database only; publishing
any of them on the website is a separate decision.

The same day the owner set the rule for them: "if it is public knowledge do not
stop from adding it to the KFM database." Public records are kept whole, names
included. For example, the KGS files keep lease names, operators and water-well
owners.

They follow the rules above. Two core helpers in `sql_feeds.py` serve them:

- **`download` and `temp_path`.** A file too large to hold in memory, such as
  NASS crops at 1.1 GB, is streamed to `tmp-sql-feeds/` in the store. That
  folder is outside `data/`, so the per-file backup never sees a half-written
  download. Temp files are deleted after each load.
- **`load_version`.** Some providers publish the same file again over time: a
  year's file, or a bulk export. Each new version loads under a stable key
  (`results/2024`, `qs.crops`). The version before is deleted and marked
  `superseded` in the same transaction. A new download with unchanged content
  keeps no second copy.

| Feed | Source | Tables | Each run, and revisions |
|---|---|---|---|
| `usgs-daily` | USGS Water Data OGC API (`api.waterdata.usgs.gov/ogcapi/v1`): `combined-metadata`, `daily` | `kfm_usgs_series`, `kfm_usgs_sites`, `kfm_usgs_daily_values` | Backfills up to 300 series records a run; anonymous and keyed quotas differ, so every request is paced and provider Retry-After is honored. A statewide "modified since" window picks up new and revised values; there is one row per series and day, and a revision replaces it. Six records are re-read in full each run |
| `usgs-peaks` | OGC `peaks` | `kfm_usgs_peaks` | The statewide answer every 30 days, replacing the last |
| `usgs-groundwater` | OGC `field-measurements` | `kfm_usgs_field_measurements` | Year files, backfilled from 1860. Years with changed rows are fetched again, and every year once a year |
| `water-quality` | Water Quality Portal `Result` and `Station` | `kfm_wqp_results` (47 columns; the kept copy has all of them), `kfm_wqp_stations` | Year files, backfilled from 1901. The current and previous year are fetched weekly, the three before monthly, older years yearly |
| `climdiv` | NCEI nClimDiv | `kfm_climdiv_monthly`, `kfm_climdiv_normals`, `kfm_climdiv_county_divisions` | Each newer dated release of a file replaces it. Kansas is NCEI state 14; counties are stored by GEOID |
| `drought` | U.S. Drought Monitor statistics service | `kfm_usdm_county_stats`, `kfm_usdm_state_stats` | A key per year, fetched again when a weekly map is due |
| `air-quality` | EPA AirData daily files and `file_list.csv` | `kfm_aqs_daily`, `kfm_aqs_daily_aqi_county`, `kfm_aqs_sites`, `kfm_aqs_monitors` | A key per pollutant and year. The recent three years are fetched again when EPA's Created date advances; older years at most yearly |
| `nass` | USDA NASS Quick Stats bulk files | `kfm_nass_quickstats` | A kind is reloaded when NASS publishes a newer file, at most every 30 days. At most two kinds a run; crops runs alone |
| `kgs-oil-gas` | Kansas Geological Survey `PRS/Ora_Archive` | `kfm_kgs_wells`, `kfm_kgs_leases`, `kfm_kgs_tops`, `kfm_kgs_lease_production`, `kfm_kgs_wwc5_wells`, `kfm_kgs_wwc5_lithology` | Each file again when its listed time changes, at most every 28 days. Four files a run |
| `fema` | OpenFEMA | `kfm_fema_disaster_declarations`, `kfm_fema_nfip_claims`, `kfm_fema_nfip_policies`, `kfm_fema_pa_projects`, `kfm_fema_hma_subapplications` | The whole Kansas extract of a dataset when FEMA's refresh date changes. Pages by record id |
| `earthquakes` | USGS ComCat, the Kansas box | `kfm_usgs_earthquakes` (`county_geoid`, `in_kansas`) | One small "updated since" request. When anything changed, and every 30 days, the whole box is fetched and the changed years are replaced. Events just over the state line are kept with `in_kansas=0` |
| `tornadoes` | SPC `1950-YYYY_all_tornadoes.csv` | `kfm_spc_tornadoes` | When the file name changes or every 28 days. The "all" file is used because it includes state segments |
| `nws-warnings` | IEM VTEC events by state | `kfm_iem_vtec_events` | A key per year from 1986. The current year is fetched every run |
| `cdc-places` | CDC PLACES county and tract datasets | `kfm_cdc_places_county`, `kfm_cdc_places_tract` | Every 28 days. Each release is keyed by dataset id and year |
| `census-acs` | ACS 5-year table-based summary files on `www2.census.gov` | `kfm_census_acs_values`, `kfm_census_acs_geographies`, `kfm_census_acs_variables` | Each table's national file is cut to the 9,944 Kansas geographies, plus 704 ZCTAs with ZIP prefix 66 or 67. A file is loaded again when its listed time changes. At most 40 tables or 2 GB a run. `ACS_TABLES` holds 76 curated tables (`None` loads all 1,198); `ACS_VINTAGES` holds 2024 |
| `census-decennial` | 2020 Census: P.L. 94-171 and DHC Kansas files | `kfm_census_decennial_values`, `kfm_census_decennial_geographies`, `kfm_census_decennial_variables` | Loads state through block group, places and districts, 24 segments a run. Block values are left out, but the PL block rows are kept in the geography table. After loading it rechecks yearly |
| `eia-seds` | EIA State Energy Data System: EIA's API with a [free key](#add-an-eia-key), or the bulk file without one | `kfm_eia_seds_series`, `kfm_eia_seds_values`, `kfm_eia_seds_categories`, `kfm_eia_seds_category_series` | With a key, read every 30 days. Without one, loaded again when SEDS's `last_updated` changes, at most every 30 days. All four tables are replaced at once |

**USGS services.** USGS retires all remaining legacy WaterServices and NWISWeb
pages between November 2026 and February 2027, so these feeds use only the OGC
API.

**Not available:**

- The Census API needs a key, so the census feeds use the Bureau's bulk files
  instead.
- BLS refuses requests that carry no contact email, and the owner chose to skip
  BLS.
- The Water Quality Portal's legacy profile has no USGS samples after March
  2024, when USGS moved to WQX 3.0.

**Backfill:** most feeds finish in one run.

| Feed | Runs |
|---|---|
| `usgs-daily` | about 6 |
| `usgs-groundwater` | about 3 |
| `water-quality` | about 5 |
| `air-quality` | about 6 |
| `kgs-oil-gas` | 4 |
| `nws-warnings` | 4 |
| `nass` | 3 |
| `drought` | 3 |
| `census-acs` | 3 |
| `census-decennial` | 2 |

### Add an EIA key

In December 2026 `www.eia.gov` answered this feed with HTTP 403, so the bulk file
did not arrive. EIA's [API](https://www.eia.gov/opendata/documentation.php) serves
the same Kansas series to anyone with a free key.

1. Ask EIA for a key on its [registration page](https://www.eia.gov/opendata/register.php).
   It arrives by email.
2. On the pipeline PC, put the key in a private file. This waits for you to paste
   the key and shows nothing while you do:

   ```bash
   mkdir -p ~/.config/kfm
   read -rsp "EIA key: " key && (umask 077; printf '%s\n' "$key" > ~/.config/kfm/eia-api-key); unset key
   chmod 600 ~/.config/kfm/eia-api-key
   ```

3. Run `pc-pipeline-data/runtime/sql-feed.sh run eia-seds`. The last line should
   say `"state": "loaded"`. An installed release from before this section ignores the
   key: [update it](#updating-an-existing-pinned-release) first.

Keep the key out of chats, commits and the launcher. The feed reads it from that
file alone, and leaves it out of its log, receipts and kept copies.

With a key the feed asks only `api.eia.gov`, in about 10 requests every 30 days.
The API gives each series' name, unit and yearly values. The other series columns,
such as `description` and `last_updated`, stay empty, and the two category tables
keep the tree of the last bulk file. Delete the key file to go back to the bulk
file. If that is the same file as before the key, the feed stops with
`SOURCE_CONTENT_SHARED SEDS` and the API's figures stay until EIA's next release.

## Feeds recovered after the November 3 PC rebuild

The 31 feeds below were reconstructed from the surviving kept downloads, receipt
keys, feed state and database schemas. They use the same source identities and
version keys, so an unchanged download does not reload existing rows. The
`newspaper-text-rebuild` command also restores retained OCR extracts without
network access; it is a repair command, not another scheduled feed.

| Feeds | Providers | Main table families |
|---|---|---|
| `airports`, `obstacles`, `dams`, `mines`, `grade-crossings`, `rail-lines` | FAA NASR/DOF, USACE NID, USGS/MSHA, FRA/BTS | `kfm_nasr_*`, `kfm_faa_*`, `kfm_nid_*`, `kfm_mrds_*`, `kfm_usmin_*`, `kfm_msha_*`, `kfm_fra_*`, `kfm_narn_*` |
| `gnis-names`, `post-offices`, `county-boundaries`, `ceded-lands`, `railroads-history`, `congress-kansas`, `nps-places`, `nrhp` | USGS GNIS, historical post-office and railroad collections, Newberry AHCB, USFS, unitedstates/congress-legislators, NPS | `kfm_gnis_*`, `kfm_post_*`, `kfm_ahcb_*`, `kfm_usfs_*`, `kfm_atack_*`, `kfm_congress_*`, `kfm_nps_*`, `kfm_nrhp_*` |
| `pbdb`, `macrostrat`, `radiocarbon`, `neotoma`, `idigbio-fossils` | Paleobiology Database, Macrostrat, p3k14c, Neotoma, iDigBio | `kfm_pbdb_*`, `kfm_macrostrat_*`, radiocarbon, `kfm_neotoma_*`, `kfm_idigbio_*` |
| `banks`, `exempt-orgs`, `museums-libraries`, `schools`, `historical-topo-maps`, `usgs-samples` | FDIC, IRS, IMLS, NCES/IPEDS, USGS topoView and Samples Data | `kfm_fdic_*`, IRS, `kfm_imls_*`, `kfm_nces_*`, `kfm_ipeds_*`, USGS maps and samples |
| `wikidata-kansas`, `plss-grid` | Wikidata Query Service and BLM public ArcGIS layers | `kfm_wikidata_*`, `kfm_blm_plss_*` |
| `bridges`, `epa-facilities`, `newspaper-text`, `osm-kansas` | FHWA NBI, EPA FRS, Library of Congress, Geofabrik/OpenStreetMap | `kfm_nbi_*`, `kfm_frs_*`, `kfm_newspaper_*`, `kfm_osm_*` in the separate bulk database |

The six `sql_feed_structures`, `sql_feed_places`, `sql_feed_deeptime`,
`sql_feed_institutions`, `sql_feed_wikidata_plss` and `sql_feed_bulk` module
headers describe each provider URL, refresh interval, pagination limit, license,
kept-file format and receipt key. A daily timer invokes each feed; its saved
state determines whether any download is due. Provider throttling or a schema
change stops the affected run and retains the previous completed version.

`post-offices` confirms its loaded Kansas rows against the authors' own published file while
Harvard Dataverse answers 403 or 429 (`confirmed_by` in its state), and leaves Dataverse alone
for 7 days. Nothing is loaded from that file. If it differs or cannot be read, the run fails and
the loaded rows stay; runs in the next 7 days fail without sending a request.

`nps-places` also holds back a list that returns fewer than 75% of its saved
Kansas records. The saved list stays loaded, the other lists still refresh, and
the run fails with `NPS_LAYER_SHORT` and both counts. Each later run tries the
held list again. If the provider shortened it on purpose, set
`KFM_NPS_KEEP_SHARE` lower for one run; `0` turns the check off.

Bulk feeds require **both** `--db observations.sqlite` and
`--bulk-db bulk-sql/kfm-bulk.sqlite`, pointing to different files. Both databases need their own verified SQLite snapshots.
The full-copy snapshot implementation still reads and verifies the entire file;
this rebuild does not implement the previously proposed changed-chunk backup.

Recovery compatibility checks are in `test_sql_feed_rebuild.py` and the
schema-only `fixtures/recovered-feed-schema.json`. They cover 122 existing tables,
indexes, revision rollback, multi-table retirement, bulk routing, resumable
Wikidata groups, PLSS point widths, full-text indexes and quoted CSV newlines.
They contain no production rows. On the owner's PC, the separate recovery audit
also replays preserved raw files and compares counts and sampled values against
the read-only databases. It must pass before activating the rebuilt schedules.

The retained OSM layer manifests do not contain their geometries; they cannot be
used alone to rebuild the derived layer tables. The first approved refresh
re-downloads the monthly shapefile archive and may supersede these layers once
because the original manifest hash convention was not recovered. The retained
PBF remains independently replayable. Wikidata scalar coordinates use the first
provider coordinate; the full geometry preserves every point and county matching
can use another point. Date precision remains explicit: a year is not expanded
to an invented January 1 observation.

## Feeds added after the recovery

These three feeds are new designs. They live in `sql_feed_texts.py`, whose
header records the provider details.

| Feed | Source | Tables | Each run and revisions |
|---|---|---|---|
| `archive-texts` | Internet Archive Scrape, metadata and `_djvu.txt` (bulk database) | `kfm_ia_items`, `kfm_ia_texts`, `kfm_ia_texts_fts`, `kfm_ia_text_status` | Listing every 28 days; about 300 items a run, at least 1 s between requests; re-downloaded when the MD5 changes; items that stop qualifying are retired; 429/503 stops with `IA_RATE_LIMITED` |
| `newspaper-directory` | LOC Directory of U.S. Newspapers, Kansas facet | `kfm_loc_newspaper_directory` | Every 28 days; 70 pages at least 6 s apart; resumes from a spool; a changed directory replaces the old one. Up to 5 records that answer 404 even alone are skipped; meanwhile loaded titles missing from the list keep their earlier copy, marked `kfm_kept_from`, and the list is pulled again after 7 days |
| `towers` | FCC ASR weekly `r_tower.zip`, from documented FCC web routes | `kfm_asr_registrations`, `_locations`, `_entities`, `_history`, `_remarks`, `_special_conditions` | Every 7 days; Kansas cut per record type; `FCC_BLOCKED` in state if no route serves it |

| `census-acs-full` | ACS 5-year table-based summary files on `www2.census.gov`, 2021-2024, every table (bulk database) | `kfm_census_acs_values`, `kfm_census_acs_geographies`, `kfm_census_acs_variables` | Each table's national file is cut to Kansas and loaded in transactions of at most 1M rows or 60 seconds, with the lock free between them. A run lasts about 45 minutes and resumes where the last stopped; about 40-70 runs. A file is loaded again when its listed time changes. Firewall-rejected tables are listed under `rejected` and retried |
| `census-decennial-full` | 2020 Census: P.L. 94-171 and DHC Kansas files, every table and iteration with block values (bulk database) | `kfm_census_decennial_values`, `kfm_census_decennial_geographies`, `kfm_census_decennial_variables` | Same short transactions and resume. About 20-60 runs. Continues the bulk database's `census-decennial` state; afterwards it rechecks yearly, and a changed zip reloads what changed |

| `gbif` | GBIF occurrence search and dataset registry (bulk database) | `kfm_gbif_occurrences`, `kfm_gbif_datasets`, `kfm_gbif_segments`, `kfm_gbif_dataset_queue` | Up to 400 requests and 30 minutes a run, 1 s apart. Plans segments of at most 10,000 records, then loads the smallest first, one `load_version` key each. Stops with `GBIF_RATE_LIMITED` on 429/403 and `GBIF_UNAVAILABLE` on 5xx, HTML or connection failure, keeping finished segments. After the backfill, segments with recent years are checked every 28 days and older ones every 365, re-fetched only if `lastInterpreted` shows changes; dataset records every 182 days |
| `loc-kansas` | loc.gov JSON API: photos, maps, HABS/HAER/HALS, Chronicling America titles and issues | `kfm_loc_items`, `kfm_loc_newspaper_titles` | Up to 50 pages a run, 6 s apart. Buckets every 28 days, title list every 7, a title's issues when its listing changes and every 182 days. Stops with `LOC_RATE_LIMITED` on 429, 403 or HTML; a segment that keeps failing waits for the next run (`LOC_UNAVAILABLE`). No images or OCR text |

**Interrupted tower and OpenFEMA refreshes.** Before retrying, confirm the
installed kit, data drive mount and free space, independent recovery evidence,
lock owner and provider backoff. Let the lock holder finish. Never remove a
lock file or start a competing writer. Verify the loaded timer and next run on
the actual host. The seven-day tower recheck interval does not install a timer.

- `towers` uses only the documented FCC routes. A blocked or unavailable
  response leaves the last complete edition in place. The loader checks
  Kansas system identifiers and stages all six cuts before taking the writer
  lock for one SQL transaction. Check the archive SHA-256, creation date,
  member digests, unique registrations, status breakdown and coordinate
  counts. Reconcile changes against the prior edition, including retired
  members. A cached or blocked `not_due` result does not establish freshness.
- `fema` checks each Kansas extract separately. A response shorter than its
  declared length follows the existing bounded HTTP retry policy. An
  incomplete page cannot advance the dataset cursor. Check schema, distinct
  keys, provider totals and dataset refresh timestamps. OpenFEMA results
  do not verify the independent NFHL geometry and feature checks.
- A changed cursor during staging stops the affected writer with
  `TOWERS_STATE_CHANGED` or `FEMA_STATE_CHANGED`. Compare the newer run before
  retrying. A busy lock or failed transaction preserves the last committed
  tables and state. Staged private RAW bytes can remain for verified reuse.
  Preserve them and the failed run receipt. If the installed code must be
  reverted, retain current backups and use the last reviewed kit. Reverting
  code alone does not restore data.

`archive-texts` runs daily at 23:45, with a second slot at 12:10 during the
backfill of about 30 to 40 runs. `newspaper-directory` runs on Thursdays at 17:15.
`gbif` runs at 00:10 and 12:30 and `loc-kansas` at 17:20. GBIF advises its
download API for long scripted pulls, but that needs a registered account, which
this feed does not use; a registered download could replace the search backfill.
About 364,000 GBIF records are CC BY-NC. Each row keeps its license, so check it
before publishing any of them.

During their backfills `census-decennial-full` runs at 05:15, 09:15, 13:15, 17:15
and 21:15, and `census-acs-full` at 07:15, 11:15, 15:15, 19:15 and 23:15. Drop each
to one daily run once its backfill finishes.

The two Census backfills take the bulk database to about 112 GB, so its full
snapshot would take 4.5 to 6.5 hours. On this PC it runs weekly, on Sundays at
03:15, through a `kfm-bulk-snapshot.timer.d` override. The raw-file backup stays
nightly.

## Install and run

For the existing PC, use the [pinned-release update procedure](#updating-an-existing-pinned-release)
below. The original bootstrap entrypoint was the host-side
`pc-pipeline-data/run/install-sql-feeds.sh SOURCE_CHECKOUT`, outside this Git
checkout. It was absent from the PC workspace at the November 17 inspection;
fresh-machine provisioning needs a separately verified bootstrap.

The installed timers run at these local times:

| Feed | Runs |
|---|---|
| `captures` | hourly at :25 |
| `iem-wind` | 01:05 |
| `usgs-groundwater` | 01:35 |
| `ghcnd` | 04:05 |
| `asos-5min` | 05:05 |
| `climdiv` | 05:35 |
| `usgs-daily` | 06:05 |
| `earthquakes` | 06:35 |
| `nws-warnings` | 06:50 |
| `air-quality` | 07:05 |
| `water-quality` | 08:05 |
| `nwm` | 09:35 |
| `fema` | 10:05 |
| `drought` | 10:35 |
| `prism` | 13:05 |
| `nass` | 14:05 |
| `kgs-oil-gas` | 15:05 |
| `census-acs` | 16:05 |
| `census-decennial` | 16:35 |
| `storm-events` | Mondays at 04:35 |
| `tornadoes` | Wednesdays at 11:05 |
| `cdc-places` | Thursdays at 11:35 |
| `eia-seds` | Fridays at 12:05 |
| `usgs-peaks` | Sundays at 17:05 |

None runs during the 02:30 backup. The large loads are spaced so that two
rarely overlap. On most days most feeds only read a listing; each feed decides
for itself what is due.

**Run one feed by hand:**

    pc-pipeline-data/runtime/sql-feed.sh run FEED

**Status of every feed:**

    pc-pipeline-data/runtime/sql-feed.sh status

These commands run from the PC workspace containing `pc-pipeline-data`, rather
than from an arbitrary source checkout. `status` uses the installed pin and
checks both databases configured in that launcher without loading a feed.

**Logs:**

    journalctl --user -u 'kfm-sql-feed@*'

As inspected on November 17, 2026, the launcher selects
`~/.local/share/kfm/venvs/nwm/bin/python` for all scheduled feeds, with Python
3.14.4. Its NWM dependencies are:

- `netCDF4` 1.7.5.1.post1;
- `numpy` 2.5.4.

Every other feed uses only the standard library.

### Index daily source metadata and prepare Qwen drafts

`review-metadata` runs separately from downloads. It reads completed, current
`kfm-sql-feed-receipt-v1` records in one selected database. It matches each
database receipt to the retained receipt and independently checks the local
file's exact bytes and SHA-256. Older records with other receipt formats,
including the separate hourly capture format, are outside this lane. Loading,
superseded and incomplete source records remain in their original workflows.

Run once on dev with the installed launcher after promoting a release that
includes the worker. Use the actual first receipt time wanted for the cutoff.
Keep the cutoff fixed while catching up so an outage cannot age out queued work.

```bash
pc-pipeline-data/runtime/sql-feed.sh review-metadata \
  --since "$KFM_METADATA_SINCE_UTC" --limit 5
```

`KFM_METADATA_SINCE_UTC` uses `YYYY-MM-DDTHH:MM:SSZ`. The observations database
is the default. Use `--database bulk` for the separately configured bulk
database. `--limit` bounds each stage (evidence indexing and drafting) per run.
Repeated runs progress through the eligible sources and leave completed entries
in place. Each evidence record distinguishes retrieval, any provider-declared
edition or observation window, and the rows actually loaded. The full source
URL remains in the original receipt. The metadata projection records its host.

Add `--qwen-model "$KFM_QWEN_MODEL" --qwen-digest "$KFM_QWEN_DIGEST"` to
draft titles, descriptions and subject domains. Qwen sees a small set of
provenance facts and no file contents, query credentials or local file paths.
KFM validates draft shape and evidence IDs before a fixed SQL writer stores the
draft and its evidence, model, prompt and response fingerprints. The ordinary
feed loader controls record insertion. A receipt, metadata entry and AI draft
each retain their own scope. Publication and rights decisions remain under
their existing reviews.

Choose a daily dev timer window away from backup and heavier feed writes after
one bounded acceptance run. Read `sql_metadata_done` for verified, drafted and
held counts; `sql_metadata_hold` identifies the affected source hash and reason.
A model outage returns a failed run while keeping indexed evidence available
for the next invocation. For a receipt, byte or draft hold, diagnose the stated
reason and run the same command with `--source-sha256 "$KFM_SOURCE_SHA256"
--retry-held` after correction. This rechecks only the original completed object.
Keep the ordinary feed recovery and promotion procedures for failed downloads,
outstanding reviews and publication. The command requires one explicitly
configured existing database and installs no timer.

### Updating an existing pinned release

The November 17 updates used an archive of the approved merged commit's complete
`tools/local_data` tree, rather than a copy of a working checkout. For a later update:

1. Inspect the current launcher and retain its exact bytes, mode and release directory.
   Confirm the target merged commit includes every active local feed fix and record
   the current launcher SHA256 so a concurrent change can be detected.
2. Stage `git archive <merged-commit> tools/local_data` in a new
   `runtime/releases/sql-feeds-<full-commit>/` directory. Generate `release.json` with
   `sourceCommit` and each archived file's SHA256, then independently match those
   files to both the manifest and committed archive.
3. Resolve all registered handlers with the production interpreter and run the
   appropriate offline regressions against that release, checking imported module
   paths. Verify the data-volume identity before activation.
4. Render a temporary launcher that changes only its release `cd` line. Preserve
   the mount guard, current data-volume arguments and file mode; check shell syntax
   and refuse activation if the launcher hash changed since inspection. Replace
   the pin atomically and verify installed hashes and read-only `status`.
5. Keep the prior launcher and release for rollback. Each subsequent service start
   reads the launcher; a pin-only update needs no timer change, daemon reload or
   restart of an active feed. Observe normal scheduled invocations separately.

The historical installer matches only bare `sql-feeds-<40 hex>` pins. A named
overlay needs a checked replacement of its actual path. Rollback must retain the
current data-volume arguments; restoring an older launcher from before a storage
move can reintroduce invalid paths. This procedure does not authorize a database
rewrite, feed retry or data publication.

#### Keeping hourly captures and Census ACS Full on the promoted release

Use `systemctl --user show -p ExecStart -p DropInPaths` to inspect the effective
launchers for `kfm-sql-feed@captures.service` and `kfm-sql-feed@census-acs-full.service`.
Both can have instance drop-ins that take precedence over the
default launcher. Verify those effective releases individually. When repointing
the Census instance, preserve its launcher flags and current bulk store, update
its verified launcher and module digests in the host's `sql-feed-pins.json`,
and include a copied launcher in its release manifest if it lives inside the
release. Retain the previous definitions and manifest for rollback. The promoted
code keeps separately cited ACS vintages distinct even when their Kansas cuts
are byte-identical.

The `captures` command now registers recent approved producer receipts through
the intake catalog before loading SQL. It validates content addresses and keeps
the normal review policy. Sources with separate intake declarations continue
through full discovery. The first run against an existing catalog builds the
partial capture index before taking the shared ingestion lock. The hourly timer
can use the feed's own registration without waiting for full discovery. After
verifying the effective captures release contains `capture_registration.py`,
back up the analyzer drop-in and reconcile its existing ordering with:

```bash
python3 infra/systemd/update-hourly-capture-order.py --apply \
  "$HOME/.config/systemd/user/kfm-intake-analyze.service.d/10-sql-order.conf"
systemctl --user daemon-reload
systemctl --user show kfm-sql-feed@captures.service -p After -p ExecStart
```

Keep the ordering for other feeds. Observe the next native source capture and
hourly SQL timer, check the registrations and `feed_done` in their respective
journals, and rerun dev health. A full discovery already using the shared lock
can still finish before a SQL writer starts.

On hosts with the earlier `hourly-intake-registration.conf` drop-in, the new
feed performs that registration itself. Once the promoted capture runner is
verified, back up and retire that registration-only drop-in so `ExecStartPre`
cannot keep referring to the previous release. Preserve the capture service's
other drop-ins and reload user systemd.

The bounded Node capture producer has a separate release and launcher. Keep
its verified pin during SQL-only promotions. When promoting the standalone
producer source, carry the [indexed reporter patch](../../infra/systemd/pc-pipeline-health-index.patch)
in the staged standalone release. It matches the owner-hosted standalone
reporter; check the patch with `git apply --check` from that separate source tree
and reconcile any native backup or split-lock overlay before changing its pin.
Verify that the new reporter still validates all three source products and
reports ordinary intake counts separately from pipeline captures.

## Spatial sidecars

Every feed table with a `geometry_geojson` column, or the four `min_lon`,
`min_lat`, `max_lon`, `max_lat` columns the OSM tables carry, has an R-tree
sidecar `<table>_rtree(id, min_lon, max_lon, min_lat, max_lat)` whose `id` is
`file_id << 32 | row_number` (`tools/local_data/sql_spatial.py`). The website's
`near-observations` and `near-bulk` questions join it to the table for "what is
in this map area" without scanning: in development measurements on a database
copy, a bounding box over 2.26 million OSM elements took 11.7 s by scan and
0.01 s through the sidecar. This does not qualify an operational PC installation.

- `kfm_spatial_index` records the `file_id` values each sidecar covers and the
  table's greatest `file_id`. After a successful run, `sql_feeds.py run FEED`
  compares that record with the tables without taking the pipeline lock, and
  refreshes only the sidecars that are out of date, under the lock: superseded
  files' entries are deleted, new files' entries added. How long that takes
  depends on what changed, not on the size of the table. A run that changed no
  geometry leaves the lock free and logs no `spatial_index`. A failure is logged
  as `spatial_index_failed` and does not fail the feed.
- USGS Daily stores observation values, series metadata, and site coordinates
  in tables without R-tree sidecars. Its scheduled run skips the database-wide
  spatial reconciliation and takes the shared writer lock for its ingestion
  transactions. Install the [priority example](../../infra/systemd/usgs-daily-io-priority.conf.example)
  as `io-priority.conf` in the `kfm-sql-feed@usgs-daily.service.d` user unit
  directory to give those transactions low best-effort disk priority.
- The hourly capture feed reads historical receipts before taking the shared
  writer lock. It checks newly published receipts after acquiring the lock,
  then reviews captures and writes SQL under that lock. Its catalog queries use
  the partial index for the three capture prefixes. Hourly captures and Census
  ACS Full write non-spatial feed tables and skip the automatic database-wide
  sidecar refresh.
- A reader treats a sidecar as stale when the table's greatest `file_id` differs
  from the record, and refuses the collection (`DATASET_NOT_READY`) until the
  next refresh.
- `sql_feeds.py … spatial build [--table T]` reconciles every sidecar under the
  pipeline lock (both databases when `--bulk-db` is given); `spatial check`
  reports each one as `current`, `stale` or `missing` read-only and exits 1
  when any is not current. The first build on a copy of the bulk database took
  45 s for the 2.26 million OSM elements (through their box columns), 888 thousand
  NBI bridges (through their GeoJSON) and the OSM places together.
- Every supplied database path must exist, including an explicitly supplied
  `--bulk-db`; a missing path fails before any build writes. With `--table T`,
  only databases containing that geometry table are built or checked. If both
  contain it, both must pass; if neither does, the command reports
  `SPATIAL_TABLE_UNKNOWN`. Omitting optional `--bulk-db` selects only `--db`.
- Rows with no geometry, unreadable or empty GeoJSON, a box outside the planet
  or inverted, or a `row_number` of 2^32 or more get no entry and are counted
  as `skipped`.

## Backup

The per-file nightly backup would store a new full copy of a database that
changes every hour, and it never deletes old copies. So on 2026-11-01 the owner
chose a separate nightly copy of the database, keeping the newest two:

    pc-pipeline-data/runtime/sql-feed.sh snapshot DEST [--lock-held]
    pc-pipeline-data/runtime/sql-feed.sh snapshot-check DEST

`snapshot` (`tools/local_data/sql_snapshot.py`) works like this:

- It copies the database page by page with SQLite's backup API, while the
  pipeline lock keeps writers out, to `DEST` on another device. The copy is a
  standalone rollback-journal file.
- The copy must pass `PRAGMA quick_check` and match the source's
  `kfm_sql_sources` counts and page count. It is then renamed to
  `observations-<UTC time>-<first 12 hex of its SHA-256>.sqlite`, with a receipt
  in `DEST/receipts/`.
- Only then are copies older than the newest two deleted. Their receipts stay.
- A failed or interrupted copy deletes nothing, and the copy refuses to leave
  the backup volume under 20% free (`SNAPSHOT_SPACE_FLOOR`).
- An unchanged database is not copied twice, but only if the kept copy still
  has the bytes its receipt records. If it doesn't, the new copy is published
  and the command exits 1 with `SNAPSHOT_RETAINED_MISMATCH`, since the backup
  volume changed a kept copy.
- One snapshot or check runs at a time per destination (`.snapshot.lock`, held
  from cleanup to pruning); another gets `SNAPSHOT_BUSY`. Each run first removes
  what an interrupted one left: partial copies, and a renamed copy whose
  receipt was never published. Files with other names are never touched.

The 02:30 backup runs it with `--lock-held`, since `runtime/backup.sh` already
holds the lock; run by hand, it takes the lock itself.

The monthly restore test runs `snapshot-check`. It re-hashes the newest copy
against its receipt, runs `PRAGMA integrity_check`, and compares the counts.

The per-file backup leaves the database out because it is listed in the
pipeline config's `separateBackup`. That list, and the steps to restore from a
copy, belong in the operator's private pipeline notes.

### The bulk database

The bulk database gets a different nightly job, because it is growing to about
112 GB and a full verified copy of that takes 4.5 to 6.5 hours. About 95% of that
time is `PRAGMA quick_check` walking the b-trees on a spinning disk: 1,192 of the
1,225 seconds for the 8.3 GB copy of 2026-11-03.

    python -m tools.local_data.sql_chunks snapshot --db kfm-bulk.sqlite --dest DEST [--keep 2]
    python -m tools.local_data.sql_chunks check --dest DEST [--level quick|integrity]
    python -m tools.local_data.sql_chunks verify --dest DEST
    python -m tools.local_data.sql_chunks restore --dest DEST --manifest NAME --to FILE [--level integrity|quick]
    python -m tools.local_data.sql_chunks cat --dest DEST --manifest NAME > FILE

`snapshot` (`tools/local_data/sql_chunks.py`) works like this:

- It opens one read transaction and reads every page in file order through
  `sqlite_dbpage`, so it sees one commit, WAL frames included. It takes no pipeline
  lock, writes nothing to the database and never checkpoints its WAL. Feeds keep
  committing, and the WAL grows by what they commit until the read ends.
- It cuts the bytes into 4 MiB chunks and writes those the store lacks to
  `DEST/chunks/ab/<sha256>.z`, compressed. Stored chunks are not read again.
- After a `syncfs` of the backup volume it renames
  `DEST/manifests/<stem>-<UTC time>-<first 12 hex of its SHA-256>.json` into place.
  Only then are copies past the newest `--keep` removed, then the chunks nothing
  uses. The newest copy with a check receipt is also kept, whatever `--keep` says.
- A killed or failed run leaves the kept copies as they were. Every run starts by
  removing the chunks no manifest names, which is what such a run left behind.
- A database whose file and WAL have the same size and times as at the newest copy
  is not read at all.
- It does **not** run `quick_check`. Until the next `check`, a copy is known to hold
  the bytes that were read, not that they form a healthy database.

`verify` is the light weekly check. It reads every chunk of the newest copy and
proves each chunk and the whole file still have their recorded SHA-256. It needs no
scratch copy, reads only the compressed chunks, and does not take `.snapshot.lock`,
so a backup can start and finish while it runs. The receipt goes to `DEST/hashes/`,
and the newest copy with one is kept whatever `--keep` says. It proves the copy holds
the bytes that were backed up, not that the database in it is healthy.

`check` rebuilds the newest copy in `DEST/staging/` (it needs the database's size
free), re-hashes every chunk and the whole file, runs `quick_check` and compares
the counts, then re-hashes the chunks only older kept copies use. It records a
receipt in `DEST/checks/`. A chunk that fails its hash moves to `DEST/quarantine/`,
the command exits 1 with `SNAPSHOT_CHUNK_DAMAGED`, and the next snapshot writes the
chunk again if the database still holds those bytes. `integrity_check` also
compares every index with its table, which at this size on a spinning disk is
for a restore you intend to use, not for the weekly job.

Measured on 2026-11-04, replaying the real Census and newspaper loaders on a
throwaway copy of the database (4 MiB chunks):

| Night | Size after | Old chunks changed | New chunks | Written, compressed |
| --- | --- | --- | --- | --- |
| First load of new tables (22.6 million rows, FTS5) | 11.2 GB | 0.2% | 26% of the file | about 0.5 GB |
| Backfill, 203 million rows | 34.1 GB | 28% | 67% | about 4 GB |
| Backfill, 204 million rows | 57.0 GB | 73% | 40% | 6.3 GB |
| Quiet: one archive-texts run | 57.2 GB | 0.2% | 0.2% | 0.09 GB |
| `VACUUM` (no feed runs it) | 14.1 GB | 100% | | the whole file |

The last two compressed figures were measured by this tool. The first two are
estimates from its measured ratio, about 6.3 to 1 for a whole file.

During a backfill most of the file is written again, because index inserts touch
pages all over it: 9.5% of pages changed, but those pages sit in 73% of the chunks.
There the job is cheap because of compression (7.6 to 1) and because it skips
`quick_check`, not because chunks repeat. Chunks repeat once the backfill ends.

`restore` rebuilds a named copy to a new file, runs `integrity_check` and gives the
file its name only if that passes. The file is a standalone rollback-journal
database. To put it back, stop the feeds and the local-data gateway, remove
`kfm-bulk.sqlite-wal` and `-shm`, and move it over `kfm-bulk.sqlite`; the feeds
switch it back to WAL on their next open.

#### Copies on a second local disk, and the slow check

    python -m tools.local_data.sql_local_copies nightly --copy DATABASE=DEST [--copy ...] [--keep 2] [--min-free-percent 20] [--status FILE]
    python -m tools.local_data.sql_local_copies image-check --dest DEST --work DIR [--level quick|integrity]

`nightly` takes a chunked copy of each database and runs `verify` on it. It takes no
pipeline lock. A failure of one database does not stop the next, the command exits 1,
and `--status` records what happened. It stops with `SNAPSHOT_SPACE_FLOOR` rather than
leave the disk under the floor, and earlier copies stay.

`image-check` is the slow monthly check. It streams the newest copy into a compressed
squashfs image in `DIR`, mounts it through udisks (no root), proves the file inside has
the recorded SHA-256, then runs `quick_check` or `integrity_check` and compares the
counts. Put `DIR` on a solid-state disk: the image takes about a fifth of the database's
size, and the b-tree walk no longer competes with the feeds for the spinning disk. It
holds no lock. The image is removed at the end, whether the check passes or not.

## Failure and recovery

### Inspect installed feed timers privately

The [feed monitor](../../tools/local_data/feed_board.py) joins installed systemd user timers
(including disabled timers) to their service state and the recovery parser's journal events.
Run this in Bash from a trusted repository checkout on the pipeline PC. Output stays in
the private work area on the mounted rotating data drive. A failed read leaves the previous
snapshot intact.

```bash
(
  set -euo pipefail
  umask 077
  drive=/run/media/user/DATA14TB
  mountpoint -q "$drive"
  work="$drive/KFM/KFM-pipeline/data/work"
  test "$(findmnt -n -o TARGET -T "$work" | tail -1)" = "$drive"
  test "$(lsblk -dn -o ROTA "$(findmnt -n -o SOURCE -T "$work" | tail -1)")" = 1
  tmp=$(mktemp "$work/.feed-monitor.XXXXXX")
  trap 'rm -f "$tmp"' EXIT
  journalctl --user -u 'kfm-sql-feed@*' --since '10 days ago' --no-pager -o cat |
    python3 -B -m tools.local_data.feed_board > "$tmp"
  mv "$tmp" "$work/feed-monitor.html"
)
```

If installed, the FCC ASR readiness timer supplies the towers schedule. Its readiness
state appears in the note. The main status and last completion describe the SQL import.
A failed, running, queued or unknown gate flags the row even after a completed import.
An idle gate does not confirm upstream availability. Duplicate schedules fail closed.

Open the HTML locally and filter by feed or failure. Sort by name or restore priority order.
Export shown JSON saves only visible rows in display order, with the snapshot time, HOLD
and the full inventory count. Keep exported selections private. Use `--json` with a separate JSON
destination for machine review. The monitor reads no credentials or databases and starts no
services. It reports the latest journal completion within the supplied window, including
successful checks with no changes. A queue entry can retain a previous failure. Timer activity
is the current runtime state, independent of enablement at boot. A feed outside the cadence
table gets an unverified cadence flag if it exceeds the fallback window.
The monitor alone uses the weekly grace window for newspaper-directory when the
installed Thursday 17:15 America/Chicago calendar matches this runbook. A weekly
completion does not imply a new 28-day edition. The [iDigBio portal](https://portal.idigbio.org/)
reports its data stopped updating on May 8, 2026. Keep historical holdings distinct
from GBIF and independently check coverage and license terms. Check source dates,
SQL checkpoints, held counts, provider permissions and release evidence separately. Keep
these operational reports private. To roll back, stop generating the report and revert the
monitor change. Existing recovery commands and timers are independent.

### Scheduled private monitor

For an approved pipeline PC with a trusted, existing storage identity check, place
`feed_board.py`, `sql_feed_recovery.py` and `feed_snapshot.sh` from
`tools/local_data/` under the same relative directory in a clean, user-owned
`~/.local/share/kfm/feed-monitor/` installation. Use the matching
[service and timer](../../infra/systemd/README.md#private-sql-feed-monitor).
Keep code separate from the data volume and avoid replacing unrelated unit files.

In the private file `~/.config/kfm/feed-monitor.env` (mode 0600) specify the absolute
mount point as `KFM_FEED_VOLUME`, its absolute pipeline root as `KFM_FEED_ROOT`
and the absolute path of the installed Python volume identity check as
`KFM_FEED_MOUNT_CHECK`. This check must reject a different volume or store.
No API keys belong here. The writer also requires the selected mount, rotating
storage and a physical work directory under that root. It renders a private
`KFM-Feed-Monitor.html` in the pipeline's existing data/work directory.
It uses the previous ten days of feed events. A timer can be active while an
import is blocked. Review last completion and failure separately.

Verify the installed unit pair with `systemd-analyze --user verify`, reload the
user manager and run `systemctl --user start kfm-feed-monitor.service`.
Check the exit status, report timestamp, file mode, timer inventory and filters.
Enable with `systemctl --user enable --now kfm-feed-monitor.timer` only after a
successful manual run. Retire any superseded temporary timer separately.
Confirm a next firing with `systemctl --user list-timers kfm-feed-monitor.timer`.
A missing mount, identity mismatch, empty journal filter result or failed renderer
must leave the last file intact. Check the unit journal and never infer freshness
from the file's existence. To roll back, disable the timer with
`systemctl --user disable --now kfm-feed-monitor.timer`, let an active run finish,
then retire only this installation and reload the manager. Preserve the private
snapshot for review. The SQL feeds and their timers are independent.

### Restart a stuck live connection

`connection_keeper.py` covers what a service manager cannot see: a data gateway that
is running but no longer answers, or a relay program that no longer wakes. Run it
every minute with `--state FILE`. It restarts that one service after two bad looks
in a row, at most once in ten minutes, and never starts a service someone stopped.
Set `Restart=always` on both services so that a clean exit also brings them back.

### Alerts

`tools/local_data/reliability_watch.py --config FILE --state DIR` runs from a timer
every five minutes and shows a desktop notification when:

- a database has no copy taken in the last 26 hours that passed its check, or a backup failed
- a feed has missed two scheduled runs in a row, after its own retries, or its enabled
  timer has stopped (disable the timer to retire a feed quietly)
- the site has had no current answer from this PC for 10 minutes
- a drive reports bad sectors or failing health, stops reporting its health, or disappears

It says each problem once, once more if a drive gets worse, and once when it is
fixed. A feed alert says whether the source refuses requests, sends an incomplete list
or does not work, and the date of the data still in use. It reads receipts, service
states and drive health, and opens no database except for that one date, when a feed
alert is first sent (`feed_state_db` in the config). A check that cannot run is reported after an hour and never counts as
fixed. `DIR/incidents.json` holds what is open and `DIR/sent.jsonl` what was shown.

### Read the recovery report on dev

From the pipeline PC workspace, pass recent service messages to the installed
launcher. The command reads current SQLite checkpoints and prints a private JSON
report. It never fetches a provider, writes observation rows, or promotes a hold.

```bash
set -o pipefail
journalctl --user -u 'kfm-sql-feed@*' --since '3 days ago' --all --no-pager -o cat |
  pc-pipeline-data/runtime/sql-feed.sh recovery-report
```

The default selection covers the 19 unique hourly/daily feeds in the primary
[Install and run table](#install-and-run), including `usgs-groundwater`,
`asos-5min`, `nws-warnings`, `fema`, `kgs-oil-gas`, `census-acs` and
`census-decennial`. It is a reporting profile, not proof that those timers are
installed or active. The additional narrative/backfill schedules for
`archive-texts`, `gbif`, `loc-kansas`, `census-acs-full`, `census-decennial-full`
and `newspaper-directory` remain explicit selections; this profile is not an
inventory of every scheduled feed on the PC.

Successful-execution age limits are three hours for the hourly `captures` feed,
36 hours for the table's daily feeds, and 192 hours for its five weekly feeds
(`storm-events`, `tornadoes`, `cdc-places`, `eia-seds`, `usgs-peaks`). Weekly
feeds remain explicit selections. `--feed FEED` replaces the default group;
repeat it to select several. For a weekly feed, use a longer journal lookback,
for example `--since '10 days ago'` and `recovery-report --feed storm-events`.
An explicit `--max-age-hours` overrides the limit for every selected feed.

Each row adds `cadence_hours` (1, 24, 168, or null) and `max_age_source`
(`runbook-cadence`, `explicit-override`, or `legacy-fallback`) to the existing
`kfm-sql-feed-recovery-v1` fields and status values. For an explicitly selected
feed outside this table, the backward-compatible limit remains 36 hours,
labelled `legacy-fallback` with null cadence. That fallback is unverified:
inspect its effective host timer and set `--max-age-hours` deliberately.
These elapsed-time limits include grace; they do not validate exact wall-clock
slots, timezone, timer overrides, or every expected invocation.

Use a journal window longer than the execution-age and hold thresholds. A
journal command failure or truncated acquisition invalidates the report even
if the downstream JSON looks well formed. The report itself bounds journal
input and returns a nonzero exit code for unreadable input sizes.

Retain full fields when archiving JSON journal evidence too: use
`journalctl --user -u UNIT --since START --all --no-pager -o json`.
Without `--all`, large `MESSAGE` values can appear as `null`, hiding the
feed failure reason while the service's failed terminal result remains visible.
The November 27 readback recovered five Wikidata HTTP 431 messages this way.

| Report state | Operator action |
|---|---|
| `missing-evidence` or `overdue` | Check the installed timer, service result, and journal retention on dev. Absence of a journal entry does not prove a timer ran. |
| `in-progress` or `missing-terminal-event` | Check the service before retrying. New releases record a start for each invocation; the default missing-terminal threshold is eight hours. |
| `retryable-failure` | Check the provider's retry window or the pipeline lock, then allow the next timer to resume. For a time-sensitive manual retry, confirm the service is idle and start the installed service once. |
| `review-required` | Examine the original journal reason and retain the source receipt and SQLite checkpoint. Fix schema, mount, permissions, or checksum issues before any retry. |
| Held captures | Check the exact blockers in the intake review queue. A stalled hold indicates repeated non-empty queue observations over the hold window. A stale observation lacks recent evidence. Neither identifies a particular file as stalled. |

`last_completed_at` is a successful execution, which can legitimately find no
new provider files, including a `not_due` result. A slow source refresh policy
does not remove a daily service from recovery coverage. Successful execution
does not prove backfill progress, source freshness, admission, or publication.
`last_sql_checkpoint_at` is the feed's stored processing
checkpoint where available. To verify the data itself, compare the corresponding
source receipt and observation date. Check public snapshot publication
separately. Use the installed launcher only after its release contains this
command.

Handled feed errors log `feed_failed` with a fixed reason. Unexpected exceptions
also leave a traceback and a nonzero systemd service result; inspect both
the journal and terminal result. A failed run retains completed source transactions
and saved progress. The in-flight load transaction rolls back, and a later
scheduled run resumes from the retained checkpoints. Common reasons:

- `HTTP_<code>`, `FETCH_FAILED`: the provider was unavailable.
- `SEDS_ARCHIVE_UNREADABLE`: EIA returned an unreadable ZIP on both download
  attempts. SQL retains the previous validated release. `SEDS_FORMAT_CHANGED`
  identifies a readable ZIP whose member or data layout needs review.
- `HTTP_403` with `www.eia.gov`: EIA refused the bulk file. [Add a key](#add-an-eia-key).
  With `api.eia.gov`: EIA refused the key, or the feed itself. This shows EIA's own
  reason: `curl -s "https://api.eia.gov/v2/seds?api_key=$(cat ~/.config/kfm/eia-api-key)"`.
- `EIA_KEY_FILE_UNSAFE`: the key file is a link, or other users can read it. Run
  `chmod 600` on it. `EIA_KEY_FILE_INVALID`: it holds something other than one key.
- `SEDS_API_INCOMPLETE`: the pages of the API did not add up to EIA's own total. The
  next run reads them again. `SEDS_API_CHANGED` and `SEDS_COLUMNS_CHANGED` mean a new
  layout that needs review; the second lists the columns EIA sent.
- `STORM_COLUMNS_CHANGED`: NCEI removed or renamed a column.
- `RAW_OBJECT_CHANGED`: a provider's bytes changed under a name already kept.
- `CACHED_RAW_PATH_INVALID`: a migrated water capture's receipt path cannot safely
  resolve inside the current raw tree.
- `PIPELINE_LOCK_BUSY`: the lock was held for more than 30 minutes (15 before 2026-11-22, when the
  hourly analysis began taking just over 15).
  With `ExecStopPost=python3 -m tools.local_data.sql_feed_retry %i` on
  `kfm-sql-feed@.service`, a feed that failed for this reason alone starts again
  10 minutes later, up to six times in a row. Other failures wait for the next timer.

Partial runs recover without stalling or skipping:

- **PRISM:** a grid not yet posted keeps its target in `retry`, and the next
  runs fetch it first. After 60 days it is given up and listed in `given_up`. An
  incomplete revision check is not marked, so it stays due.
- **NWM:** days gone from the bucket are recorded in `missing_days`, and the
  cursor moves past them.
- **Storm Events:** an NCEI re-release whose Kansas rows are unchanged is
  recorded in `seen`, so the year stops being due.

Raw copies and receipts are immutable, and a kept copy is byte-identical when
rebuilt from the same download. If a run stops between saving the raw copy and
its receipt, a repeat download recreates the missing receipt only after its
byte count and SHA-256 match the kept copy. The recovered receipt records the
repeat download's provenance and has `receipt_recovered: true`. An existing
receipt is kept byte for byte. A load can be repeated from them by deleting its
`kfm_sql_sources` row and its data rows in one transaction.

## Verification

`tests/local_data/test_sql_feeds.py` runs the feeds against fake providers.
NWM's test runs when netCDF4 is installed.

The first run on dev, 2026-11-01:

| Feed | Result |
|---|---|
| `captures` | 72 waiting captures reviewed, 75 capture files loaded |
| `ghcnd` | 23 update files, 98,317 Kansas rows, current to Oct 31 |
| `iem-wind` | 2,470 daily summaries; 408,185 backfilled 2003 readings |
| `asos-5min` | 2001: 60 files, 465,161 readings |

## Provider recovery follow-up, November 16, 2026

These changes merged in [PR #5882](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/5882)
and were installed on November 17. The dated recovery baseline was
`sql-feeds-205e344ea8…`; the [November 17 installation snapshot](#installed-release-and-acceptance-snapshot-november-17-2026)
records the subsequent release identities and pending scheduled acceptance.

- USGS record requests cover up to 125 years (fewer than 46,000 daily dates) instead of 25;
  full pages still split and only a complete record replaces the prior one. Every USGS page
  has a five-second pause, and its total rate-limit waiting budget is 75 minutes so a run can
  cross an hourly reset. The six-hour service limit remains. Quotas can still be exhausted;
  successful provider recovery is not established by offline tests. See the
  [USGS API-key guidance](https://api.waterdata.usgs.gov/docs/ogcapi/keys/).
- Groundwater revision discovery also bounds measurement dates to 20-year spans. USGS HTTP 400
  with an explicit JSON description that a long-running query was cancelled causes a date
  window to split. Other HTTP 400 responses and an unsplittable single day still fail. The
  modification watermark advances only after all discovery windows succeed. A small live
  probe confirmed a year-bounded query returned while the unbounded query was cancelled;
  this does not qualify the complete refresh.
- Wikidata query attempts, including server-error retries, are counted and paced at 60 seconds,
  with a 200-attempt run cap. The provider's November 16 response reports an active-outage
  one-request-per-minute limit. The people index first projects Kansas places through a subquery
  and then joins five fixed link predicates, retaining the same human/Kansas scope and reason
  values. Synthetic RDF equivalence checks do not establish live WDQS performance. See
  [Wikidata query optimization](https://www.wikidata.org/wiki/Wikidata:SPARQL_query_service/query_optimization).

PR #5882 also includes the exact NID compatibility fix from local commit
`cf5f5e682a…`, matching the then-active `sql-feeds-nid-cf5f5e682a…` overlay.
Preserve it and the current storage paths in later releases using the
[pinned-release update procedure](#updating-an-existing-pinned-release).
Inspect normal scheduled runs for `feed_throttled`,
`feed_query_split`, `feed_done` and `feed_failed`. A completed or `not_due` run does not prove that
a rate-limit retry recovered. Tables, source identities, per-file transactions and saved cycle/range
progress remain compatible; no production migration is required.

## Water-feed capture paths after a store move, November 17, 2026

Water-feed deduplication can encounter an absolute `kfm_sql_sources.source_path` from
the previous store root. Reusing that path while the old disk is still mounted makes
receipt lookup fail against the current root. The fix merged in
[PR #5889](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/5889) resolves the capture
using its receipt's store-relative `path` under the current `data/raw/sql-feeds` tree.
It verifies the migrated file's SHA256 before reuse and rejects absolute, parent-traversing,
out-of-tree or escaping-symlink receipt paths. A changed local copy stops with
`RAW_OBJECT_CHANGED`; a missing copy follows the existing fresh-capture path.

This preserves source IDs, historical absolute paths, receipts, loaded rows and saved
progress without a database rewrite. It applies to the shared water-feed cache lookup
used by USGS metadata, records, peaks, groundwater and Water Quality Portal captures.
It does not make foreign files valid merely because the old mount remains available.

Synthetic migration regressions cover both an attached and retired old store, unchanged
loaded history without a second capture, altered bytes, unsafe paths, escaping symlinks
and fresh capture when a migrated raw file is missing. A read-only replay of the actual
groundwater source record resolved the current copy and its `year/1953` receipt without
changing that record or requesting provider data. It is included in the installed
November 17 release below. Complete scheduled ingestion remains separate acceptance
evidence; later updates retain the current launcher, storage arguments and prior release.

## Installed release and acceptance snapshot, November 17, 2026

This is a historical installation snapshot. The watcher subsequently stopped on
a storage-root change; the [November 27 retrospective readback](#scheduled-acceptance-readback-november-27-2026)
records the recovered outcomes and later active release.

**CONFIRMED / IMPLEMENTED, operator-local installation evidence:** at 13:21 CST the
launcher selected `sql-feeds-ab1c0137106c75f498a746b6814da8c398132609`, the merged
PR #5889 commit. Its 115 source files matched the committed archive and manifest.
The previous `sql-feeds-e87494a7d29390fabe7f6398d0b345ff884f2fe8` release from PR #5882
and its exact launcher were retained for rollback. Earlier NID and November 7
releases were also retained. The data drive arguments and mount guard were preserved.

Validation recorded with that installation:

- All 63 handlers resolved, including nine bulk handlers. All 92 focused tests
  passed against the archived release under production Python 3.14.4 with the
  no-network guard and release-module path assertions.
- The source tree's full offline suite passed: 1,095 tests, 40 skipped and
  686 subtests. Exact-head hosted
  [local-data-store](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/44157020945)
  and [water-pilot](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/44157021945)
  passed; this does not assert every repository workflow passed.
- Read-only observations and bulk database status passed, as did the affected
  groundwater source lookup and current capture/receipt hash check. No production
  database rewrite or manual provider-feed invocation was performed.
- The prior release's 113 source/manifest files and all 124 captured feed unit and
  override files were unchanged. Generated Python bytecode is outside source-file
  integrity accounting.

On this PC, the workspace's `recovery/feed-cache-recovery-20261117/` contains
`installation-report.json`, `integrity.json`, the validation logs, retained launcher
and checked `rollback.py`. These are operator-local artifacts outside the Git
checkout; this runbook records their dated readback and does not replace them.

**NEEDS VERIFICATION:** all five first scheduled invocations were still pending at
the post-install readback. Expected starts in America/Chicago, with variable seconds:

| Feed | First scheduled start after installation |
|---|---|
| `wikidata-kansas` | November 17, 22:10 CST |
| `iem-wind` | November 18, 01:05 CST |
| `usgs-groundwater` | November 18, 01:35 CST |
| `usgs-daily` | November 18, 06:05 CST |
| `usgs-peaks` | November 22, 17:05 CST |

A bounded local read-only watcher was active at the readback. It saves journals,
invocation IDs, terminal results, failures and progress in `monitor-state.json`,
`latest-findings.json` and `watcher-events.jsonl` in that evidence directory.
For a running target it records `/proc` cwd, executable and command line when
observed. Without that observation, configuration and hash evidence must remain
distinct from direct process-path evidence. It flags missing starts after five
minutes, unavailable journals and runs without a terminal result after six hours.

The watcher stops after all five first invocations are terminal, on a pin/integrity
change, or at November 23 01:30 CST. It cannot send chat alerts or restart after a
reboot; `watcher-status.json` and a matching live PID/start time establish current
liveness. No feed timer or systemd unit was added for it. Inspect `final-findings.json`
after it stops and record remaining failures or evidence gaps before closing acceptance.
The browser recovery desk retains its separately labelled historical baseline.

No successful live rate-limit recovery was established by this installation.
Require observed throttling and positive waiting followed by `feed_done` and a
successful terminal result. A successful `throttled=0` or peaks `not_due` run does
not prove that behavior.

<a id="installed-release-2026-11-22"></a>

## Installed release, November 22, 2026

**CONFIRMED, operator-local readback:** after
[#6038](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6038) (Wikidata form POST,
Geofabrik's `north-america/us/kansas/` folder) and
[#6036](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6036) (30-minute pipeline-lock
wait) merged, the launcher was moved from `sql-feeds-6658e30b5e…` (the #6038 head, installed earlier
that day) to `sql-feeds-34b987649627a4146d1118af2a9e1d3dd43f39aa`, the `main` merge commit of #6036.

- **Release:** `git archive` of `tools/local_data` at that commit from a blob-filtered clone at
  `~/Projects/kfm-release-src`. 116 files; the sorted `sha256sum` list hashes to
  `ecfbd60652b46d108fb07b0241ef8f41783debacc261025c1efe3cd704c09b52`, matching the same
  computation on the commit. `release.json` keeps the existing `sourceCommit` and `files` shape.
- **Tests:** with `~/.local/share/kfm/venvs/nwm/bin/python` and the commit's
  `tests/local_data`, `test_sql_feeds` and `test_sql_feed_rebuild` ran 63 tests, OK, importing
  from the release directory (`PIPELINE_LOCK_WAIT` 1800, `GEOFABRIK` the Kansas folder).
- **Launcher:** SHA256 `c5788def…4fe200` before, checked again immediately before replacement;
  only the release `cd` line changed; mode 700; SHA256 `2767895e…5bd0fd` after. The prior launcher
  is kept as `runtime/sql-feed.sh.before-34b98764`, and the prior release directory is unchanged.
  Rollback: `cp -p sql-feed.sh.before-34b98764 sql-feed.sh` in `runtime/`.
- **Status:** `sql-feed.sh status` read both databases through the new release.

The failures this release addresses, from the PC journal on 2026-11-21 and 2026-11-22:
`wikidata-kansas` `HTTP_431`; `osm-kansas` `GEOFABRIK_LISTING_SHAPE` (Nov 14 and 21); and
`archive-texts`, `prism` and `obstacles` `PIPELINE_LOCK_BUSY`, each 26–30 seconds before the
hourly `kfm-intake-analyze` run, which took 15 min 18 s and 15 min 34 s, released the lock.
Geofabrik's "MB" was read back as 2^20 bytes (`kansas-261101.osm.pbf`: listed 112 MB,
`Content-Length` 117,513,941).

**NEEDS VERIFICATION:** the first scheduled runs on the new release (America/Chicago):
`wikidata-kansas` 22:10 and `osm-kansas` 23:00 on November 22; `archive-texts` 23:45;
`prism` 13:05 and `obstacles` 18:10 on November 23. The hourly analysis is lengthening; if it
approaches 30 minutes the feeds that start beside it will wait longer or fail again.

## Scheduled acceptance readback, November 27, 2026

**CONFIRMED, retrospective operator-local evidence:** the November 17 watcher
stopped at 16:58 CST, before the planned target starts, because the launcher hash
changed. Its recorded hash exactly matches the retained launcher after the
separately approved storage consolidation changed the data-root prefix to the
nested KFM store. That retained launcher still pinned `ab1c0137`; its only byte
changes were the root prefix. The watcher was not running through the scheduled
acceptance window and must not be described as having captured those runs live.

Storage maintenance paused the original November 17/18 schedule window. The first
retained post-maintenance activations for IEM, groundwater, daily and Wikidata
started together at 08:19 CST on November 18. Their invocation IDs, journals and
terminal job results were recovered separately from later ordinary on-clock runs.
These delayed activations are not evidence that the original clock-time targets
ran on schedule.

| Feed | First retained post-maintenance outcome | Later observed outcome |
|---|---|---|
| `iem-wind` | Success: 637,005 observation rows and 65 daily rows; backfill next 2016 | November 27: success, 1,084,716 observation rows, 65 daily rows; next 2025 |
| `usgs-groundwater` | Exit 1, `PIPELINE_LOCK_BUSY`; a second attempt also failed before a later November 18 success | November 27: success, 414,787 rows; next 1987, 40 backfill years and 10 due revisions remain |
| `usgs-daily` | Success after HTTP 429 and 2,735 seconds of waiting; `record_rows=1510821`, `modified_rows=4795` | November 19: four refusals, 1,514 seconds waited, success and backfill pending zero; November 27 also succeeded |
| `wikidata-kansas` | Exit 1, HTTP 504; later HTTP 502/431 and a detail-parser failure preceded the #6038 follow-up | November 22 at 22:10: complete cycle, 125 queries, 19,593 rows, pending zero; latest November 26 at 22:10 succeeded as `not_due` |
| `usgs-peaks` | November 22 at 17:05: success, `not_due`, checked date November 2 | No provider refresh was due in that retained invocation |

The November 19 USGS daily run began at the ordinary scheduled 06:05 time and
independently records live rate-limit recovery: four `feed_throttled` events report waits of 911,
49, 145 and 409 seconds, followed by `feed_done` and a successful terminal job
result under the same invocation ID. The resumed November 18 run independently
waited 2,735 seconds and completed. This establishes observed recovery for USGS
daily; the other four feeds have no successful throttle/wait sequence in this audit.

At the November 27 readback, each of the five latest invocation IDs matched its
live `systemctl --user show` result: `Result=success`, `ExecMainStatus=0`, and no
running main PID. The early groundwater/Wikidata failures remain historical
failures, not unresolved latest-run failures. Saved IEM/groundwater backfill work
remains; successful execution is not a claim that every historical year is loaded.
Peaks `not_due` and Wikidata's later `not_due` runs do not prove provider fetching
or live retry behavior. No `spatial_index_failed` event occurred in the latest
five retained invocations.

The active pin was independently verified as
`sql-feeds-34b987649627a4146d1118af2a9e1d3dd43f39aa`: all 116 manifest files matched
both their hashes and the committed archive, and the launcher hash matched the
November 22 reconciliation. The later deployment was preserved. No feed was
started or retried and no timer, release code or production database was changed
during this readback.

Evidence is retained outside the Git checkout in the PC workspace's
`recovery/feed-acceptance-audit-20261127/`: full-field per-unit JSON journals,
`collection.json`, `invocation-audit.json`, `acceptance-report.json`,
`release-verification.json` and read-only `saved-progress.json`. The original
watcher files remain the original stopped-monitor record, with a pointer to this
supplemental audit. Failed historical process exits are retained explicitly;
older successful job results are not invented direct exit-code observations.

No retrospective `/proc` cwd, executable or command-line observation exists for
the exited target processes. Configuration, archive/hash verification, runtime
stack paths where available, and new-code journal behavior are supporting evidence
with a different scope. The retrospective audit is complete; the expired watcher
was not restarted and no new recurring monitor was created.

## Groundwater work scheduling follow-up, November 27, 2026

The successful groundwater invocations in the November 27 readback conceal a
backfill stall: `next_year` advanced to 1987 on November 23 and remained there
through November 27. Recurring older revision years used each run's row budget
before the planner reached its unfinished history. A successful service result
alone therefore does not prove backfill progress.

The proposed planner alternates due revisions and contiguous backfill years.
It checkpoints an optional `next_work` value after each completed year, so work
cut off by a row or year cap gives the other queue the next turn. Existing state
without that value starts with revisions. Due revisions prefer the least recently
checked year, then year number, so rediscovered recent work does not always win
over an older queued revision. Annual rechecks follow after both queues finish.
Future due years are visited in backfill order and cannot jump the cursor over
unvisited years. Empty answers for a previously loaded year retain its rows and
its due entry; failed work retains its cursor and turn for a later retry.

The existing limits remain: at most 80 processed years by default, with the
400,000-row budget checked before starting another complete year. One complete
year can exceed the remaining row budget, as before. Request pacing, throttle
budget, timer cadence, receipt identities and per-year transactions are unchanged.
`feed_done` gains `year_counts` for revisions/backfill/rechecks and `next_work`,
alongside the existing cursor and pending counts.

No database migration or source-history rewrite is required. Older releases can
ignore the optional state field. After review, merge and a pinned installation,
observe normal scheduled runs for both queue progress and contiguous cursor
advancement, including when a budget ends after one year. Until then this remains
a proposed source fix; the earlier deployed release and its rollback are preserved.
