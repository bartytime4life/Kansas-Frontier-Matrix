# Evidence Drawer continuity

The standalone Explorer now has an executable browser journey for selection
continuity through camera movement and provider refresh. It uses the built
application's MapLibre worker, native pointer and keyboard events, and the
existing React Evidence Drawer. Two synthetic trail records exercise identity
without making a claim about an actual historic site.

This candidate combines the welcome-focus repair with the hosted DEM-retry
correction. Use the [combined verification matrix](hosted-dem-retry.md#verify-both-repairs-together)
to bind this journey, automatic terrain recovery and core navigation checks to
one clean commit and application-input digest. The original separate focus and
terrain reports remain historical evidence for their own revisions.

```mermaid
flowchart LR
    A[Native click on record A] --> B[Actual Evidence Drawer]
    B --> C[Zoom and rotate]
    C --> D[Pan away and return]
    D --> E[Refresh reordered records]
    E --> F[Provider returns 503]
    F --> G[Selection and halo cleared]
    G --> H[Retry the same source]
    H --> I[Fresh native click required]
    I --> B
```

| Transition | Required result |
| --- | --- |
| Click record A beside record B | A's stable ID, complete allowed attributes, and matching map halo appear. |
| Keyboard Data → Metadata → Trace | The selected tab and trace identify the same record. |
| Zoom, rotate, leave its tile, return | The Drawer stays open, Trace keeps focus, and identity remains stable while native renderer frames and source events advance. |
| Refresh with reversed record order | Source status hides the Drawer while retaining its selection. Reopening through Chat → Evidence shows A's current attributes without another map click; B cannot overwrite A. The captured selection remains explicitly a map snapshot. |
| Adapter responds with HTTP 503 | The source empties, selected identity and halo clear, and the Drawer remains closed. |
| Retry the same source | Markers return without silently restoring the old selection. A new click opens A's recovered attributes. |
| Escape | The Drawer closes and keyboard focus returns to the map. |

The journey also guards a panel-priority repair: a remembered Source status view
inside closed Layers must not consume Escape before the visible Evidence Drawer
or Chat panel. The page handler now checks that Layers is open before giving
Source status priority. Focused tests execute the actual handler for hidden and
visible status, Chat, handled keys, and header popovers.

Related navigation checks also guard a welcome-to-tool focus race. Opening Farm
planning from Layers can unmount its opener before an older welcome callback
runs. Both welcome handoffs now share the tool navigation generation: a newer
tool request cancels those stale callbacks, so they cannot move focus back to
Edit topics or the welcome trigger. A deliberate visitor focus choice still
wins. Regression tests execute the actual callbacks with the intervening
unmount; the existing navigation browser suite exercises Farm planning at
desktop and mobile sizes.

## Source-status focus handoff

Opening Source status mounts its panel, then moves keyboard focus to **Back to
layers** on the next animation frame. The native journey waits for that actual
focus target before preparing Refresh. Waiting only for the panel's DOM presence
allowed the pending frame to take focus away from Refresh, causing an intermittent
reachability failure. The application callback and all existing native keyboard,
visibility and hit-testing assertions remain unchanged.

```mermaid
sequenceDiagram
    participant T as Native journey
    participant P as Explorer page
    T->>P: Open Source status
    P->>P: Mount panel and schedule focus
    Note over T,P: Panel existence does not complete the handoff
    P->>P: Next frame focuses Back to layers
    T->>P: Observe the intended focus target
    T->>P: Focus Refresh and send native Enter
```

The deterministic regression executes the committed page callback and browser
helper under a controlled frame scheduler. It covers delayed and already-complete
handoffs, a missing return control and focus diverted elsewhere. The native report
separately records both completed handoffs and the full nine-phase journey.
No sleep, repeated activation, forced refocus or product timing change is used
to make the check pass.

```sh
node --test tests/evidence-drawer-focus-handoff.test.mjs
```

The original failed #6235 run and its unchanged successful retry remain historical
observations. The deterministic scheduler check is not rendered-browser proof;
review the native report at the new commit before accepting the correction.

## Run and inspect

Build with Node 22.23.3 and the committed npm lock, start the production server
on loopback port 5182, then run:

```sh
KFM_DRAWER_CONTINUITY=1 \
KFM_DRAWER_ARTIFACTS=/tmp/kfm-evidence-drawer \
KFM_NODE_TEST_ORIGIN=http://127.0.0.1:5182 \
node --test --test-name-pattern='^actual Evidence Drawer continuity' tests/explorer-startup.browser.mjs
```

The dedicated [workflow](../.github/workflows/evidence-drawer-continuity.yml)
uses the existing sandboxed headless Chrome harness with SwiftShader. Provider
traffic is isolated; the fixture serves only a bounded NPS-shaped response.
Other adapters remain unavailable. Map selection and Drawer rendering use
production code. Camera changes use the renderer's public `jumpTo` API;
selection, tab changes, source refresh, retry, and close use native input.
The category basemap's blocked OpenFreeMap metadata and Terrarium tile requests
remain recorded as expected transport failures. Only those exact URL/error
patterns are allowed; any other renderer error or uncaught page exception fails.

The `evidence-drawer-continuity` artifact is retained for **14 days**. It contains
`report.json`, screenshots, the actual `/api/build` response, and test/server
logs. The report records source-file hashes, installed package/browser versions,
the built and test-instrumented renderer hashes, response hashes, native query
results, selection geometry, camera/focus states, source events, and completion
or failure. The complete JSON and its SHA-256 also appear in the job log.
Numbered `KFM_DRAWER_REPORT_BASE64` chunks preserve the exact saved JSON bytes
despite TAP's escaping of ordinary diagnostic text.
Original source coordinates must remain exact. The selection halo must match
the clicked native query geometry exactly; the rendered point must stay within
one CSS pixel of its source coordinate. This separates GeoJSON tile quantization
from selection drift instead of requiring rounded tile coordinates to equal the
unquantized input.
Screenshots are inspection material marked `NOT_REVIEWED`, not golden baselines.

## Acceptance boundary

This advances [#3375](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/3375)
and the application-integration gap in
[#2906](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/2906).
It does **not** close either issue or change a readiness flag.

The hosted branch uses its own npm dependency graph and MapLibre 6.9.0 build.
This packet is separate from the patched pnpm renderer candidate and PMTiles
matrix on `main`; results do not transfer between those artifacts. This journey
covers synthetic GeoJSON context, one desktop viewport, and headless software
rendering. It does not establish governed EvidenceBundle resolution, released
carrier/API identity, source admission, denial-policy acceptance, full style
replacement, resource teardown, real-device behavior, or approved visual parity.
The Drawer must continue displaying **No KFM EvidenceBundle attached**.

Native execution is provided by CI. A checked-in test alone is not a passing
receipt: use the exact PR head, job outcome, report digest, and artifact expiry
from the run being reviewed. Keep the integration issues open until their wider
acceptance requirements are met.
