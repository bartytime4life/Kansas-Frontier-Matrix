# County coverage and winter wheat comparison

## Purpose and scope

The public archive already exposes NASS Quick Stats records, but Winter Wheat
Replay only connects county drought assessments to external crop-report links.
The public research tools also keep separate county cohorts, making it hard to
see which records and reporting periods are available for a particular county.

This change prepares two connected views:

- `/labs/county-coverage`: measured county coverage in selected existing public
  snapshots, with counts, reporting periods, source capture information and
  links into the tools that use those records.
- `/labs/county-drought`: the existing Winter Wheat Replay, extended with
  county and harvest-year NASS yield, planted acreage and harvested acreage
  beside its existing drought comparison.

These are repository changes for review. They do not establish that the new
reader is installed on Dev or that these views have been published. No intake,
refresh timer, source admission, private service, database migration or hosting
configuration is changed. The existing story-bundle publication hold, NWM
geometry hold and private crime-and-justice service remain separate.

## County coverage semantics

The board uses the same captured Census population, ACS, U.S. Drought Monitor
and EPA annual air-quality sources already used by public KFM tools. Counts
come from the validated records, not an assumption that a registered source
covers every county. The canonical roster includes all 105 Kansas counties.

Each source loads independently. A failed or unfinished read must not erase
successful reads, appear as zero records, or be described as missing source
data. A county absent from a successfully loaded cohort has no records **in
that captured source**; this does not establish an absence of people, weather,
pollution, agricultural activity or records at the original provider.

Reporting periods, Census vintages and source capture dates are different
clocks. Loading a public snapshot today does not make its observations current.
The board is a coverage view for the selected public cohorts, not a Dev timer
monitor, a full inventory of all 183 recovered collections, or proof that
private backfills have loaded. Other collections remain available through the
existing Data Library and source tools.

## NASS comparison contract

`GET /api/local-data/nass-wheat?county=20009&year=2023` requests one Kansas county
and harvest year. Omitting `county` requests the canonical Kansas county roster
for one year. The reader accepts a bounded, fixed question; it does not accept
SQL or arbitrary columns. The two-year UI makes at most one request for each
distinct selected harvest year and ignores cancelled or superseded results.

The comparison selects the same annual NASS survey series for each year:
Kansas county, wheat, winter class, all production practices, all utilization
practices, total domain, unspecified domain category, annual frequency and
calendar-year reference period. The three measures retain their own units:
yield in bushels per acre, area planted in acres and area harvested in acres.
Census operations counts, acreage subdomains, different wheat classes and
other units must not enter these comparisons.

Source values and qualifiers remain distinct. Numeric zero is a published
value. `(D)` is withheld for disclosure protection, `(S)` means insufficient
reports, `(NA)` means unavailable, `(X)` means not applicable, and `(Z)` is
below half the rounding unit. None of these markers becomes zero. Multiple
eligible records retain their provenance and must not be silently averaged
or resolved by taking the first row. A missing matching record does not mean
the county grew no wheat.

An existing source row with a blank value is `unreported`; a measure with no
matching source row is `missing`. Those states retain different meanings.
The reader refuses a query exceeding 1,000 matching source rows rather than
presenting a truncated result as complete. The ordinary intake replaces rows
for the same Quick Stats key when a newer capture completes; this reader adds
no independent newest-wins policy for duplicates or mixed captures.

NASS yield and acreage estimates are not FSA acreage or RMA insured-loss
records. The existing official links remain available. The drought replay
retains its September-through-July window for a selected harvest year and its
existing USDM calculations. Side-by-side county evidence does not estimate
field losses or establish that drought caused a particular yield change.

Official interpretation references:

- [NASS Kansas overview and value-marker legend](https://www.nass.usda.gov/Quick_Stats/Ag_Overview/stateOverview.php?state=Kansas&year=2025)
- [Kansas county estimates and publication limits](https://sb.nass.usda.gov/Statistics_by_State/Kansas/Publications/County_Estimates/index.php)

## Dev readiness and publication

The new handler uses the existing outbound signed relay and read-only SQLite
reader. It requires its dedicated index before querying; it must refuse a
missing index instead of scanning the complete NASS archive. The index is
explicitly named in the dataset and excluded from unnamed index plans.
Preparing this code does not apply that index to an owner database.

The index is `kfm_nass_wheat_county_year_v1`. It selects only the reviewed
annual winter-wheat series and keys by year, county, statistic, unit and source
identity. Its predicate and columns are checked before reading. Inspect it
with `node scripts/local-data/indexes.mjs check kfm_nass_wheat_county_year_v1`
under the existing gateway database configuration. Applying it is a later
explicit operation under the pipeline lock; no installation command is run
by the web request or this change.

Before accepting a later release, verify the selected source revision in the
installed gateway/worker runtime, inspect the named index plan under the
existing pipeline procedure, and verify actual county/year results on Dev.
Then test the public relay against the same runtime, including not-ready and
unavailable responses. Keep source-file provenance, reporting year and relay
cache state visible. A successful catalogue response alone does not verify
row availability or complete county coverage.

The public UI remains usable when the old gateway does not recognize the
handler, the index has not been installed, or the relay is offline. Those
states show an unavailable crop comparison while retaining the existing
drought view and official-report links.

Review, merging, Dev installation and public publication are separate steps.
This draft does not perform the latter two. See [Local SQL data relay](local-data-relay.md)
for the existing runtime, index-lock and signed-transport procedures.

## Validation record

Cloud validation used Node 24.22.3. The production build completed,
`npx tsc --noEmit` exited successfully, and the production Labs HTTP route
check passed (1 test). These are local build and route checks, not public
deployment evidence.

The expanded targeted test run initially passed 148 of 149 tests; its only
failure was the missing warm-up question for the newly registered dataset.
The corrected question is limited to Barton County (`20009`) and harvest
year 2023. The subsequent combined NASS, warm-up, dataset, catalogue, reader,
verifier and wheat model/render/request-ownership run passed all 42 tests.
The full 149-test selection was not rerun after that correction. The separate
wheat, drought and notebook focused run passed all 34 tests.

The NASS controls use synthetic SQLite fixtures, including suppression,
unreported values, duplicate captures, exact county and series matching,
missing or incompatible indexes, query-plan bounds, record-cap overflow and an
older gateway. The coverage controls use existing public snapshots. Neither
establishes actual installed NASS rows, county completeness or owner-machine
latency.

Rendered-browser acceptance is **unverified**. No page opened: the cloud
Chromium wrapper had no installed browser binary, and the bounded headless
browser download returned HTTP 403. No desktop/mobile browser pass or
screenshot is claimed. Source/render-harness checks are recorded separately.

`git diff --check` passed. Cloud validation does not establish the installed
gateway revision, named index, runtime capabilities or source availability on
Dev or GoDaddy. Those checks and any later publication remain separate.
