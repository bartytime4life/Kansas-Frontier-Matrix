# Kansas Record — applied investigation reports and source reconciliation

**December 7, 2026 (Central time) · local candidate, not published**

This pass continues the [34-perspective, 21-collection candidate](kansas-record-source-figures-20261206.md).
The decision was to strengthen the real research-to-report workflow instead
of multiplying card entry points.

## Preserve the correct hosted application

The public read of `https://kansasfrontiermatrix.com/api/build` on this pass
reported application `urdng3v1vk`, 1,494 input files and digest
`sha256:ddbe6a745297deeeb03cb4bea27ed78346c7279961c0a0690a47fe0c173dbe0d`.
The exact digest was independently reproduced from a clean export of hosted
commit `e64ae4174cb39410a9542ff69e02910aeed917c2`. The public atlas still
showed the older catalogue and did not serve `/api/research-records`.

The earlier unpublished candidate at `b7112cf` was saved as a patch, checked
in reverse against the original worktree, and fast-forwarded to the verified
hosted base with no overlapping changes. This retained the new terrain
startup/preview, satellite products and production fixes.

During verification, the same hosted branch advanced to
`3adb330d869963024b8682321547eddaf088c9d8`, adding the new satellite imagery
library and science-directory link; the public build still matched
`e64ae41`. The laboratory candidate on `e64ae41` was separately saved as
a patch, then fast-forwarded to `3adb330` after verifying that the 19
additional changed paths did not overlap the laboratory edits. The
pending satellite work is retained rather than rolled back.

No original private Site, publication approval, credentials, provider
settings, stored records, or hosting configuration were changed. The
candidate is on the standalone hosted application branch lineage, not the
monorepo's unrelated main tree.

## Reports now describe the applied investigation

Previously, a dedicated guide's shared navigation only offered a report
made from its fixed catalogue overview. The new guide actions capture the
actual applied selection and its results, with bound source references.
Both a new editable draft and an attachment to an existing draft are
available next to the guide's original CSV and receipt exports.

The 15 guide adapters are deliberately scoped:

| Guide | Captured analysis or document |
|---|---|
| River Flow | Applied paired gauges, period, requested frequency, threshold, matched-day denominator, threshold counts and shares |
| Tornado Season | Applied year/month/period; reported tracks and distinct tornado dates |
| Earthquake Catalog | Applied complete periods and magnitude threshold; record rate and recorded depth support |
| Heat & Rain | Applied station/calendar/weather view and thresholds; qualified daily measurements or monthly threshold counts |
| County Drought | Applied two counties, years, severity and area threshold; observed/missing assessments and threshold counts |
| Soil Profile | Applied primary station, calendar, variable and selected depth; per-depth median, min/max and reporting support |
| Daily Air Quality | Applied reporting county, calendar and AQI threshold; daily values or monthly reported threshold counts and support |
| Sunlight & Sky | Applied two modeled query points and calendar; paired all-sky difference and paired denominators |
| Terrain & vegetation | **Only** when the validated NEON pilot is present: selected metric distribution summaries and actual provider-file identities, with review pending |
| Boom & Ghost Towns | Applied event year/all-record view; recorded opening/closure counts, not settlement or population |
| 2012 Drought Replay | Exact selected assessment interval; seven daily gauge positions and the separate county severity-area values |
| Water Chemistry | Applied sample-period, detection and concentration-range filter; conditional quantified medians and non-detect counts |
| Newspaper Pulse | Applied OCR words, fixed editions, inspected issue and page-hit denominators |
| Kansas Then & Now | Source edition identities and applied comparison presentation; no quantitative change claim |
| Historic Places · Fort Larned | Chosen archival photograph, exact local photo fingerprint, survey identity and original source link |

The actual daily/station source hashes are from the verified selection,
not the default card. The browser loader surfaces the computed snapshot
hash for the three snapshot-backed guides. The build also checks all
three archival photographs and both aerial previews against their
recorded fingerprints. Reports retain native units, zero, missingness,
method and limited support. They do not carry raw map geometry, exact
sample coordinates, event IDs or private records.

