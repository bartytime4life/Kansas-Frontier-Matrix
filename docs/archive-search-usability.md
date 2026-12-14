# Archive search: query identity and recovery

This source change targets the public Explorer composition at
`a0-hosted-ai-web-20261017`. The December 1 text-history repair builds on
collection-history candidate #6279 at
`76f536543516aa69c85ef90fb8d831bb13990a80`. The two panels retain independent
query ownership; no mirrored, native or installed composition is implied.

## Problem and resulting behavior

### Text-search history and request ownership — December 1, 2026

Back/Forward to a different text-query identity restores its words, collection,
year bounds and accepted title, then searches its first page. Previous results,
cursor history, retry and pending requests from the old visit are retired. An old
Next, facet, Retry or Cancel action cannot affect a newer visit, including a
later return to the same words. Returning to a URL without a text query clears
the text view and does not issue a replacement query. Repeated search fields
require review rather than an automatic ambiguous search. Recovery clears a
hidden title filter so typing reviewed terms cannot silently retain it.

Collection-only navigation preserves an independently owned text draft, page or
read. It retires pending focus/address writes so a late text response cannot move
the visitor away from the restored collection destination. Explicit focus in a
different reading region also keeps that region's address/anchor destination.
Query replay does not
rewrite history or move focus. Initial linked searches still expose their form
unless a collection or other explicit anchor owns the destination.

Typing or submitting before linked restoration settles wins and retains the
other incoming controls. Newer editing keeps focus when earlier results arrive.
The unchanged 25-second deadline releases Search and Retry immediately, even if
an aborted transport has not settled. Late timers and responses cannot cancel or
overwrite a restored query. A browser that blocks history writes can still search
and apply a subsequent Back/Forward URL. No response cache or frozen database
snapshot is added; replay reads the currently available archive.

Previously, changing a newspaper search's form to Archive texts immediately
relabeled the old facets as text parts. Next then sent the edited query at the
old offset. A short response also advanced by 20 rather than its returned row
count, leaving unseen hits between pages.

1. **Search and edit.** Each accepted page keeps its submitted words, collection,
   year bounds and title filter together with the response. A results heading
   identifies that query. Editing the form displays an unapplied-changes notice;
   it does not relabel the old results or send a request. Search applies the form
   at the first page and retains an active title filter when searching the same
   collection. Show all titles clears it. Edit search returns to the words field.
2. **Browse.** Next and Previous use the displayed page's submitted query.
   Next advances by the number of returned rows; Previous retraces actual page
   starts. Title facets use the same submitted query, including its original
   year range, even if the form has been edited. The final request is limited
   to the remaining hits within the stated 1,000-hit browsing boundary.
3. **Wait, cancel and retry.** Previous results remain explicitly labeled while
   a request is pending or fails. Cancel releases the form and returns focus to
   the words field. Retry last search repeats the failed request, not subsequent
   unsent edits, and also returns focus to that persistent field. Its visible
   summary names the failed words, source, years and title filter; Search applies
   the current form. A cancelled,
   superseded, timed-out or unmounted request cannot replace the results later.
4. **Correct input and inspect limits.** Reversed year ranges produce an inline
   alert before contacting the archive. Search status is polite and atomic;
   the result region has a name and busy state. Empty pages retain Previous
   where applicable and never announce an inverted range such as “Showing 1–0.”

**Search newspaper and archive text** is a keyboard-accessible jump to the form
heading. The shortcut moves focus and scroll position without submitting a query.
A stale relay response displays a cached-results notice next to its query heading.
The notice stays attached to the retained results through an unsuccessful refresh.

A visitor can type into the archive form while the page's browser scripts are
still loading. The typed words, source and year edits become an unsent draft
with the compatible filters from the shared link. Changing source clears the
old title filter. While the page prepares Search, pressing Enter in the form
keeps the draft and its address in place. Once Search is available, pressing
Enter or selecting Search sends the reviewed draft.

The library scrolls from the catalog through the text results independently of
the map's viewport. At the end of the collection list, the next wheel or touch
gesture can continue down the page. A shared text-search link opens at the form.
If the link contains a malformed title filter, the search runs without that filter.

For a plain multiword query, **Match exact phrase** searches for adjacent words
in their entered order. **Search tips and archive coverage** explains how to
combine phrases and topic terms, use prefixes, and narrow by year or title.
**Ask KFM for search terms** opens an editable question using the terms and
source from the form. Sending the question is a separate action. Archive hits,
OCR snippets, and collection records stay in the archive reader. Check the
original source links before using a search result as historical evidence.

This preserves query identity, not a database snapshot across page requests.
Archive editions and retained coverage can change between reads. OCR, original
source links, retrieval dates, count caps and missing-coverage limitations remain
attached. No source admission, provider activation or data migration is added.

## December 1 history-repair verification

The first nine history regressions all failed on parent
`76f536543516aa69c85ef90fb8d831bb13990a80`. The final affected selection passes
82 cases on Node 22.13.1 and Node 24.11.1, with no skips. The final ordinary
Node 24 suite passes 4,311 cases, with 27 existing skips and no failures or
cancellations. Production build, TypeScript, scoped lint (zero warnings) and
whitespace checks pass. Dependencies are unchanged and reused from the existing
validated isolated installation; no new install, audit or scan was run.

Seventeen new component cases cover history replay, independent metadata
navigation, early interaction, stale actions and responses, focus ownership,
history-write refusal, ambiguous-link recovery, exact retry filters and the
unchanged 25-second timeout. A separately reproduced stale exact-phrase action
failed its focus assertion before the final guard; that case now passes.

