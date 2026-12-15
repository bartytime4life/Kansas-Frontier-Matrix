# Collection browser: discovery, context and focus

**Reading a source?** Use [the part history](#detect-changes-on-return-to-a-previously-read-part) for revisited text and [the comparison desk](#comparison-desk--november-11-2026) for typed values. A matching passage leaves the rest of the file unchecked. For units and sampling context, open [the record lab](collection-data-lab.md).

This source change improves the Explorer's existing data-library collection
browser on `a0-hosted-ai-web-20261017`. The December 1 long-field reader builds
on archive-history draft #6281 at
`763756fc655a81145eebbd0e8895cfd0c0a7f7a9`. The catalog, record page, comparison
desk and map-layer handoff retain their separate source identities.

## Observable changes

### Read long fields as source-bound parts — December 1, 2026

**Open full field** starts the original text at its first bounded part. The
reader retains one part at a time, with Previous part and Next part for its
original character offsets. Cancel field read releases the controls immediately;
Retry part repeats the exact failed or cancelled offset. The unchanged
25-second deadline also releases retry before an uncooperative transport settles.
The previous successful part remains labelled while another read is pending or
fails. It is never presented as the newly requested part.

A refreshed record page starts a new field-reading visit even if the record ID,
preview and retrieval timestamp are unchanged. Changing collection, database,
record, field or preview also retires the earlier visit. Its text disappears,
pending transport/timer is cancelled, and late responses, errors and held actions
cannot alter the current field, including a later return to the same identity.
Ordinary zero, null and empty fields retain their original display rules.

The client accepts a full-text part only when its dataset, collection, exact
record tuple, field, start, Unicode character count and next offset agree. A
missing or shortened source remains a current response; the reader refuses an
empty out-of-range part and keeps any earlier successful part explicitly labelled.
Read the record page again to inspect its current fields. Source identity does
not establish a frozen snapshot: text and its length can change between requests.

When a valid **Next part**, **Previous part** or **Retry part** response
reports a different total character count, the reader keeps the displayed
text, its source context and the current scroll position. It shows both
lengths and offers a retry at the same offset. **Open full field** explicitly
starts again at character one and can accept a new length. Going back to
the first part with Previous still checks the total. An accepted part starts
at the top of the text scroller. The page itself does not need to reload.

### Detect changes on return to a previously read part

A length check alone misses substitutions. For each accepted part the
browser can retain a SHA-256 fingerprint of the JSON-escaped text encoded
as UTF-8. Escaping preserves distinct lone surrogates. The comparison
covers returned text only. It cannot certify the original file, provider,
observation date, approval or edition.

**Previous part**, **Next part** and **Retry part** compare a remembered
offset before replacing the display. Changed text or a failed recheck
keeps the preceding part and source visible. A successful **Open full
field** resets the comparison history, even for identical record IDs.
A failed or cancelled restart leaves history intact. When hashing is
unavailable for a new offset, the reader warns that comparison is
unavailable and still applies the existing response and length checks.

Each mounted field reader remembers up to 64 distinct offsets in memory
in order of most recent acceptance. Older offsets and unseen parts have
no comparison baseline. Refreshing the record, switching fields or leaving
the reader clears this history. No extra request, persistent fingerprint,
source receipt or export field is created. A match cannot establish that
different parts belong to one common edition.

For a same-length check, change a single character in part one after
opening part two. Go back and retry. Confirm part two, attribution and
scroll position stay intact until a successful explicit restart.

For a length-change check, read two parts of a fictional 70,000-character
field. Change the third response to a valid range within 80,000 characters.
Confirm the second part stays visible with its original attribution and
scroll position. Restart explicitly and verify the new first part and total.
Repeat with a shorter field whose requested range still contains text.

Each displayed part keeps its own provider, retrieval time and cache status.
Retrieval is not observation time. Full text has a named keyboard-scrollable
region; a paging action whose button disappears returns lost focus there, while
another reading region keeps its focus. Long-field controls and source context
stay outside that text scroller; the ordinary field container's height cap is
removed only for long-field readers. Record-page downloads and pinned
comparisons continue to contain their original preview marker, not an implicit
replacement with separately fetched text. No additional content is silently
fetched or exported.

Initial validation: seven controlled regressions fail on the exact parent.
The resulting affected selection passes 120 cases on Node 22.13.1 and Node
24.11.1 with no skips. Actual disposable SQLite producer/client tests reconstruct
360,000 Unicode characters across eleven parts without gaps or overlaps and
exercise explicit missing/shortened records. This is synthetic local evidence;
no real provider or retained store was read. The first version of those two
producer fixtures omitted the gateway count field; the corrected envelope keeps
the original text/identity assertions. Those fixture failures are retained.

The established Explorer browser runner now defines 1280×720 and 390×844 journeys
for field paging, failed-part retry, same-ID/same-preview record refresh and
comparison preview preservation. Their execution remains separate; local rendered
acceptance is unrun under the known supported Chrome attachment limit. No
alternative control route, installation, audit/scan, manual CI dispatch, store
operation, source admission or publication follows from this change.

Final local validation: the production build, TypeScript, scoped lint with zero
warnings, browser-definition syntax and whitespace checks pass. The final ordinary
Node 24 suite records 4,350 cases: 4,323 pass, 27 existing skips, no failures or
cancellations. The affected selection remains 120/120 on Node 22 and Node 24,
with no skips. Browser CI on the new exact head must be assessed separately;
these results do not establish deployed or rendered acceptance.

### Back, Forward and early edits — December 1, 2026

The collection choice, collection-finder text and map-geometry filter restore on
Back/Forward as well as reload. Missing, repeated or unknown collection IDs select
no collection. Restoration never chooses a substitute or automatically reads its
records, rewrites the URL, or redirects focus. The separate OCR text-search fields
keep their existing behavior and are not interpreted as collection filters.

A changed collection retires its pending read, displayed record page, cursor and
retry. Late success/failure and actions from a retired visit cannot apply or start
a new read, including a later return to the same collection ID. Filter-only history
changes keep a still-valid read for the same collection. In-memory map choices and
pinned records retain their own collection identities; they are not relabeled as
the restored collection.

Typing, clearing or choosing before initial restoration settles keeps the other
validated incoming controls. A deliberate collection choice still focuses its
committed heading. Newer typing or history restoration retires that pending focus
move. Blocked history writes leave the local controls usable. Clear keeps the
chosen collection, router state, unrelated/OCR URL fields and the current anchor.

A collection filter typed before the page becomes interactive is applied when
the finder starts. The incoming collection and map-geometry filter are retained.
This filters the existing catalog metadata and requires no additional read.

1. **Find a collection.** Words match in any order across collection titles,
   source identities and field names. For example, `KGS API number` and
   `number API KGS` find collections whose metadata includes those terms.
   Case, accents and punctuation are normalized. This searches catalog
   metadata, not record values or scientific evidence. Source order is retained.
2. **Narrow or recover.** With map geometry filters on the catalog's existing
   geometry field. The live count says how many of all 189 collections match;
   it does not certify retained coverage or current service availability. Empty
   searches show an explanation and Show all collections. Clear and recovery
   reset both filters, preserve the chosen collection and map selection, and
   return focus to the finder.
3. **Choose and return.** A deliberate choice focuses and scrolls to the committed
   collection heading, including when choosing the same collection again.
   Back to collection finder restores the input. Filtering, freshness updates
   and record completion do not redirect focus. Choosing metadata still requires
   an explicit Read first page to retrieve collection records.
4. **Keep the search context.** Choosing a collection preserves the text query,
   source, year bounds, unrelated URL parameters, hash fragment and router history
   state. Collection filters are bookmarkable as `find` and `mapped=1`; clearing
   them also clears those parameters. Reload restores filters and the chosen
   collection without automatically reading its records. A browser that refuses
   history updates can still browse and read collections.
5. **Keep records uncovered.** The selected-map summary sits in document flow
   above the collection browser. **Review selected layers** lists every chosen
   collection in selection order, including ones hidden by filters. Remove
   one entry to keep the others or use **Clear** to empty the map selection.
   Neither action clears filters, downloads a record or removes comparison pins. The chosen collection also offers Open selected map when a
   selection exists. The earlier fixed summary could cover the reading controls
   on phones and short landscape screens. Map selection stays in this tab's
   memory. Its map link carries the chosen collection identities.

   The finder marks selected layers separately from the collection you are
   currently reading. Use the review shortcut beside the record controls to
   reach the selection. Removing an entry moves focus to the next removal
   button or the preceding one at the end. Removing the last entry or clearing
   the selection returns focus to the finder.

   Explorer requests a 1° × 1° box around the map center with a limit of 50
   records per recovered layer. The library pages by record identity. Its
   first page and the mapped records can differ. A selected layer does not
   guarantee coverage or a successful read.

   To check the handoff, add three mapped collections, filter the finder to
   zero matches and remove the middle entry. Both map links should carry
   exactly the first and last archive layer IDs in that order. Verify the
   current record, filter and pins are unchanged, then clear the selection
   and check keyboard focus at phone and desktop widths.

No catalog rows, stored data, provider configuration, access rules or release
state change. Geometry is a metadata property; availability is checked on read.

## Reading and recovery — November 29, 2026

The unchanged 25-second page deadline now releases the controls immediately,
even when transport never settles after abort. Explicit Cancel read does the
same. A subsequent Retry page reuses the exact collection and cursor; changing
collections clears that retry. Expired, cancelled, superseded and unmounted
requests cannot replace a newer response. The previous successful page stays
readable/downloadable during a failed or pending next-page read and is labelled
as that previous page. The cancel/retry control retains its element across the
transition, preserving keyboard focus for that deliberate recovery.

Feedback sits beside the reading controls. Returned records precede the longer
field dictionary and metadata panel, with a direct jump to the loaded page.
Original values, per-record provenance, retrieval-time limitations, source
context, rights/review caveats and map-selection behavior remain available.
The header links back to Science & Labs as well as Explorer and Record Lab.

Collection topics are prepared once per mounted library. Filtering is memoized
by catalog, query and geometry filter, so request/status/selection updates no
longer rebuild all 183 collection descriptors. This is avoided repeated work,
not a measured network or frame-rate improvement.

Three added synthetic regressions failed on the exact base and pass after the
change: an uncooperative timed-out transport, cancel/failed-cursor retry with
retained records, and metadata preparation across unrelated updates.
Existing cancellation, comparison, download and long-field checks remain.
Implementation stays in the existing `app/data-library/`, `tests/` and
`docs/` owners. Revert this change together; no persistent data changes or
migration are involved. Publication and real-provider acceptance remain separate.

## Historical validation of the original collection browser

The results below belong to the earlier integration at
`b2ac5ef80e644c1b95650da5e815c45c01090f16` (merged archive-search #5800),
not the December 1 field-reader change.

```bash
npm ci
npm run build
npx tsc --noEmit
node --test tests/collection-browser.test.mjs
node --test --test-concurrency=4 tests/*.test.mjs
```

The integrated production build and TypeScript check passed. Nine new model and
component regressions passed. The final full suite completed with **2,825 passed,
25 existing skips and zero failures** (2,850 cases), including both earlier
Explorer improvement PRs. An earlier run overlapped a rebuild and saw a server
startup exit; the completed-build integration run passed that same startup test.

Hydrated Chromium checks passed at 1280×900, 768×1024, 390×844, 320×740 and
844×390. They exercised matching, geometry filtering, empty recovery, heading
focus and return, URL/history preservation, reload restoration, map-selection
retention and explicit record reads. They also checked overflow, the checkbox
label's 44 px target, and that map selection does not cover the reading control.
Desktop, phone and short-screen screenshots were inspected. Captures and the
session verifier are retained at `/workspace/scratch/kfm-collections/` outside
the application tree.

The browser run used the actual catalog with synthetic record transport and an
unavailable archive service. It establishes interface behavior, not live PC
coverage, scientific validity, screen-reader speech or an accessibility certification.

## Scope and rollback

Implementation lives in `app/data-library/page.tsx`, `collection-browser.ts`
and `collection-browser.module.css`; regressions live in
`tests/collection-browser.test.mjs`. Revert the page changes and new helper,
stylesheet and regressions together. No database migration or saved-data
rollback is needed. Publication remains separate.

## Request lifecycle correction — November 11, 2026

A collection response must belong to the current mounted reader and a request
that has not timed out. Cleanup now invalidates its generation as well as
aborting transport. A late successful transport result is rejected when its
signal has already been aborted; the active reader explains the timeout and
allows an explicit retry. Changing collections still refuses the older result.

At base `beed3bbcdb6ef9e65c17f9c481be171f63c3dc8d`, two controlled regressions
show a late result becoming a downloadable page after unmount or timeout. The
fixtures deliberately resolve after abort, so transport cooperation cannot hide
the race. Tests also verify that a fresh retry can succeed. The test clock fires
the existing 25-second deadline deterministically; production deadlines do not
change. These are synthetic component observations, not provider data reads.

The public archive configuration, all catalog descriptions, connected reads,
map selection, welcome page and existing stored records remain intact. Native
Staging's unconfigured-service policy is not transferred here. Existing `app/`,
`tests/` and `docs/` own the correction. Reverting the three-file commit rolls
back this behavior without any database or data migration. No deployment or
publication is authorized by this source change.

Local validation of this correction: all 23 collection-browser, archive-search
and freshness tests pass with no skips; production build and TypeScript pass.
The two new cases fail before the implementation change. Existing collection
switch, focus, metadata/source identity and connected-search coverage is retained.
No browser/provider data acceptance is inferred from these component fixtures.

## Long-field request ownership — November 11, 2026

Long retained fields keep the last successfully read part when a later part
fails. The existing 25-second timeout now releases the reading control and
shows an explicit retry message immediately, even if a transport remains
pending. A closed or expired reader no longer owns response/error updates;
only its current request can commit text or change the loading state. A retry
keeps the same source collection, record, field and next-part offset.

Controlled component regressions reproduce the former blocked retry and late
unmount error before the repair. They verify immediate timeout recovery,
refusal of late text, normal pagination, retained text on failure and retry of
the same offset. These use synthetic records and do not establish live PC,
provider or hosted-browser acceptance. No source records, welcome cards,
starting-page layout, archive access policy or server limits are changed.

The existing app/data-library implementation, collection-browser tests and
this behavior document own the change; no new responsibility root or schema
is introduced. Revert these three files together to roll back the source fix.
Publication remains separate and on hold.

## Comparison desk — November 11, 2026

After reading a collection page, open a record and choose **Pin for comparison**.
Up to four pinned records remain together while changing collections, filters or
record pages. Their original field names form the comparison rows. This aligns
labels for reading only: it does not join locations, normalize units, infer dates,
compute differences or establish a relationship between datasets. Null, absent,
empty text and zero are distinct. Long-field markers remain explicitly labelled
previews; pinning never fetches their full contents.

Read the label above each value to check how it arrived in the response.
For example, numeric zero carries **Number** and the code `"0"` carries
**Text**. A literal string `"Field absent"` carries **Text**. Only a missing
key carries **Absent**. These labels describe the response representation.
They cannot establish units, physical meaning or whether a provider uses a
sentinel code. Check the source context before comparing measurements.

**Pin 1**, **Pin 2** and the remaining column numbers indicate current
display order. They can change when a record is removed. Use the **Record
identity** row for the complete label, collection and record ID. Expand
**Full identity for pin** when the label and ID together exceed 120
UTF-16 code units. The header uses a one-line hint. At viewport heights
of 420 CSS pixels or less it scrolls away to leave space for values.

For a long-record check, use two fictional names of 350 characters and IDs
of 90 characters at 320 × 568 and 568 × 320. Open each identity by keyboard,
check the full ID against the downloaded JSON and close it. Focus the
comparison region and press End. Check that the final field and its value
are visible together and the header does not cover the value.

On narrow screens, scroll inside the table to see later records. For a
regression check, pin two fictional rows at 320 and 390 CSS pixels. Check
that the first record and its removal control fit beside the field column,
then scroll to the last record and confirm its label remains readable.
Download the comparison and check that numbers, strings, booleans, nulls
and omitted keys retain their original representations without UI labels.

Each pin is a detached copy bound to its collection, dataset and record identity,
with the response's retrieval time, source context, cache status and original
row provenance. Retrieval time is not observation time. Re-reading the same
identity does not silently update a pin; remove and pin it again to replace it.
The desk is browser memory only and ends when the page is left or reloaded.
**Download comparison · JSON** exports those snapshots and an explicit
`personal-comparison-not-a-release` label. No URL, storage write, background
collection, provider request, map geometry inference or server upload is added.

The desk refuses a fifth record, a record larger than 64 KiB (UTF-8 serialized
snapshot including source context), or a combined set exceeding 200 field names.
It explains the limit without truncating or evicting existing pins. The original
page download remains available for larger records. Removing or clearing pins
returns keyboard focus to the desk heading. The table scrolls within its labelled,
keyboard-focusable region on narrow screens instead of widening the page.

Placement follows the existing responsibility owners: `app/data-library/` for
archive interaction, `tests/collection-browser.test.mjs` for model/component
regressions, and this `docs/` behavior record. This follows the responsibility
placement basis of Directory Rules v2 / accepted ADR-0029; no new root, canonical
schema, registry, dataset, release or proof home is created. The JSON document is
a personal client export, not an EvidenceBundle or an admission receipt.

The live welcome/start page, native Staging, monorepo mirror, installed PC and
persistent stores are outside this change. Revert the comparison commit's five
files together; no persisted-data migration or rollback is needed. Source review,
private Staging adoption and public publication remain separate; publication is
on hold.

Local validation: 53 changed-area and neighboring archive tests pass without
skips, including five new model/component cases; production build and TypeScript
pass. Three hydrated Chrome 157 checks at 1280, 390 and 320 CSS px use synthetic
records and block off-origin requests. They check native keyboard pinning,
cross-collection retention, zero/missing/preview values, bounded page width,
keyboard table scrolling, actual JSON download contents and clear/focus recovery.
The first browser attempt omitted the Enter character event; the diagnostic
retained an untouched Pin button and no runtime exception. The harness then used
the repository's full native key sequence; no application assertion or deadline
was weakened. This is local synthetic UI evidence, not real-source comparison,
physical-phone, screen-reader or deployed acceptance. Changed-file lint has zero
errors and the existing generation-ref cleanup warning.
