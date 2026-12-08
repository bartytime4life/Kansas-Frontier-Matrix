# Kansas Record — source desk continuity and native measurements

**December 7, 2026 Central time · December 8 UTC · hosted-branch candidate**

## Reconciled public delivery

The hosted parent is `5d8e6bbfe8623647d39c4dc06c001c1a254f9069`, the merge of
[PR #6438](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6438).
The public `/api/build` response for application `urdng3v1vk` now matches that
source's exact 1,534 application inputs:
`sha256:07b0a48f81ed01caec265d222e5c71bc350d0bfea9df239219f2f91a9780671d`.
The public atlas rendered **34 research perspectives in 21 collections**.
This corrects the earlier finding that the report and source-continuity
changes had not reached the public application. The public checkout did not
assert a clean source commit; the verified comparison is the input digest,
not a claimed deployment commit.

Read-only checks of the fixed public source desk endpoints (including the
new explicit Crossref choices) returned the following:

| Selection | Ready responses |
| --- | --- |
| Ten archive studies | 10/10, 20 returned positions each |
| Inland Sea and four fossil periods | 5/5, 20 returned positions each |
| Two broad GBIF year-facet selections | 2/2, six year positions each |
| Five automatic environmental literature topics | 5/5, four Crossref and one Europe PMC |
| Five explicit Crossref topics | 5/5, after two initial HTTP 503 responses |
| **Total** | **27/27 endpoint responses after retry** |

The two explicit failures were prairie and climate; their automatic choices
returned Crossref metadata. Both explicit requests subsequently succeeded.
The exact projected-receipt fingerprints could be independently recomputed
for 26 of the 27 selections from the inspection tool's extracted JSON.
Automatic fossil literature was returned as normalized paragraph/HTML text
rather than preserved JSON bytes; its exact integrity was inconclusive
through that extraction, not established to be an application failure.
The rendered source-desk fetch stopped before client hydration, so it did
not independently verify that browser result. Availability is a time-bound
check, not evidence of complete source coverage or a release approval.

## Remove duplicate upstream reads without mixing evidence

Previously the server keyed automatic and explicit literature requests
separately. An automatic Crossref success could therefore be followed by a
second upstream read for the identical explicit Crossref choice. The live
failures above motivated this repair; the precise production cause of their
HTTP 503 responses was not determined.

The cache and in-flight work are now keyed by the actual fixed index/period
query. Automatic and explicit requests reuse the same validated, projected
receipt. The requested index, fallback scope and fingerprint are rebound
without changing the provider, original query, rows or capture time. Explicit
Europe PMC never receives Crossref rows. A fresh successful primary, even a
genuine zero, takes precedence over an automatic alternate. A recently failed
primary is not repeatedly queried while the alternate is fresh. Independent
automatic waiters retain 5.5-second and 6.5-second budgets even when joining a
longer explicit provider read; a timed-out waiter does not cancel that shared
read. If neither index returns a current receipt, the newest still-valid
individual capture is labelled stale, without extending its 24-hour retention.
The Inland Sea and Cretaceous-period lenses also reuse one fixed PBDB capture;
their study identity, selection, limitations and receipt fingerprint remain
distinct. No provider query fields or source allow-list were broadened.

## Make the source desk a continuous investigation

On the prior built application, a native move from the first archive page to
the second left the browser history index unchanged (1 rather than 2). Back
therefore left the investigation instead of returning to its first page.
The new source-desk journal records the actual same-document page, study,
topic/index, loaded-page filter and figure selections. Back and Forward
restore the matching entry; each study switch stays in the source desk.
Previous/First remain available during a failed archive request, and forward
paging cannot follow a repeated cursor. One page toolbar works in loading,
failed and ready states. A completed manual page change focuses its result.

Only an opaque token enters browser history. The journal retains at most 16
views with bounded cursor trails in document memory; it writes no source rows,
filter or archive identity to localStorage/sessionStorage or shareable URLs.
If the earlier view is no longer available (for example, a full reload), the
desk explicitly opens the initial view rather than asserting exact recovery.
Captured reports keep the displayed rows, figure, page ordinal, filter,
returned/qualified/displayed denominators, original time and fingerprint.
Study links open a **new** source read, not an asserted replay of the old page.
CSV and JSON exports retain these view settings without the opaque cursor.

## Show actual values, not only counts

The inspected public Harvest receipt (`2026-12-08T03:50:20.651Z`, projection
`7ae76a47c090056ab604b6ba26b7c6768c01fd49d481c20569add5ad29c48d95`)
returned 20 qualified positions with heterogeneous native statistical units.
The new figure builder yields 18 named value contexts and 19 quantified
positions from that page; a disclosure code remains unquantified. The default
value figure uses the context with the highest displayed support (the returned
sorghum/area harvested/acres/county rows, 100 and 36,000 source acres). It is
not a statewide total, a temporal trend, or a representative crop sample.

Commodity, statistic, native unit and geographic level remain separate.
Correctly grouped numbers such as `1,458,000` become numeric marks, while
suppression/rounding codes like `(D)` and `(Z)` stay unquantified and remain
exactly as supplied in the source table. No mean, total, yield comparison or
trend is computed across records with incompletely specified statistical
programs or domains. The existing record-count figures remain selectable.
Field-coverage bars expose the actual supplied and missing fields of the
displayed rows; supplied text codes are not mistaken for measurements.
Calendar years in source tables are no longer formatted as thousands.

Full horizontal value and age-range figures now have legible stacked mobile
marks with exact labels, a shared scale, explicit unquantified values and a
visible zero or equal-bound dot. The compact, fingerprinted 34-card plates
and retained source-overview reproduction stay intact. No new home card,
new dataset admission, private binding, database change, NEON approval or
hosting change is part of this candidate.

## Exact candidate verification

- Production build and TypeScript passed; full lint passed with the same nine
  existing warnings and zero errors. Deterministic 34-card plates, nine
  public snapshot contracts and five retained bibliography receipts passed.
- Full ordinary Node suite: **4,586 passed, 27 skipped, zero failed** (4,613
  tests). The new cases exercise cross-index in-flight reuse, the automatic
  wait budget, explicit-index recovery, original-time stale expiry, the
  shared Cretaceous capture, bounded view history, native values and exact
  report/CSV scope.
- All **12 distinct** native Labs matrix cases passed on the same built
  runtime: 11 passed the broad run, including every original registry lens
  and six workspaces at 1440×900, 390×844 and 568×320. The new portrait
  source-desk test initially returned a DOM element through CDP's
  return-by-value assertion (serialization error, not a runtime failure);
  the assertion now returns the required boolean. Its exact standalone
  rerun passed, including readable phone bars/age bounds, zero and
  unquantified marks, Back/Forward, same-document study switching, failed
  refresh retention and the archived-page report handoff. This test is
  selected by the existing `labs-scroll` CI job.
- Existing 34-perspective acceptance, 14 available guided report handoffs,
  literature/refresh/fingerprint/failed-page recovery and report portability
  (native JSON download/import, recovery, HTML and PDF) passed again.
  The NEON selected report remains held; its regional context is not a
  substituted canopy observation.
- A separate read-only replay used the **exact fingerprint-verified public
  Harvest receipt** in a disposable local browser. All 20 projected rows and
  18 native value contexts rendered; the desktop and phone charts were
  visually inspected. The QA screenshots and HTML/JSON sample report are in
  `/workspace/scratch/kfm-source-continuity-20261208/`. This is a controlled
  candidate rendering of a previously captured public response, not a fresh
  provider observation or publication of a user report.
- Exact served application input digest (1,535 files):
  `sha256:ee7c640104363c826ea595569ed720fa849a5d0148348e95114d9209f6d53840`.

Publication of this new candidate is separate from the public readback of
its already deployed parent. No deployment was initiated in this pass.