The existing 1280×720 and 390×844 archive browser definitions now exercise
native Back/Forward across both text queries and collection selections, keeping
their original assertions and 45-second deadlines. Those browser journeys were
not executed locally: supported Chrome attachment is unavailable before page
content, and no alternate browser route was used. Automatic exact-head CI,
rendered accessibility, private archive availability, deployed behavior and
publication remain separate. Synthetic component results do not qualify real
archive coverage, rights, historical interpretation or provider operation.

## Historical verification of the original query-identity repair

The results in this section belong to the earlier repair based on
`d80a3e351a1c4e63caca08808df5e4ffcda80819` (merged welcome #5799).
They are not validation of the December 1 history change.

```bash
npm ci
npm run build
npx tsc --noEmit
node --test tests/archive-search-ui.test.mjs
node --test --test-concurrency=4 tests/*.test.mjs
```

Production build and TypeScript checks passed. The component suite has nine
passing regressions covering submitted-query labels and facets, short pages,
the 1,000-hit boundary, invalid years, cancellation/focus, retry, stale responses,
deep links, empty pages and timeout recovery. The full suite completed with
**2,816 passed, 25 existing skips and zero failures** (2,841 cases),
including the merged welcome regressions. The standalone archive-search pass
also completed with 2,810 passed, 25 skipped and zero failures.

Chromium checks at 1280×900, 390×900 and 320×900 exercised the hydrated library
with synthetic archive responses, partial pages, held requests and a service
outage. They verified query and facet labels, exact request offsets, Previous,
retry, cancellation/focus, validation, empty results and horizontal overflow.
Screenshots were inspected for desktop and phone readability. Captures and the
session's browser verifier are at `/workspace/scratch/kfm-library/`, outside
the application tree. These are interface fixtures, not retained observations
or scientific evidence; live archive coverage and screen-reader speech were
not verified.

## Scope and rollback

The library route owns its scrolling and search controls. The existing page
assistant owns the optional question draft and keeps the archive search context
at interface guidance. Revert the application change to restore the prior
behavior. The existing provider and database rollout procedures still apply.

## December 14, 2026 · Filter recovery on the hosted branch

A shared title restriction previously had no form control until a read
succeeded. Submitting the same collection could copy the title back from
the old result page. On small screens, moving focus to the result heading
could also leave the only no-match explanation above the visible area.

**Clear filters** removes the draft years and title, keeps the words and
collection, and focuses the words field. **Edit without filters** does the
same from a dated miss when the form still matches that result. Neither
starts a read. Submit to apply. **Show all titles** reruns the accepted
search without its title and keeps its dates. Retry, pagination, the result
link and displayed counts describe their original requests. A newer edit
takes precedence over a late title response.

### Reproduce without an archive connection

Run the following after installing the locked dependencies.

```sh
node --test tests/archive-search-*.test.mjs tests/data-library-*.test.mjs tests/local-data-texts.test.mjs
```

The Barton County test in `tests/archive-search-ui.test.mjs` passes requests
from the form through the existing reader against two fictional SQLite FTS5
pages. With the 1900 lower bound and second title, both words occur apart on
page 2. Matching the phrase returns no rows. Clearing both filters and
submitting the unchanged phrase returns only page 1 and its fixture link.
These identifiers and URLs are test values. They establish no historical
fact or availability of a public record.

With the built site at 127.0.0.1 port 5182 and a local Chrome executable,
run the existing keyboard, history, scroll and early-input checks.

```sh
node --test --test-name-pattern='^archive search scrolls|^Data Library retains early' tests/explorer-startup.browser.mjs
```

For delivered-build review, record the build and archive edition, select a
known source page and check its original scan before using it as a control.
Repeat the filtered miss and recovery with that edition on phone and desktop.
Check title navigation, focus visibility, announcement of counts and stale
results, and source opening. An unavailable service is a separate outcome
from a successful zero count. Retain the release HOLD and signed gates.

## Recover from an exact phrase miss

If a search for "Barton County" finds no matches, choose **Search words in
any order** to require both words on the same newspaper page or in the same
text part. They can appear apart. A match alone does not establish that the
passage refers to the place. Inspect the original before citing it.

This starts a new search at the first result with the same collection,
years and title. The result summary identifies the accepted matching mode.
**Match exact phrase** restores the narrower search. Neither action runs
automatically. The recovery action appears only for a confirmed empty
result with an unchanged draft and a phrase the existing shortcut can
recreate. Operators inside quotes stay literal. In the fictional SQLite
control, searching the words separately recovers page 2 before either
filter is removed.

## Inspect a decade

Choose **Browse years** on a phone or go to **Hits by decade** beside the
results on desktop. Expand **View counts by year** to check whether one year
accounts for most of a bar. This uses the accepted response and makes no
additional request. Years without returned matches are omitted. Undated
matches remain separate and never contribute to a decade.

Each count represents matching newspaper pages or text parts. Uneven
coverage and OCR quality limit comparisons. An increase alone cannot show
that an event became more frequent. Inspect the original sources.

In the archive reader, the summary total stops at 10,000. When year counts
are requested the reader continues through all filtered matches. For
example, 5 fictional pages from 1919 and 10,000 from 1920 yield a 10,000+
summary with 10,005 dated matches. Check that both years remain visible,
that a draft collection change leaves the accepted units intact and that
a response containing only undated matches has no empty chart.
