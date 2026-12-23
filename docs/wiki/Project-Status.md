<!--
KFM_WIKI_SOURCE
page_id: Project-Status
title: Project Status
status: source-grounded documentation candidate; independent review pending
updated: 2026-12-14
authority: orientation-only; repository evidence and adopted authority outrank this page
source_path: docs/wiki/Project-Status.md
previous_evidence_checkpoint: main@d4d84171653a2f2582b48ece511dc010857fde15; historical-hosted@bbcec824fe57e6be0409ba1e35d737fa99581560
reviewed_sources: main@fcc5df777150e40430b7570833297a6c00fb1141; hosted@ccdf1e3d112420cf6eb82c16354a44bd289e0e09
publication_effect: none until reviewed source is separately synchronized
-->

# Project Status

## What can I rely on?

**December 14, 2026 · HOLD**. Match each question to its evidence. Each source link fixes the revision used for this review.

| Question | Evidence | Still open |
| --- | --- | --- |
| Can Python parse the capture module? | [Main at fcc5df77](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/fcc5df777150e40430b7570833297a6c00fb1141/tools/local_data/manage.py) compiled with Python 3.14.4. The earlier syntax failure below belongs to the December 8 revision. | Installation, private payloads, running services and recovery on Dev. |
| Does an importer understand a changed header? | [Provider fixtures](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/fcc5df777150e40430b7570833297a6c00fb1141/tests/local_data/test_provider_csv_headers.py) exercise GNIS and PBDB layouts. | Scheduled completion, provider edition and a matching receipt. |
| Did the passage I revisited change? | [Hosted reader at ccdf1e3d](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/ccdf1e3d112420cf6eb82c16354a44bd289e0e09/app/data-library/page.tsx) keeps digests for up to 64 offsets per mounted reader. | Unseen parts, evicted offsets and original file integrity. |
| Can I compare these values? | [Cell representation](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/ccdf1e3d112420cf6eb82c16354a44bd289e0e09/app/data-library/collection-browser.ts) distinguishes a missing key from a present value. | Compatible definitions, units, location, time and method. See [Scientific Methods](scientific-methods.md). |

To claim a delivered fix, capture the served build identity, date, browser and viewport, steps and observed result. Repeat the affected task on desktop and phone. Record failure or missing evidence even when a source test passed.

**December 17, 2026: the gap between the docs and what ships.** [What works, what is promised, and the plan to close the gap](../project-reality-and-delivery-plan.md) lists each promise the documentation makes. Each one has a [tracking issue labelled `promise`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues?q=is%3Aissue+label%3Apromise).

## December 8 source checkpoint