Weather event-run and corn-degree-day captures were subsequently added as
separate, explicitly scoped actions; see [weather study reports](weather-study-reports-20261208.md).
Optional winter-wheat and secondary soil
studies have their own existing model/export boundaries; the main-guide
attachments do not claim to include those separate analyses. NEON remains
held until its real validated provider receipt arrives, with independent
regional ground context still available and accurately labelled.

The existing snapshot-modal report now adds a quantified distribution
and min/median/mean/max/support table when a measurement is selected.
Supported settings are linked to the exact snapshot digest using the
existing bounded replay token, without embedding an individual record ID.
For guide pages with existing query-state contracts, the report's
**Reopen applied view** URL is generated only from named supported
controls. For document/OCR/filter views without a replay contract,
settings remain explicitly documented rather than falsely claiming a
complete replay. No report is published or scientifically admitted.

## Validation

On the reconciled public base `e64ae41`: production build, TypeScript
check, 4,474 passing tests, 27 skipped, zero failures. The recheck caught
three stale test-fixture failures from the newly merged native terrain
startup/welcome changes; their inputs now use the real updated models and
dependencies. Runtime terrain/welcome source was not modified in fixing
these test fixtures.

On the built application, the Chromium research journey exercised all
34 original lens links, 21 collections, the offline-source retained
figure, period selection, report save and reload, bounded source table
projection, 14 actual guided report captures and the held NEON report.
The 390×844 native River Flow wheel/PageDown/End check also passed after
using an isolated local Chromium test configuration. The complete
three-viewport legacy scroll matrix was updated to point to the
consolidated canonical links, but was not run in full in this pass.

A self-contained sample report created from actual 2023 matched-gauge
data, screenshots, and the preserved tested patches are in
`/workspace/scratch/kfm-record-third-pass/`.

Before a separate authorized publication, recheck the latest hosted
branch and deployed application identity again; never roll back
concurrently merged work. Verify the candidate digest, source adapter
availability, and truthful live/provider/cache behavior after publication.

### Final checked candidate, including the pending satellite library

- Latest fetched hosted branch base: `3adb330d869963024b8682321547eddaf088c9d8`.
- Full production build and ordinary test command on that combined source:
  **4,488 passed, 27 skipped, zero failed** (4,515 tests). Npm's run log
  records exit 0. TypeScript and focused report-module lint passed.
- The full 34-perspective Chromium acceptance run passed again on this
  combined build. Clicking the saved river report's replay link on a
  390×844 viewport also reopened the actual 2023 applied gauge pair,
  250 ft³/s threshold, 10% frequency, and linear scale, with a ready
  analysis. No live Konza dataset was claimed.
- Local served application identity on the combined build matched all
  1,526 source input files exactly:
  `sha256:ad32f2b7f2ea0127cb42a70c2c976a98cfee6f2a55bcbeefaea11915195cf708`.
- The public readback continued to identify the older deployed
  `e64ae41` application. This pass did not push, deploy or change the
  existing public origin. The prepared candidate cannot be treated as
  live until a separate authorized publication and readback succeed.

### Pull request validation follow-up

The candidate was opened in [PR #6421](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6421)
against the hosted branch. Its first broader CI run identified two issues:
three added lint warnings exceeded the existing nine-warning budget, and
the new navigation strip pushed fixed-height guided reading areas below
the screen on portrait and short landscape viewports. The retained,
already-encoded archive images now explicitly use the existing native
preview convention. The browser test's message handler uses an explicit
conditional. Guided page roots with the report strip share document flow;
the atlas modal and unrelated workspaces retain their independent scroll
behavior.

The corrected production build, TypeScript check, repository lint gate
(`--max-warnings=9`, nine existing warnings and zero errors), 34-plate
reproducibility check, and full ordinary suite passed again (**4,488
passed, 27 skipped, zero failed**). All ten native labs scroll and
snapshot-recovery browser cases passed on the served candidate, including
every one of the 34 canonical perspectives and six workspace routes at
1440×900, 390×844, and 568×320. The independent research browser journey
also passed again, including the 14 available applied-report handoffs.

Corrected local served application input identity (1,526 files):
`sha256:b73f35e87f3dc1a6aab7dfc98b3ff3e72b6afd64c115c880ec4d025a8c54476e`.
The pull request is not a public deployment or source-admission approval.
