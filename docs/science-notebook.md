# One notebook across the native science tools

Use the notebook when you want to reopen a question with its settings. Use the [investigation report](scientific-reports.md#keep-an-editable-research-report) when you want the selected measurements and source limitations to travel together. For example, a saved weather question can be rerun after a source update. A report section preserves the applied values captured for that draft.

The existing browser-local notebook now supports Heat & Rain, County Drought,
Soil Profile, Daily Air Quality, Sunlight & Sky and year comparison, alongside
County Observatory and Signal Studio. The shared science navigation links to
saved research and to the current tool's notebook. `/data-lab` keeps its separate
Record Lab workflow.

Save a question, optional plain-text notes and the applied analysis controls at
the bottom of a tool. Save remains unavailable until the selected display files
finish verification against their declared SHA-256 fingerprints. Unfinished
form edits do not replace the applied controls. County Drought's winter-wheat
harvest-year pair now travels in its existing URL controls as well.

The notebook hub searches questions and notes, filters all eight workspaces,
inspects source fingerprints, edits reasoning and opens the correct tool.
Opening a native entry applies its exact supported controls, including units,
thresholds, inspected date and comparison years. It does not choose a nearby
station, shift a date to a different period or save a frozen observation table.
The tool verifies its selected files again. A changed fingerprint requires an
explicit choice to use current sources. That choice keeps the original saved
entry and fingerprints; results may differ. Unsupported controls or unavailable
sources cannot be silently substituted.

Notes and any legacy private county attachment remain browser-local. Public
analysis links omit investigation IDs and notes; a local reopen link contains
an opaque identifier that works only where the corresponding entry is stored.
A full notebook download includes saved notes and private attachments. Import
previews records and sources before an additive commit, rejects conflicting
identities and rechecks the current store. It never imports a release approval.

Each saved entry also offers **Download entry JSON** in the hub and its tool's
notebook. This creates `kfm-investigation.json` containing that one saved question,
its identity, controls, original source fingerprints, saved personal notes and any
private county CSV values attached to it. The action describes those contents;
keep the file somewhere you trust. Unsaved edits are excluded. Public analysis
links retain their separate privacy behavior.

The download rechecks the current saved entry. If another tab changed or removed
it, review the refreshed record before downloading. It does not substitute a newer
entry for the one shown. One-entry files use the existing import preview and
additive import. Legacy county/signal exports use v1 even from a mixed v2 book;
native science exports use v2. Historical unsupported settings can still be backed
up, while importing or reopening them continues to require a compatible client.

## Compatibility and recovery

The limits remain 12 entries, 512 KiB of compact stored JSON, a 2 MiB import file
and 4,000 UTF-16 code units of notes per entry. Capacity, invalid imports and
failed storage writes preserve the existing bytes. Clearing browser storage
removes local copies; download a backup before moving between app versions.

Both `kfm-science-notebook-v1` and `kfm-science-notebook-v2` envelopes are read.
The existing storage key stays `kfm-science-notebook-v1`. Legacy-only books still
write and export v1. A book containing a native science entry writes and exports
v2. Removing its last native entry returns a lossless legacy-only book to v1.
Older KFM code rejects v2 before reading or mutating entries. It must be updated
to use the combined notebook. This prevents an older writer silently dropping
new entry types; it is not a transactional lock across all tabs or versions.

Source review rechecks the saved entry immediately before applying it. If
another tab replaces or removes the entry, the current view and draft notes
are retained and the visitor must review the latest record. A refused browser
history update also keeps the view and notes and displays recovery guidance.
Existing note editing retains its expected-entry/expected-notes conflict checks.

The notebook desk retains a bounded search, workspace filter and last opened
entry in the current browser history entry, alongside the router's existing
state. Returning or reloading restores those controls and, when the visitor has
not already chosen another control, focuses the saved investigation. A removed
or filtered-out entry falls back to the saved-investigations heading. Early
input wins over delayed restoration. Modified clicks keep their ordinary new-tab
behavior. Blocked history writes do not block filtering or opening; returning
may then start with the default view.

Notebook searches can match personal notes. Their text never enters a URL,
public link, notebook export, telemetry or a second persistent store. Browser
history may retain this local search until that history entry is cleared.
Navigation memory does not save unsaved note drafts. Save edited notes before
opening another investigation; the interface keeps that limitation visible.

## Design basis and alternatives

The existing `app/labs/` consumer-state and UI modules own the adapter, storage
and notebook. `app/science/` owns public selector/navigation contracts; `tests/`
and `docs/` own verification and behavior documentation. This follows canonical
Directory Rules and accepted ADR-0029; no new source, schema, policy, release or
proof authority root is introduced.

A separate store would divide search, backup and recovery between notebooks.
Adding new entry types under the unchanged v1 envelope would let older clients
reject individual records inconsistently or risk a partial rewrite. A versioned
envelope in the existing store gives one visible notebook with explicit older
client refusal. Its cost is that older tabs cannot edit even legacy entries
while native entries remain in that book. Existing v1 entries are retained in
exports and all supported records are preserved through conversion.

The adapter stores strict, bounded public selector strings and the exact
selected captured display-file fingerprints. It reuses existing native parsers
and the public science selector contract. It does not copy observations, grant
source rights, admit data, review science or approve activation/publication.
The feature changes neither provider capture nor any hosted/private database.

## Reading and inspecting saved research

Saved-entry workspace/date labels and source status use 12 px text at both
supported desktop and phone layouts. Source disclosures, hash labels and hashes,
note counters, optional-note labels and save guidance also keep readable text
sizes. The source summaries and note actions use the existing 44 px target
convention. Repeated saved-source controls name their investigation; each saved
list item is labelled by its own heading. Fingerprints remain complete and
copyable as ordinary text, with wrapping rather than truncated values.

These are focused readability and target-size changes, not a claim of complete
WCAG, screen-reader, zoom, physical-device or scientific acceptance. The existing
CI captures at `be95cf4` showed the earlier typography; the new head requires its
own measured browser evidence. Capture composition now waits for saved-note focus
return before scrolling to the desk heading, so a delayed focus callback cannot
silently replace a header capture with the final entry.

## Verification boundaries

Model and component checks exercise six-tool round trips, actual native parser
replay, verified-file readiness, positive/negative source review, stale/deleted
entries, refused history writes, quota failures, strict selectors, private
attachments and notebook version compatibility. A separate synthetic check
loads the actual earlier notebook module and confirms it refuses v2 without
changing bytes, then reads the legacy-only book after native entries are removed.

Two existing-lane browser definitions cover desktop and phone: six actual tool
saves and ID-only reopens, notes, drought harvest years, public-link redaction,
hub editing, a real JSON download and native file-input preview/import. They are
authored definitions, not local rendered acceptance. Supported Chrome attachment
was unavailable before page access; no alternate browser-control route was used.
Automatic exact-head CI and independent rendered/accessibility review remain
separate. Local/source/synthetic evidence does not establish deployed, physical
device, provider, owner-private-store, real-data or publication acceptance.

Rollback reverts the UI/model commit after visitors export any v2 notebook they
need to keep. Reverting code alone cannot make an older client read v2; preserve
the stored book and use an updated client to export/remove native entries before
returning to an older version. Do not clear or rewrite a visitor's store as a
rollback operation. Publication remains ON HOLD.
