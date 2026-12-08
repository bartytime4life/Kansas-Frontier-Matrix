# Kansas Record — second-pass source figures and consolidation

> Continued by [the applied investigation report and reconciliation pass](kansas-record-applied-reports-20261207.md), including selected-source fingerprints, repeatable views and preservation of newer hosted work.

**Candidate only · December 6, 2026 (Central time)**

This continues [the earlier renewal](kansas-record-renewal-20261206.md) in the
standalone public GoDaddy Node composition, not a different Site or the
monorepo's main branch. The original GoDaddy source baseline remains
`b7112cf8f28e3414e75cb3f3a0e0a56d06f5ec99`; this candidate retains the earlier
unpublished changes. Nothing in this pass publishes a Site, changes
credentials, admits held data, changes a database, or updates hosting.

## Coverage and navigation

- All **34 original perspectives** still have a canonical working route.
  The homepage and research atlas use **21 collections**, consolidated by
  topic; each member retains its own provider, method, units, dates, chart and
  destination. Search includes secondary members. Analysis/report handoffs
  retain their selection. The original snapshot view and sharing contracts
  remain intact.
- 34 source-derived plates: 23 existing source-backed plates, 10 newly
  populated archive/provider-context figures and one independent regional
  terrain context plate. Two plates are archival photographs/aerial imagery.
  No source-held illustration is displayed as a record. Existing snapshot
  data retain their source hash and date.
- Source study desks retain a named, dated source-context figure before
  trying the current connection. Newly fetched rows are checked, displayed
  separately, and can be filtered and analyzed in multiple views. No live
  success is claimed from a retained figure.
- Fixed a browser-confirmed same-route navigation failure: related study
  links now navigate natively when changing the source desk query, rather
  than leaving the previous mounted study visible under the new URL.
- Reports retain the chosen figure, method, exact age bounds and units,
  source receipt, original read link and safe projection fingerprint.
  They remain local, editable drafts with free HTML, Markdown and JSON
  export. No claim of scientific review or publication.

## New source reads for the missing figures

The capture pass used read-only public requests on December 6, 2026 CST
(December 7 UTC). The archive response clock and capture clock are retained
separately. Capture inputs are sanitized before figure preparation. The
artifact `app/labs/source-overviews.json` contains only chart positions,
scope, method, receipts and fingerprints — not original archive payloads.
`scripts/prepare-record-source-overviews.mjs` recreates the artifact from an
operator-verified sanitized capture; `scripts/build-record-previews.mjs`
recreates all 34 card plates and checks exact snapshot bytes for bundled labs.

| Study | Verified scope | New figure / related tool |
|---|---|---|
| Deep Time & Fossils | Four independent PBDB state=Kansas, cc=US, named-period queries; 20 returned collections each | Reported age envelopes, four-period explorer, separate archive rows |
| Inland Sea | First 20 Kansas Cretaceous PBDB collections | Collection age intervals; occurrence-record counts |
| Ice Age to Prairie | First 20 archive dataset metadata rows | Separate age-unit ranges; types; linked radiocarbon age/error view |
| Iron Horse | Fixed central-Kansas spatial window; first 20 returned Kansas-labelled segment rows | Individual reported segment lengths, dates; no geometry or total system miles |
| Shifting Lines | 20 public archive chronology rows | Recorded starts/ends by decade |
| Treaty Lands | 20 source compilation rows | Recorded cession dates by decade; no sovereignty or land-title inference |
| Kansans | 20 archived public officeholder rows; separate 20 term rows | Recorded service starts, term counts, chambers |
| Black Gold | 20 reporting rows | Record counts by month/product, not oil or gas amounts |
| Harvest | 20 statistical archive rows | Commodity, year and native-unit counts, not pooled crop quantities |
| Species | GBIF Kansas state label, broad Plantae/Animalia, year facets 2020–2025 only | Separate year-count charts, no exact occurrence sites or abundance inference |
| Terrain & vegetation | Pinned USGS 3DEP regional ground view, exact file SHA-256 | Row 49 elevation profile. Explicitly **not** the separate pending Konza NEON canopy dataset. |

The raw railroad archive's first page did not select Kansas (all 20
returned source state labels were Missouri). The fixed regional spatial
query was separately verified against the actual public route; it returned
20 Kansas-labelled segments. Its query is not caller-defined, and the
projection uses only its named Kansas record fields; pagination is bounded.

The Deep Time envelope is derived from the minimum younger/maximum older
returned source bound in each selection, not a period boundary or a
continuous geological history:

| Selection | Younger bound (Ma) | Older bound (Ma) |
|---|---:|---:|
| Carboniferous | 298.9 | 358.86 |
| Permian | 286 | 298.9 |
| Cretaceous | 100.5 | 113.2 |
| Quaternary | 0.21 | 2.58 |

The two GBIF provider selections returned reconciled facet sums of 79,085
plant occurrence records and 4,878,749 animal occurrence records. Those
are **indexed record counts**, not numbers of organisms or population trends.
No sample coordinates, taxon drill-downs, sensitive locations or personal
metadata enter the retained figures.

The regional DEM is derived from the existing pinned
`public/data/terrain/kansas-ground-overview-v1.json`; its checked file
fingerprint is
`6bfde1777a0895321d62b6e02d6ae8d801601b39ad27cf6d04c78cf3a4f7cf88`.
It retains USGS provider attribution, resampling scope, and pending review.
No genuine Konza canopy figure was fabricated when that provider receipt
was unavailable.

## Inventory (every original perspective)

