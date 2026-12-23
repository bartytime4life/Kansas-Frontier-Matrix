<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/hosted-control-lifecycle-20261201
title: Hosted control lifecycle and lint repair
type: implementation-note
version: v0.3
status: proposed; repository-candidate; human-review-pending
owners: ["@bartytime4life — repository review route; independent acceptance pending"]
created: 2026-12-01
updated: 2026-12-01
policy_label: public-doc; implementation-review; no-release-authority
owning_root: docs/
responsibility: Explain hosted control request ownership, retained-result boundaries and the lint gate.
truth_posture: CONFIRMED bounded local regression; native CI belongs to its exact candidate; deployment unverified
related:
  - ../app/geology-point-explorer.tsx
  - ../app/aviation-control.tsx
  - ../app/data-status/dashboard.tsx
  - ../app/soil-moisture-control.tsx
  - ../tests/hosted-control-lifecycle.test.mjs
  - ../tests/soil-moisture-callbacks.test.mjs
  - ../app/data-library/page.tsx
  - ../app/hms-smoke-playback-control.tsx
  - ../app/local-cache-settings.tsx
  - ../app/living-welcome/welcome.jsx
  - ../tests/cache-budget.test.mjs
  - ../tests/living-welcome.test.mjs
  - ../tests/data-library-read-ownership.test.mjs
[/KFM_META_BLOCK_V2] -->

# Controls keep the current request in charge

The hosted branch at `e24015e022fd617b6a8b5c5079a01a909d95ea90` had
13 lint errors. Reviewing the effect-driven state updates exposed two geology
failure paths and an aviation transition that needed behavioral checks.
Reviewing the remaining warnings also exposed a stale soil-moisture callback.

| Trigger | Previous behavior | Candidate behavior |
| --- | --- | --- |
| Hide wells, enable cores, then fail the new locator read | Previous well points could be assigned the new core result's identity and reappear on the map. | A failed query retains marks only from the same enabled point kinds and worker session. Otherwise it shows unavailable without restoring hidden marks. |
| Retire a worker, reopen the control, then receive its queued error callback | The retired callback could clear global readiness and prevent later viewport queries on the replacement worker. | Messages and errors must belong to the active worker. Cleanup detaches both handlers; retired callbacks are ignored. |
| Change aviation context during an availability check | The old busy state remained until the effect committed its reset. | The new context renders settled immediately. Cleanup aborts the old read; its completion cannot settle or replace a newer read. |
| Refresh database capacity while retaining prior measurements | The mount path also performed the event-only loading reset. | Initial state describes the first read. Explicit refresh starts loading; asynchronous results update only the current request. |
| Replace the soil-moisture parent handler, then select a date or retry availability | The memoized action could still call the old parent handler. | Subsequent actions call the current handler. Replacing it alone does not repeat the availability request. |

```mermaid
flowchart TD
    A[Context or enabled layers change] --> B[Current session and query]
    B --> C{Response belongs here?}
    C -->|No| D[Ignore retired completion]
    C -->|Yes| E{Read succeeded?}
    E -->|Yes| F[Show current result]
    E -->|No| G{Same session and point kinds?}
    G -->|Yes| H[Retain last good marks with failure status]
    G -->|No| I[Withhold old marks and show unavailable]
```

## Retention and cancellation

[Geology](../app/geology-point-explorer.tsx) keeps one worker while the control
is enabled and unredacted. Panning submits a new query to that worker. Query
identity changes even when the visitor returns from view A to B and back to A,
so an old completed result cannot make a new read look finished.
When the viewport lies wholly outside Kansas, the control explains where its
source coverage applies instead of showing a loading state without a query.
Returning to Kansas starts a fresh read.

Same-kind last-good marks remain visible during a viewport refresh and are
explicitly qualified after a failure. Changing point kinds withholds the old
kind's marks. Existing mine-operation filtering, count caching, bounded paging,
and unavailable-versus-zero distinctions remain in force. Visibility changes
adjust the related selection before React commits children; a count refresh
alone preserves the selected source record.

[Aviation](../app/aviation-control.tsx) preserves the open control, county and
edition while changing availability sessions. Closing, changing a selection,
Present and unmount still retire outstanding work. Results remain held or
unavailable; no reviewed aviation release is created by this repair.

[Database status](../app/data-status/dashboard.tsx) keeps the last measurement
and its date, reports failed current reads as unknown, and ignores canceled
results. Local report files still remain in browser memory. Clear and unmount
invalidate pending file reads.

Soil-moisture date selection and availability retry include the current parent
handler in their callback dependencies. This covers actions started after a
handler change; it does not establish ownership rules for every in-flight
provider request.

## Cleanup and effect timing

