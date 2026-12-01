<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/hosted-control-lifecycle-20261201
title: Hosted control lifecycle and lint repair
type: implementation-note
version: v0.1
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
  - ../tests/hosted-control-lifecycle.test.mjs
[/KFM_META_BLOCK_V2] -->

# Controls keep the current request in charge

The hosted branch at `e24015e022fd617b6a8b5c5079a01a909d95ea90` had
13 lint errors. Reviewing the effect-driven state updates exposed two geology
failure paths and an aviation transition that needed behavioral checks.

| Trigger | Previous behavior | Candidate behavior |
| --- | --- | --- |
| Hide wells, enable cores, then fail the new locator read | Previous well points could be assigned the new core result's identity and reappear on the map. | A failed query retains marks only from the same enabled point kinds and worker session. Otherwise it shows unavailable without restoring hidden marks. |
| Retire a worker, reopen the control, then receive its queued error callback | The retired callback could clear global readiness and prevent later viewport queries on the replacement worker. | Messages and errors must belong to the active worker. Cleanup detaches both handlers; retired callbacks are ignored. |
| Change aviation context during an availability check | The old busy state remained until the effect committed its reset. | The new context renders settled immediately. Cleanup aborts the old read; its completion cannot settle or replace a newer read. |
| Refresh database capacity while retaining prior measurements | The mount path also performed the event-only loading reset. | Initial state describes the first read. Explicit refresh starts loading; asynchronous results update only the current request. |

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

## Verification and maintenance

The [lifecycle regressions](../tests/hosted-control-lifecycle.test.mjs) exercise
actual component handlers with controlled transports and workers. The same six
tests against untouched parent components reproduce three failures while three
controls pass. All six pass with the repair. The
[database status tests](../tests/data-status.test.mjs) also cover superseded
reads, loading ownership and retained measurements after unmount.

Full hosted lint now reports **zero errors and 88 retained warnings**, down from
13 errors and 92 warnings. The seven syntax-only fixes rename CommonJS fixture
variables, express the focus-fixture ancestor walk without aliasing `this`, and
escape the privacy page's apostrophe without changing the rendered text. The
geology rewrite also resolves four dependency warnings.

The existing [public-core workflow](../.github/workflows/public-core-repair.yml)
now runs `npm run lint` before the build. Its build, typecheck, complete Node
suite, database checks and browser jobs remain separate checks. Consult the
exact draft's results for native acceptance; local component tests do not
establish rendered browser, WebGL, provider or deployed behavior.

This repair changes no lock or dependency manifest. The independent cross-spawn
repair in draft #6259 remains necessary for its dependency scope. Human review,
integration and source/deployment acceptance remain open. Rollback restores the
control/test changes, explanatory note and lint step together; it restores the
reproduced defects and original lint errors.
