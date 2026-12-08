# Kansas research reports — portable drafts and print fidelity

**December 7, 2026 Central time · December 8 UTC · hosted-branch candidate**

## Reconciled delivery state

The current hosted base is `7c911eb0a1865dccd3c9aeef2a6d0830580bdc3c`,
including the merged research source-continuity, browser-navigation,
welcome-rail and fauna work. The earlier source-continuity change is merged;
the public readback still reports application `urdng3v1vk` with source
digest `sha256:534bb2d91d3a3dd1407b3b02ff5ca3ced7c8ae88c19251969e00646d9af50554`
(the older `44bfd2d` build). Its five Europe PMC presets returned current
or retained responses on this readback, including an older stale water
receipt. The explicit Crossref index request returned HTTP 400, consistent
with the older application's query contract. The merged source is not
asserted to be deployed. No hosting settings or publication were changed.

## Demonstrated report gaps

- A real native pointer journey on the previous local production build
  typed an unsaved report title, clicked the research-atlas link, and
  returned to the editor. The client navigation showed no confirmation;
  the editor reopened a blank draft. A `beforeunload` listener alone
  does not guard this client-side navigation.
- The JSON export retained the draft and source receipts, but there was no
  way to import it into the report studio.
- Native browser CI on PR #6429 passed the labs-scroll and core-delivery
  jobs but failed one portrait River Flow export journey: `JSON.parse`
  received an unfinished file. The shared helper treated the destination
  file's appearance as completion. The other 211 cases in that matrix
  passed (nine skipped). The receipt assertions were not failures.
- The previous static chart renderer omitted numeric axes for ordered bars
  and lines, drew zero-length bars without a visible zero marker, and
  did not give a constant stripe series a neutral color. Exact source
  tables existed, but the visual interpretation was incomplete.

## Changes

The report studio remains free and browser-local. No report content is
uploaded, centrally persisted, or published.

1. **Portable backup.** Inspect a single KFM JSON report backup locally
   (maximum 2 MB), validate its bounded draft schema and recognized lab
   routes, and open it as a new unsaved draft with a new identifier. The
   original saved draft is never overwritten. Retain all source sections,
   exact plotted values, source references and fingerprints. File import
   is not a new source verification; its receipt and explicit limitation
   follow the draft into HTML, Markdown and JSON.
2. **Unsaved working copy.** Keep one validated working copy in the current
   tab's session storage, separate from the saved report library. Guard
   internal navigation with an explicit choice and retain the latest edits
   when possible; flush on page/history departure. Recover an unchanged
   saved baseline in place, or recover as a separate draft if the saved
   original changed or disappeared. Never silently overwrite a different
   pending or unreadable recovery. Closing a tab is not a durable backup.
3. **Compose without losing edits.** Add a pending source to the current
   working draft rather than the old saved baseline. Move source sections
   up or down without modifying their receipts or measurements. Direct
   section links make the draft library, editor and source cards reachable
   on small screens.
4. **Faithful print visuals.** Self-contained HTML includes a contents
   list, draft timestamps and ordered source sections. The static figures
   show numeric axes, reported zeroes, gaps, units, neutral constant
   stripes and original upper/lower range endpoints. Exact plotted values
   remain in accessible tables; independent measurements are never pooled.
   Print tables repeat their headings, and long source sections can flow
   across pages. All report text is escaped and no script or remote
   resource is required by the export.
5. **Native download verification.** Browser tests observe the matching
   download GUID's completed event before reading the actual file, and
   check its finalized size when available. Cancellation, a missing
   completion or a truncated completed file still fails. Quantitative
   export assertions have not been weakened or retried after parse errors.

No existing source scope, data admission, user-private Site audience or
binding, persisted server record, hosting configuration or NEON review
approval is changed by this work.

## Exact candidate validation

- Production build and TypeScript passed. Full repository lint passed
  with the existing nine warnings and zero errors.
- Full ordinary suite: **4,577 passed, 27 skipped, zero failed** (4,604
  tests). Backup, working-copy conflict, source ordering, finite chart
  geometry, zero/missing marks and download-completion tests passed.
- A real Chromium report journey confirmed navigation cancellation and
  acceptance, working-copy recovery without overwriting a saved report,
  an actual local JSON file import, independent save, source ordering,
  attachment of a new source while preserving unsaved narrative, and
  completed native JSON and HTML downloads. The downloaded HTML was
  rendered at desktop and phone widths. Managed Chrome blocks `file://`,
  so the exact downloaded bytes were served in a disposable loopback
  preview; no HTML was modified to render them. A nine-page letter-size
  print proof was generated and its cover and age-figure page inspected.
- The existing 34-perspective research acceptance and 14 available
  guided handoffs passed again, as did the literature/refresh/receipt
  and archive-page recovery journey.
- **17/17** affected native export browser cases passed, including
  crop history, science comparison, notebook import/export, earthquake,
  Heat & Rain, Energy Shift, county population, and both River Flow
  viewport cases. Completion was required before parsing downloaded
  receipts; original quantitative assertions remained intact.
- Exact served application input digest (1,534 files):
  `sha256:07b0a48f81ed01caec265d222e5c71bc350d0bfea9df239219f2f91a9780671d`.

A final read-only public check still returned the older
`sha256:534bb2d91d3a3dd1407b3b02ff5ca3ced7c8ae88c19251969e00646d9af50554`
build identity and HTTP 400 for the explicit Crossref query. Public
rollout of the already merged newer application is still unverified.
