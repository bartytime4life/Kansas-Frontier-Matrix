# Kansas Record renewal — candidate, December 6, 2026 (America/Chicago)

> Continued by [the second-pass source figures and consolidation](kansas-record-source-figures-20261206.md), which expands the retained figures to all 34 perspectives and consolidates the catalogue into 21 collections. The counts below describe the first pass.

## Source identity and purpose

Target: the public standalone GoDaddy Node Explorer (`urdng3v1vk`), not the
monorepo Sites mirror. The starting branch `a0-hosted-ai-web-20261017` was at
`b7112cf8f28e3414e75cb3f3a0e0a56d06f5ec99`. A read of the public
`https://kansasfrontiermatrix.com/api/build` returned application-input digest
`sha256:2d0e3132713172bee997bcf97ea2eca6d988ccf10c3c2f2a5352c37eedf15660`
(1,491 input files), matching that clean source checkout. This is not a claim
that this candidate has been published. The preserved private Site, database,
provider credentials, release settings, and hosting settings are unchanged.

The owner's screenshots identified The Kansas record rail. The earlier list had
34 perspectives (28 implemented/guided plus six planned), with generic waiting
sketches, data-availability messages dependent on a held story-bundle route,
and duplicate presentations of several sources. The candidate has **28
research collections with all 34 original perspectives addressable**. Six
primary/secondary relationships preserve both original lab paths or IDs:

| Collection | Original perspectives |
|---|---|
| Deep Time & Fossils | Fossil ages / Inland Sea |
| Rivers & streamflow | River Memory / River Flow Lab |
| Tornado record | Tornado Tracks / Tornado Season Lab |
| Earthquake record | Shaking Ground / Earthquake Catalog Lab |
| Drought record | County Drought Lab / 2012 Drought Replay |
| Air quality record | Annual Air Quality / Daily Air Quality Lab |

The catalogue is shared by the welcome rail and `/labs`; the Science directory
uses the same canonical routes. Native dedicated labs open directly, retained
snapshot labs retain their modal/replay URLs, and legacy story URLs for the
previously unavailable instruments go to their connected source desk. Search
includes secondary lenses. Source-mode filters do not fetch the sources. The
phone record sheet retains modal isolation, keyboard dismissal, and focus return.

## Data made beautiful, with meaning

`scripts/build-record-previews.mjs` derives 23 compact, source-bound data plates
from the existing retained JSON/image assets. It checks the pinned hashes and
bundle schema (for manifests that supply them), records the actual derived
snapshot fingerprint, and labels the particular plotted subset, units and
limitations. In-repo historical fixtures are fingerprinted as retained bytes.
There are no simulated trend curves for a missing source. The source on-demand
cards have a labelled connection glyph; status is checked on opening. Coverage
and retrieval time are separate. The atlas's featured climate plate shows
native annual means from complete years, not a purported live observation.

### Previously stalled cards

The source desk `/labs/source-records?study=…` requests one bounded, already
public archive page through the existing relay, or a fixed public-provider
lookup. Record projection and validation happen server side before browser
delivery. Raw coordinates, protected locality fields, contact details, lease
identifiers, and other unneeded identifying fields are not included in the new
source return, table, data export or report. Within-page charts count records,
not a collection-wide census. Pagination does not imply temporal sampling.

| Perspective | Connected source / delivered view |
|---|---|
| Deep Time & Fossils | `observations-pbdb-collections`: age statements, intervals and occurrence counts |
| Inland Sea | PBDB collection API; fixed US/Kansas/Cretaceous query, first 20 rows, state and age-overlap validation; no locality/coordinates |
| Ice Age to Prairie | `observations-neotoma-datasets`: dataset type and stated ages/units; separate radiocarbon metadata lens |
| Iron Horse | `observations-atack-railroads`: benchmark, state, railroad and segment-mile fields |
| Shifting Lines | `observations-ahcb-changes`: dates, change statements and citation, not historical polygons |
| Treaty Lands | `observations-usfs-ceded-land-cessions`: source names/dates/citations, no cession geometry or legal claim |
| Kansans | `observations-congress-legislators`: public names and Kansas service periods; separate Congressional terms lens |
| Black Gold | `observations-kgs-lease-production`: county, product, reporting period and native reported values |
| Harvest | `observations-nass-quickstats`: commodity, statistic, unit, reported value, area and year; links to wheat/drought and farm tools |
| Species | GBIF aggregate-only year facets for the broad plant and animal kingdoms, US/Kansas state label, 2020–2025; no exact occurrence records |

