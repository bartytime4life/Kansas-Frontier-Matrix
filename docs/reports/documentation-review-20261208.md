<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/reports/documentation-review-20261208
title: December 8 documentation review
type: report
version: v1.0
status: reviewed source and bounded checks; operator and release acceptance pending
owners: ["@bartytime4life"]
created: 2026-12-08
updated: 2026-12-08
policy_label: public-documentation
current_path: docs/reports/documentation-review-20261208.md
owning_root: docs/
responsibility: identify branch-specific workflows, checks, and outstanding evidence
truth_posture: CONFIRMED for named source and bounded checks; UNKNOWN installed identity and deployment
related:
  - ../runbooks/local-intake-studio.md
  - ../runbooks/sql-feeds.md
  - ../runbooks/local-acceptance-evidence.md
[/KFM_META_BLOCK_V2] -->

# Studio, pipeline and hosted science documentation review

**December 8, 2026 · Release HOLD.** Use the private Studio on the Dev PC for the owner's originals, archive, review history and local research. Use the standalone hosted Explorer for public-facing map and research workflows. The preserved Sites mirror in main has a separate source history. No runtime identity can be inferred from the branch name.

| Source inspected | Responsibility | Qualification still needed |
| --- | --- | --- |
| [Main `d0192637`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/d0192637d2afa0c0d572ac6ebc982c2d943c26dc) | Studio accounts, Working Data, Library, ingestion, SQL recovery and evidence inspection | Installed code fingerprint, archive coverage, retained receipts and an owner-local verification run |
| [Hosted `eb0878c3`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/eb0878c3ba4c9c5a17d2f158e349f51a095f6943) | Science directory, Kansas Record, source desks, report drafts and map controls | Delivered application-input match plus actual desktop and phone journeys |
| [Preserved Sites mirror](../../apps/site/README.md) | Separate application mirror and receipt chain | Follow its independent reconciliation and publication process |

## Follow one item through Studio

1. Start at Overview. Pick a question the archive can answer. Verify the selected county, source dates and completeness in Research. A registered source in the directory can still lack data for the selection. [Research implementation](../../tools/local_data/intake_studio/research.py)
2. For a private original, save its review before **Send to KFM**. The captured review has an identity independent of later edits. Inspect the transfer receipt, saved review digest and Working Data edition. A missing match leaves the handoff unresolved. [Handoff inspection](../../tools/local_data/intake_studio/intake_evidence.py)
3. Open the exact dataset edition and read its capture, operator and applicable Qwen evidence. Retain rights and sensitivity holds. A matching review digest identifies that review. It cannot establish the original's bytes or the validity of its scientific claims. [Dataset evidence](../../tools/local_data/intake_studio/dataset_evidence.py)
4. For native byte checking, select the precise manifest and a qualified verifier. Metadata comparison reads declared manifest fields. `plan` can read and hash payloads. `verify` is intended to check stored objects and native metadata. Keep original bytes, receipts, screenshots and model information local. [Local store guide](../runbooks/local-pc-data-store.md) · [integrity contract](../runbooks/private-evidence-integrity-contract.md)

## Diagnose the pipeline

