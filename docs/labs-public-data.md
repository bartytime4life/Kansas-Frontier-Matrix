# Labs with public data

The owner requested a functional, populated `/labs` on 2026-11-16. The page now
opens on two connected workspaces and nine instruments with bundled public source snapshots. The
question shortcuts, previews, controls, tables, record inspection and downloads
use these same bundles. Additional instruments and planned stories remain
accessible through **All research**.

## Guided investigations

The Labs catalog and the Kansas Record on the map welcome link to these
dedicated investigations. Their publication is a separate release step.

| Investigation | Source scope |
| --- | --- |
| Water Chemistry, `/labs/water-chemistry` | 28 Water Quality Portal records at USGS 07144100 near Sedgwick. The 2019–2020 and 2021–2022 windows use the same dissolved nitrate analyte, units, analytical method, collection method and sampler. One non-detect retains its reporting limit and stays outside the numeric histogram. |
| Boom & Ghost Towns, `/labs/ghost-towns` | All 59 Douglas County rows matching the county fields in the original geocoded Blevins–Helbock file. The map includes 45 provider-matched locations, and the record view retains unlocated and undated records. County outlines are present-day context. |
| Newspaper Pulse, `/labs/newspaper-pulse` | All 20 Library of Congress digitized pages from two Abilene Weekly Reflector issues dated January 2, 1890 and January 4, 1900. Rates count pages containing each OCR token and use the matching issue's page inventory as the denominator. |
| Historic Places · Fort Larned, `/labs/fort-larned` | Three July 1965 Historic American Buildings Survey photographs with National Park Service building histories. A simplified plan links the north, west and south stops. |
| 2012 Drought Replay, `/labs/drought-replay` | 17 Finney County U.S. Drought Monitor assessments and 119 approved daily means from USGS 07139000. Each map date keeps its validity interval and the selected week shows its seven dated gauge records. |
| Kansas Then & Now, `/labs/then-now` | Two aligned 768-pixel natural-color views of the Arkansas River crossing at Garden City from the 2021 and 2024 NG911 editions. Shared bounds, original exports, reuse terms, and the bridge project record accompany the comparison. |

Each investigation exposes source records and a free export. Snapshot builders
capture the provider file or request and digest. A source-file receipt documents
the material used by the page. For historical dates, use the definitions and
coverage limits shown on the corresponding investigation.

## Fort Larned photographs

The lab bundles three byte-identical Library of Congress JPEG service copies
with their original framing. The links beside each photo identify David
von Riesen's July 1965 survey work and lead to the catalog, JPEG, and NPS
history. The image paths and SHA-256 values are in
`app/labs/fort-larned/stops.json`. The original government survey images
come from the HABS collection. The north-up diagram is a simplified
arrangement of three selected places based on the NPS site description.

