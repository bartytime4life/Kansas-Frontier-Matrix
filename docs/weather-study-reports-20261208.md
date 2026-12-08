# Weather study figures and report capture

The Heat & Rain lab has three distinct report scopes: the main daily/monthly
weather view, consecutive weather runs, and corn growing degree days (GDD).
They use the existing verified NOAA GHCN-Daily snapshots for Dodge City,
Wichita and Topeka, 2020–2025. The original station files were captured on
November 26, 2026; that capture date is not an observation date or a fresh
provider read. This change adds no data admission or live acquisition.

## Weather runs

The dedicated action captures the applied station, year/month, heat/wet
thresholds, event type, minimum run duration and display units. The figure
shows confirmed consecutive observation-day durations. The table includes
dates, duration, temperature extreme or quantified precipitation, and both
boundary reasons. Runs are ranked longest first, then earliest start.

A report includes at most the 20 longest runs across the full applied
selection, independently of the six-row table page on screen. It retains the
total qualifying-run count and the expected, eligible, unavailable and
threshold-matching observation-day counts. Its scope explicitly discloses the
cap. The unchanged events CSV/JSON contains the full run list.

Unavailable readings stop confirmation. Selection edges and unavailable
neighbors leave continuation unknown; a qualified nonmatching day records
an observed threshold failure. Eligible observations with no qualifying
run produce zero; no eligible observations produce an unavailable count.
Trace and partial-period precipitation do not extend wet runs. These are
descriptive station runs, not formal heatwaves, frost formation or damage,
storm/hazard classifications, drought, crop losses or forecasts.

## Corn growing degree days

The dedicated action captures the applied start/end dates, independently of
the main weather month and unsubmitted date-field edits. Both daily minimum
and maximum must be qualified. The existing method limits both to 10–30 °C,
averages them and subtracts the 10 °C base. The implementation retains integer
half-tenths through summation. Fahrenheit degree days multiply Celsius degree
days by 9/5, with no 32-degree offset.

The report and new JSON receipt include monthly values, expected/paired/
excluded daily coverage and complete-total, observed-subtotal or unavailable
status. No missing day is estimated. The existing CSV still carries the daily
values and qualification flags. Station thermal time does not establish
canopy conditions, planting date, crop stage, yield, field damage or forecasts.

Method references:

- [NOAA GHCN-Daily format and flags](https://www.ncei.noaa.gov/pub/data/ghcn/daily/readme.txt).
- [Kansas Mesonet degree-day tool](https://mesonet.k-state.edu/agriculture/degreedays/).
- [K-State Corn Production Handbook](https://bookstore.ksre.k-state.edu/pubs/C560.pdf), growing-degree-day convention.

Scholarly context also distinguishes station and canopy temperatures; it does
not establish a Kansas crop outcome. See
[Siebert, Ewert and Rezaei, 2014](https://scispace.com/papers/impact-of-heat-stress-on-crop-yield-on-the-importance-of-4bt0zoyiza?utm_source=chatgpt&utm_medium=tool).

## Cards, replay and provenance

Two supporting lenses belong to the existing Climate collection. Their
previews are deterministically derived from the retained Wichita snapshot,
not new stories or invented signals:

- 2025 maximum temperature ≥32.2 °C, minimum two days: 52 matching daily
  observations, nine qualifying runs covering 47 days; longest August 12–22,
  eleven confirmed days. All 365 maximum-temperature readings are eligible.
- April 1–October 31, 2025: 214/214 paired days, 2,410 °C·days
  (4,338 °F·days). Seven monthly bars retain their native values.

`scripts/build-weather-study-previews.mjs` checks the actual snapshot hash,
validates its calendar/source, derives both figures and creates fixed replay
links. `--check` verifies the committed metadata without changing it; builds
regenerate it from the same dated input, with no network refresh.

Replay links use a strict optional `reportStudy=events` or `reportStudy=corn`
alongside existing named weather controls. After successful source verification,
the guide reveals that asynchronously loaded study once. Later threshold or
date changes do not repeatedly move keyboard focus.

Every new report section carries the content-addressed display snapshot and
captured NOAA station-file fingerprints and links, source capture time,
method, coverage and applied controls. These are local byte fingerprints, not
NOAA-issued checksums. Report sections have distinct scope titles. HTML,
JSON and Markdown exports retain their values, methods and limitations.
Existing free, local-only draft, recovery, attachment and import behavior is
preserved. A personal report is not a governed release or publication.
