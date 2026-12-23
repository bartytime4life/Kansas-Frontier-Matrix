# Kansas harvest ledger — state estimates, 2000–2025

> Historical baseline: the original 25-overview candidate and test evidence below are preserved. See [2013 source reconciliation](kansas-harvest-2013-reconciliation.md) for the proposed alternate-publication recovery; no deployment or source admission is implied.

**December 8, 2026 (Central time) · hosted-branch candidate**

## Delivery reconciliation

Start from hosted composition `urdng3v1vk` on `a0-hosted-ai-web-20261017`,
merge commit `9be71f7176c6ef9955f9c63fa983bbccc4048999` (PR #6442).
It contains the measured Cheyenne Bottoms core (PR #6441, all four workflows
successful) and the newer groups of source-bound biodiversity figures. The
clean hosted parent independently reproduces **1,544** application inputs,
`sha256:b00ca1e48f7476f96252d9e57829c124ca4ac8bafc16f4dec99e820f6a1639e3`.
The public `/api/build` read obtained through the public web inspection tool
still identified `eb64b1b257b5a1350c00056f560fd129195db345` (1,535 inputs,
`sha256:ee7c640104363c826ea595569ed720fa849a5d0148348e95114d9209f6d53840`).
The Cloud direct read returned HTTP 403; the public inspection result is a
dated readback, not proof that the latest merges are deployed. Independent
weather-run/corn-heat PR #6443 was open at the start of this work; the ledger
does not implement that investigation or take over that branch.

The Harvest card previously showed a bounded crop archive page and linked
soil observations. Those are preserved. This new supporting lens asks a
different question: how do *statewide* harvested grain area, published yield
and production compare across observed harvest years? It adds no home-card
family or original story ID. All 34 original perspective URLs, 21 collections,
the private original Site, public-source approvals, database bindings, report
pricing (free), and hosting configuration remain unchanged.

## Inspectable original source

**USDA National Agricultural Statistics Service, State Agriculture Overview
for Kansas**, annual crop tables. Each actual source is a year-specific link:

- [2000 overview](https://nass.usda.gov/Quick_Stats/Ag_Overview/stateOverview.php?state=Kansas&year=2000)
- [2012 overview](https://nass.usda.gov/Quick_Stats/Ag_Overview/stateOverview.php?state=Kansas&year=2012)
- [2023 overview](https://nass.usda.gov/Quick_Stats/Ag_Overview/stateOverview.php?state=Kansas&year=2023)
- [2025 overview](https://nass.usda.gov/Quick_Stats/Ag_Overview/stateOverview.php?state=Kansas&year=2025)

Every request from 2000 through 2025 was attempted. **25 of 26** year pages
returned a complete crop table with the corresponding `USDA/NASS YEAR State
Agriculture Overview for Kansas` title and a matching USDA final URL. Some
large-batch timeouts were recovered through smaller batches of the same public
URLs. The 2013 request returned HTTP 403 and was not retried through an
alternate endpoint. It is explicitly **not retrieved**, not a claim about
whether NASS published that crop year. The 2026 crop year (whose estimates can
still change) is outside the fixed range. Direct Cloud retrieval of the NASS
pages was restricted; the evidence is the inspected public HTML extraction,
not a downloaded original file or a provider-signed payload.

The 25 source wrappers live outside the shipping tree in the task scratch
directory `/workspace/scratch/kfm-harvest-20261208/source-YYYY.json`. Each
preserves its year, requested URL, final URL, page title and exact inspected
HTML text. The application retains only the four named crop rows, annual
metadata and SHA-256 fingerprints of the inspected UTF-8 HTML strings (not
provider raw bytes). `scripts/prepare-harvest-history.mjs` checks identities,
the exact column header and crop labels, decimal/integer tokens, units, and
both observed cleaned-table layouts. It rejects missing, repeated or ambiguous
crop values, mismatched titles/dates and impossible area/production contracts.
No unrelated cattle, price, individual farm, field location or lease data is
shipped.

| Crop | Planting row | Harvested-area, yield, production row |
| --- | --- | --- |
| Winter wheat | `WHEAT, WINTER` | `WHEAT, WINTER` |
| Corn grain | `CORN` (all-purpose) | `CORN, GRAIN` |
| Sorghum grain | `SORGHUM` (all-purpose) | `SORGHUM, GRAIN` |
| Soybeans | `SOYBEANS` | `SOYBEANS` |

For corn and sorghum, the source's separate planting row includes all uses.
The grain rows' leading blank planting cell is either retained or omitted in
the inspected HTML layouts. Explicit units and the named rows disambiguate
grain harvested acreage from planting. Silage, irrigation subdivisions and
duplicate parent wheat totals are excluded. Never label the difference between
all-purpose planted acreage and grain-harvested acreage as crop failure or
loss. Bushels are commodity-specific; do not sum the crops or interpret a
comparison of bushel yield as a comparison of mass productivity.

### Source and arithmetic checks

The deterministic safe projection contains **100 crop-year records (400
native values)**. For every retained row, the reported harvested area ×
reported yield equals the independently published production exactly. This
is a checked property of this capture, not a reason to reconstruct or replace
one source column. A separate Python `HTMLParser` plus `Decimal` extraction
recomputed all four fields and all 25 inspected-text hashes. It matched the
JavaScript parser's projection exactly. The separate 2025 Markdown extraction
also contained the same four reported crop records. The indexed 2025 NASS
wheat history publication separately reports the same wheat harvested acreage,
yield and production; the PDF itself was unavailable to the inspection tool,
so no broader PDF cross-check or 1866-to-present reconstruction is claimed.

| Crop | 2000 production (bu) | 2025 production (bu) | Difference (bu) |
| --- | ---: | ---: | ---: |
| Winter wheat | 347,800,000 | 346,800,000 | -1,000,000 |
| Corn grain | 412,100,000 | 935,250,000 | +523,150,000 |
| Sorghum grain | 188,800,000 | 252,000,000 | +63,200,000 |
| Soybeans | 50,000,000 | 196,425,000 | +146,425,000 |

Extraction-processing time `2026-12-08T17:42:09Z`; not a source observation
date. Exact safe projection fingerprint:
`3d3408e6f0d4acfba569fa02deb945211aa928272ddf8cc901bda8662bb37678`.
The generated JSON file SHA-256 is
`573d7dc339ba1fb192f9707f4233205e5ea54d9e5fb85fa11d23e80914b2e59a`.
The production prebuild and browser both validate the bounded fields and
projection hash; the lab does not publish seemingly measured fallback values
when integrity fails.

## Method: separating area and yield without causal claims

Each panel uses 26 actual calendar positions with a common zero baseline
and one numerical scale for the chosen native measure. There is no 2013 bar,
line connection across the gap or imputed value. The two selected years must
have retained records. A change is B minus A. For source yield `Y` and
grain harvested area `A`, the following symmetric arithmetic split uses both
endpoints (not a causal model):

`(A_B − A_A) × (Y_A + Y_B)/2 + (Y_B − Y_A) × (A_A + A_B)/2 = P_B − P_A`.

For winter wheat from 2000 to 2025, the harvested-area component is
−114.4 million bushels and the reported-yield component +113.4 million,
reconciling the observed −1 million bushel change. No claim is made that
weather, land use, economics, technology or irrigation caused either term.
The model uses exact integer arithmetic at twentieths of a bushel and checks
the reconciliation for every pair of available years and each crop.

The selected pair's report contains the selected metric's two plotted values,
all four native measures, both accounting terms, the two original overview
links and inspected-text hashes, and a projection-pinned replay route. If a
later capture differs, the lab explicitly distinguishes the new context.
The complete selected calendar range CSV includes empty fields and a capture
status for an unretrieved year. JSON preserves the full four-crop snapshot,
all 25 receipts and the selected arithmetic values. No new report storage
format or governed evidence publication is introduced. These are retained
source-context estimates, not admitted KFM data or a live forecast.

## Candidate verification

- Rebuilt the final standalone application and read back its exact local
  `/api/build` identity: 1,550 input files,
  `sha256:850b0b32a7c8ab8a26ec9b28e7d7b78caa26cdbf0fdcece9024624122571b12d`.
  The 25 original capture wrappers reproduced the bundled projection
  byte-for-byte; preview derivation and all retained-data prebuild checks
  passed.
- Full ordinary Node suite on the final built inputs: **4,611 passed,
  27 skipped, zero failed (4,638 tests)**. TypeScript and lint passed (nine
  existing warnings, zero errors). The focused 27-case source/card/report
  suite also passed.
- Native Chromium verified the new supporting card, all 100 actual bars
  and the four hatched 2013 positions, the shared zero scale, SVG bar length
  against the source value, distinct crop/metric/year controls, native CSV
  and JSON downloads, report attachment and capture-pinned replay on both
  desktop and portrait widths. The source desk and Science directory both
  expose the actual ledger link. The original pollen route remains tested.
- The standalone atlas browser journey passed with the 34 original routes,
  separately counted supporting tools and biodiversity lenses, the existing
  14 guided report handoffs, mobile welcome sheet, and held NEON boundary.
  This repairs a stale test expectation that previously counted biodiversity
  sublinks among the 34 canonical perspectives.
- The final full native Labs browser matrix passed **16/16** cases. Every
  original perspective and all six workspace routes were reached and readable
  at 1440×900, 390×844 and 568×320; the new crop and pollen cases also exercised
  actual downloads, source receipts and replay at desktop and portrait widths.
- Inspected the complete desktop chart section, phone charts, the comparison
  table and production accounting panel. The final portrait axes use larger
  labels. The shared printable report renderer now uses compact M/B axis
  labels for ordinary million/billion-scale data while retaining exact native
  plotted values in the table; very small and extreme values retain scientific
  notation. A two-section example report for wheat and corn was generated as
  JSON, Markdown and self-contained HTML, and Chrome printed the exact final
  HTML to a seven-page letter PDF. Its cover and corn chart/table were visually
  checked. All artifacts are local verification outputs, not publication.
- A second public build readback still matched the older 1,535-input
  `eb64b1b2` source. This candidate has not been deployed.

### Remote browser acceptance follow-up

The initial [remote matrix](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/48126277350)
on PR #6445 passed core delivery, Labs scrolling, the terrain jobs,
navigation, Explorer, welcome performance and sky replay. One separate
focused job failed in `welcome scientific layers fill preview gaps at
390x844`. Chrome 158 reported ten exact `Invalid InterceptionId.` replies
while that case navigated a second time, at its synthetic KDWP outage check.
The old raster requests had no matching Network request identity or failure
event; the strict interception tracker correctly kept these as unconfirmed
errors. This describes a browser/test-lifecycle failure, not a demonstrated
harvest regression or proven application reload defect. The unchanged
scenario also passed locally at both widths on Chrome 151.

The earlier successful KDWP fixture was already deliberately cached by the
welcome renderer, so the intended outage scenario is a **cold** provider read.
Split that scenario into a separate fresh browser/profile and fixture at each
width. The category preview and failed NLCD checks still exercise their
original renderer and assertions; the independent cold KDWP case requires a
real new isolated KDWP request, a loaded GBIF animal raster and zero failed
KDWP geometry. No interception exceptions, provider-isolation rules,
production code, cache rules or application input bytes are changed.

Local verification on the exact 1,550-input harvest build: all 12 focused
interception/fixture unit tests and all four corrected native welcome
scientific cases (desktop and portrait; classification and independent
Fauna outage) passed with no failures. The original unconfirmed-error and
cross-request-isolation tests remain in force. Remote acceptance is
restarted upon the test-only branch update.