| Collection | Perspective | Source figure | Route |
|---|---|---|---|
| Deep Time & Fossils | Deep Time & Fossils (archive) | Age envelopes of four Kansas fossil selections · Ma before present | `/labs/source-records?study=deep-time-column` |
| Deep Time & Fossils | Inland Sea (provider) | Reported collection age intervals · Ma before present | `/labs/source-records?study=inland-sea` |
| Ice Age to Prairie | Ice Age to Prairie (archive) | Reported dataset age ranges · Radiocarbon years BP | `/labs/source-records?study=ice-age-prairie` |
| Transportation & infrastructure | Iron Horse, 1861–1911 (archive) | Reported segment lengths · source miles | `/labs/source-records?study=iron-horse` |
| Transportation & infrastructure | Built Kansas (snapshot) | Inventory rows by built decade · records | `/labs?story=built-kansas` |
| Boom & Ghost Towns | Boom & Ghost Towns (guided) | Recorded office openings · records | `/labs/ghost-towns` |
| Boundaries & treaty history | Shifting Lines (archive) | Recorded starts by decade · source records | `/labs/source-records?study=shifting-lines` |
| Boundaries & treaty history | Treaty Lands (archive) | Recorded cession dates by decade · source records | `/labs/source-records?study=treaty-lands` |
| Historic Places · Fort Larned | Historic Places · Fort Larned (guided) | HABS survey photograph | `/labs/fort-larned` |
| Kansans | Kansans (archive) | Recorded Kansas service starts by decade · source records | `/labs/source-records?study=kansans` |
| Counties & communities | County Pulse (snapshot) | Largest 2025 county estimates · people | `/labs?story=census-mosaic` |
| Counties & communities | County Conditions (snapshot) | Median age · Sedgwick County · years | `/labs?story=county-conditions` |
| Climate & weather observations | Climate Stripes (snapshot) | Annual temperature · °F | `/labs?story=climate-stripes` |
| Climate & weather observations | Heat & Rain Lab (guided) | Reported days ≥ 32.2°C · days | `/labs/heat-and-rain` |
| Rivers, flow & chemistry | River Memory (snapshot) | Recent reported daily means · ft³/s | `/labs?story=river-memory` |
| Rivers, flow & chemistry | River Flow Lab (guided) | Reported days by gauge · records | `/labs/river-flow` |
| Rivers, flow & chemistry | Water Chemistry (guided) | Median quantified nitrate · mg/L as N | `/labs/water-chemistry` |
| Tornado record | Tornado Tracks (snapshot) | Reported tracks by decade · records | `/labs?story=tornado-tracks` |
| Tornado record | Tornado Season Lab (guided) | Reported tracks by month · records | `/labs/tornado-season` |
| Earthquake record | Shaking Ground (snapshot) | Catalogued events by year · records | `/labs?story=shaking-ground` |
| Earthquake record | Earthquake Catalog Lab (guided) | Recorded magnitude thresholds · records at or above | `/labs/earthquakes` |
| Energy & resources | Black Gold (archive) | Reported production records by month · source records | `/labs/source-records?study=black-gold` |
| Energy & resources | Energy Shift (snapshot) | Biomass consumption · billion Btu | `/labs?story=energy-shift` |
| Agriculture & soils | Harvest (archive) | Returned crop and commodity records · source records | `/labs/source-records?study=harvest` |
| Agriculture & soils | Soil Profile Lab (guided) | Mean daily soil moisture · 2025 · m³/m³ | `/labs/soil-profile` |
| Drought record | County Drought Lab (guided) | Weeks with D2+ area ≥ 20% · weekly assessments | `/labs/county-drought` |
| Drought record | 2012 Drought Replay (guided) | D2+ county area · % of county | `/labs/drought-replay` |
| Sunlight & Sky Lab | Sunlight & Sky Lab (guided) | Mean daily all-sky energy · kWh/m²/day | `/labs/sunlight-and-sky` |
| Terrain & vegetation | Terrain & vegetation (guided) | Regional west-to-east ground profile · m | `/labs/terrain` |
| Kansas Then & Now | Kansas Then & Now (guided) | Two aerial editions | `/labs/then-now` |
| Air quality record | Air Quality (snapshot) | 90th percentile daily AQI · AQI | `/labs?story=air-and-health` |
| Air quality record | Daily Air Quality Lab (guided) | Monitored days AQI >100 · days | `/labs/daily-air-quality` |
| Newspaper Pulse | Newspaper Pulse (guided) | Selected issue dates · issues | `/labs/newspaper-pulse` |
| Species | Species (provider) | Plantae · indexed occurrence records by year · occurrence records | `/labs/source-records?study=species` |

## Verification of the candidate

- Full production build and test run: **4,441 passed, 27 skipped, 0 failed**
  (4,468 tests); TypeScript no-emit check passed.
- Browser acceptance on built app: all 34 original links exactly once,
  21 families, search of secondary lenses, snapshot modal/keyboard/focus,
  old Deep Time route, retained figure during offline archive request,
  related-study navigation, period selector, retained interval report,
  projected current-source table and filter, pending report attachments,
  persistence, mobile atlas and homepage record sheet. Local unavailable
  sources were tested honestly, and current-source interaction used a
  controlled projected response for the browser case.
- All 39 original study and additional supporting/report routes returned
  HTTP 200 with complete HTML from the built loopback candidate.
- Regenerating retained overviews from the sanitized capture produced
  byte-identical SHA-256
  `12bbefef12cfcf5dc452e2ef5476208ec584e331e20a3307aa1637ad252e6bd2`;
  all 34 preview plates checked deterministically.
- Focused ESLint: no errors; two archival-image `<img>` advisory warnings.

Screenshots, a sanitized capture for reproducibility, and a self-contained
example research report are in the local workspace scratch results
`/workspace/scratch/kfm-record-renewal-2/`. They are not a hosted data release.
The public domain has not been changed by this local candidate.
