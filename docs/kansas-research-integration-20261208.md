# Kansas research integration — December 8, 2026 (Central)

## Why one integration candidate

The hosted Node composition (`urdng3v1vk`, branch
`a0-hosted-ai-web-20261017`) had three parallel changes against the same
verified parent, `9be71f7176c6ef9955f9c63fa983bbccc4048999`:

| PR | Exact work integrated | Subject |
| --- | --- | --- |
| [#6443](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6443) | `25e316c82f8cd1eb84ff6750142978073f7adfb9` | Confirmed weather runs and corn growing degree days |
| [#6444](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6444) | `628754e2b5bc0318fdc84ebc120a3f700f77d43c` | Date-matched soil station comparisons |
| [#6445](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6445) | `15da8a15d38f7132c2cb0bf554a8ce8c89bdbf1c` | Retained USDA statewide crop estimates; native welcome test continuity |

The three candidate trees had pairwise merge conflicts in the common
catalogue/card/prebuild/test files. Each could pass separately while
combining them incorrectly could discard a supporting study or its preview
builder. During integration, the hosted branch advanced to
`eb0878c3ba4c9c5a17d2f158e349f51a095f6943` by merging #6443. Its application
tree is identical to the weather PR head. This integration incorporates that
merge commit as an ancestor, not as a replacement tree, and includes the
exact soil and corrected harvest commits. The resulting PR is an alternative
to merging the remaining conflicting soil and harvest PRs independently.
Their histories and existing PRs are retained; no closure or deployment is
part of this work.

Both open PR branches subsequently integrated the hosted weather merge:
soil at `63339d520269a86437648c8aeced22ba1791ff22`, harvest at
`ca7e9a15e00b779814be7eb7ff9a8da437688d41`. Those heads are also ancestors
of this candidate. The reconciled application files are byte-for-byte
identical to the already-tested integration tree at `a6ef008465f3d6c0dbc1fb6514b4595c42a81adb`;
the only additional test change preserves the latest soil branch's stronger
family / tool / route checks in the standalone catalogue browser test.

## One catalogue and one report workflow

- **21 collections, 34 original perspectives** remain addressable in the
  atlas and welcome record. Neither a source study nor an original guided
  lab is displaced by a new top-level card.
- The five supplemental investigations remain within their existing
  collections: Cheyenne Bottoms pollen core; weather runs; corn heat;
  Kansas harvest ledger; paired soil observations. The climate and
  agriculture collections each offer two independently scoped supporting
  views.
- The weather and paired-soil deterministic prebuild scripts both run with
  the existing validators and record-plate generator. Each compact plate is
  the selected chart from its retained data, not a decorative graph.
  The harvest preview derives from the retained winter-wheat production
  column; the separate source archive still has its own route and scope.
- The Science directory derives all five supporting entries by stable tool
  identifier. It indexes them by question, subject and source. A generic
  starting-year change does not rewrite any pinned applied-view route.
- The compact plate captions name the quantity and unit without repeating
  long station names already displayed in the scope. Source details,
  coverage and measurement units remain visible, and the full chart
  identity and method remain in the lab and report. Font-independent arrow
  icons indicate navigable views. The desktop atlas cards retain their
  natural content heights instead of stretching adjacent short records
  into large empty bordered panels.

## Observable end-to-end evidence

The new `tests/research-integration.browser.mjs` test runs on real desktop
and phone-sized Chromium using the actual production build and isolated
browser storage. It follows the card links, adds four applied source
sections to the same named local report, downloads its native JSON backup,
validates every captured attachment, reopens the paired soil view with both
exact fingerprints, and verifies all five pinned links in Science after
changing the generic directory year. Before the final cosmetic refinement,
this combined test passed at both 1440 and 390 pixels. It asserts these
specific retained figures and independent receipts:

| Applied source section | Verified result in the integrated test |
| --- | --- |
| NOAA Wichita weather runs, 2025 | 9 confirmed runs of at least 2 days |
| NOAA corn GDD, Wichita, April–October 2025 | 2,410 °C·days, 214 paired dates |
| NOAA USCRN Manhattan minus Oakley, 20 cm moisture, 2025 | 329 of 365 paired dates; median daily difference 0.213 m³/m³ |
| USDA NASS winter wheat production, 2000 and 2025 | 347,800,000 and 346,800,000 bushels |

These results use different units, coverage, temporal aggregation and source
identity. The report deliberately preserves them as separate sections,
without summing or implying causation. The native JSON is compared to the
actual queued attachments, and the chart on each of the three selected
weather/soil lenses is compared to the actual applied figure. No personal or
precise geographic observation fields are exported. Missing data remain
missing: 2013 was not retrieved in the annual USDA capture, and unmatched
soil days are not interpolated. See the individual source documentation
for evidence methods and limits:

- `docs/weather-study-reports-20261208.md`
- `docs/kansas-harvest-ledger-20261208.md`
- `docs/kansas-pollen-core-20261208.md`
- the paired-soil source and report tests and scope of PR #6444

## Verification boundary

The corrected harvest PR no longer performs two cold-raster scenarios in
one intercepted Chrome document. Its new independent fixtures retain the
strict source and interception assertions; the previously failing GitHub
`focused-welcome-and-drafts` job completed successfully on the corrected
commit. The integrated test is included in the normal `labs scroll` browser
matrix. Exact clean-build identity, complete ordinary suite, lint, type
check, standalone record route regression and native lab results belong to
the final integration PR's verification record, not an inferred publication.

The integrated application digest
`sha256:9eb4cd1cc5b3b7731d65c0115365eca159f0ccb7f7e206943251997959213e6e`
covers 1,554 inputs. At the clean tested tree above, the ordinary suite had
4,633 passes, 27 existing skips, and zero failures. All 18 native Labs
browser cases passed, including all 34 canonical perspectives and six
workspaces at 1440 × 900, 390 × 844, and 568 × 320. Both dedicated combined
report tests passed after the visual refinements. Lint completed with zero
errors and nine existing warnings; TypeScript completed without errors.
The later ancestry-only reconciliation retains that application digest;
rebuild and compare the exact current commit's identity before delivery.

The most recent public `/api/build` inspection during this task still
reported `eb64b1b257b5a1350c00056f560fd129195db345` (1,535 inputs). A GitHub
merge or successful candidate build is not a verified hosted deployment.
This candidate does not change provider admission, unpublished data,
original private Site settings/bindings, NEON activation, pricing, secrets,
hosting infrastructure, or governed publication. Reports remain free.