- [NPS audio-described brochure](https://www.nps.gov/fols/planyourvisit/audio-described-brochure.htm)
- [Library of Congress HABS rights information](https://wwws.loc.gov/rr/print/res/114_habs.html)

## Garden City aerial comparison

The 2021 and 2024 DASC natural-color editions carry CC0 1.0 reuse terms.
Both provider exports use the same EPSG:3857 extent, 768 × 768 dimensions
and the provider's RGB bands. The swipe and side-by-side views use bundled
WebP display copies. The page links the original PNG exports. The crop, pixel
dimensions and geographic alignment are preserved in the display copies.

The catalog dates describe statewide editions. The 2021 edition includes
some 2022 reflights. Exact acquisition dates at this crossing remain open.
The 2024 view shows an interrupted crossing and work areas. KDOT's report
documents completion of the U.S. 83 Business replacement at the end of 2024.

KDOT project `KA-5707-01` connects the 2023 letting for bridge #004
to the replacement inventory structure `0028-B0032`. The optional ring
marks the inventory's point after projecting it to the shared image bounds.
The Built Kansas link selects that one record in the November 16, 2026
snapshot. The inspector links back to the aerial comparison. If a later
snapshot replaces that record binding, the direct KDOT inventory query
remains available.

This guided Lab displays one fixed pair from same-origin image files. The
map’s Earth Engine comparison still uses its existing installed-year workflow.
The checked provider URLs, bounds, and image hashes are
in `app/labs/then-now/pair.json`. To rebuild from the verified source packet,
run `python3 scripts/prepare-garden-city-imagery.py PATH_TO_PAIR_JSON` with
Pillow and WebP support.

- [2021 natural-color catalog record](https://www.arcgis.com/home/item.html?id=22c32cb49e8142778080110483c37e45)
- [2024 natural-color catalog record](https://www.arcgis.com/home/item.html?id=ea609c6281c44aa889c5e1820267c52a)
- [KDOT annual report](https://www.ksdot.gov/home/showpublisheddocument/5339/638942104104100000)
- [KDOT letting notice in the Kansas Register](https://sos.ks.gov/publications/Register/Volume-42/Issues/Issue-38/09-21-23-51496.html)

## Finney County drought replay

The [county area statistics](https://usdmdataservices.unl.edu/api/CountyStatistics/GetDroughtSeverityStatisticsByAreaPercent?aoi=20055&startdate=6%2F5%2F2012&enddate=9%2F25%2F2012&statisticsType=1)
cover the Tuesday map dates June 5 through September 25, 2012. Format 1
percentages are cumulative by severity. The bars plot D3-only as D3 minus D4,
and D4 as reported. The source's validity end is inclusive. USDM releases its
weekly assessment on Thursday and uses Tuesday as the valid date.
[USDM methods](https://droughtmonitor.unl.edu/About/WhatistheUSDM.aspx)

The [USGS daily series](https://api.waterdata.usgs.gov/ogcapi/v0/collections/daily/items?monitoring_location_id=USGS-07139000&parameter_code=00060&statistic_id=00003&time=2012-06-05%2F2012-10-01&limit=150&f=json)
covers June 5 through October 1, 2012 and uses daily mean discharge `00060/00003`
in cubic feet per second. The 119 unique rows are approved, have no qualifiers,
and all report zero. The legacy USGS daily values response agreed for every
date. The two series align by calendar date for retrospective reading. The
gauge describes its own location, and the daily series supplies observation
dates only.

The report queries, capture timestamp, source record IDs, and raw SHA-256 values
travel with the download. To reproduce a capture, save the two provider
responses and run `python3 scripts/prepare-drought-replay.py COUNTY.csv DAILY.json CAPTURE_ISO app/labs/drought-replay/snapshot.json`.
USGS source records may be revised. The builder rejects unexpected grain, partial
coverage, mismatched station metadata and nonmonotone severity shares.

## Bundled instruments

| Lab | Shipped coverage | Records |
| --- | --- | ---: |
| Climate Stripes | January 1895–October 2026, Kansas and nine climate divisions | 132 years, 10 areas, 3 monthly measures |
| County Pulse | Vintage 2025, July 1 estimates for 2020–2025 | 630 county-year rows; 105 per selected year |
| River Memory | Three USGS gauges, January 2020–November 2026 | 7,526 daily observations |
| Tornado Tracks | SPC whole tornadoes starting in Kansas, 1950–2025 | 4,582 |
| Shaking Ground | USGS M≥1 events, Kansas and immediate border region, 2010–2026 | 6,762 |
| Built Kansas | Complete returned KDOT state and local bridge inventories, retrieved November 16, 2026; recorded built years 1870–2026 | 24,877 inventory records; 27 undated |
| Energy Shift | 26 selected EIA Kansas annual series, 1960–2024 | 1,690 annual observations |
| Air Quality | EPA monitored Kansas county annual AQI, 2000–2025 | 333 county-years; 17 counties historically, 12 in 2025 |
| County Conditions | ACS five-year periods 2010–2014, 2015–2019 and 2020–2024; nine measures with 90% margins of error | 315 county-period rows; all 105 counties per period |

These are dated source snapshots, not live observations. Source revision,
coverage, missingness, qualifiers and interpretation limits remain visible.
Population estimates are selected one year at a time. Tornado rows sharing an
SPC identifier retain separate date/time/state-sequence identities. An earthquake
query reaching its 10,000-row cap fails acquisition rather than claiming completeness.

### Source and rights basis for the nine bundled instruments

The importers for these nine instruments read only named public NOAA, Census, USGS, EIA, EPA and KDOT endpoints. Each bundle
records the exact URLs, retrieval times, raw byte counts and SHA-256 hashes.
The generated manifest binds each shipping filename, size and SHA-256. The
browser verifies the file before accepting its data. Build validation rejects
unexpected files in the four manifest data directories, invalid contracts and modified bytes.
Each Lab snapshot attempt has one 15-second budget covering headers, the complete
body and integrity verification. A stalled or failed read becomes unavailable;
the instrument offers **Retry snapshot** without a page reload. County Observatory
retries only its unavailable inputs through **Retry public sources**; Signal Studio
keeps its existing missing-source retry. Verified inputs and current investigation
settings remain in place. Retries are explicit and repeat the existing size, hash
and contract checks. Shared story-hook consumers share in-flight work for the same story. Unmounted consumers
release their request; abandoned completions cannot replace newer results. No
retry changes a held source into released data or falls through from the public
snapshot allowlist to private PC data.

The `labs-scroll` CI job runs the Earthquake Catalog recovery journey at
1440 × 900 and 390 × 844 with the built application. The test waits for the
full deadline, rejects tampered bytes, then uses keyboard Retry to load the
shipped snapshot while retaining the investigation settings. The
`labs-scroll-acceptance` artifact includes a phase report and screenshot for
each viewport. These loopback observations establish candidate behavior.
Matching the published build and verifying physical-device behavior are
separate acceptance checks.

The bridge instrument has an explicit 16 MB / 40,000-record bound; other instruments
retain the 3 MB / 10,000-record bound. No generic request can enlarge these limits.

- [NOAA nClimDiv downloads and format documentation](https://www.ncei.noaa.gov/pub/data/cirs/climdiv/)
- [Census public open-data policy](https://www.census.gov/topics/research/research-transparency-public-access/open-data.html)
- [USGS public-domain data and credit policy](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits)
- [SPC source descriptions and actual-track downloads](https://www.spc.noaa.gov/wcm/)
- [USGS Water Data API, daily values](https://api.waterdata.usgs.gov/ogcapi/v1/collections/daily)
- [USGS ComCat API documentation](https://earthquake.usgs.gov/fdsnws/event/1/)
- [KDOT state bridge inventory](https://kanplan.ksdot.gov/arcgis_web_adaptor/rest/services/Structures/State_Bridges/MapServer/0)
- [KDOT local bridge inventory](https://kanplan.ksdot.gov/arcgis_web_adaptor/rest/services/Structures/Non_State_Bridges/MapServer/0)
- [EIA SEDS](https://www.eia.gov/state/seds/) and [reuse policy](https://www.eia.gov/about/copyrights_reuse.php)
- [EPA AirData formats](https://aqs.epa.gov/aqsweb/airdata/FileFormats.html#_annual_aqi_by_county) and [data license](https://edg.epa.gov/EPA_Data_License.html)

Bridge acquisition enumerates every source OBJECTID before and after paged retrieval
and reconciles identifier multiplicities on every page. The state service returns
5,586 rows for 5,582 distinct OBJECTIDs, and different identifiers can also refer to
the same physical structure. All returned rows remain; counts mean inventory records.
Their identities bind the source network, OBJECTID and returned feature bytes.
Construction-year filtering describes present inventory with recorded years, not
historical construction rates or all structures that ever existed. KDOT attributes
are credited public service data, not a federal public-domain or safety certification.

Energy uses one source unit, billion Btu, and starts with Total consumption selected.
Fuel totals, sector totals and production overlap and must not be summed. Annual
series retain numeric years without invented observation dates. EPA selects one
county-year cohort at a time. Unmonitored counties remain absent. Coverage and
above-100 percentages use their declared calendar-day and monitored-day denominators;
AQI does not supply a health outcome or personal exposure measure.

## Connected investigations

`/compare?what=places` (was `/labs/observatory`, see [Compare](compare.md)) joins Census population and ACS conditions, KDOT inventory and
EPA annual AQI by exact county FIPS. KDOT county labels must match a normalized
Census county label; unmatched labels remain in diagnostics. The current snapshot
matches all 24,877 inventory records. Every metric retains its own source period;
these are not simultaneous measurements. The map, A/B profiles, county rankings,
cross-source scatter and exports share the selected measures. Missing county AQI
is unavailable, never zero. Inventory counts describe returned rows, not unique
physical bridges; score means are unweighted and age uses the inventory year.

ACS acquisition uses official summary-file downloads, with exact estimate and
90% margin-of-error inputs. The 2024 national table files use bounded byte-range
responses containing all 105 Kansas county rows; receipts identify the response
slice and Content-Range, and its hash does not claim to bind the whole national
file. All vintages require all 105 expected FIPS codes before replacement. Dollar
amounts use the vintage's dollars and are not inflation-adjusted across periods.
See the [Census ACS accuracy documentation](https://www2.census.gov/programs-surveys/acs/tech_docs/accuracy/MultiyearACSAccuracyofData2024.pdf).

`/compare?what=records` (was `/labs/signals`) offers 66 annual series across NOAA climate, EIA energy, three USGS
gauges, tornado records and earthquakes. Positive lag joins X(t) to Y(t + lag),
with both years inside the selected period. River annual means require a completed
calendar year and at least 90% of its 365/366 daily observations. Event counts
include zero years only within declared completed source coverage. Unknown
measurements remain missing. Annual climate requires all 12 monthly values.

Raw, separate linear detrending and consecutive-year differencing use complete
paired years. Differences never bridge a gap. Overlay z-scores use the transformed
paired mean and sample standard deviation; statistics use the transformed values.
The lag profile recalculates all 11 lags with the same rules. Neighboring years
can be autocorrelated, source series can overlap and shared trends can inflate
associations. Lag exploration supplies no significance or causal conclusion.

Both workspaces support bounded share/replay links, CSV and analysis-receipt
downloads, printing and a browser-local notebook of up to 12 investigations.
County CSV uploads accept exact Kansas FIPS plus up to 12 numeric measures and
512 KB. Uploads stay in the browser and never enter share links. Saving a county
investigation explicitly includes its private attachment in local storage;
downloading the notebook includes those attachments. Clearing browser storage
removes local copies. Source fingerprints distinguish saved from current data.

### County histories and comparison counties

The A/B history view uses all six population estimate years and all three ACS
periods, independently of the selected cross-sectional source years. Population
lines connect consecutive years only. ACS estimates are separate points with
90% margins of error, an exact-value table and a source-bound CSV. Dollar
amounts retain each vintage's dollars; their change is not purchasing-power
change. Duplicate county/year rows hold the history rather than selecting an
arbitrary observation. Missing observations remain gaps.

The comparison finder accepts two to five public or attached private measures.
It uses one common complete-case cohort across all selected measures. Within
that cohort each varying measure receives average tied ranks, converted to
percentiles as `100 × (average rank − 1) / (n − 1)`. Distance is the equal-weight
root mean square of percentile-point differences from county A. Constant
measures are disclosed and omitted; fewer than two varying measures, fewer than
three complete counties, an incomplete anchor or duplicate FIPS produce an
explanation instead of peers. Ties resolve by FIPS. Every displayed candidate
exposes actual values, periods, percentiles and squared contributions, and can
be selected as county B. The full eligible cohort determines ranks, regardless
of the six displayed candidates. ACS uncertainty is displayed in the history
and profiles but does not enter the comparison distance. This is descriptive
similarity, not a causal match or performance/risk score.

History and peer settings travel in notebook entries, public view links and
analysis receipts. Private measure selections are replaced with public defaults
in view links. Private values and attachment fingerprints remain available in
the explicitly downloaded receipt and local notebook.

### Portable science notebooks

`/labs/notebook` searches County Observatory, Signal Studio and the six native
science tools, inspects saved source fingerprints and
attachment metadata, and opens an investigation using a local identifier only.
The JSON export can be imported in another browser. Import previews additions,
identical duplicates, changed sources and private attachment counts before an
explicit additive merge. Conflicting IDs, unsupported controls, malformed files,
corrupt destination storage and capacity violations leave existing data intact.
The input limit is 2 MB UTF-8; the combined notebook remains bounded to 12 entries
and 512 KB of compact stored JSON. Commit revalidates against the current store,
including changes made since preview. Private county attachments are validated
with the same numeric/FIPS boundaries as local CSVs. Nothing is uploaded.

Reopening validates workspace-specific controls and compares source fingerprints
before applying settings. A changed fingerprint requires an explicit choice to
use current sources; the original saved entry remains. Unsupported settings do
not reopen. Legacy-only books retain `kfm-science-notebook-v1`; books containing
native science entries use the versioned v2 envelope in the same store. Older
clients refuse v2 edits. [Science notebook compatibility and recovery](science-notebook.md)
describes exact controls, verified-file readiness and backup/rollback boundaries.
`/data-lab` keeps its separate Record Lab bundle workflow and limits.

The notebook's starter shelf opens three source-bound questions without saving
anything automatically: Finney/Riley population and poverty histories, Sedgwick
comparison counties, and consecutive annual changes in Kansas wind production
and coal consumption. A downloadable starter notebook contains those controls,
current source fingerprints and empty reasoning prompts. It does not prefill
findings or causal conclusions. Each download has new entry identities; importing
the same downloaded file again follows the usual duplicate/conflict checks.

Optional research notes are plain text of up to 4,000 UTF-16 code units per
entry and remain within the combined 512 KB notebook bound. Save/import/export
preserve notes; public view links omit them. Editing notes retains the original
entry identity, creation time, controls, source hashes and attachments. A save
compares the entry seen when editing began with the current stored entry; a
changed note, changed analytical snapshot or deleted entry refuses the update
rather than overwriting another tab's work or recreating a removed entry. The
interface keeps an unsaved draft on conflicts and storage failures. Notes record the visitor's reasoning,
not provider observations or reviewed scientific findings.

## Scientific tools and replay

Relationships use all complete pairs in the current selection, with Pearson r,
Spearman rho calculated as Pearson correlation of average tied ranks, and an optional
ordinary least-squares line with intercept and R². Fewer than three pairs or a constant
axis suppress the coefficients. Scatter marks use a disclosed deterministic sample
of at most 1,800 pairs; analytical counts and statistics use all pairs. Correlation is
descriptive and supplies no causal effect, p-value or independence assumption.

Quartiles interpolate at `(n - 1) p` (R type 7); sample standard deviation divides
the centered sum of squares by `n - 1`. Missingness, ranked observations and grouped
summaries follow the same filters and time selection as the table and CSV. See the
[R quantile specification](https://search.r-project.org/R/refmans/stats/help/quantile.html)
and [NIST rank-correlation formula](https://www.itl.nist.gov/div898/software/dataplot/refman2/ch2/rankcorr.pdf).
Climate trends fit only complete 12-month annual observations in the selected period,
using the source scale and sum/mean rules. Incomplete years are counted and excluded
from the fit and extremes. The trend is per decade, with descriptive R².

Share links encode only bounded, allowlisted control state, time, instrument ID and
the exact shipping SHA-256. A link for another revision or instrument is rejected.
It never supplies an arbitrary data URL or instructions to execute. Old links may
become stale after a source refresh; downloadable receipts retain their source binding.
Public record CSVs carry the shipping snapshot digest and its acquisition completion
time; individual raw-page hashes remain in the source snapshot and view receipt.

Climate baselines are monthly means calculated from the same downloaded series
for 1901–2000 and 1991–2020. They are explicitly distinguished from NOAA's
separately published normals. NOAA state code 014 is Kansas; the display's
state identifier is FIPS 20. Missing precipitation (-9.99), temperature (-99.90)
and PDSI (-99.99) are null, including unreported months in the final year.

The existing `stories` relay stays pending. No private local database or preview
was copied, and railroad, Newberry and fossil source gates were not lifted.
An instrument without a shipping bundle keeps its existing relay/preview path.
Public instruments always use their pinned shipping snapshot and never fall
through to the PC when loading fails. These source-context visualizations do
not grant governed KFM evidence admission.

## Refresh

Run from this standalone application's root:

```sh
python3 scripts/prepare-labs-data.py --through YYYY-MM-DD   # add --story river-memory to refresh one snapshot
python3 scripts/prepare-labs-science-data.py
python3 scripts/prepare-labs-bridges.py --through YYYY-MM-DD
python3 scripts/prepare-labs-county-data.py
node scripts/validate-labs-data.mjs
npm run build
node --test --test-concurrency=4 tests/*.test.mjs app/labs/atlas-model.test.mjs
```

Raw downloads stay under ignored work directories or `/tmp/kfm-labs-science-raw`; `--cache` can select another
local directory. `--offline` rebuilds from hash-verified raw responses. Raw
files, credentials and local databases are excluded from deployment. Acquisitions
finish before replacing the shipping snapshots and manifest. Review the changed
coverage and source counts, then deploy the application normally. The site has
no implicit automatic refresh or reliance on a running home PC for these labs.

## Delivery

Destination: existing GoDaddy app `urdng3v1vk`, hosted source branch
`a0-hosted-ai-web-20261017`, public route `/labs`. GoDaddy preview/build,
publication and public rendered verification are separate from local checks.
No DNS, provider secrets, private Site bindings or PC service changes are needed.
