# County Drought and Soil Profile Labs

The science entry at `/science` connects three populated, browser-based analyses:
Heat & Rain, County Drought and Soil Profile. The existing Labs atlas, Research Discovery, relevant weather, water,
agriculture and science topic resources, and public sitemap lead to them. No login, paid API or live provider request is needed to analyse the
bundled history. The existing Labs hub and 2012 Drought Replay remain available. The latter
is a distinct, bounded Finney County 2012 investigation. This additive standalone
integration originates from monorepo commit `02f2a7c312c449c03e21b8ccaa18f80a99a61d71`.

## Source scope

**County Drought** (`/labs/county-drought`) uses official U.S. Drought Monitor
county-area statistics, `statisticsType=1`, for all 105 Kansas counties. The six
annual CSV captures contain 32,865 county/Tuesday records: 313 assessment weeks
in 2020–2025. The API supports `aoi=KS` for all Kansas counties. Requests begin on
each year's first Tuesday because the service selects overlapping validity
intervals; January 1 can otherwise return the previous year's final assessment.

Sources and reuse:

- [Official REST service](https://droughtmonitor.unl.edu/DmData/DataDownload/WebServiceInfo.aspx)
- [Traditional and categorical statistics](https://droughtmonitor.unl.edu/About/AbouttheData/StatisticsExplanation.aspx)
- [Classification](https://droughtmonitor.unl.edu/About/AbouttheData/DroughtClassification.aspx)
- [Reuse and required attribution](https://droughtmonitor.unl.edu/About/Permission.aspx)

The app and exports retain the provider's attribution. The drought CSV includes
capture time, byte count and attribution after the original columns. For
reported assessments, `assessment_date` and `valid_through` are the provider's
Tuesday start and Monday end dates. These fields describe the data product's
validity interval. Publication and physical drought duration are separate.
Missing assessments have an empty `valid_through`. Traditional percentages
are cumulative: D0 ≥ D1 ≥ D2 ≥ D3 ≥ D4. Exclusive stacked categories are computed
from adjacent differences; cumulative shares must not be stacked. None + D0
can differ from 100 by source rounding. D0 is abnormally dry; drought begins at
D1. The Drought Severity and Coverage Index is the sum of the five cumulative
shares, 0–500 index points.

The same severity, area threshold and year range apply to comparison, ranking
and export. The threshold spans 0.01–100% in 0.01% steps, matching the source's
reported precision. A count means **assessment weeks**, not exact physical drought days.
Missing weeks break runs. An observed run touching the selection or a missing
assessment has a censored boundary. These percentages describe county area,
not population, field conditions or plant water availability. Six selected
years do not establish a climate normal or trend.

**Soil Profile** (`/labs/soil-profile`) uses NOAA NCEI USCRN daily01 files for
Manhattan 6 SSW (WBAN 53974) and Oakley 19 SSW (03067), 2020–2025. The twelve
station/year captures contain 4,384 calendar station-days. Each reports separate
moisture and temperature tokens at 5, 10, 20, 50 and 100 cm; these record counts
do not mean every reading is valid. Five point measurements do not constitute
a depth-integrated root-zone mean.

Sources and citations:

- [Daily01 format and quality semantics](https://www.ncei.noaa.gov/pub/data/uscrn/products/daily01/README.txt)
- [Current field headers](https://www.ncei.noaa.gov/pub/data/uscrn/products/daily01/headers.txt)
- [NOAA products and requested citations](https://www.ncei.noaa.gov/access/crn/products.html)
- Diamond et al. (2013), [U.S. Climate Reference Network after one decade of operations](https://doi.org/10.1175/BAMS-D-12-00170.1).
- Bell et al. (2013), [U.S. Climate Reference Network soil moisture and temperature observations](https://doi.org/10.1175/JHM-D-12-0146.1).

Moisture is volumetric water content (m³/m³), not percent saturation or
plant-available water. Soil temperature is °C. Daily means use the local
standard day (UTC−6 at these stations), without daylight-saving shifts. The
daily product has no individual quality flags; NOAA does not calculate derived
values from erroneous raw inputs. `-99.000` moisture and `-9999.0` temperature
remain missing. No reason is invented for an individual missing reading.
Moisture may be suppressed near freezing, but daily mean temperature cannot
recover hourly freezing history. The cold-day count means daily mean soil
temperature ≤0°C, using its own reported-temperature denominator.

The display withholds additional out-of-range tokens outside 0–1 m³/m³ or
−50–60°C and preserves their original text. Datalogger version is text,
including NOAA's `-9.000` missing-version token. Medians, minima and maxima use
only reported values at the chosen depth, variable and calendar window. There
is no interpolation, cross-depth averaging or causal rainfall interpretation.

**Copy analysis link** preserves the selected station and measurement settings,
the inspected date, and whether the comparison is open.

Open **Compare two stations** to match the selected measurement and depth on
the same dates at Manhattan and Oakley. Both station medians and the median
daily difference use only dates with two valid readings. The difference is
the selected station minus the other station, calculated for each matching
date before taking the median. A date without a pair retains the original
reading states. The optional comparison loads the second verified snapshot
when opened. Its JSON download includes both sets of source fingerprints,
the selected window and depth, and the paired and unpaired daily observations.
The full-year view also shows a count and median difference for each calendar
month. The year median uses all paired daily differences in the selected
year. Months with zero paired readings have no median. The JSON includes the
same monthly results for the exported window.

## Paired soil reports and card lens

The Agriculture & soils collection includes one additional supporting lens,
**How do two soil stations differ?** It preserves the existing Soil Profile
and Harvest routes and the 34-perspective / 21-collection catalog. Its twelve
monthly marks are derived from the retained Manhattan-minus-Oakley moisture
comparison at 20 cm in 2025. The card states its observation year, depth,
native unit, paired denominator and November 26, 2026 source-capture date.
It is a retained historical comparison, not a live feed or an estimate for a
county, field or root zone.

`scripts/build-soil-pair-preview.mjs` checks both display byte lengths and
SHA-256 fingerprints, validates both complete snapshot schemas and computes
the same report adapter used by the interactive comparison. The build
regenerates the small preview; `--check` verifies it without writing. No new
data is fetched or admitted by this step.

After both selected station files verify, **Report the paired stations**
creates or queues a section in the existing free browser-local report studio.
The primary-only report remains available separately. A paired section keeps
the selected station order, year/month, depth, variable and inspection date,
both display fingerprints and both selected-year NOAA originals with their
individual capture clocks. Observation coverage is separate from retrieval.
The link reopens the comparison and checks the two display fingerprints;
changed or malformed fingerprint guards hold new paired report capture until
the user explicitly selects the current verified comparison. This does not
claim that the current file reproduces an older capture.

Full-year report figures show each month's median daily difference and a
complete twelve-row support table. A selected month shows its daily
differences, including gaps, and a one-row monthly support summary. The
whole-window paired medians and pair count stay in the scope. Monthly
medians use different date sets and are not averaged to obtain the annual
median. The report omits raw daily tokens and station coordinates; the
existing JSON download retains paired and unpaired daily readings. The JSON
and report now share `soilPairReceipt`, including review/source admission
PENDING and release UNRELEASED status.

For the retained default, independently recomputed using decimal source
tokens: 329 of 365 dates pair; Manhattan's paired median is 0.462 m³/m³,
Oakley's is 0.236 m³/m³, and the median **daily** difference is +0.213 m³/m³.
Subtracting the two medians gives a different statistic. At 50 cm in the
same year, only eight dates pair, all in December; the other eleven monthly
differences are unquantified. Missing does not become zero. A February 2024
50 cm temperature comparison has 19 paired dates out of 29 and a median
daily difference of +1.3°C in the Manhattan-minus-Oakley direction.

Focused verification covers source length/hash identity, independent
integer-token recomputation, station reversal, sparse/deep support, leap
months, reported zero versus missing, stale/malformed replay guards,
bounded report export/import and actual component handlers. Native browser
download dialogs are separate from model and handler checks. Local tests and
responsive preview evidence do not establish hosted deployment or admission.

## Reproduce the display

The preparation script uses only the Python standard library. Its fixed plan
has 20 official objects: six county CSVs, twelve soil station/year files, the
daily README and field headers. No custom URLs, redirects or credentials are
accepted. Transport reads have object, aggregate-size, timeout and deadline
bounds. Original source captures must remain outside the repository and public
directory. A new capture directory is required; existing captures are preserved.

```sh
python3 scripts/prepare-drought-and-soil.py --capture-dir /absolute/private/new-capture
python3 scripts/prepare-drought-and-soil.py --source-dir /absolute/private/new-capture
```

Preparation verifies source URL, byte count and SHA-256; checks the exact
28-column NOAA header; enforces station IDs, coordinates, real dates, unique
identities, complete calendars, all county FIPS, format, validity intervals,
percent bounds and cumulative ordering. Both families are validated before
display files are written. The original captures and their transport receipt
remain private; selected values and source metadata become content-hashed app
assets. These hashes are computed by KFM, not provider-issued signatures.

Browser readers enforce exact display length and SHA-256 before validating the
full schema. Reads time out even if a transport ignores cancellation. A station
switch clears old soil results, cancels obsolete work and disables stale export.
Soil CSV retains source tokens, reading states, settings, annual capture time,
source size and the requested NOAA citations. JSON retains provenance,
citations, coverage and methods. The UI adds the inspection date separately
from the analysis window.

## Evidence boundaries

These are provider-context display overlays, with review/source admission
PENDING and release UNRELEASED. They do not activate the fixed-30-day governed
USCRN pipeline, admit new evidence, change map carriers or imply hosted
publication. The monorepo source, standalone application, preserved Site and
production host remain separate identities. A local build or preview is local
evidence only. The monorepo mirror retains its own immutable receipt lineage; these standalone
root files do not modify that mirror or its private Site.

Meaningful verification covers scientific denominators, weekly run boundaries,
exclusive categories, schema identity, raw-token preservation, source integrity,
stalled/failed reads, stale UI completion, exports and responsive browser use.
