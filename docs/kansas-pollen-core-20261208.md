# Ice Age to Prairie — measured Cheyenne Bottoms pollen core

**December 8, 2026 · hosted-branch candidate**

## Delivery reconciliation

The verified hosted parent is `eb64b1b257b5a1350c00056f560fd129195db345`,
the merge of [PR #6440](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6440).
All four PR workflows finished successfully. At the beginning of this pass,
the public build readback for `urdng3v1vk` still identified its predecessor:
1,534 application inputs with digest
`sha256:07b0a48f81ed01caec265d222e5c71bc350d0bfea9df239219f2f91a9780671d`.
The clean hosted parent independently reproduced the newer 1,535-input
digest `sha256:ee7c640104363c826ea595569ed720fa849a5d0148348e95114d9209f6d53840`.
These are application input identities, not site deployment approvals.
A later readback during this pass matched the newer 1,535-input hosted
parent exactly: PR #6440 is now present in the public application. The
new pollen candidate has not been published.

Ice Age to Prairie previously had a connected Neotoma metadata reader and
a separate p3k14c date metadata reader. Neither constituted a measured
pollen diagram or a continuous age model. The new focused investigation is
linked from that existing card and the related source desks; the original
34 perspective addresses and 21 collections remain unchanged. It does not
pool the NOAA core with the independent Neotoma or radiocarbon archive pages.

## Actual archived data, with two format checks

- Original contributor: **G. G. Fredlund**, *Late Quaternary Pollen Record
  from Cheyenne Bottoms, Kansas*, Quaternary Research 43 (1995), 67–79.
  [Publication DOI](https://doi.org/10.1006/qres.1995.1007).
- NOAA NCEI / North American Pollen Database, [raw counts, all pollen
  types](https://ncei.noaa.gov/pub/data/paleo/pollen/asciifiles/fossil/ascfiles/gpd/cheyenne.txt)
  (GPD ASCII edition 23 Mar 00), and [Fossil 70 harmonized
  counts](https://ncei.noaa.gov/pub/data/paleo/pollen/asciifiles/fossil/f70files/gpd/cheyenne_f70.txt)
  (27 Mar 00). Both explicitly request acknowledgment of contributors and
  the North American Pollen Database. The file edition is not an observation
  or deposition date.
- The fixed public file pages returned complete code-text extractions:
  90 variables × 100 levels and 71 variables × 100 levels, respectively.
  The execution environment's direct provider download returned HTTP 403;
  no substitute network path or raw-byte integrity claim is made. The SHA-256
  values below bind the inspected UTF-8 text extractions, not provider raw
  bytes or a provider digital signature. The raw extractions remain in the
  task's scratch directory, outside the Git shipping tree.

| Text extraction | Bytes | SHA-256 |
| --- | ---: | --- |
| Raw GPD all types | 79,976 | `1e20ac594a3de42305f58af864b6f6837182be2d767d6bddee407fd585adb92d` |
| Fossil 70 | 63,942 | `33857d1fc6f78e9dfa4fd7ba1d35b5a96799a787f37971c7dde3f3489cd68283` |

The parser checked exact dimensions, group codes, level headers, row lengths,
numeric tokens, source labels and chronological notes. Source group A is
trees/shrubs and B is herbs (as described in the indexed NOAA GPD ASCII
format guide; its old page currently redirects). The archive's named
`Poaae` / harmonized `Poaae.ud` and `Art` variables supply the grass and
Artemisia subsets. The four nonoverlapping displayed groups are A, grass,
Artemisia, and remaining B. Spores, aquatic, unknown and reworked types and
ancillary sediment variables are excluded from the denominator.

All **100** depths, source modeled ages, A+B count totals and the four
group-count vectors, plus all six dating controls, match between the raw
and harmonized table formats. This is a format cross-check of the same
record, not a second independent field dataset.

`scripts/prepare-pollen-core.mjs` produces only the safe grouped projection.
It rejects inconsistent or incomplete extracts. The generated artifact was
reproduced byte-for-byte on December 8 using the same two inspected inputs
and extraction-processing time `2026-12-08T16:11:13Z`:

- Safe projected receipt: `bd6b43bdf4560525be8c73e117d4224285103432c1ab7ee5e29f3e0ad01a5e27`.
- Generated JSON file SHA-256: `977e176128015b5706a96ee3c20b75cd1d45599a98ac7901116ba653fef130be`.

The source-specific model verifies the full projection fingerprint before the
browser renders the counts. The production prebuild independently validates
the exact schema, values, bounds, selected source contracts and receipt hash.
No precise coordinates, sample identifiers, laboratory numbers, original
taxon-level records or archaeological site information are shipped.

## What the measurements support

The 100 measured levels span 218–1,919 cm and have **26–500 A+B counts**
per level. Twenty levels lie above the documented 588 cm unconformity and
80 below it. The sample positions immediately adjoining the break are
578 and 602 cm; their supplied modeled ages are 10,719 and 23,862 yr BP.
Their difference is **not** interpreted as a measured missing-time duration.
The file notes problematic bulk-sediment dates (old carbon), rejection of
one reported radiocarbon control at 1,256 cm, and the top 218 cm of spoil
deposits. The NAPD 1 model uses the top of the marsh deposits and five dates.
Do not convert the reported ages into calibrated calendar dates or construct
a new calibration or continuous age model.

As an independent calculation check, an exact rational implementation
recomputed each unweighted sample-level median from the source integers
before rounding to two decimal percentage points:

| Selected measured section | Levels | Trees/shrubs | Grass | Artemisia | Other herbs |
| --- | ---: | ---: | ---: | ---: | ---: |
| All | 100 | 19.52% | 14.04% | 25.16% | 35.28% |
| Above break | 20 | 3.64% | 8.01% | 3.25% | 84.66% |
| Below break | 80 | 21.87% | 15.75% | 26.72% | 33.03% |

Medians are independent across levels with unequal depth spacing and
different count support; they do not sum to 100% and are not a temporal
average, a pooled abundance estimate, or a reconstruction of vegetation
cover or climate. Source counts and denominator accompany every level.

## Investigation and report workflow

`/labs/pollen-core` uses actual depth spacing on the vertical axis and a fixed
0–100% horizontal scale. Discrete sample marks do not invent intervening
observations. The full four-group diagram has a readable single-group phone
version. Sections above/below the unconformity, the focused group and selected
measured level have explicit controls. The independent dating plot preserves
the source modeled positions, six reported radiocarbon values with their
stated asymmetric SD bounds, and the rejected date; no curve crosses the
sediment break. Exact level and control tables remain reachable.

The CSV contains the selected depth section, original grouped counts, their
denominators and labeled shares. JSON contains the entire safe snapshot with
its selection and projection hash. Report Studio accepts three distinct
captures: a selected measured level, independent section distributions, or
the reported dating controls. Each includes source metadata, exact support,
limitations, original extraction hashes and the retained projection hash.
The report URL contains only bounded named controls and the capture hash;
if the retained capture changes, the lab explicitly distinguishes the new
context instead of silently claiming exact replay. Reports remain free and
browser-local.

This is a retained, historical, source-context investigation, not an admitted
KFM evidence product, a new DB record, an approved regional reconstruction,
or a live climate feed. No original private Site, audience, binding, database,
source allow-list, NEON approval, secret or hosting setting is changed.

## Candidate verification

- The standalone application rebuilt successfully with 1,541 application
  inputs and source digest
  `sha256:c1d6a8f8e54d21bd1b40dfc9bd6d34768f8fc2ed3cfb9fe94a9d87743694bc8f`.
  `/api/build` on the tested loopback server returned that exact identity.
- Prebuild validation passed for the 9 public Labs snapshots, 5 retained
  bibliography receipts and the 100-level/6-control pollen projection.
  The 34 original card plates also passed their deterministic check.
- Full ordinary Node suite: 4,621 tests, 4,594 passed, 27 skipped, no
  failures. TypeScript and lint completed successfully (nine pre-existing
  image-element warnings, no errors).
- Real-browser checks exercised the supporting link, desktop and phone
  depth marks, fixed percentages against source integers, separate age
  segments, exact CSV and JSON downloads, report attachment, rejected date,
  retained-view replay and stale-capture warning. The separate record
  regression verified all 34 original lenses, 14 guided report handoffs
  and the existing withheld NEON boundary. Report portability verified
  actual navigation, local import, saving/reordering, downloads and
  standalone rendering.
- The full Labs browser matrix reached all 34 perspectives and all six
  workspaces at 1440×900, 390×844 and 568×320. Its initial run passed 13 of
  14 cases: one new desktop assertion counted 20 collection elements
  before the server had finished streaming the 21st. The focused retry and
  all eight source/snapshot/history cases on their unchanged repeat passed.
  The new test now waits for the complete 21-collection document before
  counting and opening the supporting link; application inputs are unchanged.
  The eight-case source/snapshot/history sequence then passed again with
  screenshot capture enabled and the corrected readiness assertion.
- A sample browser-local report with all three pollen capture types was
  exported as JSON, Markdown and self-contained HTML. Chrome printed the
  exact HTML to a nine-page PDF; the cover and radiocarbon range figure
  were visually inspected along with the desktop and portrait lab views.
  These are local verification artifacts, not a report publication.
