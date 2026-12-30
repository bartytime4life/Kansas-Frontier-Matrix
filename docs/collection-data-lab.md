# Connected collection metadata and record lab

The Data library links all 186 recovered collections to source metadata,
field roles, related collections, research questions and the record lab at
`/data-library?show=close` (once `/data-lab`). Search includes topics and field names. The machine-readable
`/api/collection-metadata` catalog also describes the existing map layers and
all 22 public relay datasets, including the retained NWM geometry/version hold.
An optional `collection` query selects one known collection; arbitrary table,
SQL and private-store inputs are rejected.

Ten research bundles connect water, weather, infrastructure, historical places,
ecology, geology, communities, environmental records and prepared observations.
Bundles open up to six existing geometry layers together and expose the complete
collection list. Questions are research starting points. They establish neither
causation nor verified row joins. Earthquakes, dams, parks and historical public
lands now carry their previously missed topic memberships.

## Actual record analysis

Loading a collection reads at most five seek pages, at most 250 records, through
the existing bounded archive reader. The response limit, two-reader queue,
cancellation, retained source dates and stale-cache indications remain intact.
The lab labels this as the first identity-ordered records, with unknown collection
totals. It does not describe the sample as representative or statewide coverage.

The profile reports field completeness, eligible numeric values, stored-geometry
availability, returned source IDs, URLs and file digests. Zero stays a value;
nulls, absent fields and blanks stay missing. Numeric identifiers, dates,
coordinates and quality flags are not measurement fields. Measurement units,
parameter identifiers and quality qualifiers form separate summary groups.
Original fill codes and censored values are not silently normalized. A field
summary includes at most twelve groups and explicitly counts additional groups.
The measurement explorer lists every eligible context in the loaded sample,
with a search for units, parameters, methods and qualifiers and a record count
for each choice. Searching keeps the current chart and range selected; choosing
another context clears its range. A selected context beyond the twelve-group
overview is retained when its lab bundle is downloaded and reopened. The same
250-record read limit and exact unit/context grouping apply. The complete loaded
source rows remain in the JSON export.

One field and one measurement context can be exported as a GeoJSON layer.
It uses validated longitude/latitude XY geometry, with no geocoding, reprojection
or unit conversion. Source geometry remains unchanged in the record export.
Other contexts, nonnumeric values and missing/invalid geometries are counted
as omissions. Empty layer downloads are disabled.

The research brief includes the question, measured sample scope, recorded value
ranges, example source-time fields, retrieval times, source lineage, exact record
identities and interpretation limits. It and the lab bundle are free downloads.

## Legacy bridge codes and inspection clocks