| Area | Finding at the inspected source | Outstanding evidence |
| --- | --- | --- |
| [Dev Studio](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/d0192637d2afa0c0d572ac6ebc982c2d943c26dc/tools/local_data/intake_studio/README.md) | Overview, Research, the source directory and historical handoff drill-down are present. | Installed revision, real archive coverage and local integrity results. |
| [Capture CLI](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/d0192637d2afa0c0d572ac6ebc982c2d943c26dc/tools/local_data/manage.py) | Python compilation fails on line 287 of `d0192637`. [Repair #6447](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6447) is tracked separately. | Qualification of a repaired checkout before Dev use. |
| [Hosted investigation reports](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/eb0878c3ba4c9c5a17d2f158e349f51a095f6943/docs/kansas-record-applied-reports-20261207.md) | The hosted tree contains applied-source reports with exports and provenance. | Matching delivered build and rendered browser acceptance. |

Release posture remains **HOLD**. Dated readbacks below refer to the builds and features they identify.

**November 11, 2026: source identity first, then the claim.**

## Public site — November 23, 2026

The public site at [kansasfrontiermatrix.com](https://kansasfrontiermatrix.com/) was last read back against its source at
commit `9c8e5447` on November 23, 2026
([record](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/runbooks/godaddy-node-hosting.md#public-readback-2026-11-23-third)).

**Working and verified on the public site**

| Area | State on November 23 |
|---|---|
| County pages and Kansas records | 105 county pages and 22 records, generated from shipped datasets; 130 addresses in the sitemap |
| Counted map layers | Bridges, National Register places, trail sites and walk-in hunting tracts draw as numbered circles, with in-view counts |
| Live feeds | Thirteen feeds keep one good provider answer for the lifetime they declare, so a second visitor does not trigger a second provider read |
| Drought Monitor | The Kansas week-by-week series answers again (1,403 weeks from January 2000) |
| Event Observatory | Radar frames load |
| Failed reads | A provider failure reaches the visitor as the route's own explanation, not a bare error code |

**Known gaps, stated plainly**

| Gap | What a visitor sees | What it waits on |
|---|---|---|
| DeFlock camera layer | Its outage message | The provider; no substitute locations are used |
| Knowledge search | A storage-unavailable answer | Provisioning its store, or hiding the entry points |
| Chat | By code review, its job limit is site-wide (30 an hour), so one script could use it up for everyone. Not observed happening | A decision on a per-visitor limit |
| Station streamflow | Not cached; one "too many requests" answer from USGS pauses it for all visitors | A cache for station reads |
| Crop lookup by point | Unavailable | The provider's point service, which was answering 503 |
| River direction lookup | The path appears first; the elevation estimate can take 13 to 35 seconds | A slow elevation service |

None of this is production readiness, security certification or scientific validation. It is
what was checked, and what was found, on the dates shown.

## November 11 repository checkpoint

| Surface | Recorded result | Boundary |
|---|---|---|
| Inspected monorepo | main `d4d84171653a2f2582b48ece511dc010857fde15` | Contains externally merged PR #5822; its tree equals that PR's head tree |
| Explorer source | `apps/site/source/` at `8a532b34eb691c06a53325ef553ea248ebbb11d5` | Preserved Sites lineage plus repository overlays |
| Local application validation | Build/types; 1,804 Site tests; lint zero errors and 77 inherited warnings | Node 22.13.1 and clean exact-lock install |
| Conformance and route smoke | 380 checks including 79 mirror checks; 110 smoke checks across 79 routes | Fourteen provider-only routes unexercised |
| PR #5822 CI | 52 successes and one skip at readback | Exact submitted head; merge and deployment are distinct |
| Browser and deployment | Interval-load browser acceptance pending; no new deployment performed | The browser tool could not create a test tab |

[Current review and documentation audit](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/reports/documentation-currentness-review-20261111.md) ·
[Explorer guides](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/apps/site/source/docs/README.md).

The following qualification remains historical. Its public Node counts and
media do not describe the current repository mirror or a freshly read deployment.

## Historical public qualification — October 27, 2026

| Surface | Result | Evidence boundary |
|---|---|---|
| Monorepo source | `17f106d558674ec92a11809bcf3a06c82453777e` inspected | The documentation author's base, not a runtime deployment |
| Public Node application | `bbcec824fe57e6be0409ba1e35d737fa99581560`; exact-lock install and production build completed | Separate standalone source tree |
| Node tests | **1,934 pass · 19 skip · 0 fail; 1,953 total** | Full existing application test command on this execution host |
| TypeScript | `node_modules/.bin/tsc --noEmit` exited zero | Same application revision and installation |
| Recorded media | Five complete source captures; input/output hashes, duration, dimensions and finite motion checked | Existing October 20 renderer output, not a production speed recording |
| Browser observation | Public category welcome and water-tour selection inspected in Chrome | Session-limited UI observation; complete tour playback/provider health not certified |
| Native wiki | Source prepared for reviewed synchronization | A draft PR does not publish the separate wiki |

[Detailed commands, skipped coverage and limits](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/a27c45354b461cd2fd5978efe7a7aacfc5f064ac/docs/reports/documentation-showcase-qualification-20261027.md) ·
[Application source](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/bbcec824fe57e6be0409ba1e35d737fa99581560) · [Media provenance](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/974d3b340e619effc91d8da98cf9e67d95119df9/docs/brand/readme/showcase-media.json).

## What those checks cannot establish

The 19 skipped tests remain skipped. Test execution is bounded to the test inputs
and host; it does not establish real-provider coverage, owner-host throughput,
whole-site accessibility, other browser engines, sustained GPU/memory behavior,
scientific validity, live inference health or source admission/release closure.
No repository-wide security certification or production performance gain is claimed.

## Keep the source histories distinct

| Responsibility | Source |
|---|---|
| Public Explorer, chat and Node routes | [Hosted composition](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/bbcec824fe57e6be0409ba1e35d737fa99581560) |
| Evidence contracts, schemas, policies, connectors and release support | [Monorepo](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/17f106d558674ec92a11809bcf3a06c82453777e) |
| Preserved Sites application | [apps/site](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/17f106d558674ec92a11809bcf3a06c82453777e/apps/site/README.md) |
| Human orientation | Reviewed `docs/wiki` projected into the native wiki |

Earlier pages in this wiki retain explicitly dated historical checkpoints. In
particular, October 9 owner-private Sites metadata does not describe today's separate
public Node website. Current source selection is explained in [Getting Started](Getting-Started.md).

## Status language

**CONFIRMED** means verified for the named scope. **PROPOSED** means unadopted or
unverified design. **NEEDS VERIFICATION** identifies a remaining check. **UNKNOWN**
means evidence is insufficient. A green test, map display, generated answer or wiki
page cannot perform review, approval, deployment or governed publication.

[Development and Validation](Development-and-Validation.md) · [Governance and Evidence](Governance-and-Evidence.md)
