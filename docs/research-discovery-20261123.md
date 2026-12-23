# Research Discovery — hosted source, 2026-11-23

## Purpose and source

`/research` gives visitors a searchable entry into existing Kansas map sources, a three-source comparison and four guided investigations. It uses this hosted composition's `OFFICIAL_CONTEXT_SOURCES`, `SOURCE_DOWNLOADS` and `SCIENCE_EVENTS`; the observed scope is 59 registered map sources, 13 domains and 18 methods/phenomena. Counts describe catalog metadata, not live provider availability or admitted KFM evidence.

The implementation starts at `a0-hosted-ai-web-20261017@90d4c737f8e8bd7c462e9048241d2b2069956c7c` in `bartytime4life/Kansas-Frontier-Matrix`. The initial monorepo mirror prototype was reconciled with that newer source rather than replacing it. Navigation joins Explorer's More menu and welcome options, Labs, About, the source guide and the existing sitemap. The footer uses the current `/data-library` and `/labs` destinations.

## Visitor workflow

1. Open `/research` and choose a question about surface water, groundwater, fire/smoke or historical infrastructure.
2. Search source names, provider acronyms, dates and limitations, then filter by subject or representation. Show more reveals further results without hiding the total.
3. Select up to three sources. The comparison preserves provider, representation, freshness, cadence, limitations and missing-data wording.
4. Inspect original providers/downloads and open the selected sources in Explorer's Layers display. The map URL contains only selected catalog IDs and explicit workspace controls.

Search, subject, representation and comparison IDs are reflected in a shareable URL. Unknown domains, representations and comparison IDs are discarded; query length and source selection are bounded. Search text is rendered as text. Provider/download URLs accept HTTPS without embedded credentials or safe same-origin paths. The conceptual hero graphic is explicitly labelled as an illustration, not measured data.

## Scientific boundary

Sources retain `EXTERNAL_CONTEXT_ONLY` and their existing dates, reference periods, attribution, fallback and scientific limits. Search and map co-display do not establish compatible units, shared sampling design, spatial or temporal joins, causation, a reviewed analysis or current service health. Science methods retain their existing support labels.

The prairie research section links to the NEON KONZ site, BioStudies accessions E-GEOD-16418 and E-GEOD-35492, and PubMed records 41943985 and 21328008. These public references were checked on 2026-11-23. They are discovery leads only. No study files, sequence data, specimen locations or new dataset records are imported, and existing held Konza candidates remain held.

## Validation at authoring

- Production build: PASS, including staged browser assets.
- Full Node suite using CI's exact Node 22.23.3: **3,337 passed, 25 skipped, zero failed** (3,362 total). The older local Node 22.13.1 lacked SQLite FTS5/RTree; no application or test changes were made to suppress those environment failures.
- TypeScript (`tsc --noEmit --incremental false`): PASS.
- Focused source, science, aquifer, navigation and Konza tests: 104 passed, zero failed.
- New production HTTP tests: two passed as part of the full suite. They check `/research`, canonical identity, advertised assets, entry links, sitemap, valid groundwater comparison and inert/unknown URL input.
- ESLint on the new feature and adjacent edited navigation modules: zero errors; one existing hook-dependency warning at `app/living-welcome/welcome.jsx:213`. Whole-tree lint is not claimed. The root Explorer change is a single navigation anchor.
- Git whitespace and preservation of the original checkout's 23 pre-existing dirty files: PASS.

Exact-head hosted CI, rendered acceptance of this reconciled 59-source version and independent human review remain separate, pending checks at authoring. The initial 48-source mirror prototype's browser screenshots are not evidence of this hosted revision.

## Live delivery boundary and rollback

Public HTTP observation on 2026-11-23 found `/research` returning 404. `/api/build` reported source digest `sha256:db2a82e8ee4e82f34705574f59765c39860694cca1a878363d5b4c667aa002ad`, 1,401 inputs, null source commit and `WORKTREE_MODIFIED`. The clean hosted base has digest `sha256:4d281f02737167c4befdb976bfc1a880c50510cab5f0c39f7385ac1100477e3b`; neither proves this candidate is published.

