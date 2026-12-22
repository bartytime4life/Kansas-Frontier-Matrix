# Reading the synthetic terrain readiness trace

The Explorer browser case **terrain detail successful 3DEP and manual provider
recovery (synthetic DEM transport)** records why its initial automatic 3DEP
readiness assertion passed or failed. The actual application and MapLibre run
with synthetic elevation responses. This does not test live USGS or Mapzen
delivery and does not establish provider, independent or operational acceptance.

## Find the evidence

In the **Public core repair candidate** workflow, open the **explorer-browser**
job and its `terrain-readiness-diagnostics` artifact. It contains only the
existing readiness JSON and, when captured, the initial failure screenshot.
The separate `workspace-browser-acceptance` artifact retains the complete
workspace screenshots and server log.

This separate download avoids requiring the entire workspace archive to inspect
the trace. For example, the earlier workspace artifact at source
`6e7db77ee23c6abff19946b28c795abd1572e247` was **33,560,215 bytes**, 5,783 bytes
above a client's 32 MiB download ceiling. The original artifact was retained;
the additional upload neither trims nor rewrites the evidence files.

| File | What it records |
| --- | --- |
| `terrain-detail-readiness-ready.json` | The initial automatic 3DEP readiness assertion passed. Later manual-provider recovery assertions can still fail; read the job result. |
| `terrain-detail-readiness-failure.json` | The initial readiness wait failed. The original assertion still fails the test. |
| `terrain-detail-readiness-failure.png` | The visible state after that failure, if screenshot capture succeeded. |
| No readiness file | The case may not have run, may have failed before capture, or capture itself may have failed. Absence is not a passing result. |

Uploads run even after a failing test and retain the same 14-day lifetime as the
workspace artifact. Missing files produce a warning. Read any capture-error
diagnostic in the job log, and retain needed evidence before expiration.

Before comparing runs, record the workflow run and attempt, artifact ID and
archive digest, reported head SHA, and the commit actually checked out in the
job log. The workflow explicitly checks out the PR head; do not substitute a
later branch head or a different run. The JSON is an observation, not a signed
source or acceptance certificate.

## Read the timeline

Start with the top-level `result`, `hits`, `responses` and `observed` fields.
Within `observed.trace`, compare the event's source with the source currently
attached to terrain:

| Field | Interpretation |
| --- | --- |
| `events[].type` | Observer attachment, source loading/data, style changes or visible terrain/toast changes. |
| `currentTerrain.instance` and `.provider` | Identity of the source object currently returned for `kfm-terrain-dem`. A replacement gets a new local instance number. |
| `eventProvider` and `sourceId` | Provider/source reported by the event. An event can refer to an older source while a replacement is current. |
| `currentTerrain.loaded`, `attachedTerrain` | Whether the current source reports loaded and which source the map attaches as terrain. |
| `surface.terrain` and `.announcement` | Bounded visible text captured when the terrain label or toast changes. |
| `errors[]` | Separate bounded source-error history, including status and a redacted message. A later successful event does not erase it. |
| `observationErrors` and `dropped` | Observer failures and omitted records. Nonempty/nonzero values limit what the timeline can establish. |
| `responses.responses[]` | Synthetic transport request/completion times, provider and response status; `responses.dropped` counts omitted transport records. |

Browser `elapsedMs` uses a monotonic clock starting when the observer attaches.
Browser `at` and transport `requestedAt`/`completedAt` use wall-clock milliseconds.
Do not subtract a transport wall time from `elapsedMs`, or treat wall-clock
ordering across processes as a precise duration. Source identity and event order
provide context; a successful HTTP response alone does not prove that decoding,
source loading or visible readiness finished before the deadline.

Use the trace to distinguish a recorded provider/source error from a late
readiness transition. A fallback announcement by itself does not establish its
cause. A successful trace from another run cannot explain an earlier intermittent
failure, and missing error records do not prove that no error occurred.

The observer retains at most 256 ordinary events, 64 source errors and eight
observation errors. The transport retains at most 256 responses. Ordinary event,
error and transport overflow preserves the first half and most recent half and
increments its corresponding dropped count. Observation errors are capped without
a separate overflow counter. Instance numbers are local to one observer; do not
compare their numeric values across runs.

The saved snapshot covers initial readiness. The case subsequently checks manual
Mapzen selection, a controlled 3DEP failure and explicit recovery; its later
in-memory error-history assertions do not expand the earlier saved JSON into a
complete record of that later sequence.

When a provider change replaces the basemap relief source, the application
registers the terrain mesh first. MapLibre updates tile managers in insertion
order and shares a bounded image queue; decorative relief must not consume that
queue ahead of the mesh whose readiness controls startup fallback. This ordering
preserves the providers, layer order and paint, source limits, startup deadline
and explicit recovery behavior. A slow or failed provider can still fall back.

## Run the same case locally

Use the repository's pinned dependencies and a built application. In one terminal:

```bash
npm ci
npm run build
NODE_ENV=production PORT=5182 node server/start.mjs
```

In another terminal at the same checkout:

```bash
KFM_NODE_TEST_ORIGIN=http://127.0.0.1:5182 \
KFM_WORKSPACE_SCREENSHOTS=/tmp/kfm-terrain-readiness \
node --test \
  --test-name-pattern='^terrain detail successful 3DEP and manual provider recovery' \
  tests/explorer-startup.browser.mjs
```

Use a fresh output directory for each run. The existing browser harness and
fixture isolate unrelated providers; no live-provider response is substituted
for the synthetic proof. The instrumentation is inserted only into the opted-in
disposable browser response. It does not change production readiness, fallback,
retry timing or application source.

Implementation references: [workflow](../.github/workflows/public-core-repair.yml),
[browser case](../tests/explorer-startup.browser.mjs) and
[passive observer and transport](../tests/terrain-detail-browser-fixtures.mjs).

## Automatic retry and unrelated map warnings

The separate [hosted retry case](../tests/terrain-retry.browser.mjs) checks
automatic recovery of the same loaded Mapzen source after a controlled 503.
Its fixture also returns 503 for unrelated non-style providers. A basemap
warning can therefore remain after the DEM has recovered. Readiness requires
the terrain-ready label, no terrain-unavailable warning, a loaded DEM source,
and native actor/DEM data on every loaded in-view tile. It does not require
unrelated map warnings to disappear. The subsequent source identity, recovered
tile identity, decoded height, unchanged camera and error-history assertions
remain required. This synthetic result does not qualify a live provider.

## Independent state-transition evidence — 2026-12-05

The failed #6391 PR-head synthetic trace (run 47555721709, job 145785372134) recorded a visible fallback announcement at observer elapsed 10,397 ms, the previous 3DEP source reporting loaded with no terrain attachment at 16,860 ms, and Mapzen ready afterward. Transport reported successful fixture responses; the later merge run passed the same case. These facts do not establish a provider outage or justify extending the production timeout.

The passive observer now also retains `transitions`, an independent 64-record first-and-recent ring. A record is emitted only if terrain/relief source identity or loaded state, active terrain attachment, or last observed visible terrain/announcement changes. `dropped.transitions` reports overflow independently of the original event/error counts. The visible state records the last observed surface and is not an inferred provider state. The browser case's original readiness and recovery assertions are unchanged. The new isolated recorder tests cover duplicated tile events, a late loaded-but-detached source and overflow; full browser CI remains separate.

## Progress-aware startup candidate

The automatic 3DEP watchdog is now scoped to the currently attached DEM source
instance, independent of the overall map runtime state:

- No current decoded mesh tile after 10 seconds in which the page could respond:
  recover to Mapzen, once. Time lost while the page was frozen is returned, plus
  one second to read queued answers (see below).
- A current in-view mesh tile with native decoder data: permit the rest of
  that same startup to settle, with a single absolute 25-second ceiling.
- Current source is fully loaded: cancel the watchdog. Do not change the
  existing application readiness, runtime-health or source-attribution checks.
- Explicit source failures still take their existing immediate recovery path.
  Manual selection, source replacement, detachment and disposal retire the
  old watchdog. A delayed event may only trigger a fresh current-state read.
- HTTP response status, decorative shade tiles and a stale detached source
  never extend the deadline or establish readiness.
- The 25-second ceiling is wall-clock time. A freeze never moves it.
- The 40-second individual server export timeout remains unchanged. No new
  polling, network requests, cache changes or modified test wait allowances.

The progress probe is isolated to the already pinned MapLibre 6.9.0 tile
manager contract also used by the hosted retry browser test. If that private
inspection is unavailable, it grants no grace; the fast recovery remains.
The diagnostic event ring now records `currentDecodedMeshTiles`; the
independent transition ring records the positive-progress flag so the exact
first observed transition survives repeated tile events.

The synthetic delayed-response journey permits the first eight 3DEP requests to
complete and uses a single shared release gate for subsequent successes, at
least 12 seconds after the initial request and at least six seconds after the
first held request. This guarantees a real transport delay even when browser
scheduling defers the ninth request; later requests never extend the gate.
Desktop and mobile assertions require the attached mesh to settle after the
original 10-second deadline without a false fallback. The original successful and outage
journeys are retained. This is a candidate pending actual browser runs; neither
the 25-second bound nor synthetic proof qualifies a live provider.

## Frozen page before the first decoded tile (2026-12-22)

Hosted run 49191594114 failed the initial readiness case after the
progress-aware watchdog had merged. Its trace shows five successful 3DEP
answers about 2.2 s after the observer attached, then no page activity at all
until 10.9 s. The overdue 10-second timer ran before the page could decode the
answers waiting in its queue, so working terrain was replaced by the fallback.

Until a tile decodes, the watchdog now wakes every second. A wake more than
250 ms overdue shows that the page was frozen. This is a local timer; it sends
no requests. `terrain detail frozen page keeps answered 3DEP` freezes the real
page for 10.5 s with the answers in flight and requires 3DEP to stay selected.

A renderer that needs more than 25 seconds to settle still falls back, by
design. This does not explain that freeze or qualify a live provider.
