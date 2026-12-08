<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/tools-local_data-intake_studio-readme
title: Local intake studio operator
type: readme
version: v1.1
status: implementation-candidate
owners: ["@bartytime4life"]
created: 2026-11-06
updated: 2026-12-08
policy_label: public
owning_root: tools/
responsibility: Describe local photo and PDF preparation implementation.
truth_posture: CONFIRMED targeted local regressions; NEEDS VERIFICATION camera and browser acceptance; no admission or publication.
[/KFM_META_BLOCK_V2] -->

# Private KFM Studio operator

Use the [checkout check](../../../docs/installation.md#start-the-private-studio-on-linux) before launching a replacement. From a qualified repository root, run `./tools/local_data/intake_studio/start-local.sh`.
See the [setup, review and handoff runbook](../../../docs/runbooks/local-intake-studio.md).

This Linux loopback operator prepares private held proposals and can explicitly
send a saved ready review into private Working Data capture and indexing.
`handoff.py` preserves original bytes, review history and sharing holds using
the established capture and intake primitives. `intake_server.py` is the protected
entrypoint; `intake_backend.py` retains storage and review; `large_upload.py` keeps
resumable, chunk-verified upload sessions for files over 25 MiB (up to 2 GiB);
`intake_worker.py` performs
sandboxed extraction, and `local-web/` supplies the local client. The launcher is
on demand; it does not install packages, services or public routes.
`workspace.py` mounts the existing Working Data and read-only Library desks
inside the same sidebar and loopback origin when their roots are configured.

Owning root: `tools/`, following the adjacent local-data operators and desk.
No registry, contract, policy or proof authority lives here. Originals and state
remain outside Git. Tests live in `tests/local_data/test_intake_studio.py`.

## Acceptance & evidence

The same workspace now includes a private receipt-and-observation desk at
`/api/workspace/acceptance/page`. It imports the saved PR #5856 receipt without
changing original bytes or treating historical claims as new verification.
Its separate append-only ledger cannot change intake review, sensitivity,
source admission or publication. See the [local acceptance runbook](../../../docs/runbooks/local-acceptance-evidence.md)
for limits, evidence export, remaining acceptance checks and rollback.

The administrator's **Dataset evidence** inspector browses the existing
Working Data index in bounded read-only pages. Exact edition links in Research
and Working Data open the native capture, operator-review and Qwen receipt
projection, with unresolved evidence visible independently of routing status.
The Studio overview links directly to this inspector.

The **Intake originals & handoffs** section follows the existing private
upload/review history. An administrator can open it from the saved Intake
detail (file ID, original SHA-256 and current revision), an indexed Studio
capture (exact captured review digest), or an older software observation
(file ID only, explicitly a current pointer). Select a recorded handoff to
compare the native transfer receipt, saved review snapshot digest and exact
Working Data item. A corrected review never replaces an earlier captured
review. The verified return link leads to the dataset and applicable Qwen
evidence. No source admission, extraction, inference or publication is
performed by this inspection.

## Private accounts and recovery evidence

The supported server and launcher now require local Studio accounts. A one-time
local setup code creates the first owner; owner-managed admin/operator/viewer
roles protect both pages and APIs. The same navigation adds Backup & recovery
with recorded storage identities, seven evidence stages and display-only command
plans. No disk operations or public deployment are performed.

See the [accounts and recovery runbook](../../../docs/runbooks/private-studio-accounts-recovery.md)
for setup, threat boundary, backup requirements, remaining validation and safe
rollback. `intake_backend.py` is the preserved internal implementation, not a
supported anonymous server entrypoint. Do not launch it directly. The existing
hosted Sites and installed machines are not changed by this source candidate.

## Local administration and data workspace

`studio-admin.sh` (implemented by `studio_admin.py`) is the owner's local program
for passwords, accounts, sign-in lockouts and stopping Studio. It also records the
Working Data and Library roots in `~/.config/kfm-intake-studio/workspace.json`;
`workspace_config.py` validates that file and the launcher passes it to the server,
so held reviews can be sent to Working Data. See the
[administrator quick start](../../../docs/runbooks/private-studio-accounts-recovery.md#administrator-quick-start--local-admin-program).
Tests live in `tests/local_data/test_studio_admin.py`.

## Research

The Studio **Overview** starts with the questions the installed archive can
answer. `/api/workspace/research/overview` reports each Research view as
ready, partial or needing data. A view is ready when every table it reads
exists and each of its providers has a complete capture. Precipitation also
needs a complete 800 m monthly grid and a 1991–2020 monthly normal, each with
Kansas county statistics; daily, 4 km and annual grids do not count. Readiness describes
installed sources; a particular county or year can still lack observations.
Each card opens a curated example, or the local source directory when nothing
is installed. The module cards show inbox, Working Data, Library and recovery
counts, loaded in parallel so one unavailable source does not hide the others.

The drought chart marks the Kansas statewide value from the Drought Monitor's
state statistics, computed the same way as the county value. **Drought across
years** shows the county's annual mean from 2000 through the latest map, with
the statewide line. Only complete calendar years are ranked; selecting a year
opens it.

The air chart marks the share of all Kansas county-days above AQI 100, pooled
across every county with a valid daily AQI that month, and names how many
counties reported. The flood readout gives the Kansas total of flood and flash
flood event IDs under the county rules and the counties they name; the card
states the county's share of Kansas reports in the covered months. Both appear
in the monthly table and CSV. Statewide air is computed once per year and
archive version.

**Compare with** adds a second county for the same year. Its monthly drought,
precipitation departure, air and flood values appear as open purple circles on
the same scales, in each readout and in the monthly table, CSV and evidence
download; its annual drought appears on **Drought across years**, with
incomplete years marked. The comparison reuses the county answer, stays in the
URL, follows year changes and never blocks the selected county if it fails.

Each place-record inventory also reports the county's rank among all Kansas
counties, the statewide median and the largest county count. The statewide
counts use the same filters and distinct identifiers as the county query,
grouped once per archive version; a test checks that both agree for every
county. Counts reflect what each registry records, not population or area.

Each monthly chart reads out the exact value for a month by pointer, touch or
arrow keys. The county, river, water-sample and wheat tables download as CSV
with numeric columns; missing values stay empty and are not zero. The year
arrows step through the offered years and start reading a year as you point at
them.

Research responses are cached in the Studio process until the observations
database, Working Data index, county layer, bulk store or feed folders change.
The cache key uses each file's identity, size, modification time, SQLite change
counter and WAL file. Errors are not cached. The Research page keeps answers
for five minutes, so returning to a county, year or gauge does not query again.

Open **Research** in Studio when the Working Data root contains the Kansas
observations database and 2025 TIGER county layer. The county timeline places
weekly drought assessments, monitored EPA AQI and NOAA county-coded flood
reports on a shared calendar. The evidence download contains the original
source fingerprints, measurement rules and monthly coverage. Place records use
their own archive editions and document the geographic or provider keys that
connect them to the county.

The precipitation chart uses the latest retained 800 m PRISM all-networks
monthly grid for each calendar month and the corresponding 1991–2020 normal.
Both county means use cell centers inside the same Census county boundaries.
Departure requires equal valid-cell counts. The annual or year-to-date summary
sums consecutive paired months beginning in January, and the evidence includes
each selected grid edition and available Kansas capture receipt.

**Precipitation across years** adds each year's PRISM 800 m monthly county
means and compares the total with the sum of the 1991–2020 monthly normals for
the same months. A month counts only when its grid and normal cover the same
number of county cells. Only years with all 12 months are ranked (1 is the
wettest); a partial year shows its available months. Selecting a year opens it.

**Groundwater levels** reads depth to water (USGS parameter 72019, feet below
land surface) at the county's USGS groundwater sites. Each winter runs from
December through March, named for its January, because Kansas annual
water-level programs measure when irrigation pumping has eased; a well's winter
value is the median of its unqualified readings, and qualified readings (for
example pumping or dry) are counted and left out. A well picker charts one
well with deeper water drawn lower, and a Sen slope with a tie-corrected
Mann–Kendall test is estimated with at least 8 winters. The card counts wells
whose water table is falling or rising at the 5% level and gives the median
change, and **Download winter levels (CSV)** exports every well. The Overview
lists it as the question "Is the water table falling?".

**Air and floods across years** follows with two annual charts for the county.
The first is the share of reported days above AQI 100, with all monitored
Kansas counties pooled as a dark line. A year is complete when at least 75% of
its days report; the trend is the Sen slope of the complete years with a
two-sided, tie-corrected Mann–Kendall test and needs at least 8 of them. The
second counts flood and flash flood reports under the monthly rules, beside the
Kansas total; a year is complete when its Storm Events file covers January
through December. The card gives the county's share of Kansas reports over
complete years and estimates no flood trend, because reporting practice
changed. Both charts open a year when selected. The statewide pass is computed
once per archive version and reused by every county.

**River gauge** uses the primary USGS daily mean discharge series at a named
gauge within the selected county. The observation median requires a complete
month. The 1991–2020 reference uses only approved values from complete
same-calendar months at that gauge. The export pairs month-level flow with
the separate county PRISM precipitation summary, and records the contributing
daily values, qualifiers and source fingerprints.

Each complete month is also placed among the same month's complete 1991–2020
medians at that gauge (a tie counts half) and classed with the percentile bands
USGS uses for streamflow conditions: much below normal (below the 10th), below
normal (10th–24th), normal (25th–75th), above normal (76th–90th) and much above
normal (above the 90th). A month needs at least 10 reference years to be
classed. The chart strip, readout, table and CSV carry the percentile and the
class; the status line counts months in each class.

Below the months, **Flow across years** charts each complete calendar year's
mean of daily mean discharge at the gauge, from every retained year. A year
needs a value for every day; provisional days can enter a recent year and are
counted. The dashed line is the median of the complete 1991–2020 annual means
from approved values; each year shows its percent of that median and is
classed with the same percentile bands, again needing at least 10 reference
years. Selecting a year opens it with the same gauge. Calendar years match the
rest of the page; USGS also reports water years (October–September).

**Lowest 7-day flow** follows: each complete year's lowest mean of 7
consecutive daily values (dated by the window's last day), its percent of the
1991–2020 median 7-day low, the same condition classes, and the count of
zero-flow days. Windows stay inside the calendar year, and the view ranks
observed years only; it does not estimate design low flows such as 7Q10, which
USGS computes on climatic years with a frequency fit. **Download annual flow
(CSV)** exports both series for every year.

**Peak flows** charts the annual instantaneous peak discharge for every water
year (October–September) in the retained USGS peaks record at the gauge, with
gaps marked. Peaks are ranked from the largest, ties sharing a rank; the
observed-record return interval is (n + 1) / rank (Weibull plotting position).
This describes the record only and is not a Bulletin 17C flood-frequency
estimate. USGS qualification codes are decoded in the readout, peaks coded as
affected by regulation or diversion or as historic are counted, and a water
year with conflicting values is left out and named. **Download annual peaks
(CSV)** exports the ranked record.

**Rain, drought and flow** pairs each complete gauge year with the county's
complete PRISM year (precipitation as a percent of normal) and complete Drought
Monitor year (annual D2+ share). The chart shows flow and precipitation as
percents on one scale with drought as a shaded strip. Two Spearman rank
correlations follow, with average ranks for ties and a normal-approximation
p-value, each needing at least 10 paired years: precipitation with annual mean
flow, and drought with the 7-day low. The gauge drains land beyond the county,
so county values stand in for the basin, and reservoirs, irrigation and
groundwater pumping also shape flow; an association between years does not
show a cause.

**Water samples and same-day flow** adds routine USGS surface-water samples
from the local modern Samples archive. The first view covers turbidity, nitrate
as nitrogen, dissolved oxygen, specific conductance, ammonia and ammonium as
nitrogen, and orthophosphate as phosphorus. A match requires the same
monitoring-location identifier and calendar date. The view keeps sample
fractions, measurement units and methods distinct. Detection limits,
qualified values and missing flow stay visible in the table and export.

Below the year's samples, **Across years** summarizes the selected measurement
group at the same gauge for every retained year: the count of results, the
unqualified values, those below a detection limit, and the median (with at
least 4 unqualified values) and range. The trend is the Sen slope of the annual
medians with a two-sided, tie-corrected Mann–Kendall test. It is estimated only
with at least 8 annual medians and when no more than 10% of the results are
below a detection limit, and it does not adjust for streamflow or season.
Selecting a year opens it with the same measurement, and the annual summary
downloads as CSV.

The **Source directory** distinguishes registered SQL commands, actual state
records in Observations and Bulk data, and retained SQL archive folder names.
The observed count is the union of names found in state or folders, not a
count of captured editions. Unregistered observations and commands with no
observed state or folder can be filtered separately; each row shows the
configured storage target (if registered), the recorded state stores and
timestamps, and linked Research views whose declared prerequisites use that
feed. A mapped view does not establish that its other prerequisites are met.
The coverage disclosure distinguishes read, not present, no state table and
unavailable lanes. No observed entry in the inspected scope is not proof that
no data exists. Refresh sources rereads the local metadata snapshot only.
Related Working Data links filter the native index; the Library and native
non-SQL research kits are separate inventory scopes. Neither the directory nor
its timestamps establish source freshness, payload completeness, Qwen approval,
or public release. Related labs lead to the existing public KFM workspaces.
Research uses read-only SQLite connections and the Studio session. County and
year remain in the local URL for bookmarking.

**Wheat & spring drought** matches the annual NASS county winter-wheat survey
estimate to all March–May USDM weeks in the harvest year. A county appears in
the scatter plot when both measures are available. The table and export include
every county, harvested acres when reported, and the status of suppressed,
missing or conflicting values. The plot describes county-level associations
under the selected archive editions.

Choosing a county under **Inspect a county** opens its wheat history for every
retained harvest year: the survey yield, the Kansas county median, the county's
rank among counties with a reported yield, its yield relative to that median,
and the complete spring D2+ share. Suppressed, conflicting and missing
estimates remain gaps. When at least three years with both values fall on each
side, the card compares mean relative yield in drought and drought-free springs;
it describes the county's record, not a cause. Selecting a year compares every
county for that harvest, and the history downloads as CSV.

## Regression checks

The Studio, handoff and Workspace tests use temporary local accounts and real
cookie/CSRF validation. Fixtures lower only the password KDF cost; the supported
server, account gateway and production KDF configuration stay unchanged. The
strict no-network target exercises in-memory requests; separately run the
loopback cases in `test_intake_studio.py`, `test_intake_studio_integrity.py` and
`test_intake_studio_security.py` to cover the actual protected server, original
integrity and HTTP serialization. These synthetic checks do not qualify native
extraction, an installed service, a browser journey or private production data.

Fingerprint tests patch the owning `intake_backend` module while calling through
the supported `intake_server` facade, so changes to copied authentication,
recovery, workspace and Qwen files must alter the observed identity. Matching
launcher health must also declare `local-accounts-required`; an older or
unauthenticated process is preserved and refused.