Chrome lists the signed-in dashboard for GoDaddy app `urdng3v1vk`, but page reads fail with `Cannot read properties of undefined (reading 'timeoutMs')`, including after the user reconnected Chrome. No dashboard settings, Preview pull or Publish was performed. Verify the connected branch, exact Preview revision and build identity before publishing; read back `/research`, its assets and `/api/build` afterward. Preserve environment settings, models, relay, storage and DNS. The original private Sites project remains separate.

The application, tests, guide and receipt stay in their established roots under the standalone composition's existing placement/ADR-0029 boundary. No authority, source admission or publication semantics change. Rollback is a focused revert of this feature and redeployment of a verified prior application revision; no data migration is required.

## Browser follow-up — 2026-11-23

Local in-app-browser verification of the reconciled hosted version passed at 1440×1000, 390×844 and 320×844. Page width remained bounded at each size; the comparison table scrolls within its own region on phones. Search for `USGS streamflow` returned River Pulse; incompatible filters produced the recovery state; Show all restored the catalog. Progressive results changed from 9 to 18, and groundwater + dated snapshot filters returned four sources.

The guided groundwater comparison retained its three distinct source periods and handed exactly those three layers to Explorer's On map view. Research-page browser errors were empty. A footer jump initially targeted the outer scroll container; the fix moves its anchor to the inner navigation. A fresh production build and reload confirmed that Back to top returns the scroll position to zero. The nine research unit/HTTP tests, TypeScript and edited workspace ESLint passed after this fix.

Desktop, comparison and phone screenshots are saved on the owner's computer under the chat's visualization directory. These are local rendered checks, separate from Chrome, CI and Published acceptance. Chrome dashboard reads remain unavailable. The initial generation receipt is retained; the successor browser receipt records the final workspace and guide hashes without rewriting that history.

## Landscape navigation correction — 2026-11-23

Hosted run `45252651884` passed the full Node suite but failed the unchanged River Pulse browser journey at 568×320: the added Research Discovery menu row pushed Status below the viewport. The base `90d4c737f8` had a successful push run `45244049607`. Local reproduction measured the Status button at y=337–381 in a 320px viewport; this was an introduced navigation regression, not an inherited failure.

The More menu now has a viewport-based maximum height, vertical scrolling and contained overscroll. Its opaque surface avoids a backdrop-filter containing block that would clip the nested fixed Compose panel. At 568×320, the menu fits y=55–305; Status is natively clickable after menu scrolling, and the Compose card fits y=62–310 with its center painted and controls reachable. No browser assertion or deadline changed.

Production rebuild and 78 focused navigation/research unit/HTTP tests passed. The complete local Node 22.23.3 suite was repeated after the final CSS: 3,337 passed, 25 skipped, zero failures. Final-head hosted CI remains a separate pending gate; the earlier failing run is retained as failure evidence.


## Source access and readable credits — 2026-11-27

Fresh repository readback found the NEON handoff merged in PR #6074 and its
exact-head CI completed successfully. The public Research page includes both the
NEON entry and the newer observation/science tools. This increment starts at
hosted head `91475ab9000f689af86d6ed8956af7bf11362c4b`; it preserves those newer
features and the separate original checkout.

Every source card now exposes the existing registered data/download destination
and its original descriptive label. Users can inspect data without selecting a
comparison first. Map, provider and data links have source-specific accessible
names; data links occupy their own wrapping row. The comparison adds an
attribution/reuse row alongside the existing dates, cadence and scientific limits.

Provider and license credits use React text and validated links. Only the
registry's simple quoted `a href` markup becomes a link. Unsupported markup stays
inert text; executable, credential-bearing, protocol-relative and HTTP credit
links do not become active links. This is a deliberately limited renderer for
current registry credits, not a general HTML interpreter. Registry metadata,
source counts, release status and provider refresh behavior are unchanged.