Two supplementary archive lenses use `observations-p3k14c-dates` and
`observations-congress-terms`. A bibliographic tool uses Europe PMC lite-result
metadata for five fixed environmental topics (no general-purpose biology search,
abstract or full-text retrieval). It offers title/year/journal/DOI/PubMed links,
not scientific conclusions. Provider inputs and cache keyspaces are fixed; no
caller-supplied destination, arbitrary taxonomy, dataset ID, table name, SQL,
query expression, credential, or redirect is accepted. Missing and stale
responses stay explicit; no sample is invented on failure.

Read-only public source checks made during the task: every archive collection
above returned a record through its existing public endpoint (fresh retained
cache at the check); a 20-row Cretaceous API response had 20 Kansas/age matches.
GBIF's plant and animal queries returned year facets, and Europe PMC's Konza
prairie metadata query returned bibliography matches. These checks confirm
responding upstream interfaces at that time, not the future availability,
coverage, eligibility or delivery of the new application route. The local
executor has no production local-data relay configuration or general provider
network access; the new route is exercised with controlled adapter responses
and genuine fail-closed local HTTP behavior. No held `stories` dataset was moved
into `DATASETS`, no provider data was admitted, and no source was activated or
published. Full reconstructed timelines, comparative pollen diagrams, legal
geometry, and comprehensive production/mileage totals still require appropriate
reviewed series and data methods; the connected views do not claim those outputs.

## User-created reports

`/labs/reports` adds a personal, browser-local, free research report library
(up to 12 drafts, eight source sections per draft). A ready snapshot's report
captures the applied view settings, record selection counts or complete-year
climate figure, and the verified snapshot fingerprint. Dedicated guide pages
can attach a clearly labelled source overview; existing source-specific
reports/downloads remain intact. A source desk report freezes the displayed
projected rows and source receipt, including data-state and retrieval time.
Users can add a second captured source to an existing draft, or attach another
verified overview. Editable question, observations, interpretation and
limitations stay distinct. Standalone print-ready HTML, Markdown and JSON
exports are free and do not publish. HTML escapes text and does not execute
scripts; reports omit map geometry and do not send private notes/attachments in
URLs or to a server. Saved-version conflict checks and unsaved-change protection
avoid silent overwrites. Data is not migrated into the existing map report or
research notebook. Both original workflows remain available.

## Verification and rollback

Run from the standalone candidate:

```sh
npm ci
npm test
npx tsc --noEmit
node scripts/build-record-previews.mjs --check
```

A dedicated headless Chrome acceptance script is
`tests/kansas-record-renewal.browser.mjs`, which checks real bundled snapshot
loading, report storage, link/filter/navigation, mobile layout and the visible
unavailable state. A labelled, controlled projected response exercises the
source-ready report UI without requiring production credentials. The ordinary
Node suite tests canonical links, projection restrictions, cache and stale
behavior, bounded provider inputs, report attachment identity, source dates,
HTML escaping and existing story publication holds.

Rollback is reverting this candidate's app/test/docs changes. No migration,
key rotation, new scheduler, storage reseed, DNS change, authorization change,
new Site, GitHub push, or GoDaddy publication is part of this candidate. Before
publication, follow `docs/godaddy-node-preview.md`: verify the current provider
app/branch and exact source identity, confirm an appropriate production preview,
and independently check the provider connections and user workflows there.

### Executed candidate checks

The final built loopback application reported the same input digest as the
candidate checkout: `sha256:d6869dfd25b71cb2609facffd937c0ce88aa21dbedf1abe43d1815354407e103`
(1,507 application input files). The dirty checkout correctly does not claim a
clean source commit. Exact final `npm test`: **4,436 passed, 0 failed, 27 skipped
(4,463 total)**. `npx tsc --noEmit`, the derived-preview check, and `git diff
--check` passed. Focused changed-file ESLint passed without errors after the
report-effect and callback-name corrections; direct local lazy archival images
retain the two `no-img-element` advisory warnings.

The built browser acceptance passed at 1440×1000 and 390×844: all 34 link
addresses, secondary-lens search, snapshot modal/open/escape/focus return,
legacy route redirect, missing relay state, dedicated lab report handoff,
local save/reload, bounded source projection/filter and multi-source report
attachment, mobile layout without horizontal overflow, and the welcome sheet.
A separate browser download check produced the HTML export and read back the
attached-source receipt. The report example made from the actual retained NOAA,
USGS and NASA preview data contains three SVG figures and exact-value tables.
The managed browser blocked file-URL display, so standalone-file visual rendering
was not claimed; the report editor and its figures were visually checked in the
built application.
The single controlled browser source response is a QA fixture; the report
example and illustrated catalogue plates use retained data, not this fixture.
