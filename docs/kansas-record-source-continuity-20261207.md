# Kansas Record — dependable source reads and bibliography

**December 7, 2026 Central time · December 8 UTC · hosted-branch candidate**

## What the public readback established

The deployed `/api/build` response identified application `urdng3v1vk` and
1,529 application input files with digest
`sha256:534bb2d91d3a3dd1407b3b02ff5ca3ced7c8ae88c19251969e00646d9af50554`.
The same digest was reproduced independently from hosted branch commit
`44bfd2ddd837ee765b7fdb8ee7214b6cf9ce96cf`. Thus the earlier research
consolidation and compact-screen correction are present in the public build.

A read-only check of all fixed source-desk selections returned **19 usable
responses of 22 checked**. Receipt timestamps and cache state are source
retrieval metadata, not observation dates.

| Scope checked | Result |
|---|---|
| Ten archive studies, including the fixed Kansas rail window | 10/10 ready; each returned 20 projected positions |
| Inland Sea and four named fossil periods | 5/5 ready; each returned 20 projected collection positions |
| Broad plant and animal GBIF year facets | 2/2 ready; six year positions each |
| Five Europe PMC environmental-literature presets | Water and climate ready; prairie, soils and fossils returned HTTP 503 |

The prairie failure repeated. Direct Europe PMC reads from the inspection
tool also timed out, but the provider's precise production failure cause
was not established. The failed requests do not imply zero publications.
No archive or provider records were edited to perform these checks.

## A distinct, bounded alternative publication index

The public Crossref endpoint returned 12 journal metadata positions for
each of five fixed bibliographic-term queries. Those source reads were
inspected before the retained capture was prepared. The projected metadata
contains only title, journal, publication year, DOI and an empty PubMed
identifier. No abstracts, authors, full texts or unselected source rows
are shipped. The geographic title screen and duplicate-DOI removal retain:

| Topic | Returned positions | Retained DOI reading leads |
|---|---:|---:|
| Konza Prairie & grassland ecology | 12 | 9 |
| Kansas rivers & nitrate | 12 | 12 |
| Great Plains soil moisture | 12 | 12 |
| Great Plains drought & climate | 12 | 8 |
| Kansas fossil environments | 12 | 5 |
| **Total** | **60** | **46** |

These are returned title-screened reading leads, not 46 verified relevant
research findings or necessarily 46 unique works across all five queries.
Crossref term ranking differs from Europe PMC's title/abstract Boolean
search. The broad Crossref result-count estimate is not a topical publication
count, and is not shown as one or combined with Europe PMC counts.

`app/labs/literature-context.json` stores the 46 projected reading leads,
their fixed query URLs, and exact projected-receipt SHA-256 fingerprints.
The capture processing time is `2026-12-08T02:25:20Z`; it is not an
observation or publication date. The inspected metadata input is retained
outside the application in `/workspace/scratch/kfm-next-pass-20261207/`.
`scripts/prepare-literature-context.mjs` recreates the artifact from this
sanitized input; the production prebuild validates every receipt hash.

The source desk now offers automatic Europe PMC → Crossref, or an explicit
selection of either index. Automatic lookup has two bounded attempts within
the existing browser deadline. A valid zero-result primary is not treated
as a failure. Each requested index has a separate server cache identity;
the response carries the actual provider, original query, time and scope.
If the selected lookup fails, a dated Crossref reading list is available in
automatic or explicit Crossref mode; explicit Europe PMC never quietly
substitutes another index. Live Crossref reachability from the deployed
GoDaddy application remains a separate post-rollout verification question.

## Keep a real investigation usable when refresh fails

- Verify the sanitized response fingerprint before replacing visible rows.
- Retain at most eight successful read identities in session memory, keyed
  by exact study, selection, requested index and archive cursor. A failed
  refresh or a tampered response cannot replace the last verified receipt.
  No prior page is reused as a different page or topic.
- A failed next archive page offers Previous page and First page rather
  than trapping the reader at the failed cursor.
- Readable bibliography cards link to original DOI or PubMed records;
  the exact projected table and publication-year figure remain accessible.
- CSV, JSON and browser-local draft reports label current, last-successful
  and dated-retained views distinctly. Literature report links reopen the
  actual captured index and topic, not an unspecified automatic lookup.

This is a read-only source-context and report-usability change. No data
admission, private Site audience or binding, stored record, NEON review
receipt, hosting configuration or publication approval is modified.

## Validation of the hosted candidate

- Production build and TypeScript passed. Full repository lint passed
  under the existing nine-warning limit, with zero errors.
- Stable ordinary test run: **4,540 passed, 27 skipped, zero failed**
  (4,567 tests), after completing the build. The first overlapping
  build/test attempt was discarded because ephemeral build artifacts were
  being replaced during HTTP tests.
- Deterministic 34-card-plate check, nine public lab snapshots, and five
  bibliography receipt checks passed. The retained bibliography reproduced
  byte-for-byte from the inspected input.
- Actual local Chromium checked the retained reading cards on desktop and
  mobile; separately controlled source responses exercised successful
  alternate-index lookup, failed refresh, fingerprint mismatch, topic and
  index isolation, exact fields, save/reopen of a dated bibliography report,
  and recovery from a failed next archive page. The full existing
  34-perspective acceptance journey and 14 available guided report handoffs
  also passed again. These controlled response checks are not a claim of
  successful Crossref access from the deployed host.
- Exact served application input digest (1,532 files):
  `sha256:ff073c8bda4ffa4316302bedca9a8a54dda3565ee0a6e5e49a15a4fc02c06cf2`.

The earlier mobile River Flow browser navigation race is handled separately
in [PR #6428](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6428)
without a runtime change. Its targeted remote labs-scroll and core-delivery
jobs passed. The existing welcome-rail and fauna PRs are separate scopes.