Production build, TypeScript, changed-area lint and all 12 focused unit/HTTP
checks passed on Node 24.11.1. HTTP checks verify readable OSM/ODbL credits, the
real generalized-data link without comparison, accessible names and the civic
license in comparison. No provider payload is requested by those tests.
Chrome attachment still requires a desktop network policy, and the in-app
browser is unavailable in this session. New visual/responsive acceptance and
publication remain separate checks; no fresh screenshot is claimed.


The complete local Node 24.11.1 suite passed: **3,896 passed, 25 skipped, zero
failures** (3,921 total). Fresh public `/api/build` reported 1,570 application
inputs with digest `sha256:686a790b2f0e9e4688c44bb89275e2596e6761f4211d43b89c5b45aeadb71624`,
matching the current hosted base's committed inputs. The public response still
reports a null source commit and `WORKTREE_MODIFIED`; the match establishes
application-input parity, not deployed Git, build-byte or release identity.
The new change's input digest is
`sha256:d3a8be869a7b8aac8d52bd5196441c5596a052e98e2d62516845250c4b70a03a`.
Its publication and hosted CI remain separate from the completed local checks.


## Catalogue navigation and reference clarity — 2026-11-29

This follow-up starts at public source `1fe81efcfe35966237f3403f119587c3bd0c07df`.
The owner-merged Science/Data Library work in #6199 and newer basemap diagnostics
are retained. It changes the existing Research implementation, tests and guide.

Selecting a source after Show more preserves the expanded catalogue and the
control's keyboard ownership. A sticky selection tray names the selected
sources and offers Review comparison and Clear selection. The three-source
limit remains explicit; source cards retain all provider, data-access and reuse
links. Phone navigation keeps Science & Labs and All subjects available.

Search text is prepared once per source list, then reused across filter and
selection updates. The regression counts 59 source-title reads at preparation
and no additional reads for four filter changes plus a selection. This is
avoided repeated work, not a measured latency or FPS improvement. Search also
matches accent-normalized registry text and missing-data wording.

Filter edits preserve unrelated URL parameters, the current fragment and router
history state. History failure leaves controls usable; Back restores query,
filters and comparison. Empty recovery returns focus to search and retains the
comparison. Guided investigations have real query-bearing links for copy,
modified-click and no-JavaScript navigation. Ordinary activation scrolls and
focuses the comparison after the restored catalogue has committed. Removing or
clearing comparison sources returns focus to the persistent comparison heading.

Single-source comparisons fit the page width. Multiple sources retain an
explicitly labelled horizontal-scroll region, keyboard instructions. Source selection does not qualify compatibility,
source availability, admission or causation.

The existing two PubMed references were checked through NCBI Entrez and their
indexed titles and citation details are shown directly. See
[PMID 41943985](https://pubmed.ncbi.nlm.nih.gov/41943985/) and
[PMID 21328008](https://pubmed.ncbi.nlm.nih.gov/21328008/). The two existing
BioStudies records now expose their catalogue titles, array-assay type and
catalogue release dates separately from Konza study years:
[E-GEOD-16418](https://www.ebi.ac.uk/biostudies/studies/E-GEOD-16418) and
[E-GEOD-35492](https://www.ebi.ac.uk/biostudies/studies/E-GEOD-35492).
These are bibliographic and study-metadata checks, not independent replication
or new dataset import. The NEON link retains its earlier check date and all
source/rights/sensitivity/review boundaries remain.

Validation for this follow-up is recorded in its delivery report and PR.
An initial rendered check caught a scroll-before-layout race in the candidate;
its regression and screenshot are preserved. No browser deadlines, failure
assertions or source holds were weakened. Publishing remains a separate step.
Rollback is a focused revert; no migration or store operation is required.
