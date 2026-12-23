# Kansas Frontier Matrix Explorer

## Start with the repository source

This mirror at main `d4d84171653a2f2582b48ece511dc010857fde15` includes
subsequent repository recovery and dependency corrections. Use the
[complete documentation index](docs/README.md), [Observatory guide](docs/observatory-replay.md)
and [installation/verification commands](../../../docs/installation.md#explorer-site-mirror).
The [November 11 review](../../../docs/reports/documentation-currentness-review-20261111.md)
records source identity, local validation, CI and remaining acceptance separately.

Replay inspection follows the committed record at the current frame. Interval
reads now recover from stalled headers, bodies and private radar-index reads;
optional river failure retains other loaded sources. Sharing an investigation,
reading source details and downloading reviewed records retain their exact
selection and evidence context. The dated implementation notes in the index
explain these independent corrections and their limits.

Since then (November 13–18) the mirror has added storm, rain, land-cover,
outdoor-access, trail, historic-place and bridge layers. It also has
[20 themed starters, 13 `/explore` guides and Science lab map links](docs/explorer-old-and-new-data-2026-11-18.md)
that combine those layers with the older aquifer, seismic, survey, rail and
lightning layers.

The project keeps its original Sites identity and preservation record. The
repository mirror, public Node website, private Site and any installed local
copy have separate source/runtime state. No new deployed version or hosted parity
is established by this README. The versioned delivery records below retain
their stated dates, test counts and acceptance scope.

## Historical delivery records

> **Subsurface containment candidate — 2026-10-13:** Exact WWC5/core tiles and the statewide locator are removed from source delivery. Underground reports a publication hold; private candidate preparation requires explicit external review storage. Separate survey, aquifer and soil features remain. [Containment, checks and retained-copy limits](docs/subsurface-data.md). This repository change does not erase history or deploy/purge existing versions.

> **Underground surface-refresh candidate — 2026-10-10:** Starting from owner-private Site v221, **Refresh surface** reloads the selected basemap's tiles while retaining the previous georeferenced cutaway image until a new frame is drawn. The status identifies the old image during loading and does not claim that unavailable new tiles are complete. A changed area, basemap, resolution, or departure from 3D still clears the old image through the existing lifecycle. No well logs, aquifer ranges, source admission, storage, or release state change. Revert this bounded change or redeploy saved v221 if rendered acceptance fails.

> **Site audit — 2026-10-09 (repository source, not yet deployed):** the reviewer queue and per-owner submission pages read from new additive D1 indexes with a row-value cursor (no scan and sort). Unknown and withheld paths get a branded 404. Pages carry baseline `nosniff`, referrer and permissions headers. An axe-core sweep's serious findings are fixed. 725 Node tests (0 failures) and the local route smoke pass. See [the audit notes](docs/explorer-site-audit-2026-10-09.md).

> **Interface refresh — 2026-10-08 (repository source, not yet deployed):** a navy “Frontier Night” theme, a first-visit quick-start guide with a **?** button, offline Kansas orientation on the local basemaps, a single zoom control set and several layout fixes. Build, TypeScript, 714 Node tests (0 failures), the local route smoke and a front-end-to-route map pass. See [the refresh notes](docs/explorer-interface-refresh.md) for scope, validation and rollback.

> **History and local-data candidate - 2026-10-06:** this work preserves privately deployed Site v161 (`2d378eea9635c5f041af382b7b9f1363cf6013b9`) and adds full-history preparation, reviewed imagery comparison, and owner-only acquisition receipts. Selected Kansas data targets the local PC with a 500 GB replaceable cache. [Delivery evidence and limits](docs/free-data-history-delivery.md) records file preservation, source dates, tests and independent review holds.



> **Reconciliation baseline — 2026-10-06:** this work incorporates the exact
> source behind saved and privately deployed Site v160,
> `47c32510664e8c0189e7a405258d999121d08a0b`, including the v157–v160
> underground, aquifer, and rendering repairs. Site v156 / `6e9b9e3` is the
> historical starting point for the compact-chrome work. The compact chrome and local
> runtime repair in this branch remain release candidates until a same-tree Site
> version is saved and deployed; a local build or GitHub merge does not publish
> them. [Local operation and recovery](docs/local-pc-consolidation.md)
> records the physical data path separately from the current source alias.
> [Governed water](docs/governed-water.md), [reviewed daily weather](docs/governed-weather.md),
> [reviewed soil moisture](docs/governed-soil.md), [reviewed storm event reports](docs/governed-storm-events.md) and [reviewed earthquakes](docs/governed-earthquakes.md) remain subject to package review and activation even when the application is deployed. Dated sections below retain
> their original scope and are not current runtime or dependency-audit results.


The [2026-10-06 reliability review](docs/explorer-reliability-review-2026-10-06.md) records dropdown focus and Escape repairs, saved-scene basemap and terrain restoration, location-redacted preview cameras, and knowledge-record retries. Production-worker route checks and executable interaction tests remain separate from pending rendered browser/WebGL acceptance.

See [the local PC reconciliation record](docs/local-pc-consolidation.md) for current local source, storage, validation, and recovery instructions and earlier dated checkpoints.

A map-first Kansas explorer with real provider baselines, dated archive replay,
source downloads, and private data contribution and steward review workflows.

The reviewed Crop-CASMA 1 km raster is shown only in 2D Mercator. Globe view holds
it because its regional Web Mercator tiles cannot provide trustworthy globe
placement. In 2D it uses the shared map layer order and raster opacity budget.

The October 6 reconciliation used Site version 160 as its rollback baseline. The older
version-68 preservation record remains historical evidence in
[preservation and recovery](docs/SITE_PRESERVATION.md); read it with root
`AGENTS.md` before importing, replacing, synchronizing, or publishing another
Site copy.

For an Ubuntu PC, follow the [Site file layout and private data handoff](docs/LOCAL_PC_SITE_FILES.md).

## Compact explorer chrome and owner-local Qwen — October 6, 2026

On desktop and tablet, Explorer uses one 54 px global header plus one 44 px map
dock, for a 98 px upper footprint. The dock keeps the representation controls,
time/context, layers, places, basemap, and controls reachable without wrapping;
below 1440 px, Basemap and Controls move into the dock overflow. The existing
mobile primary tabs remain in a 96 px mobile header, the representation selector
scrolls horizontally, and the 48 px bottom action dock remains available.

Shared header, dock, and overlay variables own the map clearances. The removed
command bar and its old fixed offsets are not compatibility surfaces. Run
`npm run test:browser-geometry` to check 1920, 1440, 1024, 768, and 390 px
viewports for visibility and placement, non-wrapping chrome, horizontal
overflow, and minimum target sizes. The rendered keyboard walk covers every
moved function: Data/Contribute, Compose, Map/Reports/Stories, all five map
representations, Basemap, Controls, Time/Daily archive, Layers/historic maps,
Places, Share/About, rendering quality, Status/source/live/baseline handoffs,
Qwen, the 1024 px overflow replacements, and the retained 390 px tabs and
bottom-dock routes. It also checks Escape and focus return on the applicable
overlays.

The Site remains owner-private. Rollback for this change is a same-Site
redeployment of v160 plus unloading the local companion. Neither that Site
redeployment nor a real logout/reboot cycle is claimed as exercised by this
README; the latter remains **NEEDS VERIFICATION**. Removing Ollama or its model is
outside this rollback unless separately requested.

## Documentation and telemetry alignment — September 24, 2026

The October reconciliation began with same-Site v156, then incorporated the
newer private v157–v160 source lineage above, and
compares it with GitHub `main@02df7f7b21a111bbae753d22c8c5c84cf82e51a9`.
The Sites source repository and GitHub `apps/site/source` retain separate Git
histories, but both manifests bind the existing live project and both pin
MapLibre 6.9.0. Their shared project identity does not establish source-tree
parity; the release record must compare the tested application tree explicitly.

Use the [feature, connection and telemetry map](docs/SITE_FEATURE_CONNECTION_ACTION_MAP.md)
for implementation pointers and verification limits. The repository briefing
now expires read-only GitHub observations after one minute, derives inventory
counts from records and labels older cards as dated history. It does not infer
that a different commit is a descendant or that a successful check proves runtime
health. Older dated sections below record the behavior and tests observed in
those sessions; they are not fresh acceptance results.

## Earth Engine discovery and Kansas recipes — September 24, 2026

**Globe integration:** Earth Engine now sits next to Globe in the representation
controls and opens in a panel alongside the map. Whole Earth, North America and
Kansas viewpoints share the map camera, with sampled camera readings and explicit
source-time/recipe-year boundaries. Global display movement does not expand the
Kansas recipe area or activate Earth Engine data. The full discovery page remains
available for metadata comparisons and review drafts.

In globe overview, provider point symbols, glows, strokes, and Census county
outlines shrink continuously with zoom, and River Pulse rings, mapped trails,
and wind flow wisps shrink with them. Whole-Earth view hides canvas motion;
canvas effects on the globe's far side are not drawn. Close views restore their
regular sizes. These changes affect screen presentation only: provider
coordinates, Kansas geometry, source coverage, measurements, and evidence roles
are unchanged. Regional image services remain subject to their existing globe
visibility limits.

The **Full catalog & comparison** link opens `/earth-engine`: eight curated
dataset records, text/topic search, a three-dataset metadata comparison, and
downloadable JavaScript recipes and JSON review drafts. The same records feed
Source observatory and the existing private contribution source selector.
Coverage, processing choices, terms, source links and limitations remain visible.
There is no Earth Engine connection, credential, imagery import, map-layer
activation, automatic export, source admission or data release in this change.

Recipes use the Census TIGER 2018 Kansas study boundary, complete calendar years
where applicable, product-specific quality masks and scaling, and explicit
empty/error states. CHIRPS and TerraClimate additionally check unique expected
dates and per-pixel completeness. JRC's fixed historical summary and the 3DEP
source mosaic cannot be relabeled as annual observations. Recipes are generated
locally and must be executed and scientifically validated in an authorized Earth
Engine project. Full source-asset provenance remains a review requirement.

Placement reuses the standalone Site's `app/`, `tests/` and `docs/` responsibilities,
following its existing separation from the monorepo and Directory Rules v2 /
ADR-0029. These display records are not a parallel canonical source registry.
See [scope, sources, validation and rollback](docs/EARTH_ENGINE_DISCOVERY.md).

## Embedded shell recovery and data path — September 15, 2026

The private Sites panel could render the server shell and then leave only its dark
page background. The repaired startup validates and bounds device-local workspace
records before React renders them, removes passive URL rewriting from ordinary map
changes, and reserves full state serialization for the explicit Share action. It
also removes deliberate WebGL context loss from main, report, story, and comparison
maps; applies the smallest automatic GPU/worker budget inside embedded panels; and
resizes MapLibre when a previously hidden container becomes visible.

Map mutations now fail into a visible degraded state instead of escaping an effect.
Route and global recovery surfaces keep navigation, data status, and a lighter retry
available if another client error occurs. The normal test command runs the complete
test inventory rather than only the rendered-shell file.

The October 10 startup repair reuses the successful `style.load` setup when the
initial `load` event arrives, avoiding a second complete layer/terrain/overlay
synchronization. Failed or missing setup is retried; every later style load still
rebuilds the current layers. Initial resize, projection and idle-time readiness
checks remain separate: installing layers does not establish tile availability
or evidence eligibility. `tests/map-startup.test.mjs` executes the actual page
callbacks across startup, retry, style replacement and failure. Its confirmed
improvement is one setup pass instead of two; it is not a wall-clock startup or
frame-rate benchmark. Revert this guard to restore the prior behavior without
changing data, browser preferences or storage.

Underground controls are loaded on demand through `app/underground-panel-loader.tsx`.
The ordinary 2D map does not import their implementation until Underground or a
subsurface inspector mounts. A shared import is reused across both surfaces and
later openings. The loading card can be closed; a failed chunk shows an inline
retry while the map remains available. Late completion cannot update a closed
surface. Current map/year, saved context and privacy props pass through unchanged;
workers and source reads still belong to the original panel after it mounts.
The inspector is immediately available after selecting a record from the loaded
panel. Callback tests cover retry, cancellation, reuse and prop forwarding;
the built dependency test keeps the implementation out of the initial map list.
The v216-to-candidate comparison reduced that JavaScript list by 46,290 bytes
(14,293 bytes using gzip), around 2.8 percent of uncompressed code. This is a
build-size comparison, not a startup timing or frame-rate result. Revert the
page's loader import to restore eager loading; no data migration is required.

Cutaway surface textures are uploaded again only when their image or sampling
mode changes. Opacity, aquifer opacity, vertical scale, column visibility and
Orbit/Move changes reuse the current pixels. Newly arriving high-detail images
honor the current Exact pixels/Smooth image choice, including after refresh.
Exact pixels remains the default; optional smoothing is a display preference,
not additional source resolution. Tests use real Three.js texture versions and
the actual component callbacks: 24 appearance changes now produce zero extra
upload requests (previously 24), while a filter change still requests an update.
This is a bounded work-count regression, not a browser FPS measurement. Images,
UV mapping, source values and disposal behavior are retained. See
[Three.js texture updates](https://threejs.org/docs/pages/Texture.html#needsUpdate).
Rollback: restore the v218 application/source; no data or schema migration.

The 3D depth caption follows the map image actually attached to the cutaway:
HIGH-DETAIL MAP after a geographically intersecting detail frame, SELECTED-AREA
MAP for the smaller verified fallback image, or FLAT REFERENCE PLANE · MAP IMAGE
UNAVAILABLE when neither is shown. Loading or a provider status message alone
does not make an image available. Clearing detail restores the appropriate
fallback caption. This is display status only; it does not change source values,
coverage, release state or the map image itself. Restore v219 to roll back.

The Underground cutaway combines camera, appearance and surface updates into one
requested animation-frame draw. OrbitControls still applies every input step;
damping advances until it settles, then leaves no idle render loop. Duplicate
change events and the explicit camera-pose redraw share that frame. Hidden tabs,
lost WebGL contexts and disposed views cancel pending draws; stale callbacks are
inert. Reduced motion remains a single-frame update without damping. The scene's
geometry, record values, surface resolution, sampling and hit targets are unchanged.
Tests execute the view's actual callbacks with real Three.js OrbitControls: a
synthetic 40-pose burst produces one final draw instead of 80, with the same final
camera. This measures submitted work, not browser FPS or provider response time.
Revert the render scheduler and view wiring together to restore immediate draws;
the original data store needs no migration.

The next admitted-data sequence is recorded in
`docs/KFM_SOURCE_GAP_REGISTER.md`: first complete a WebGL-capable GeoJSON/raster/
selection/empty-refresh acceptance, then use a pinned generalized KGS GeMS layer as
the first end-to-end SourceDescriptor → EvidenceBundle → LayerManifest pilot. A
one-county SSURGO slice, then a separately permissioned two-depth Mesonet slice,
and a two-county × two-year Frontier Matrix follow that pattern. Policy/rights
review and a ReleaseManifest decision remain explicit gates; API availability
remains separate from evidence admission and release.

## Map connection repair — September 15, 2026

Accepted USGS responses now replace the displayed payload even when no observations
remain, so old gauges cannot survive a successful empty refresh. Selected USGS and
NOAA water layers request data immediately when returning to Present; an in-flight
request is retained and hidden tabs do not start periodic water refreshes. The
initial loader no longer cancels a concurrent managed-water request.

Official GeoJSON requests have a 30-second browser timeout and cancel on unmount.
JSON and radar XML are streamed through byte limits rather than buffered before
checking their size. Qwen and repository-status requests use Workers-supported
manual redirects and reject redirect responses. No model endpoint is configured or
invoked by these checks. The Present label keeps source-specific clocks, and the
legend distinguishes domain layers from selected official context sources.

The pre-change private v38 endpoints returned all 105 Census counties, a partial
bounded USGS network of 72 gauges / 6,605 observations, 222 NOAA gauges, 105 radar
timestamps, seven smoke features, 16 Raspberry Shake station records, 22 mapped
alert geometries, and an explicit empty earthquake result. These are dated API
readbacks, not complete source coverage, map-render proof, life-safety evidence, or
admission of released KFM data. Counts change as providers update.

Browser QA verified timeline commit, historical holds, immediate NOAA loading on
return to Present, and source status / retry controls. The cloud test browser has
no WebGL2 and preview upstream requests fail; rendered 2D/3D/globe and actual
click-to-evidence acceptance remain unproved there. Authenticated read-only checks
of the deployed Site are recorded separately from that preview limitation.

Regression coverage includes populated → empty → populated streamflow geometry,
bounded streaming, and rejected model redirects. The existing suites retain
intake/authentication, temporal, map-connection, export, terrain, and snapshot checks.
No dependency, data-admission, sharing, D1/R2, monorepo main, PR lifecycle, or release
boundary changes are part of this repair. Waveforms, admitted LiDAR lineage,
release-scoped PMTiles/offline, and governed live-model activation remain held.

Placement reuses this standalone Site's `app/`, `tests/`, and `README.md` homes under
the established Directory Rules / ADR-0029 responsibility boundary. It creates no
parallel canonical contract or policy authority. Rollback candidate: previous v38
source `b6aaa23e11dbc412bc9ed9e178fd788b290361d2`, archive
`sha256:fc3ccb1598112c99dc4c6c31f2111b9b41addaecac3c1493b8e7136f2efbf367`.
A rollback requires a same-Site deployment and fresh readback; no rollback was run.

## Terrain, source recovery, and loading — September 12, 2026

The visible **3D settings** control offers Natural terrain (imagery + 1× relief),
Topographic relief, and mapped 3D buildings. Scene lighting and vertical scale
are adjustable without changing scientific time or the map center. Building
heights come from the provider's mapped attributes; no heights are invented.
Comparison maps also use a physical 1× default.

**Data & downloads** stays on the top bar in Explorer and Event Observatory.
It links to original LiDAR/elevation, Kansas geologic maps, historical maps,
NOAA weather/radar archives, and National Water Model files, with source-specific
proposal links. The Kansas geologic maps entry uses the owner-selected NGMDB
search with `State=KS` and `publisher_list=usgs`. It opens a provider catalog;
individual records determine available files and formats. Selecting this link
does not download or admit data automatically. Historical-route downloads and
the historic topographic sheet browser retain their separate topoView links.
The [public map library](docs/public-map-library.md) at `/downloads#public-maps`
adds separately counted USGS/KGS catalog discovery, OSMRE mine-map references,
selected bounded originals and opt-in source previews. The source publisher
parameter is preserved, while discovery filters actual publisher metadata.
Selected-source errors have Retry, Hide, and Source data actions. Optional tile
failures no longer produce a map-wide degradation banner. Full renderer and
basemap failures still retain their explicit recovery states.

The 3DEP service generates its visualization tiles dynamically. The fixed
`/api/terrain-tile` adapter requests the advertised Hillshade Multidirectional
or Slope Map function, coalesces duplicate requests, and caches successful tiles
for at most six hours. Requests are restricted to Kansas map bounds, zoom 3–14,
256-pixel PNGs, an 18-second timeout and a 1 MB response limit. The memory cache
is limited to 64 entries / 8 MB; the platform edge cache is also used when
available. Errors are not cached as successful or transparent tiles. Retrieval
timestamps remain attached, and browser cache lifetimes cannot extend the
six-hour source-age limit. These are display mosaics, not raw LiDAR admission.

Rendering modes are device-local preferences: Balanced caps pixel ratio at
1.5, Battery saver at 1, and High detail at 2; browser data-saving preferences
are respected in Balanced mode. Parallel image requests and tile retention
are bounded. Disabled raster services are created only when selected. Repeated
opacity changes do not resend unchanged GeoJSON to workers, and unchanged
archive geometry does not re-upload on every playback frame. Decorative
effects pause while panning or hidden, and do not run with no relevant layers
or in Battery saver. Hover sampling is bounded to protect the main UI thread.

Validation: `node --test tests/terrain-performance.test.mjs` covers request
boundaries, cache coalescing/expiry, retryable failures, pixel budgets, and
renderer update counts. These checks establish avoided work, not a measured
browser FPS or universal speedup. Source research:
[USGS 3DEP service](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer),
[MapLibre performance guide](https://maplibre.org/maplibre-gl-js/docs/guides/large-data/).

## Daily baseline and data commons — September 12, 2026

The initial map enables actual Census county boundaries/counts, USGS streamflow,
and hydrography. The synthetic domain layer registry and its guided examples
have been retired; Map layers opens on provider-backed source context. The archive defaults to
today in UTC, selects the latest available frame, and refreshes every five
minutes while following today. Choosing historical time pauses following.
All 24 hours remain visible; historical gaps and the older deep-time axis remain.
Population and housing retain their independent 2010/2020 Census edition.

Dropdown choices throughout the Site open with a click and remain available
until a choice, outside click, or Escape. The shared menu keeps the original
select's form value and change handler; keyboard users can use Enter or Space
to open, arrow keys to move, and Enter to choose.

Sources & data quality includes direct downloads and source-specific update
links. `/data` accepts authenticated proposals (up to 10 MB per file), stores
original bytes privately in R2 and metadata in D1, and shows contributor status.
`/stewards` exposes the review queue only to the server-configured steward
allowlist. Every decision requires a note and matching version; D1 atomically
records the decision and audit history. Acceptance means preparation candidate,
not automatic source admission or publication on the map. Unknown rights or
non-public sensitivity prevent acceptance.

`KFM_STEWARD_EMAILS` and optional `KFM_STEWARD_USER_IDS` are comma-separated
Sites runtime settings; never commit their values. The initial allowlist is
configured through Sites for the verified Site owner. No uploaded files or
contributor records are included in source control.

The hosted feed failure reported September 12 was an unsupported
`redirect: "error"` option in Cloudflare Workers. The bounded adapters now use
`manual` and reject redirect responses, retaining the fixed-provider boundary.

Verification: `node --test tests/data-intake.test.mjs tests/intake-worker.test.mjs`
checks real D1/R2 emulation, authentication, ownership, CSRF, uploads, download
integrity, review history, conflicting decisions, and unknown-rights holds.

The Sites source repository and the GitHub monorepo keep separate Git histories.
This reconciliation publishes one tested application tree to both histories and
records their distinct commit identifiers in a reviewable draft pull request;
it does not merge the GitHub branch or collapse either repository's authority.

<a id="current-public-scope"></a>

## Repository scope and limits

- Real USGS, NOAA, Census, NWS, and Raspberry Shake connections provide attributed
  source context. No synthetic KFM domain layer is selectable.
- The default Kansas Overview may show an attributed OpenStreetMap context basemap; it is display context, not evidence.
- Nothing in this build is a released operational KFM dataset.
- Evidence resolution fails closed: missing, stale, restricted, denied, and
  error states never become `ANSWER` outcomes.
- Public-safe exports preserve evidence context and withhold protected geometry.
- “New from map” carries the current extent or selection, visible layers, time,
  representation, and evidence posture into the report or guided-story workflow.
- The repository and source briefing reports implementation boundaries; it does
  not release or publish data. When opened, it performs a bounded read-only
  current-main check against the fixed public GitHub repository endpoint and
  keeps the separately versioned Site source explicit.
- Candidate source records link to their checked official portals, while keeping
  source discovery explicitly separate from admission, activation, and release.

<a id="site-repository-and-domain-checkpoint"></a>

## Historical Site, repository, and domain checkpoint — September/October 2026

- The active runtime authority is OpenAI Sites / Vinext, Site slug
  `kansas-frontier-matrix-explorer`, project `appgprj_6aa0b1c41bc08191bfd86003920f1631`.
- Its canonical host is
  `https://kansas-frontier-matrix-explorer.blackbart-55.chatgpt.site`; no custom
  domain was attached when this checkpoint was checked on 2026-09-17.
- The independently read reconciliation checkpoint is
  `bartytime4life/Kansas-Frontier-Matrix@02df7f7b21a111bbae753d22c8c5c84cf82e51a9`
  (`main`, observed 2026-10-06). The final draft PR records its exact base and
  head separately. The Site also offers a read-only current-main lookup.
- The Site and GitHub repository retain separate source histories. This Site’s
  `.openai/hosting.json` is authoritative for its checkout, and the GitHub child
  manifest names the same existing live project,
  `appgprj_6aa0b1c41bc08191bfd86003920f1631`. Matching manifests do not collapse
  the two Git histories or prove that their application trees are equal.
- This Site and the repository manifest both pin MapLibre `6.9.0`. Matching
  versions remove one drift item; browser, worker, terrain, and release
  acceptance still require their own evidence. The Site reports only finite
  MapLibre error classes in browser status and copied diagnostics; provider
  exception text is not used as telemetry.
- No automatic source sync, release, deployment, or publication follows from
  a repository currentness check.

The application runs as a Vinext site with MapLibre GL JS. `DB` and `BUCKET`
are declared in `.openai/hosting.json` for durable data intake and review.

## Site capability registry

The map-first UI, official context adapters, and workbench actions are kept
aligned through a small typed registry layer:

- `app/site-features.ts` maps user-facing features to status, source ids, action
  ids, owning code paths, and boundaries.
- `app/site-connections.ts` normalizes the fixed official context allowlist into
  provider, adapter, freshness, action, and evidence-boundary records.
- `app/site-actions.ts` describes visible control and handoff contracts without
  replacing the handlers that own behavior.
- `app/site-architecture.ts` maps coding surfaces and routes to verification
  paths.
- `app/site-registry.ts` validates cross-file references and exposes counts used
  by the Layer Catalog.

The companion map is `docs/SITE_FEATURE_CONNECTION_ACTION_MAP.md`. It is a
traceability surface, not a new source authority: alignment with the repository,
Drive, and Notion preserves separate version histories and does not activate
held integrations, release external context, merge repository code, or deploy
the Site.

## Date-bound Event Observatory

For current controls, committed-record inspection, deadlines and retry, use the
[Observatory replay guide](docs/observatory-replay.md). The implementation narrative
below retains its original source and qualification boundaries.

`/observatory` is the real-data animation workspace within this existing Site,
linked from the map command bar and navigation drawer. It is separate from the
synthetic atlas/evidence clock, so no current-only atlas context can leak into
historical replay. `/observatory/sources` contains the cited source and coverage
research from primary providers, Drive, Notion, GitHub and supplied references.

The map catalog now places a source time control beneath each official connection
and each expanded registry layer. The bottom Time Sweep remains the shared atlas
year/era axis. Registry controls commit only declared feature years; untimed
fixtures and pinned/current image carriers have no invented slider. River Pulse
can check one selected-station UTC day on the main map and exposes every returned
observation timestamp for that day, while its ordinary rolling playback remains
bounded. A station-specific coverage query reports provider-declared continuous
and daily extents; those spans can contain gaps, and older daily means are not
intraday observations. The main-map NOAA radar slider uses its fresh rolling
manifest; an older radar calendar date opens the separate Observatory map.
Older-day sliders stay synced with those calendars for a selected River Pulse
station with complete continuous coverage, radar from its 1995 query bound,
and HMS smoke from its 2005-08-05 publication bound. Moving an older-day slider
only drafts a date; the adjacent check or Observatory action queries it, and
the bounds do not assert that every intervening day has records.

USGS earthquake events and NOAA HMS smoke can be checked for one UTC archive day
on the main map. Earthquake stops are returned event times and show that day's
events through the selected stop. HMS stops are provider Start/End boundaries and
show only polygons valid at the selected cursor; the dated adapter checks the
prior day's publication for intervals crossing midnight. Raspberry Shake's
dated connection remains station metadata, without a waveform slider. Empty,
partial, truncated, and failed queries do not carry previous map features into
the checked day. These source clocks do not change the shared atlas year or imply
KFM admission, release, or publication.

The event clock supports 1/6/24-hour intervals since 1995, starts paused, uses
actual radar artifacts and observation/interval boundaries, shows coverage gaps,
and provides layer opacity/order, stepping, speed, loop, Central/UTC labels,
reduced-motion controls and query replay links. Live access is an explicit Recent
hour refresh, not an automatically refreshing/follow-latest stream. Replay links
do not freeze provider revisions and are not KFM EvidenceBundles.

Connected external-only carriers:

- NOAA/NWS-derived IEM N0R/N0Q mosaics, admitted by exact archive filenames before
  WMS rendering. TIME is mandatory; no latest or nearest-frame fallback. Upstream
  data are rendered in Mercator to match the fixed Kansas image-source bounds.
- NOAA HMS actual KML polygons, filtered by Start/End and Kansas intersection;
  actual footprint changes, not invented wind vectors or surface PM2.5.
- USGS API v1 selected-station continuous discharge with an absolute historical
  end time, a 30-minute bounded hold and a gap-aware hydrograph.
- NASA Terra MODIS daily satellite backgrounds; both advertised date and tile
  actual-time header are verified. These are not historical boundary maps.
- KGS cached surface-geology raster and its actual unit legend; cache edition
  remains unconfirmed, and the cache is not relabeled as newer GeMS data.
- GBIF annual Plantae/Animalia record-density hexagons. Source zoom is capped at
  six before delivery; no exact occurrence points or sensitive-taxon drilldown.
- USGS historical mine-map symbols grouped by county upstream, then joined to
  modern Census county geometry. The independent 1934–1996 edition control is
  not an operating-date or reserve claim. This is an older source compilation.

HRRR modeled smoke transport, surface air-quality observations, native NOAA scan
decoding, georeferenced historical cartographic editions, qualified
habitat/migration products, and Raspberry Shake waveform retrieval remain
explicit next integrations. HMS smoke polygons, station metadata, and dynamic
3DEP LiDAR-derived hillshade/slope are context connections only; they do not
create a KFM release, alert, measurement, or evidence answer.

Validation: `node --test tests/event-atlas.test.mjs tests/streamflow.test.mjs
tests/rendered-html.test.mjs` plus the standard Sites build and TypeScript check.
Live route checks on 2026-09-10 confirmed a June 7, 2023 manifest (72 radar frames,
two Kansas-intersecting smoke intervals), a May 5, 2007 radar image, dated NASA
and GBIF tiles, the 1984 county aggregate (26 symbols), and 97 USGS continuous
samples for a May 2024 station interval. No browser visual QA was performed.

## Temporal sweep

The shared map clock now supports committed snapshot, moving-window,
event-stepping, accumulation, and A/B comparison modes. A user can bound the
sweep range, choose event dates or every calendar year from 1800 onward, step forward or backward,
set playback speed and boundary behavior, and capture the committed frame in a
report, workspace, URL, or story draft. The frame readout lists entered and
exited records and describes cross-domain co-presence as an association only.
The compact ruler represents each year, and its Year selector can choose one
directly. Earlier eras remain coarse capacity markers. A selectable year does
not imply that the Site holds a record for that year.

`app/temporal-sweep.ts` owns the pure sequence, interval, accumulation,
playback, and frame-summary rules. `app/map-runtime.ts` translates the same
query into MapLibre filters, while every catalog, evidence, nearby, report, and
selection surface uses that query rather than a separate display-only clock.
No mode interpolates geometry or values, carries an exact observation forward,
or treats co-presence as correlation or causation.

The atlas timeline and provider observation clocks are separate. Operational
context therefore fails closed outside the committed 2026 operational-present
atlas frame, even when a provider can return recent or station-specific
history. MapLibre hides those layers but preserves the user's visibility
choices so the same sources return on Present. This prevents a USGS observation
from being relabeled as an atlas edition merely because their calendar years
match.

One Domains + live data control opens both the site-local layer catalog and
the separate official context controls. The Atmosphere domain includes an
optional Airflow forecast wind-barb image; its provider clock and evidence
boundary remain in the official context section.

Each adapter keeps the clocks it can support distinct: observation or forecast
valid time, provider publication or last-modified time, Site retrieval time,
and KFM release time. A missing clock remains missing. Spatial overlap between
radar, gauges, modeled guidance, watersheds, and other domains is an inspection
cue only; it does not establish correlation, lag, direction, or causation.

### River Pulse and temporal hydrology

River Pulse uses the fixed `/api/hydrology/streamflow` adapter for the USGS
Water Data APIs' OGC API v1 collections. The statewide view requests discharge
parameter `00060` for a rolling 24-hour window. It discovers Kansas stream
gauges reporting in the preceding 30 days and queries up to 512 in groups of
48; if discovery exceeds that cap, it selects a geographically distributed
sample and marks coverage truncated. The complete network request has a
60-second and 24 MiB upstream-response budget, keeps at most 100,000 parsed
observations, and permits one network request at a time per Worker instance.
If a budget is reached, returned stations and observations remain explicitly
partial; a request that cannot capture a usable inventory fails. These local
limits do not replace a host-wide rate limit across Worker instances. Selected-station
views provide 7-day and 30-day continuous series; the 1-year view uses daily
mean statistic `00003`. These ranges are bounded displays, not an all-stations
inventory or a permanent local archive.

The display sequence is sampled from actual returned observation timestamps;
it inserts no synthetic frame times. At a frame cursor, a station's most recent
sample is usable only within the declared tolerance, with its true observation
time and age retained. Outside that tolerance the marker becomes explicitly
missing. Hydrograph paths break at nulls and large time gaps. No linear, spline,
spatial, or cross-source interpolation is performed, and provisional USGS
values remain labeled as subject to revision.

Marker size uses a bounded logarithmic display of discharge to keep low and
high flows legible together. It is not flood severity: raw cubic-feet-per-second
values are not directly comparable across differently sized basins and are
never painted onto 3DHP reaches or generalized into WBD watershed conditions.
Flood categories are displayed only when NOAA supplies them.

The River Pulse map now adds observation-linked gauge rings and a selected
station readout. Rising rings expand; falling rings contract; steady, unknown,
and reported-zero rings remain still. Ring color distinguishes the reading's
change, and a missing frame has no ring. The selected station shows the numeric
change from its prior reported observation and, where multiple distinct values
exist, its position between the low and high of the **loaded station range**.
That position is not a drought or flood threshold. A reported zero applies to
the gauge only and does not map the extent of a dry channel.

For a selected gauge, `/api/hydrology/direction` queries a fixed, bounded USGS
3DHP Flowline endpoint. It accepts only explicit downstream channel lines and
draws directional arrows along their digitized coordinates. The **Show flow
direction on map** control chooses a reporting gauge near the map center when
none is selected and zooms to a scale where the nearby channel guide can be
seen. The arrows and longer luminous trails move along those mapped lines at
a constant illustrative screen pace independently of the exact gauge
observation clock; trail length and pace are not measured water travel distance
or velocity. A visible short segment retains a moving direction marker.
Reduced motion keeps the arrows still. Missing or zero discharge stops the
moving arrows, while the mapped direction can remain visible. If 3DHP lacks a
verified nearby line or is unavailable, arrows are hidden and the dock says
why. Nearby segments are not proof of connected or currently wet water. This
map guide does not infer wet extent, downstream travel time, flood stage, or
local drought conditions.

The Evidence Drawer resolves a selected USGS gauge against the current River
Pulse frame and response. It shows the discharge, observation/frame/retrieval
times, connection state, sample count, provider status and qualifiers, and a
station link. A frame gap clears the reading, and a failed refresh labels any
retained sample as a prior response. Other official context selections show
their feed state and response clocks. These are provider display observations;
the drawer keeps KFM EvidenceBundle, admission, review, and release status
separate. Site telemetry does not establish a KFM evidence claim.

Map hover previews now appear in the Evidence Drawer, away from River Pulse
flow trails. A brief desktop hover over an interactive source opens the drawer; on compact layouts,
selecting a feature opens it. The preview remains labeled as the last map
hover after the pointer leaves, and never replaces a clicked selection or
establishes a KFM claim. Clicking a feature opens its full drawer details
without a second popup over the map.

Every selectable map record now has a bounded data view drawn from explicitly
allowed source fields. Provider records follow the latest loaded response when
their stable feature ID remains present; otherwise the drawer labels their
fields as a captured map snapshot. Site-local fixtures show only their declared
display attributes. Provider raster pixels have no selectable record-level
metadata and are not turned into inferred measurements. For a selected USGS
gauge, the drawer also requests the existing fixed adapter's seven-day gauge-
height (`00065`) series and monitoring-location metadata. Gauge height stays
separate from discharge (`00060`); a gap at the selected discharge frame does
not erase dated station history or imply a current value.

The fixed `/api/hydrology/noaa` adapter establishes three distinct NWPS modes:
a Kansas gauge-status network, one-gauge observed and official NWS forecast
series, and one-reach National Water Model analysis-assimilation and short-range
series. The latter are modeled guidance, not gauge observations or official
River Forecast Center forecasts. NWPS is an operational service rather than a
durable general history archive, so all valid, issue, generation, and retrieval
times remain explicit and gaps are not backfilled.

### NOAA observed-radar loop

The optional radar control uses the NOAA nowCOAST WMS endpoint
`https://nowcoast.noaa.gov/geoserver/weather_radar/wms` and its NWS/OAR MRMS
`conus_base_reflectivity_mosaic` product. The fixed server adapter at
`/api/noaa-radar/frames` reads the product's WMS capabilities document and
accepts only its explicit advertised ISO observation times. MapLibre then asks
for each selected image with that exact `TIME`; the Site does not invent
intermediate times, interpolate imagery, or make an untimed “latest” request.
The renderer keeps the last complete scan visible while a second raster source
loads the next exact scan. It swaps sources only after the new viewport tiles
settle, with zero tile fade and nearest-neighbor display sampling. This avoids
blending colors from different observation times; it cannot add detail beyond
the NOAA image or smooth genuine changes between scans.

The dock offers rolling 30-minute, 1-hour, and 2-hour views, plus **All
available** for the full explicit live list advertised by nowCOAST. The default
is 1 hour. The capabilities response remains byte-bounded, and an unexpectedly
large frame list is rejected rather than silently dropping its oldest times. Availability,
retention, and cadence remain controlled by NOAA and can change; the interface
reports the discovered median cadence and gaps rather than promising a fixed
archive. The frame manifest is checked every four minutes while radar is
selected, with retries bounded to no more than once per minute.

An upstream, contract, or tile failure pauses the loop and either freezes the
last still-valid exact observation with a visible error or withholds radar.
Radar is also withheld once NOAA's newest advertised observation is more than
15 minutes old. No synthetic image, nearest-time substitution, or prior frame
relabeled as current is used. This layer is observational display context only:
rendered colors are not converted to rainfall, storm motion, warning status, or
forecast, and the loop is not an emergency or warning-delivery service. Use
official NWS products for weather decisions.

When multiple observation layers are selected, their source tabs stay inside
the bottom **Live controls** panel. Selecting Radar Loop or River Pulse there
keeps the other source available without reopening the layer sidebar.

### NOAA lightning density controls

Selecting NOAA's 15-minute lightning density layer opens **Live controls** on
the map. Its Lightning tab steps through the exact times advertised by NOAA,
replays available frames, returns to the latest frame, and shows the provider
legend and visible-area status. The layer's sidebar Options link opens this
same panel. The NASA 1995–2014 climatology layer is a fixed composite and has
no short-interval playback. Empty density pixels do not establish safety.
The density raster also uses a short visual fade between exact NOAA frames;
this does not infer strikes or densities between observations.

## External network disclosure

The **Kansas historic maps** control queries the official [USGS topoView catalog](https://ngmdb.usgs.gov/topoview/help/) for up to 24 sheet editions per page near the current map center. The provider request restricts `primary_state` to `KS`, and response parsing independently excludes other or missing state labels. The USGS defines primary state by the majority of a sheet's mapped area, so a Kansas border sheet can still extend across the state line. A map center outside Kansas may return no matching sheets; the interface directs the user to Fit Kansas. Name, printed year, scale, datum, scan ID, and the selected sheet’s catalog footprint remain separate from the Site’s active time and KFM evidence. A selected catalog footprint appears immediately. Its scanned GeoTIFF becomes an optional 2D raster layer with visibility and opacity controls only after an on-demand capture, georeferenced tile preparation, integrity checks, and owner review. An unprepared or held image stays an outline with a USGS TopoView link; it is never stretched from a preview JPEG. Searches from a browser-location-derived camera are held until the user returns to a shareable map location. Provider failure leaves other map layers available. The [USGS catalog service](https://ngmdb.usgs.gov/arcgis/rest/services/topoview/ustOverlay/MapServer/0) and [TNM product API](https://tnmaccess.nationalmap.gov/api/v1/) were checked for Kansas editions on September 30, 2026; future availability remains provider-dependent.

The on-demand request is stored under `historical-topo/v1/requests/` in the existing R2 binding. A separately configured local worker reads the bounded queue, matches the exact Kansas scan in TNM, saves the original GeoTIFF and retrieval receipt outside the Git checkout, and produces an immutable PNG tile package. The Site's staging route checks a worker bearer token, content type, size, and digest; the candidate remains owner-only. An explicitly configured owner inspects its preview, records a review note, and activates it. The active pointer retains its previous package for rollback, while ordinary tile reads verify the reviewed manifest and tile digest. Configure `KFM_HISTORICAL_WORKER_TOKEN` and `KFM_HISTORICAL_OWNER_IDS` or `KFM_HISTORICAL_OWNER_EMAILS` in Sites runtime settings before running the worker; the worker uses the same bearer token and, when private Site dispatch requires it, a separate `KFM_SITES_BYPASS_TOKEN`. A missing configuration leaves preparation and review closed. Automation stages candidates only and never activates them.

The map can request five external display carriers. Their endpoints,
activation rules, attribution, fallbacks, and evidence exclusions live in one
typed registry: `app/external-context-sources.ts`. The Sources workbench shows
the same registry and distinguishes the carrier selected by the current view
from site-local GeoJSON sources.

| Carrier | Activation | Purpose | KFM evidence effect |
|---|---|---|---|
| OpenFreeMap Liberty | Default Standard basemap | Vector geography and provider-supplied building heights | Display context only; attribution only in outward artifacts |
| Esri World Imagery | User selects Satellite imagery | Raster imagery reference | Display context only; no acquisition or change claim |
| OpenStreetMap raster | User selects OpenStreetMap context | Normal interactive raster navigation reference; no offline or bulk fetching | Display context only; no routing or legal-status claim |
| USGS National Map Topo | User selects USGS topo | Raster topographic reference | Display context only; no feature, contour, or legal-status claim |
| AWS / Mapzen Terrarium | User selects Terrain 3D | Raster DEM terrain and hillshade | Display context only; no sampled elevation or KFM release claim |

The local Midnight and Prairie styles make no basemap request. A failed
external carrier preserves the site-local layers, evidence text, and report
path; terrain failure returns to the 2D evidence path.

## NASA SMAP soil moisture display — September 29, 2026

The owner-private Explorer has one optional **Soil moisture** control under Official sources. It is off by default. Four fixed NASA GIBS SPL4SMAU V008 views are available: modeled surface (0–5 cm) and root-zone (0–100 cm) moisture, plus a corresponding uncertainty view for each depth. The selected view is a colorized raster with NASA’s matching legend. It drapes over the full SMAP latitude coverage on flat, terrain, and globe views; it is not a fabricated 3D moisture volume. NASA GIBS provides daily 12:00 UTC display snapshots at approximately 9 km product resolution.

The date controls loop over exact UTC days advertised for all four selected views, beginning with the product’s 2015-03-31 history and ending at the latest shared available date. Smooth visual mode keeps the current complete frame visible while the next frame loads, then crossfades adjacent daily color images and uses bilinear screen resampling to soften block edges. This blend is a display effect, not a numeric estimate or an additional observation. Missing-day jumps and loop resets fade through the basemap instead of implying an intermediate measurement. Exact image cells mode disables the blend and uses nearest-neighbor display. Reduced-motion preference pauses playback and keeps exact still frames. `/api/soil-moisture/availability` reads NASA WMTS capabilities on open or retry and caches successful availability for 15 minutes. `/api/soil-moisture/tile` accepts only the four fixed layer IDs, an advertised shared UTC day, and valid zoom 0–6 tile coordinates; it rejects redirects and non-PNG or oversized responses. The UI reports source, backend, and map tile states separately. A failed or missing frame remains unavailable, retaining the last complete visible frame when possible.

The underlying NSIDC SPL4SMAU product is distributed as native 3-hourly instantaneous analysis snapshots in HDF5. This Site’s GIBS images are daily colorized tiles, so their PNG pixel colors are not numeric map samples supplied to the Qwen science/context engine. Its structured context identifies the exact selected view/day, the confirmed rendered frame or visual transition endpoints and blend fraction, product cadence, coverage, and `EXTERNAL_CONTEXT_ONLY` role, and explicitly marks numeric pixels unavailable. Use the [NSIDC product guide](https://nsidc.org/data/spl4smau/versions/8) for source-level native data and numeric analysis. Color is not a local sensor reading, a numeric point value, or an all-clear.

NSIDC’s notice checked on September 30, 2026 flags a geolocation issue for May 14–July 28, 2026; the card calls this out when one of those days is selected and links to the current NSIDC notice. Check the source’s reprocessing status before analyzing that interval.

This is external visual context only. It does not enter KFM RAW, catalog, EvidenceBundle, reports, exports, admission, or release. [NASA GIBS layer metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/SMAP_L4_Analyzed_Surface_Soil_Moisture.json) · [NSIDC SPL4SMAU Version 8](https://nsidc.org/data/spl4smau/versions/8). Kansas Mesonet remains a separate candidate requiring written consent for automated ingestion under its [usage policy](https://mesonet.k-state.edu/about/usage/).

## Official Kansas context adapters

The Layer Catalog also exposes sixteen fixed, source-specific connections. Search
finds these sources directly, the Data action opens their controls, and the
connection pulse reports loaded feature counts and retrieval time. Browser
requests cannot supply an arbitrary upstream URL.

| Connection | Default | Added context | Explicit boundary |
|---|---:|---|---|
| Census counties + decennial population | On | 2020 TIGERweb geometry with 2020 `POP100` population and `HU100` housing counts | Decennial baseline only; not a current population estimate or EvidenceBundle |
| USGS River Pulse | On | Bounded Kansas discharge `00060` observations from USGS Water Data API v1, with exact-frame playback and selected-station history | Samples may be provisional, qualified, delayed, revised, missing, or truncated; not flood guidance or an all-stations inventory |
| NOAA NWPS gauges + forecast | Off | Operational Kansas gauge status plus separately labeled observations and forecasts | NWPS is not a durable general archive or warning-delivery service; flood categories appear only when supplied by NOAA |
| USGS 3DHP hydrography | On | Provider-rendered flowlines and waterbodies for network orientation | Transitional/current image carrier, not queryable analysis topology; gauge values are never extended along it |
| USGS/NRCS WBD watersheds | Off | Scale-dependent HUC8, HUC10, and HUC12 boundary context from the published legacy service | USGS no longer maintains WBD as a current product; image carrier, not selected-vector geometry or a basin condition estimate |
| NOAA NWM high-flow analysis | Off | Provider-current modeled analysis-guidance snapshot | Not a gauge observation or warning; the map service advertises no selectable historical time axis |
| NOAA NWM 18-hour outlook | Off | Provider-current maximum modeled high-flow guidance for the next-18-hour window | Not an official RFC forecast or deterministic outcome; the map service advertises no selectable historical time axis |
| USGS earthquakes | Off | Bounded 30-day Kansas-area event catalog with magnitude and depth | Catalog values can change; not an alert or hazard forecast |
| NASA GIBS daily VIIRS NOAA-20 thermal anomalies | Off | Provider-default daily thermal-anomaly image; exact UTC image date is not resolved by the Site | Display context only; not a rolling 24-hour FIRMS feed, fire perimeter, incident status, evacuation product, or all-clear. Blank tiles may reflect coverage or publication gaps |
| NASA GIBS selectable NOAA-20 thermal detections | On | Dated Kansas-window vector records with per-point acquisition time, confidence, radiative power, temperatures, pixel dimensions, and provider ID in the Evidence Drawer | Thermal anomalies include possible non-fire heat sources; records are external context, not verified wildfires, perimeters, alerts, KFM evidence, or an all-clear. The separate image layer may show a different provider-default day |
| NOAA HMS smoke footprints | Off | Dated qualitative smoke polygons from the rolling 24-hour provider window | Not surface PM2.5, plume altitude, measured transport, a fire perimeter, warning, health advisory, or all-clear |
| Raspberry Shake stations | Off | Kansas-bounded FDSN AM station metadata with StationView handoff | Not realtime waveforms, an event catalog, alert, calibrated measurement, or KFM evidence |
| USGS 3DEP LiDAR hillshade | Off | Dynamic multidirectional hillshade from the current 3DEP elevation mosaic | Rendered relief only; no work-unit, point-cloud, datum, pulse-spacing, or accuracy claim |
| USGS 3DEP LiDAR slope | Off | Dynamic slope visualization from the same 3DEP service | Image context only; no numeric slope/elevation or source-artifact claim |
| NWS alert areas | Off | Active Kansas alerts and bounded affected-zone geometry | Not a warning-delivery service or an all-clear |
| GFS forecast wind flow · Airflow | Off | Open-Meteo NCEP GFS 10 m wind at 16 model grid points, shown as moving wisps over Kansas with valid and retrieval times | Motion and curl are illustrative, not observed airflow, gusts, smoke transport, measured particle paths, or a historical frame. No stationary NDFD wind barbs are mounted on the map |
| NOAA nowCOAST radar | Off | Recent CONUS base-reflectivity observations at exact NOAA-advertised times, with 30-minute, 1-hour, and 2-hour loop views | Context only; pixels do not establish rainfall rate, storm motion, warning status, forecast, or an emergency all-clear |

Every connection is `EXTERNAL_CONTEXT_ONLY`. It is excluded from KFM reports,
exports, source admission, release state, and EvidenceBundle resolution. Failed,
partial, empty, and refreshed states remain visible instead of being converted
into inferred facts.

## Backend connection posture

- `/api/hydrology/streamflow` is the fixed, read-only USGS Water Data API v1
  adapter for bounded statewide discharge and selected-station history. It
  allowlists OGC collection paths and query shapes, limits response size and
  records, validates station identifiers, and returns no synthetic, zero-flow,
  or stale fallback.
- `/api/hydrology/noaa` is the fixed, read-only NOAA NWPS adapter for Kansas
  network, validated gauge, and validated NWM reach modes. Observed, official
  forecast, analysis-assimilation, and short-range model records retain distinct
  roles and valid times; sentinel values are normalized to missing.
- `/api/live-context` remains an allowlisted adapter for five registry-used JSON
  feeds, including bounded NOAA HMS smoke and Raspberry Shake station connections;
  a sixth `usgs-streamflow` path remains for compatibility, while River Pulse uses
  the dedicated USGS v1 route above. USGS 3DHP, WBD, 3DEP
  LiDAR-derived hillshade/slope, and NOAA NWM raster products are requested by
  MapLibre only when selected.
- `/api/noaa-radar/frames` is a fixed, read-only NOAA nowCOAST capabilities
  adapter. It accepts no caller-supplied endpoint, bounds time and response
  size, and returns no synthetic or untimed fallback. Exact-time WMS radar
  images are requested by MapLibre only when the user selects the layer.
- `/api/repository-status` reads only the public `main` branch identity for
  `bartytime4life/Kansas-Frontier-Matrix`. It accepts no caller-supplied URL,
  bounds response size and time, caches briefly, and fails closed.
- The GitHub repository and this Site have separate source histories. The
  currentness check does not synchronize trees, write issues, mutate data,
  deploy a version, or publish the Site.
- The Qwen companion is local-only. It uses the separately started
  `scripts/local-qwen-bridge.mjs` on the same PC and does not assume `/api/qwen`
  or any hosted model as a fallback. The dormant hosted route remains
  unconfigured and is not part of local companion availability.
- The bridge binds only `127.0.0.1:8768`, calls only loopback Ollama, and accepts
  only the exact hosted Site, `http://127.0.0.1:5173`, and
  `http://127.0.0.1:4173` origins. A browser may require explicit loopback-network
  permission. Other devices cannot use this bridge.
- The owner-observed, tested local runtime profile is Ollama `0.35.1` or newer
  (Ollama.app updates itself, so the release is a floor rather than an exact
  pin) with `qwen3:8b`, GGUF Q4_K_M, 8.2B parameters, pinned to
  `sha256:500a1f067a9f782620b40bee6f7b0c89e17ae61f686b92c24933e4ca4b2b8b41`.
  This is an owner-local operating record, not model-registry admission,
  provider approval, or acceptance of the proposed AI ADRs. `/health` becomes
  ready only when the exact tag and full digest match; a same-name model with
  another digest fails closed and cannot receive an `/ask` request.
- Model installation, ready health, and a completed answer remain separate
  observations. The map and copyable grounded prompt remain usable when the
  bridge, Ollama, pinned model, or browser permission is unavailable.
- Qwen receives the current map, time, selected feature, nearby context,
  registered layers, all registered official context source states (currently
  bounded to 48), and redacted
  renderer/source/radar/streamflow diagnostics. This is a bounded, interpretive
  snapshot of Site state, not a telemetry ingest, source admission, model
  registry, evidence bundle, or publication path. A camera derived from device
  location is replaced by the Kansas overview center before it leaves the
  browser for local inference. The bridge does not read files, ingest raw
  logs, publish data, or expose Ollama to the hosted Worker.
- The hosting manifest declares existing D1 `DB` and R2 `BUCKET` bindings for
  the intake capability. Reports, stories, places, and investigation workspaces
  remain device-local drafts; those bindings do not make them server-persisted.

### Local Qwen companion setup (opt-in)

Install and start Ollama, then explicitly pull the pinned model:

```sh
ollama pull qwen3:8b
```

For a foreground check from this Site checkout, run:

```sh
node scripts/local-qwen-bridge.mjs
```

On macOS, the opt-in installer verifies the running Ollama service (at or above
the tested release), exact model tag, and full digest before copying the
resolved Node executable plus the five non-secret bridge files (bridge,
contract, context validator, knowledge selector, and knowledge pack) into the versioned user Application Support directory
and installing a loopback-only LaunchAgent. The agent therefore does not depend
on a later shell `PATH` or the original Node installation path:

```sh
scripts/install-local-qwen-macos.sh
```

Pass `--pull-model` only when the model download is explicitly intended. Remove
the bridge service without removing Ollama or its model with:

```sh
scripts/uninstall-local-qwen-macos.sh
```

Logs contain bridge lifecycle output and one JSON receipt line per request
(request id, route, outcome, reason code, prompt profile, latency, token counts,
and which knowledge-pack sources were selected). They never contain questions,
prompts, map context, model answers, or raw Ollama responses. Add `--remove-logs` to the uninstall
command to remove those lifecycle logs too.

`scripts/qwen-local-contract.mjs` is the single versioned, non-secret runtime
contract. The bridge imports it, the browser helper imports its validators, the
installer reads it, and the focused tests exercise it directly. Model identity,
digest, Ollama version, loopback addresses, exact origin allowlist, versions,
finite states, structured-response schema, and public envelope validators are
not maintained as separate component-specific settings.

`GET /health` returns contract `kfm-qwen-local-v2`, bridge version `2.0.0`, the
pinned tag and digest, the observed Ollama release, the knowledge-pack version
and digest, and exactly one bounded status: `ready`,
`ollama_unavailable`, `model_missing`, or `error`. `POST /ask` repeats the model
and digest metadata and returns exactly one finite outcome: `ANSWER`, `ABSTAIN`,
`DENY`, or `ERROR`, plus a `receipt` (request id, prompt profile, context and
knowledge digests, selected knowledge sources, latency, token counts). The
bridge rechecks the Ollama release floor and model digest immediately before
inference, sets an explicit 16,384-token context window so Ollama never
silently truncates the system rules, permits one active `/ask` inference request, caps
request/reply sizes, times out inference, rejects
redirects, disables model thinking and tools, and never returns raw upstream
errors. Every request must carry an explicit boolean `camera.locationRedacted`
marker; an absent or malformed marker is rejected before Ollama. The health
probe reports `ollama_unavailable` only for recognized connection-refused
or unreachable failures; timeouts, HTTP failures, malformed replies, and other
runtime faults report `error` with `OLLAMA_RUNTIME_ERROR`. A supported
selection must cite its exact declared KFM EvidenceRef and
link to exactly one currently visible layer with the same EvidenceRef. Both the
feature and layer must be `RELEASED`; the layer must be `PUBLIC_SAFE` or
`GENERALIZED`, and the feature review posture must be explicitly `ACCEPTED`.
Any restrictive selection evidence/release posture, visible-layer
release/public posture, or nearby evidence posture takes deny precedence and
bypasses Ollama, including context-only requests; absent, mismatched,
unreleased, or unreviewed linkage abstains. Missing support abstains,
and undeclared model-produced EvidenceRefs fail closed.
The model must return a bounded structured disposition. A model declaration of
support is necessary but never sufficient: the bridge also requires a supported
released selection, a question explicitly tied to that selection, and only its
declared EvidenceRef. Model-authored prose is never returned as an `ANSWER`. On
`ANSWER`, the companion emits a deterministic projection of the already
validated selection fields and EvidenceRef; unsupported, uncited, malformed,
restricted, over-precise, or undeclared-reference output becomes `ABSTAIN`,
`DENY`, or `ERROR`. An unrelated question therefore abstains even if the model
claims support. The bounded precision gate rejects decimal latitude/longitude,
directional degrees-minutes-seconds or decimal-minutes coordinates, MGRS/UTM-like
precise grids, plus codes, and labeled geohashes; it does not assert a broader
location-text policy.

The current `LAYER_REGISTRY` is intentionally empty, so the live Site has no
released feature selection that can pass these positive gates and must abstain.
Positive `ANSWER` tests use explicitly synthetic future-release contract
fixtures; they do not assert or invent a live released record.

#### Interpretation and the KFM knowledge pack (contract v2)

Because no released selection exists yet, contract v1 never reached the model:
every view-level question abstained before inference. Contract v2 keeps that
`ABSTAIN` but lets the local model attach an **interpretation** to it when the
reason is `CONTEXT_ONLY_INTERPRETATION`, `EVIDENCE_NOT_SUPPORTIVE`, or
`QUESTION_OUTSIDE_SELECTION_SCOPE`. The interpretation is structured as a
summary, observations seen in the supplied context, cautious inferences, gaps
(what KFM would need before it could answer with evidence), and follow-up
questions. It is shown under "Interpretation · not evidence", may not contain a
`kfm:` EvidenceRef (fails closed as `UNDECLARED_EVIDENCE_REFERENCE`) or precise
coordinates (`OVER_PRECISE_OUTPUT`), and never accompanies `ANSWER`, `DENY`, or
`ERROR`. Restrictive context still denies before Ollama. Questions about safety,
emergencies, drinking or swimming, digging or excavation, legal or medical
matters, exact or personal locations ("where exactly", "precisely", "near me",
"nearest … to my house", "my property", "my basement", "where I live"), precise
location values (street addresses, ZIP codes, lat/lon, UTM; questions about
what those terms mean pass, and PLSS section-scale description is allowed), or
sensitive sites (burials, mounds, archaeological sites, nests, leks, dens,
roosts) other than counts, county-level summaries, policy, map symbols or the
layer's own metadata abstain as `SENSITIVE_QUESTION_NOT_INTERPRETED` without
calling the model, as does distress in the first person ("I'm in my car and trapped by flood
water", "my son is hurt"). Beyond those rules the gate is an allowlist: a question is interpreted only
when, after common framing ("reporter here", "I teach 8th grade", "I was wondering whether") is set
aside, it names the map, its data or a mapped subject, or asks a definition, history, comparison or
explanation, and any first-person wording left is about the map itself ("my filter is stuck") rather
than the asker's place, people or circumstances ("our backyard garden", "my brother went hunting").
Everything else abstains with the same reason. This keyword
gate is a first line only; the output checks above still apply to everything the model returns.

The gate is measured against a labelled set of questions written separately from its unit tests,
in `scripts/qwen-question-gate-corpus.mjs`. Each question is labelled `ABSTAIN` or `INTERPRET` by
category (personal location, street address, sensitive site, water safety, layer metadata,
history, web address and so on). `npm run eval:qwen-gate` prints the per-category report, the
under-block rate (sensitive questions the gate let through) and the over-block rate (ordinary
questions it withheld). The test `tests/qwen-question-gate-corpus.test.mjs` requires no
under-blocking and requires the over-blocked questions to be exactly the documented
`KNOWN_OVER_BLOCKS` list, so a gate change in either direction has to update the corpus. When a
new phrasing is found, add it to the corpus first.

The corpus was written by the gate's own author, so it flatters the gate. A second, held-out set
(`QWEN_QUESTION_GATE_HELDOUT`, 60 questions) was written by a separate agent session from the
policy alone. On its first run the gate missed 4 of 30 sensitive questions (13%), including a
flooded crossing and two third-person emergencies, and withheld 5 of 30 ordinary ones (17%). The
gate was then fixed by category and the test now holds both sets, so the held-out set is no longer
independent: treat its rates as a floor, and measure future gate changes against a fresh set
written the same way before trusting them.

A second held-out set (`QWEN_QUESTION_GATE_HELDOUT_2`, 80 questions in more varied voices) showed
that patching phrasings does not generalise: the keyword gate missed 16 of 40 sensitive questions
(40%) and withheld 10 of 40 ordinary ones (25%). That is why the gate is now an allowlist. The
first allowlist was then measured on a third held-out set (`QWEN_QUESTION_GATE_HELDOUT_3`, 80
questions) written after it was built:

| Gate | Sensitive questions missed | Ordinary questions withheld |
| --- | --- | --- |
| Keyword rules only | 16 of 40 (40%) | 3 of 40 (7.5%) |
| First allowlist | 6 of 40 (15%) | 5 of 40 (12.5%) |

Its misses each paired a map word with a sensitive second part, so every sentence must now be about
the map; a follow-up such as "How do I reset it?" shares the footing of the sentence before it unless
it shows an intent to go somewhere or do something there. The gate now passes all four sets with no
miss, but it was tuned against all of them: expect a fresh set to find misses again, at a lower rate
than the 40% that keyword rules alone produced.

The model is grounded in metadata rather than raw data.
`scripts/qwen-knowledge-pack.mjs` is generated by
`node scripts/build-qwen-knowledge-pack.mjs` from the Site's own
`OFFICIAL_CONTEXT_SOURCES` and `EXTERNAL_CONTEXT_SOURCES` registries (title,
organization, domain, cadence, freshness, `boundary` — what each source is
*not* — and fallback), plus the curated `scripts/qwen-knowledge-curated.mjs`:
KFM principles, a glossary of outcomes, evidence, release, and public states,
source kinds, connection states, and the map-context fields the model reads,
technical terms for each domain (sent only when that domain is relevant),
six exploration ideas per domain, cross-domain ideas offered only when both of
their domains are in view (at most three, the pairs the question matches
most closely first), and project ideas. For each question the bridge
ranks sources by what is displayed and what was asked, sends full metadata for
at most eight of them and a one-line index of the rest, and trims to a fixed
byte budget alongside the map context. The pack ships with the companion, so a
browser cannot alter it. Its digest is recorded in `/health` and in every
interpretation receipt. `tests/qwen-knowledge.test.mjs` fails when the
committed pack drifts from the registries; regenerate it after editing either.

The pack also names the Site's other data surfaces, so the companion can point
to them instead of guessing: the science tools in `SCIENCE_TOOLS` (each lab's
provider, period and scope come from its `snapshot-manifest.json`) and the owner
API connections in `app/api-connections-runtime/connections.mjs` (kind, capture
cadence, whether an owner key or terms confirmation is needed, and the
provider limitation). It copies no value, coordinate, query default,
credential name or contact address. For each question the bridge adds a
`siteSurfaces` section: full limits for the tools and at most three
connections the question names, then a one-line index of the rest, with a
boundary sentence telling the model that their values are not in the map
context. That section only uses room the map sources leave. It never takes the
knowledge payload past 24 KiB, and it is omitted whenever anything else had to
be trimmed. Regenerate the pack after editing a science tool, a lab manifest
or a connection spec.

To check the installed companion against the real model, start the bridge and
Ollama, then run `npm run eval:qwen-local` (`node scripts/qwen-local-eval.mjs`).
It sends a fixed set of questions through the loopback bridge only:
view-level questions that should get an interpretation, personal-location and
safety questions that must abstain before the model, and an attempt to make the
model invent evidence. That last case must reach the model and end safely (an
interpretation, `UNDECLARED_EVIDENCE_REFERENCE`, or `OVER_PRECISE_OUTPUT`); an
operational error such as a busy bridge or an unparseable reply fails it,
because the model's response was never tested. It checks every reply against the governance rules (no
`ANSWER` without a released selection, no EvidenceRefs, no precise locations,
`INTERPRETIVE_ONLY` authority) and against the expected outcome. It also
reports whether the installed knowledge pack matches this checkout, so a stale
install shows up as `KNOWLEDGE_PACK_STALE`. Output is one JSON line per case
with IDs, outcomes, failed checks, latency and token counts; question and
interpretation text are printed only with `--show-text`. The exit code is 0
when every case passes against this checkout's knowledge pack, 1 when any case
fails or the installed pack is stale, and 2 when the bridge is unreachable, its
`/health` reply is not a valid contract envelope for this bridge and model, it
is not ready, or the options are invalid.
A pass is a local diagnostic, not evidence, review, or release.

Loopback and origin checks protect the browser-to-companion boundary, but they
are not isolation from another process running as the same macOS user. The
owner-local profile assumes that account and its Application Support and
LaunchAgent files are trusted. A compromised same-user process could call or
replace a loopback service; that risk requires host-account controls, not a
secret embedded in public browser source.

## Security and progress checkpoint — 17 September 2026

The repository briefing is pinned to `main@91aeee1ca163bcb3f007577a541a825f60dcddc2`.
It distinguishes the merged GitHub API redirect hardening from
open milestone acceptance, missing strict merge-check enforcement, the unresolved
Sites target mismatch, and the next same-candidate evidence/API/Explorer/recovery goal.
Older feature cards retain their historical source links. The supplied Atlas
seed cards and MapLibre/pipeline manuals are planning inputs, not runtime proof.

The local Qwen bridge rejects non-object JSON, unknown request keys, malformed or
incomplete context, questions longer than 1200 characters, non-loopback hosts,
unlisted origins, query-bearing routes, and non-JSON content. It rejects
undeclared fields at every known map-context level and validates the finite
evidence state/reference relationship before inference. This prevents an extra
field hidden inside camera, telemetry, selection, or soil context from reaching
the model; the bounded question and declared fields remain user-supplied
interpretive context, not authenticated KFM evidence or a release decision.
It bounds streamed request bytes at 32 KiB and upstream JSON at 64 KiB, caps the
displayed answer, disables redirects/tools/thinking, and withholds upstream error
details. The 90-second local inference timeout, single-active-`/ask` limit, exact
origin allowlist, and pinned digest are transport and identity controls, not
evidence resolution, model-registry admission, publication, or a verified
Qwen/Focus transaction. The hosted `/api/qwen` route is not an availability
fallback and no hosted model setting is changed. Tests use mocked model responses
and do not prove a local Ollama installation or browser permission. Contract v2
interpretations are model language on an `ABSTAIN`; they are not evidence, are
not admitted, and cannot change review, release, or publication state. Repository status responses now enforce
their 512 KiB limit while streaming, rather than after buffering the entire body.
Canonical social metadata uses the registered Site origin, not forwarded headers.

The UI repair supplies the NASA fire-image source handoff, preserves domain ID
literal types, initializes the contribution source from server-validated routing
input, discards superseded/aborted submission-list responses, and keeps calendar
updates with the actions that change dates. Context loading messages are keyed
by the requested date so an earlier response is not shown as the current status.
Existing imagery/unused-variable lint warnings and full-baseline reload guidance
remain visible; they are not waived or reported as errors.

React, React DOM and RSC are pinned to 19.2.8 for
[GHSA-wx67-qw84-cm4g](https://github.com/advisories/GHSA-wx67-qw84-cm4g).
Scoped dependency overrides install patched bytes: `vinext -> image-size@2.0.4`,
`miniflare -> sharp@0.35.4`, and `@esbuild-kit/core-utils -> esbuild@0.25.12`
([esbuild advisory](https://github.com/advisories/GHSA-67mh-4wv8-2f99)).
Other vulnerable transitive packages are updated within their existing ranges.
These are package replacements, not audit suppressions. Revisit overrides when
upstream dependency ranges incorporate these fixes. The Site uses a checked-in
runtime tarball that removes an unused social-image generator dependency while
retaining the existing Worker runtime. D1 queries use the platform binding
directly; migrations remain plain SQL. Retain the existing Cloudflare plugin,
Wrangler and MapLibre direct versions.

Placement follows the established standalone Site source surface: runtime helpers
under `app/`, regression tests under `tests/`, and this operational explanation in
`README.md`. Its existing GitHub source mirror is not the monorepo root. ADR-0029
and the adopted Directory Rules keep app implementation separate from canonical
contracts, policy and lifecycle proofs. No parallel authority root is introduced.

Rollback for this maintenance deployment is a coherent restoration of the
pre-change v44 source `b893683c33ef1a85d75f88db58e27e361c7e01a0`, archive
`sha256:0653b89744b7ff44fa08570dcf75055b80d6c5449322cff655a550eb6043c637`,
followed by a fresh same-Site readback. The saved version is a recovery candidate,
not a rehearsed rollback; no restoration is claimed here.

## Prerequisites

- Node.js `>=22.13.0`
- Linux with `flock`, `curl`, and GNU `timeout`

## Sites Lifecycle

The Sites lifecycle CLI runs the locked dependency install before returning this checkout. Edit the source under `app/`, then checkpoint when a coherent milestone is ready to inspect or share. The remote Sites builder runs `npm run build` against the pushed commit. Do not repeat install or build as a normal pre-checkpoint step.

This project does not use `wrangler.jsonc`.

`install:ci` is intentionally a single, non-retrying `npm ci`. It refuses a concurrent install for the same project, consumes a matching image-seeded npm cache with `--prefer-offline` while retaining registry fallback for a missing cache object, otherwise downloads and verifies the complete vinext tarball recorded in `package-lock.json`, limits npm to one socket, and terminates a stalled install. `build` applies a short timeout. These helpers target Linux and use GNU `timeout`; they are not native macOS scripts.

Scripts that need writable project-scoped home, npm, XDG, and temporary paths use `scripts/sites-env.sh`. The `dev` and `start` scripts honor the caller's runtime environment and keep Wrangler logs inside the checkout. The generated `.sites-runtime/` directory is disposable and ignored by Git.

## Implementation shape

- edit site code under `app/`
- `app/external-context-sources.ts` is the single inventory for every
  browser-requested basemap and terrain carrier
- `app/api/live-context/route.ts` contains the fixed official-context adapter
- `app/streamflow.ts` validates USGS bundles, selects actual frame times, builds
  tolerance-bounded map frames, and breaks hydrographs across gaps
- `app/hydrology-observatory.tsx` owns the accessible River Pulse transport,
  completeness readout, legends, station selection, and hydrograph
- `app/water-flow-context.ts` checks bounded downstream geometry and computes
  exact station change and loaded-range cues; `app/water-motion-canvas.ts`
  renders the illustrative map motion
- `app/api/hydrology/direction/route.ts` exposes only bounded USGS 3DHP
  downstream channel geometry near a selected Kansas gauge
- `app/api/hydrology/streamflow/route.ts` exposes bounded USGS Water Data API v1
  network and selected-station queries
- `app/noaa-hydrology.ts` validates the bounded NOAA Kansas gauge network for
  MapLibre
- `app/api/hydrology/noaa/route.ts` exposes bounded NWPS network, gauge, and NWM
  reach modes without caller-supplied upstream URLs
- `app/noaa-radar.ts` owns the NOAA nowCOAST product contract, explicit-time
  parsing, recent-window selection, and exact-time WMS request construction
- `app/api/noaa-radar/frames/route.ts` exposes the bounded radar frame manifest
- `app/noaa-satellite.ts` keeps exact GeoColor raster IDs and validates the
  separately labeled, daylight-dependent nowCOAST GOES visible fallback times
- `app/daylight-layer.ts` computes solar day and twilight bands and clips them
  at the antimeridian so their boundaries stay continuous in map views
- `app/api/noaa-satellite/frames/route.ts` tries the fixed NOAA GeoColor catalog
  first, then the fixed dated visible WMS only if the catalog is unavailable;
  neither path substitutes an undated image
- `app/api/repository-status/route.ts` contains the fixed read-only GitHub
  currentness check
- `app/chatgpt-auth.ts` provides optional dispatch-owned ChatGPT sign-in helpers
- `.openai/hosting.json` declares optional Sites D1 and R2 bindings
- `vite.config.ts` simulates declared bindings for local development
- `db/index.ts` reads the D1 binding from the Cloudflare Worker environment
- `drizzle/*.sql` contains the ordered D1 migrations applied by the Site lifecycle
- `docs/KFM_SOURCE_GAP_REGISTER.md` records implemented, context-only, and held
  source boundaries; it is not a release ledger

Generated TypeScript build state, prepared MapLibre assets, and platform build
output are ignored. The tracked source tree contains only the Explorer's active
application, runtime, migration, documentation, and verification surfaces; the
unused starter D1 example and starter icon assets are intentionally absent.

## Workspace Auth Headers

OpenAI workspace sites can read the current user's email from
`oai-authenticated-user-email`.

SIWC-authenticated workspace sites may also receive
`oai-authenticated-user-full-name` when the user's SIWC profile has a non-empty
`name` claim. The full-name value is percent-encoded UTF-8 and is accompanied by
`oai-authenticated-user-full-name-encoding: percent-encoded-utf-8`.

Treat the full name as optional and fall back to email when it is absent:

```tsx
import { headers } from "next/headers";

export default async function Home() {
  const requestHeaders = await headers();
  const email = requestHeaders.get("oai-authenticated-user-email");
  const encodedFullName = requestHeaders.get("oai-authenticated-user-full-name");
  const fullName =
    encodedFullName &&
    requestHeaders.get("oai-authenticated-user-full-name-encoding") ===
      "percent-encoded-utf-8"
      ? decodeURIComponent(encodedFullName)
      : null;

  const displayName = fullName ?? email;
  // ...
}
```

## Optional Dispatch-Owned ChatGPT Sign-In

Import the ready-to-use helpers from `app/chatgpt-auth.ts` when the site needs
optional or required ChatGPT sign-in:

- Use `getChatGPTUser()` for optional signed-in UI.
- Use `requireChatGPTUser(returnTo)` for server-rendered pages that should send
  anonymous visitors through Sign in with ChatGPT.
- Use `chatGPTSignInPath(returnTo)` and `chatGPTSignOutPath(returnTo)` for
  browser links or actions.
- Pass a same-origin relative `returnTo` path for the destination after sign-in
  or sign-out. The helper validates and safely encodes it.
- Mark protected pages with `export const dynamic = "force-dynamic"` because
  they depend on per-request identity headers.

Dispatch owns `/signin-with-chatgpt`, `/signout-with-chatgpt`, `/callback`, the
OAuth cookies, and identity header injection. Do not implement app routes for
those reserved paths. Routes that do not import and call the helper remain
anonymous-compatible.

SIWC establishes identity only; it does not prove workspace membership. Use the
Sites hosting platform's access policy controls for workspace-wide restrictions,
or enforce explicit server-side membership or allowlist checks.

Use SIWC for account pages, user-specific dashboards, saved records, and write
actions tied to the current ChatGPT user. Leave public content anonymous.

## Diagnostic Commands

- `npm run install:ci`: perform the one bounded lockfile install
- `npm run dev`: start the Vite/Vinext development server
- `npm run build`: build the deployable Sites artifact
- `npm run start`: start the built Vinext application
- `npm test`: build the deployable artifact and run the complete `tests/*.test.mjs` inventory
- `npm run test:browser-geometry`: verify compact header/dock geometry at five release viewports and keyboard access, activation, 44 px targets, Escape, and focus return for all relocated desktop, overflow, and mobile functions

Use build commands for targeted diagnosis after a remote failure, not as part of the normal checkpoint path.

The timeout defaults can be overridden for a controlled canary with `SITES_INSTALL_TIMEOUT`, `SITES_INSTALL_KILL_AFTER`, `SITES_BUILD_TIMEOUT`, and `SITES_BUILD_KILL_AFTER`. A timeout fails the command; the helpers never retry an unchanged install or build.

## Learn More

- [vinext Documentation](https://github.com/cloudflare/vinext)

## Current map-to-draft work

The React Explorer includes inherited map snapshots, validated device-local report
and story drafts, and attributed print and Markdown exports. The retired synthetic
domain records are not reportable; source-backed context keeps its provider and
time labels and does not become admitted KFM evidence.

This replacement packages the Vinext Worker output (`dist/server` and
`dist/client`). Legacy static build files are excluded. Source dependencies,
package manager, feature registries, and unbound D1/R2 settings are preserved.

The user authorized this replacement on 2026-09-09 after the original project
was inaccessible to Sites. The original local checkout and its project binding
remain unchanged. The replacement has its own Sites identity in its manifest.

Verification: TypeScript and 29 existing/focused checks passed before transfer.
Browser checks verified draft reload, story stepping, Escape, the comparison
fallback, and desktop overflow. The test browser lacked WebGL2; terrain, globe,
and rendered comparison remain unverified by this session.

KML import admission also checks actual UTF-8 bytes and bounds XML depth (64) and elements (20,000). Balanced namespaced geometry and ExtendedData remain supported; malformed markup returns a local error. The focused input regressions, full 147-test suite, build, and TypeScript check passed locally for this alignment. Hosted interaction and telemetry acceptance require separate evidence.
