# Basemap warning lifecycle and first-event capture

For a repeatable, identity-bound public sequence, use the
[live capture guide](public-basemap-capture.md). It opens the actual aircraft
controls, records native wheel/resize observations and exports the existing
sanitized trace without changing production scripts or responses.

The original November 9 incident in [#5779](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/5779)
still has an unknown trigger. The November 28 readback below identifies what
triggered the warning in one later session.

## Published readback on November 28, 2026

The public build endpoint returned the same digest and 1,594 application
inputs before and after the browser check. Both matched a clean checkout at
`ce4c7257e85a6297452b9c1b3053b3613e138458` with digest
`sha256:8dd6b4d5e4d7284923c37d6016410b357319a4338a9ba0a8e0e75899d828a079`.
The published endpoint reported a null source commit and
`WORKTREE_MODIFIED`. This comparison covers application inputs.

Two sessions used Chrome 158 with software WebGL and the live public
application. AAL1179 was absent from the live selector in both sessions, so
the check used another available aircraft. The first run reached Follow and
Orbit without a warning before the probe stopped at an obsolete zoom
selector. The second run sent a mouse-wheel event to the unobstructed map.

| Step in the second session | Observation |
| --- | --- |
| Aviation chart on the globe | The warning appeared at style generation 2 before Follow. Two `basemap-relief-dem` tiles had state `errored` and matched the current source specification. Their map events had no HTTP status. |
| Follow and Orbit | Both cameras engaged. The warning stayed visible. Kansas Sky reported zero aircraft drawn in the first two samples and 173 at Orbit. The live selector had 173 entries before those draws appeared. |
| Manual zoom and 375 × 844, then 1440 × 900 | The wheel gesture returned the camera to Free map. The warning persisted through both viewport sizes, with 173 and then 172 aircraft reported drawn. The map trace recorded both resize sizes. |
| Midnight navy | Style generation 3 cleared the warning with the aircraft selection retained and 172 aircraft reported drawn. The first failure remained available in the trace. |

The two relief network failures were recorded at 23:12:18.619 and
23:12:18.622 UTC. The map recorded its two current-source errors around
23:12:18.616 and 23:12:18.619 UTC. That timing and source agree. The page
network log recorded 21 successful relief HTTP responses, eight cancellations
and two non-cancelled failures with no recorded HTTP status or CORS
classification. This establishes a relief load failure in this session.
Redacted tile identifiers and the page-only network trace leave the underlying
failure, exact request-to-tile binding and screen coverage unresolved. The
separate governed catalog request returned HTTP 503 earlier. The map trace
evicted 509 older events by the final sample and kept its first failure.

The live aircraft numbers above come from the control's sampled render
counter. They leave the custom layer's exact presence during the two zero
samples unverified. See the desktop evidence-capture case in
[#5737](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/5737).

The matching local build passed all seven Kansas Sky browser cases with
screenshots enabled. All six live/replay fixture cases recorded a custom
aircraft layer at the screenshot checkpoint and zero app-initiated removals
during style replacement. They covered desktop and phone widths, continuous
repaint and delayed tiles. Both isolated basemap warning regressions and 45
focused Node tests also passed. The isolated runs use synthetic data and tile
responses.

## Established source defects

The published `6366792b9ffb8d2e7a1b433a38e791850fc8aef8` handler assigned
basemap tile errors to the shared `degradedReason` closure. Neither successful
style synchronization nor successful basemap tile completion retired that
message. Idle could display the same warning again without a new error.
The category-basemap membership test also labeled a local orientation GeoJSON
error as unavailable tiles.

`basemap-health.ts` separates basemap health from terrain/renderer failures.
It retires an abandoned style's active failure scope **before** `setStyle`,
and retires a current failed tile only after a positively loaded matching
tile from the same source instance and source specification. Style load,
idle and `isSourceLoaded` alone do not recover it: MapLibre v6.9.0 can consider
terminal errored tiles settled. Unknown/tileless source failures remain
explicit until the style is replaced. Tracking overflow remains explicitly
unknown. Genuine tile and independent renderer errors stay visible.

The first MapLibre `load` callback also preserves an already observed failure.
It can run after errored tiles have settled; replacing their warning with
generic loading temporarily covered the drawn map until the next idle event.
An executed callback regression fails before and passes after this correction.

Only a positive request/decoder-specification mismatch establishes a stale
source event. Missing event provenance remains unknown. Identical source IDs
and specifications cannot prove an event's original style generation. The
synthetic stale-event tests establish the handler guard, not actual stale
event delivery during the production incident. Source cleanup may detach old
event parents before they can deliver an event.

An explicit `AbortError` does not create an outage or clear prior failures.
Other network cancellations must be correlated with their originating map
event; no free-text exception matching is used to infer provider failures.

Aviation chart and Midnight navy both use `basemap-relief-dem` from the
registered AWS Mapzen Terrarium provider. Switching between them does not
independently test that provider. Console silence is also insufficient:
MapLibre routes handled source errors to listeners rather than necessarily
printing them to the console. The later governed catalog 503 stays separate.

## Opt-in browser-local trace

On a build that includes this change, for local or read-only inspection, add
`basemapTrace=1` to the existing URL **before** opening the map. The query
enables no source, upload, data admission, model, archive or publication.
The trace is available locally as:

```js
window.__kfmBasemapTrace.snapshot()
```

The trace attaches immediately after the Map constructor and before KFM's
controls and event handlers. It records source/style/error/idle/resize,
camera start/end, visibility and navigation events. It retains 512 recent
events plus the first map failure across style changes; dropped events,
uncorrelated tile tokens and collector failures are explicit. The first
failure may be unrelated to the basemap; inspect its finite source label.

Only known display-basemap source IDs, per-capture source-instance/tile
tokens, specification relation, finite HTTP status, dimensions, generation
and timestamps are exported. Raw tile coordinates, source URLs, query
tokens, error messages/stacks, source payloads and camera coordinates are
omitted. The trace adds no requests or persistent storage. Removing the
opt-in or unmounting the map removes its listeners and exposed handle.

### Relating the retained failure to a later view

The November 28 capture could not tell whether its retained relief tile still
intersected the view after Follow, Orbit or resizing. The trace now adds
`viewRelation` to error observations and `firstFailureView` to snapshots.
`firstFailure.viewRelation` preserves the event-time observation;
`firstFailureView` samples the current relation at its own relative `at` time
without rewriting that first observation.

Relations are `intersects`, `outside` or `unknown`, using the existing
basemap-health bounds/zoom heuristic. This is conservative geographic and
zoom overlap, not exact screen coverage, tile-load success or proof that the
tile is still failing. No camera or tile coordinates are exported.

A matching source specification binds the sample to the source instance and
style generation observed at capture. Snapshot `scope` is `current` only
while that binding still matches; a replacement style, source instance or
specification reports `different` with an `unknown` relation. Missing
provenance reports `unknown`. A missing tile or unusable bounds also yields
an `unknown` relation. A matching specification alone does not establish the
origin of a delayed event from an older, identical source. These fields add
diagnostic context; they do not change warning recovery or establish a live
provider cause. The November 28 results above predate these fields.

This map trace cannot capture events emitted synchronously inside the
constructor or network activity before navigation. For causal acceptance,
enable browser Network/console/page/navigation recording before the first
navigation as well. Capture worker targets separately when needed; page
traffic does not prove complete worker or server-to-provider traffic.
Correlate `startedAtEpochMs` plus relative `at` with browser network clocks.

## Verification and remaining gates

The regression executes the page's actual error/source/idle/style-replacement
callbacks with controlled events and an explicitly successful renderer stub.
It also checks preservation of current failures, stale/missing provenance,
abort behavior, metadata errors, source identity and overflow. The obsolete
source-regex test for category failure was replaced by executed handler
behavior. No assertion is weakened to hide a failure.

```sh
node --test tests/basemap-health-view.test.mjs tests/basemap-warning-lifecycle.test.mjs tests/basemap-diagnostics.test.mjs tests/cutaway-basemap-failure.test.mjs tests/category-basemaps.test.mjs tests/runtime-resilience.test.mjs

# Run the identical page-callback tests against an untouched published file.
# Expected RED for the recovery/classification defects, not a passing gate.
KFM_BASEMAP_BASELINE=/absolute/path/to/published-page.tsx node --test tests/basemap-warning-lifecycle.test.mjs

# Built loopback server only. Synthetic fixtures block provider traffic.
KFM_TEST_CHROME=chromium KFM_NODE_TEST_ORIGIN=http://127.0.0.1:5182 node --test tests/kansas-sky.browser.mjs
```

The browser case observes deliberately blocked real MapLibre relief requests
on Midnight navy, verifies that changing to a successfully loaded isolated
style retires that warning, then verifies that new relief failures stay
visible through 375-to-1440 resizing. Its network listener starts before
initial navigation, exports finite provider/catalog lanes, and the map trace
retains the first failure. These are **synthetic loopback** results, not live
provider, real-flight, installed-machine or physical-GPU acceptance.

The diagnostic regressions exercise panning away and back, source/style
replacement, missing provenance and unusable bounds while retaining the
original failure and redacting coordinates. The browser case also checks
that a real MapLibre error can be classified and that its retained binding
stays retired after returning to the same basemap.

The healthy cross-origin style fixture includes its required CORS permission.
Native replay dragging waits for the actual unobstructed canvas before input;
its two endpoint assertions and native-gesture Follow-release assertion stay
unchanged. This uses the existing bounded wait, not a longer deadline or skip.

For a subsequent #5779 capture, start recording before navigation on a
WebGL2-capable browser. Attempt Aviation chart / globe / AAL1179 / Follow /
Orbit / manual zoom / the recorded resizing / Midnight navy. If AAL1179 is
absent, record that limitation; another live aircraft is a different scenario.
The original viewport heights and exact action ordering are incomplete.
Use at most two bounded sequences or ten minutes, preserve the first failure
before retry, and mark any truncated capture incomplete. Distinguish an HTTP
provider failure from a 200 response with decode failure, a local source or
renderer error, a positively stale event and a retained warning. A later
clean screenshot or passing synthetic suite is not causal proof.

Repository placement uses the existing Node composition's `app/`, `tests/`
and `docs/` responsibilities. Merge, installation and deployment require
separate owner authorization. No geographic dataset, provider endpoint,
dependency, DNS, runtime setting or source-activation change is included.

## Automatic relief recovery (2026-12-22)

MapLibre 6.9.0 does not request an errored tile again while it stays in view.
One brief failure during Follow, Orbit or resizing could therefore leave a relief
gap and its warning in the settled view until the visitor moved away or changed
the basemap, even after the provider had recovered.

When the map settles, `basemap-retry.ts` now asks again for the relief tiles
that `basemap-health.ts` still reports as missing: after 6 seconds, then after
12 more. It requests only those tiles, so relief already on screen is not at
risk. A lasting outage stops after the second attempt and keeps its warning.
A hidden page waits without using an attempt. Only the Mapzen display DEM is
covered; live 3DEP keeps its explicit Retry.

The browser case `basemap relief recovers by itself after a brief outage and
resize` uses synthetic tiles. It shows recovery from a transient failure. It does
not identify what made the live relief requests fail in November.