Request retirement advances the **current** generation. Capturing a generation
when an effect mounts would leave later reads alive after unmount. Shared,
stable callbacks now express this operation in the data library, local report
reader and HMS playback control. They preserve cancellation, clear/unmount
invalidation, retained results and the separate HMS session signal.

| Interaction | What owns the work |
| --- | --- |
| Cancel, time out, switch collections or leave the library | One retirement callback invalidates the pending read before aborting it. |
| Open or clear a local status report; leave the page | The current file version advances; late file reads cannot restore a cleared report. |
| Stop or leave HMS playback | Cancellation retires publication and prefetch work. Cleanup does not enqueue UI state changes. |
| Edit a cache budget or replace a parent callback | The initial connection effect stays mounted. An explicit save passes the chosen amount, session token and callback to the stable request function. |
| Settle a carousel swipe or receive a preview update | The carousel retains its position and an arrow's smooth movement. Layout/filter transitions recenter using the latest selected topic. |

The welcome's layout effect names the inputs that change its layout. A React
Effect Event reads the current center and filtered topics when that effect
runs; a new center or background preview alone does not trigger recentering.
The component harness commits Effect Event implementations before layout
effects. The timing assertions cover settled scrolling, smooth movement,
background updates, filters, budget edits and late completion after unmount.

## Less dormant code, explicit dependencies

The Explorer no longer constructs unused comparison/filter results or keeps
unwired domain, isolation, reorder and reset handlers. These declarations had
no active caller. Public source status and admission checks remain in their
existing consumers. Required field omissions in canonical manifests, public
knowledge, streamflow bundles and drought receipts remain explicit.

Stable panel and map callbacks now appear in their dependency lists. Earthquake
frame memoization tracks the actual archive payload identity. No lint rule was
disabled or weakened, and an obsolete suppression was removed.

## Verification and maintenance

The [lifecycle regressions](../tests/hosted-control-lifecycle.test.mjs) exercise
actual component handlers with controlled transports and workers. The same six
tests against untouched parent components reproduce three failures while three
controls pass. All six pass with the repair. The
[database status tests](../tests/data-status.test.mjs) also cover superseded
reads, loading ownership and retained measurements after unmount.

The four [soil callback regressions](../tests/soil-moisture-callbacks.test.mjs)
pass with the repair. On the previous draft's unchanged component, both
replacement-handler cases fail and both original-handler controls pass.
They use synthetic availability responses and a component harness; they do not
contact NASA or claim rendered map acceptance.

| Checkpoint | Lint errors | Lint warnings |
| --- | ---: | ---: |
| Hosted parent | 13 | 92 |
| Initial lifecycle repair | 0 | 88 |
| Warning cleanup | 0 | 14 |
| Effect ownership follow-up | **0** | **9** |

The seven syntax-only fixes rename CommonJS fixture
variables, express the focus-fixture ancestor walk without aliasing `this`, and
escape the privacy page's apostrophe without changing the rendered text. The
geology rewrite also resolves four dependency warnings.

The existing [public-core workflow](../.github/workflows/public-core-repair.yml)
now runs `npm run lint -- --max-warnings=9` before the build, so a higher total
fails CI. This is a total-count ceiling, not an identity-based warning baseline.
Its build, typecheck, complete Node
suite, database checks and browser jobs remain separate checks. Consult the
exact draft's results for native acceptance; local component tests do not
establish rendered browser, WebGL, provider or deployed behavior.

The nine remaining warnings stay visible:

| Remaining work | Count | Review needed |
| --- | ---: | --- |
| Native images | 8 | Verify provider images, sizing and runtime support before changing loaders. |
| Internal navigation | 1 | Check route and map teardown behavior before replacing navigation. |

Track these within the existing hosted cleanup work. Lower the CI ceiling as
warnings are resolved; a passing ceiling does not establish that the remaining
effects or image loading are optimal.

The warning cleanup changes no dependency manifest or lock. Its hosted parent
`d2cc25f7ee537a53003bb52dee1efa2d7faa039f` includes the lifecycle repair from
#6260, the separate cross-spawn repair from #6259 and the earthquake depth
comparison from #6249. Those merged changes retain their own validation scope.
Human review and source/deployment acceptance remain open for this follow-up.

The effect ownership follow-up starts from merged hosted
`77b1248a5aea4493fd330b5e1100302294ad3c65`. Reverting that follow-up restores
the previous effect definitions and 14-warning ceiling; it retains the earlier
control, dependency, soil-handler and Labs recovery repairs. Restore its harness
and timing assertions together with its component changes.

Reverting only the warning cleanup restores the stale soil callbacks, dormant
code and the 88-warning state; the merged geology and aviation repairs remain.
The updated guide and CI ceiling should be reverted with that cleanup. Reverting
the earlier lifecycle repair separately would restore its reproduced defects
and original lint errors.