| Observation | Interpretation and evidence to inspect |
| --- | --- |
| Hourly source capture no longer requires a full-index scan in the source design | [Capture registration](../../tools/local_data/capture_registration.py) uses recent receipts and the native intake checks. Inspect the installed unit ordering and the capture's terminal record before crediting a particular run. |
| A recovery report lists a recent completion | Check the named feed, checkpoint and source period. The default report covers 19 hourly/daily feeds. A healthy execution can leave backfill outstanding. [Recovery logic](../../tools/local_data/sql_feed_recovery.py) |
| FAA APT archive decoding fails | The [bounded inspector](../../tools/local_data/inspect_faa_apt_20261126.py) emits a BLOCKED attempt on stdout. Preserve that evidence. It cannot establish a usable edition or replace an active pin. |
| Native capture actions fail at startup | At the inspected main SHA, `python3 -m py_compile tools/local_data/manage.py` fails with an indentation error on line 287. This blocks importing the module and dispatching its commands. [Repair #6447](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6447) targets that defect. |
| Receipt-driven queue, bounded QUARANTINE batches or coordinated schedule proposed | The observed changes form a dependent series after the repair. Inspect each base, head and checks before treating it as available in a checkout. Installed scheduling requires separate evidence. [Queue #6448](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6448) · [batches #6449](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6449) · [scheduling #6450](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6450) · [observer #6452](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6452) |

## Read a hosted science result

| Investigation | What the selection supports | Limit to preserve in a report |
| --- | --- | --- |
| [Weather and corn heat](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/eb0878c3ba4c9c5a17d2f158e349f51a095f6943/docs/weather-study-reports-20261208.md) | Consecutive qualified station-days or growing degree days over an applied window | Missing days break confirmed runs. Reported heat accumulation alone cannot predict crop loss or yield. |
| [Cheyenne Bottoms pollen](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/eb0878c3ba4c9c5a17d2f158e349f51a095f6943/docs/kansas-pollen-core-20261208.md) | Group counts at 100 sampled depths with recorded dating controls | Two file formats describe one record. Preserve the discontinuity and modeled-age limitations. |
| [Biodiversity](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/eb0878c3ba4c9c5a17d2f158e349f51a095f6943/docs/biodiversity-record-figures.md) | Indexed Kansas-filtered occurrence counts by group and year | Animal classes overlap their parent. Changes in reporting effort can change counts. |
| [Satellite observations](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/eb0878c3ba4c9c5a17d2f158e349f51a095f6943/docs/satellite-library.md) and [Fauna](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/eb0878c3ba4c9c5a17d2f158e349f51a095f6943/docs/fauna-map.md) | An advertised imagery time or an event-year record-density layer and separately attributed management boundaries | Product availability, usable pixels over a place and completeness are separate checks. |
| [Applied reports](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/eb0878c3ba4c9c5a17d2f158e349f51a095f6943/docs/kansas-record-applied-reports-20261207.md) | A draft section can freeze an applied selection with values and source references | A fresh source read can return different values. Keep the export and its limitations. [Portable report format](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/eb0878c3ba4c9c5a17d2f158e349f51a095f6943/docs/kansas-research-report-portability-20261207.md) |

## Coverage and remaining verification

The baseline no-network Markdown link scan covered **5,138 files** on main (122,346 local targets) and **220 files** on the hosted branch (212 local targets). It exercises tracked `.md` and `.markdown` file and fragment references understood by the repository checker. External links, inline HTML, rendered layout and factual accuracy require other checks. Semantic revision focused on active entry points, operator procedures and science/report usage. Dated evidence, fixtures, generated projections and adopted authority retain their original meaning.

Main had one inherited missing catalog anchor. The [existing trusted-base proposal](documentation-currentness-review-20261111.md#frozen-catalog-navigation-proposal) identifies the frozen file and the transition needed. Hosted had one incorrect home-inference heading link. The companion hosted revision repairs it. The [maintenance runbook](../runbooks/documentation-maintenance.md) gives the reproducible link, metadata and graph checks.

Main's synthetic recovery, FAA and wiki-contract checks and the hosted report, source-desk, weather, pollen, biodiversity, satellite, Fauna and capacity tests have distinct scopes. See the documentation pull requests for the results at their submitted heads. Dev installation, private archive completeness, native byte integrity, inference, provider availability, full browser acceptance and delivered-build identity remain **NEEDS VERIFICATION**.

These guides stay in the existing documentation and operator roots under [Directory Rules](../doctrine/directory-rules.md) and [ADR-0029](../adr/ADR-0029-adopt-directory-governance-standard-v2.md). Revert the relevant documentation commit and its navigation links together. Each branch can be reverted independently.