The legacy National Bridge Inventory collection documents 103 of its 147 retained
fields using the [FHWA Coding Guide](https://www.fhwa.dot.gov/bridge/mtguide.pdf),
applicable revisions and the [ASCII record format](https://www.fhwa.dot.gov/bridge/nbi/format.cfm).
These are legacy format definitions, separate from the newer SNBI specification
and from the edition, accuracy or currency of any individual archived record.
Undocumented fields retain their explicit unknowns.

The classification expansion covers route classes and identifiers, agency types,
service and construction categories, deck systems, network flags, historical
designations and source-era operation/inspection context. These labels remain
metadata when they contain only digits. Numeric-looking feature names and
location descriptions also remain text. Proposed-work categories and their cost
estimate year do not establish that work occurred. Ownership and submitter codes
are distinct, and no identifier is completed or joined automatically.

Item-specific tables stay separate: main-span construction does not use the
approach-only mixed code; combined approach code `000` needs both retained
segments to interpret applicability. The posted guide retires former item 6B
to blank, so historical nonblank values do not become a current critical-facility
flag. Scour codes have their own applicability/unknown categories and a
[2001 revision](https://www.fhwa.dot.gov/engineering/hydraulics/policymemo/revguide.cfm);
an archived code does not establish present scour status. Unverified historical
CAT/admin aliases and physical units remain explicitly undocumented.

Condition and appraisal ratings, design-load classes, rating-method codes and
critical-feature inspection flags are categories or quality metadata. Numeric
codes stay out of measurement averages, range charts and measurement layers.
Channel, culvert and bridge-component tables retain their different meanings.
Unknown codes and original values remain literal. Design-load code meanings
changed with guide revisions; the dictionary exposes that ambiguity instead of
choosing a record's edition. Method codes do not assign units to the separate
operating/inventory rating-value columns.

Inspection clocks keep their recorded `MMYY` precision; no day or century is
filled in. The archive year, construction/reconstruction years, inspection dates
and retrieval timestamps describe different events. Provider state and structure
identifiers retain their original spelling and leading zeros. Capture-file/row
keys remain the stored record identity; repeated captures are not deduplicated.
Archived ratings and dates do not establish current bridge safety or a present
inspection decision. Field documentation establishes no AI review or approval.

Unversioned and v1 saved NBI investigations retain their original records, question,
source references and read receipts. A formerly measurable code selection resets
with a visible notice only after its exact old numeric context and range can be
reconstructed from the retained records. An explicit v1 file can reset only a
field that was still measurable in v1; it cannot authorize an obsolete chart of
the original 19 code fields. Compatible measurement views stay intact;
forged contexts and altered bins are rejected, and unknown dictionary revisions
cannot authorize a selection reset.
The complete context selector and existing record/export bounds remain intact.

### Span counts and encoded locations

Guide items 45 and 46 are main-unit and approach span counts. The lab accepts
nonnegative integers within their three/four-digit encodings, including padded
digit strings. Zero remains a value. Fractions, negative values and other invalid
encodings stay in the original records and are counted separately in the profile,
brief and layer omissions. Layer accounting checks context first, followed by
encoding, special source codes, numeric availability and geometry. Each row has
one outcome.

Each count retains its archive year, route relationship and respective
material/type fields as comparison context. Missing context is explicit `null`.
Repeated captures are retained; a mean describes loaded records, not unique
bridges or a total for the state. Unrelated fields retain their existing parser
and contexts. Physical dimensions, ratings and their sentinel rules are outside
this count-specific interpretation.

Raw items 16/17 encode angular components rather than decimal coordinates.
They stay out of measurement statistics and layers. Separate derived decimal
coordinates and stored geometry carry their normalization lineage without a new
conversion, inferred datum or accuracy claim. Field definitions are available in
the completeness table and all present documented fields accompany story briefs.

The v3 dictionary verifies obsolete longitude and approach-count selections from
null/v1/v2 bundles against their exact former generic numeric context and bins
before resetting the view. Records, questions and receipts are preserved. The
older 19-field and 49-field compatibility boundaries stay unchanged; main-unit
counts and already excluded coordinate fields gain no historical measurement
fallback. Current compatible views remain intact; unknown/current revisions do
not authorize obsolete selections.

### Skew and neighboring jurisdiction responsibility

Items 34 and 98B use two-digit whole numbers. The lab accepts digit strings
with or without a leading zero and whole numeric values within the field width.
The FHWA guide describes item 34 code `99` as major variation in skew across
substructure units. For item 98B, the guide also uses `99` to represent full
neighboring jurisdiction responsibility in a special case. The lab keeps both
`99` values in their original records and counts them separately from measured
angles and recorded funding shares. Both fields permit an actual zero.

Charts and layers group the eligible values by archive year and route
relationship. Funding shares also keep the neighboring jurisdiction code in
the context. Missing context is shown as not supplied. The field definitions
and brief explain the codes even when a sample contains only excluded values.

The v4 dictionary can clear a saved skew or funding-share chart from an
unversioned or v1–v3 bundle after reconstructing its exact prior generic
context and range. The records, question and read receipts reopen with a
notice, and the user can select a chart under the current definitions.
Earlier field-specific compatibility limits still apply.

### Lane counts and archived traffic

Items 28A and 28B describe highway lanes on and under the structure. The
under-structure count covers all inventoried routes in an on-route record and
only the selected route in an under-route record. Keep record and service
contexts separate to avoid summing overlapping counts. Zero is eligible.

Item 29 records average daily traffic in vehicles per day, including trucks.
Item 30 supplies its traffic year. Closed records can carry the pre-closure
count. Item 109 records a percentage of the item 29 traffic and may use a
road-class estimate. A blank truck share stays missing. Item 114 is the
inventory route forecast in vehicles per day for the year in item 115.

These fields use the guide's two- or six-digit integer widths. The lab accepts
zero-padded values and retains the original encoded records. Charts and layers
preserve archive year, route relationship and the field's traffic year, forecast
year, service class or archived status where applicable. Missing context remains
visible as not supplied.

The v5 dictionary restores records and questions from a null or v1–v4 bundle
with an obsolete traffic chart after verifying its exact earlier context and
range. The user can choose a new traffic context after reopening the bundle.

## Documented FAA fields

The FAA obstacle collection now has definitions for all 31 archived fields.
The [FAA daily format manual, May 21, 2026](https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/DailyDOF/media/DDOF_README_05-21-2026.pdf)
defines heights in feet and the horizontal/vertical tolerance codes. Accuracy
categories stay out of numeric distributions. AGL and AMSL references and FAA
verification/accuracy categories remain separate in height summary groups and
measurement layers. Unknown codes and original values are retained.

The [FAA FAQ](https://www.faa.gov/air_traffic/flight_info/aeronav/obst_data/odtfaqs/)
explains that quantity can represent an array at a single point. The provider
action date is identified as `YYYYDDD`, not interpreted as a construction or
observation date. KFM-derived coordinates and keys cite the pinned normalizer.
Documentation edition and source-document fingerprint are distinct from the
captured record's edition, retrieval time and AI review credit.

The library dictionary, metadata API, lab JSON, story brief and GeoJSON exports
carry these definitions and their source references. Other collections retain
their explicit unknowns. Previously saved FAA bundles reopen their unchanged
records and question; an obsolete measurement context is reset with a visible
notice. New bundles retain their documented context and dictionary revision.

## Documented USGS water fields

Daily values, field measurements and peaks have sourced definitions for all 54
archived fields, checked against the USGS JSON schemas for
[daily](https://api.waterdata.usgs.gov/ogcapi/v1/collections/daily/schema?f=json),
[field measurements](https://api.waterdata.usgs.gov/ogcapi/v1/collections/field-measurements/schema?f=json)
and [peaks](https://api.waterdata.usgs.gov/ogcapi/v1/collections/peaks/schema?f=json).
The recorded schema fingerprints describe the documentation snapshots, not the
edition or approval of an archived observation.

The value field names `unit_of_measure` as its per-record unit source. Missing
units remain unknown. Field summaries distinguish observing procedures,
sublocations, agencies, control conditions and ratings, in addition to parameter,
reading type, datum, approval and qualifiers. Peak comparison start years stay
separate, and `peak_since` is a time field rather than a numeric measurement.
Water year, calendar year, partial peak dates, observation time, provider refresh
and archive retrieval time retain their different meanings. No unit conversion,
date completion or AI review is inferred.

Earlier pooled field/peak bundles retain their records and question and show a
selection-reset notice. Compatible daily selections remain intact. New documented
contexts reopen exactly; altered contexts are rejected. Exports carry unit sources,
field definitions and citations. Map derivatives use per-row units when stored
geometry is available; this change does not fabricate missing map geometry.

## Water-quality sample context

The water-quality dictionaries document all 183 archived USGS WQX 3.0 sample
fields and all 49 archived legacy WQP result fields, with explicit provider
column aliases and source references. The library, metadata API and Record Lab
show documented-field counts. Complete field-definition coverage describes this
captured column set; it does not establish complete records, geographic or time
coverage, source accuracy, rights, approval or AI review.

Definitions cite the [WQP result guide](https://www.waterqualitydata.us/portal_userguide/),
[EPA WQX 3.0 outbound schema](https://www.epa.gov/system/files/other-files/2025-07/schema_outbound_wqx3.0.csv)
and pinned KFM capture mappings. EPA schema/profile snapshots were rechecked on
November 27 and matched the earlier fingerprints. Documentation versions are
separate from data editions. The legacy WQP column subset does not retain
chemical speciation or depth-reference fields and does not establish USGS
coverage after March 11, 2024; the USGS capture uses its separate WQX 3.0 profile.

Provider identities, attachment references, namespaces, plan and accreditation
flags, preparation/dilution metadata, statistical sample sizes and comments stay
out of measurement summaries even when their stored text looks numeric. Project
plan approval and laboratory accreditation are provider metadata; neither means
that an individual result is accepted by KFM or reviewed by AI. Attachment
references remain metadata, without fetching or admitting their content.

Activity, top and bottom depths use their own recorded units and the captured
activity depth/altitude reference. A depth below water surface stays separate
from a position relative to land surface; missing references remain explicitly
unknown. Result depths retain their separate result-reference field. Biological
group counts and weights distinguish taxa, tissue, sample media, intent,
fractions and unidentified-species identifiers within a recorded genus; group
weights use their own recorded weight unit. Coordinate fields
retain separate original/standardized datum references and are not measurement
statistics. This dictionary does not select coordinates or create geometry.

Reported results remain separate from analytical detection/quantitation limits
and regulatory thresholds. Limit A/B are not interpreted as lower/upper bounds.
Each measurement uses its own recorded unit; no conversion or missing unit is
inferred. Result contexts distinguish chemical forms, tissue/taxon, collection
methods, laboratories, analytical methods and limits. Limit summaries retain
the result's analytical context and their own type and unit, while allowing
different numeric limits to be described together. Matching groups do not
establish compatible sampling designs or scientific comparability.

Censored text stays literal. Numeric summaries describe reported numbers within
their recorded contexts, including numbers qualified as nondetects; they do not
establish verified detections. No nondetect-to-zero substitution, chemical
equivalence, threshold exceedance, health conclusion or compliance classification
is made. Sampling dates/times/zones, analysis clocks, laboratory preparation
clocks, provider changes and archive retrieval remain distinct. The first-page
250-record bound, twelve-group summary and all-record JSON export remain intact.
Units stay visible above the chart; full recorded context expands on demand.

Pre-dictionary investigations retain the existing selection-reset behavior.
Known USGS v1 files retain compatible selections; changed selections are checked
against frozen v1 rules before resetting with a visible notice. USGS v2 biology
views also retain compatible selections. When an identifier changes an old
biology context, the retained rows must reproduce its exact v2 context and range
before the view resets with a notice. Original rows,
question, read receipts and provenance are preserved. New v3 files reopen their
current selected context exactly. Imported profiles are recomputed; altered or
unknown revisions do not authorize a legacy upgrade. Legacy WQP keeps its v1
dictionary. This curation adds no source admission, native-store write, source-data
AI review credit or public deployment.

## Station and series context

The station and series dictionaries document all 50 archived fields using the
USGS [combined metadata](https://api.waterdata.usgs.gov/ogcapi/v1/collections/combined-metadata/schema?f=json),
[monitoring-location](https://api.waterdata.usgs.gov/ogcapi/v1/collections/monitoring-locations/schema?f=json)
and [time-series](https://api.waterdata.usgs.gov/ogcapi/v1/collections/time-series-metadata/schema?f=json)
schemas, the [site-unit reference](https://waterservices.usgs.gov/docs/site-service/site-service-details/)
and the pinned KFM field mapping. Aliases identify provider names such as `id`,
`primary`, `begin` and `end`. Altitude uses each row's vertical datum, with unknown
references left unknown; depths and drainage areas retain documented units.
Original horizontal datum and station timezone metadata do not trigger coordinate
or observation-clock conversions. Period boundaries may contain gaps or lag new
observations. Flags and operational thresholds remain metadata.

**Station and series context** links five USGS collections through twelve
documented comparison plans. They expose provider-key namespaces and checks for
captured versions, parameters, units, datums and periods. They do not execute a
record join or choose a current metadata version. Field-measurement series IDs
are kept separate from the daily/peak series namespace.

The lab and brief distinguish provider identity from capture-file/row identity.
Loaded-sample counts expose repeated provider identities and missing keys while
retaining every original row. These counts are not deduplicated station totals.
The metadata API and JSON/story exports carry the same plans and counts. Older
station/series bundles keep their records and question, with an explicit notice
when a former measurement selection now has documented units or metadata roles.

## Connect observations to metadata records

After loading daily values, field measurements or peaks, use **Connect station
and series records** to load a metadata sample or attach a saved station/series
lab JSON. Each sample retains the existing five-page, 250-record bound. Station
keys match exactly on `monitoring_location_id`. Daily/peak series match
`time_series_id` only within their documented `data_type`; field-measurement
series cannot use this captured metadata namespace.

The lab shows observations with one match, multiple metadata records, no match
in the sample or a missing key. Repeated captures remain separate. Shared series
station, parameter, statistic and unit fields are checked for conflicts and
missing values. A matching identifier does not establish the applicable capture
version, metadata period, datum, method or observation quality. No field is
filled, overwritten, converted or chosen as current. These are browser-local
identity links over loaded records, not a whole-archive or temporal join.

Use the filter and **Inspect matches and source records** to review up to twenty
observations and five matches per observation. The JSON keeps every original
observation, metadata row, read receipt and computed link. The story brief records
match counts, exclusions and comparison limits. Downloaded bundles reopen both
context samples and recompute the links; imported profiles and match counts are
never taken as verified results. Metadata files remain user-supplied evidence.

Only one station and one series sample can be attached. The existing 8 MB JSON
limit also applies to combined exports; an oversized export fails visibly without
dropping records. Nested, duplicate, unrelated or malformed context bundles are
rejected. A cancelled or failed metadata read retains the previous sample.
Loading a new observation sample clears its context attachments; changing the
question or measurement view preserves them. These controls add no server query
parameters, native-store writes, source admission or AI review credits.

## Verify a candidate against the live archive

`scripts/verify-record-context-live.mjs` exercises the three water-observation
workflows against actual public archive replies. Build and run the current
checkout on a loopback origin, then use an empty output directory outside this
application checkout. Replace the output path in this example:

```sh
node scripts/verify-record-context-live.mjs \
  --candidate=http://127.0.0.1:8797 \
  --output=/absolute/path/outside-checkout/new-verification
```

The script starts an isolated Chrome profile; `--chrome=PATH` selects another
installed Chrome executable. It checks the candidate's application fingerprint
against this checkout before reading data. A separate Chrome tab reads only the
existing public USGS daily, field, peak, station and series archive pages at
`https://kansasfrontiermatrix.com`. Browser interception carries those exact
responses to the local candidate. This verifies the local UI with real archive
reads without configuring another relay, copying signing keys or deploying code.
Candidate and public build identities remain separate in `verification.json`.

The check compares exported observations and metadata with the actual replies,
verifies every linked identity and series namespace, reopens combined bundles,
and checks desktop/phone layout. It injects cancellation and an unavailable
response only in the candidate browser, checking that prior context survives.
The gateway, worker and production settings remain untouched. Response hashes,
source records, cache states, timestamps, exports and screenshots stay in the
chosen output directory; cached replies are counted separately from live reads.
Missing or unknown cache claims fail verification rather than being counted as
cached or live evidence.
Only the named lab JSON and story Markdown count as exports; additional browser
artifacts are retained and listed separately, without substituting for either file.
The tool refuses unrelated routes/parameters, in-source output and nonempty
output directories. Output artifacts are local verification evidence, not a
source admission, AI review, whole-archive audit or deployment record.

**Reopen a saved lab bundle** reads the file in the browser and restores its
record sample, question, field, context and selected interval where present.
Older JSON downloads reopen their record sample and question. The app checks
record identities, bounds and any saved interval before replacing the current
view. Opening a file makes no archive request. Subsequent exports identify
the file as their input and qualify its supplied source descriptions.

The method is deterministic browser computation. These outputs do not establish
AI review, approval, release or publication. Private intake review credits and
the original data remain unchanged. Unknown definitions, rights, units, CRS,
coverage and review metadata are explicit rather than guessed.

## Local verification and delivery

Run `node --test tests/collection-integration.test.mjs tests/recovered-records.test.mjs
tests/archive-layers.test.mjs`, TypeScript, targeted ESLint and the production
build. Local operational records retain the prior unpublished-source baseline and
real-relay browser checks. The PR carries these additions onto the current
hosted-app branch, preserving its text search, freshness display, record
comparison, URL filters and focus behavior. Topic membership is updated in the
existing shared recovered-topics module.
Do not infer production deployment from a local build or preview. The existing
GoDaddy composition and original Sites preservation rules still apply.

The second inspection added the missing OSM place/building research bundle,
quality-separated statistics, explicit XY-derivative labeling, source-time
examples in briefs, and reliable navigation between collection selections.
