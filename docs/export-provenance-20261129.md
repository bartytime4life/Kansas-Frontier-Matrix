# Selected-record export provenance — 2026-11-29

Status: locally validated draft candidate. This record grants no deployment,
publication, source admission, promotion, or change of review authority.

## Starting evidence

- Repository: `bartytime4life/Kansas-Frontier-Matrix`.
- Application composition: standalone GoDaddy Node; preserved Sites mirror
  and unrelated dirty monorepo work remain unchanged.
- Base: `a0-hosted-ai-web-20261017` at
  `45b18a7a3804fea55fb427309d87d82a05d7332f`.
- Earlier Ask handoff repair #5943 is merged. The initial current-PR search
  returned no open PRs. A later search found draft #6212, targeting `main`:
  its 18 files concern package-owned MapLibre PMTiles fixtures, tests, workflows
  and dependencies. It does not overlap this standalone `app/` export slice.
- The public `/api/build` reports app `urdng3v1vk`, 1,596 source inputs and
  `sha256:567ba894e90a246a0cc72db15ceb77bc12f1e35a653911ace8e1d83c84e4df31`.
  Its null commit / `WORKTREE_MODIFIED` status is accompanied by zero tracked
  or untracked application-input changes and one untracked non-input file.
  `applicationIdentity()` against the clean base returns the exact same digest
  and file count. This confirms parity of the algorithm's source inputs only;
  it does not prove build bytes, data, settings, or a deployed Git revision.
- The November 19 [walkthrough](live-investigation-review-20261119.md) observed
  and downloaded a Sedgwick County public-safe JSON with source-year 2026 beside
  a pinned 2020 Census description and no selected Census attribution.
- Current matched source still passes the display-only `selected.properties.year`
  to the exporter. Its attribution preflight considers only catalog layers,
  and its selected-record payload omits source attribution and URL. These are
  confirmed source defects; no new rendered walkthrough is claimed here.

## Experience brief

Visitor: someone who inspects an external county record and downloads an
investigation to cite or revisit later.

Need: the artifact must distinguish when the map is being viewed from when
the selected source applies, and must retain the source's attribution even
when its display layer is not a catalog layer.

Bounded outcome:

- A pinned 2020 Census county exports source-year 2020 while map year remains
  2026 (or the visitor's independently selected display frame).
- Unknown source years remain null. Current clock, retrieval time and arbitrary
  text/range parsing must not substitute a source year.
- A selected public record carries its available source organization, safe
  source link, attribution, rights and limitations independently of catalog
  layers. Missing selected-source attribution blocks download.
- Denied/protected geometry and newly added sensitive source metadata remain
  withheld. Missing source metadata must not become evidence or release approval.
- Export review and downloaded JSON agree about source year and temporal
  metadata. A held or out-of-time selection remains absent from both.

Use the existing export-review layout, status words and temporal-axis display.
No new workspace, modal or source authority is required.

Non-goals: importing sources, fixing city discovery or mobile welcome layout,
changing renderer/filter years, changing inference, or deploying the candidate.

## Placement and ownership

Root `AGENTS.md` governs this standalone application. Existing `app/`, `tests/`
and authored `docs/` responsibilities follow the adopted Directory Rules
placement protocol (ADR-0029) and adjacent export/review records. The export
format gains bounded metadata rather than a parallel schema, source registry
or proof authority. Preservation and release boundaries are unchanged.

Master Coder owns the exporter, page wiring and focused regression tests;
Creative Lead owns this record and acceptance evidence. Independent review
must assess the final diff, especially unknown dates, missing attribution,
URL validation and protected selections.

## Verification and limits

The candidate adds export-only provenance assembly without changing renderer
or filter years. The existing v2 format retains its name and gains selected
`sourceYear`, organization, validated URL, attribution, rights, limitations and
an explicit metadata-redaction reason. The exporter validates the URL again
at its own boundary. A public selection requires nonblank attribution even
when there are no catalog layers. Denied/restricted records also withhold the
new fields, including when release state alone requires protection.

Thirteen focused regression cases execute the actual page constructor and
export assembly, serialize the payload and render the actual temporal inspector.
They cover empty catalog layers, known/unknown source years, missing attribution,
unsafe URLs, held selections, and protected/camera redaction. These are invented
test records, not source admission or a new real-browser download.

Independent source review found no blocking correctness or privacy findings.
Its one P3 suggestion was to test policy redaction with camera privacy both
off and on. All six protection/camera combinations now pass, and the reviewer
rechecked that change with no outstanding actionable findings. The reviewer
found no new requests or expensive geometry processing: the additions are
metadata lookups, filtering and bounded URL parsing. No runtime performance
measurements or performance-budget changes are claimed.

Inherited export limitations remain separate: legacy identifiers/time fields
survive policy redaction, and camera privacy alone does not redact selected
public-source geometry. This candidate protects the added provenance fields;
it does not redesign the existing export policy.

Local checks (Node 24.11.1; installed nonoptional dependencies match the lock):

- Clean `npm run build`: pass, including prebuild validation and compressed
  public-asset staging. Build output was completed before full-suite execution.
- `node --test --test-concurrency=4 tests/*.test.mjs`: 4,091 passed,
  23 skipped, 0 failed (4,114 total; 94.6 seconds). The final test-only
  camera-off additions were independently rerun afterward: 13 passed.
- `node node_modules/typescript/bin/tsc --noEmit --incremental false`:
  pass, reported by the implementation owner; no diagnostics.
- Existing export/temporal tests and provider-report regression: pass,
  reported by the implementation owner and included in the full-suite run.
- ESLint on the four changed implementation/test files: 0 errors,
  44 warnings. Base comparison confirms identical warning messages:
  42 in `app/page.tsx`, 2 in `tests/rendered-html.test.mjs`.
- `git diff --check`: pass.

Logs are under `/tmp/kfm-export-provenance-20261129/`; the focused camera
variant log is `/tmp/kfm-cl-20261129-export-focused-camera.log`. The draft PR
records the committed head, final exact-head validation and subsequent CI
state. CI and public deployment acceptance are separate from these local checks.

Rendered verification is currently unavailable: the in-app browser is absent;
Chrome attachment reports that a newer Codex desktop app is required for its
network policy. The agent-browser CLI is also not installed. These limitations
do not establish a site failure, and they do not block independent source,
test, build or PR preparation.

Rollback: revert the bounded candidate. No dataset, store, account, model,
hosting configuration, policy state or release transition changes.
