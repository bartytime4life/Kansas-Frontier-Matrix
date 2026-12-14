# Flowing water — 2026-10-10

A scene effect that animates rivers and streams in the direction the provider
says they flow, draped on the terrain in Terrain 3D and drawn flat on 2D,
tilted and globe maps. Where a USGS stream gauge has a current reading, the
reach it sits on is lit by that reading. It is **presentation only**: nothing
is queryable, reported, exported or stored, and no evidence state, time or
report value changes. Turn it on with **Flowing water** in the Scene panel, or
choose the **Cinematic** or **Natural** look; it draws at zoom 10 and closer.

<p align="center">
  <img src="images/water-flow-terrain-2026-10-10.jpg" alt="Terrain 3D at dusk over the Flint Hills: a luminous network of streams draped in the valleys, with ridges hiding the channels behind them. Two synthetic test gauges are labelled HARNESS." width="100%" />
</p>

<sub>**Test harness, not provider data.** The sandbox that built this change
cannot reach USGS 3DHP or the USGS Water Data API, so these renders use a
stream network derived from the Mapzen terrain DEM (D8 flow on a filled grid)
in place of 3DHP, and two synthetic gauges labelled HARNESS in place of USGS
readings. The renderer, shaders and data rules are the shipped code; only the
inputs differ. See [Validation](#validation).</sub>

## What moves, and why

| Rule | What the Site does |
|---|---|
| **Direction only where the provider gives it** | Flowlines come from USGS 3D Hydrography Program (3DHP) layer 50. Only reaches with the provider's explicit downstream flag (`flowdirection = 1`, flow follows digitized order) are fetched, and only streams and connectors (`featuretype` 1, 4, 5, 6). The Site never infers direction from elevation, names or shape. Reaches without the flag are not drawn. |
| **One display speed** | Every reach moves at the same on-screen rate (34 CSS px/s). Motion is a direction cue, not water velocity, and is never scaled by discharge. |
| **Measurements stay on the gauged reach** | A USGS streamflow gauge within 250 m of a mapped reach styles that reach only, fading out over 2.5 km either side of the gauge. Discharge is never painted onto ungauged reaches, upstream or downstream. |
| **What a reading changes** | A measured value widens the gauged stretch, adds a soft halo, brightens the streaks with the reading's relative magnitude and tints them by trend (rising: bright cyan; steady: sky blue; falling: deeper blue). A **measured zero** stills the water: the stretch turns slate grey with fixed bank highlights and no streaks. **Missing or stale** readings change nothing. |
| **Time follows the atlas** | Gauge styling reads the same streamflow frame as the gauge points, so it follows the time slider and playback. When the gauge layer is hidden, readings add nothing. |

<p align="center">
  <img src="images/water-flow-gauge-measured-2026-10-10.jpg" alt="Terrain 3D at night: a synthetic gauge labelled HARNESS synthetic gauge A on a meandering channel, the stretch around it wider and brighter cyan with a halo." width="49%" />
  <img src="images/water-flow-gauge-zero-2026-10-10.jpg" alt="Terrain 3D at night: a synthetic gauge labelled HARNESS synthetic gauge B reading zero; the stretch beside it is slate grey and still while the rest of the network flows blue." width="49%" />
</p>

<sub>Left: a measured, rising reading lights its own stretch. Right: a measured
zero stills its stretch (slate grey) while ungauged reaches keep their
direction-only motion. Both gauges and the network are test harness inputs.</sub>

## Sources

| Source | Used for | Notes |
|---|---|---|
| [USGS 3DHP](https://www.usgs.gov/3d-hydrography-program), `usgs_3dhp_all/MapServer/50` | Reach geometry and downstream flag | Fetched through the new `GET /api/hydrology/flowlines?cell=west,south` route, one fixed 0.25° Kansas grid cell at a time, at most 400 reaches per cell, simplified to about 20 m (vertex order, and so direction, is kept). Private cache 1 hour. |
| USGS Water Data API, continuous discharge (00060) | Gauge readings | Reuses the Site's existing `usgs-streamflow` official-context frame (value, relative magnitude, trend, reading state). No new request. |
| Mapzen terrain DEM (existing) | Draping | Reach vertices sample the loaded terrain so rivers sit in their valleys; hills in front hide them. |

NOAA NWPS forecasts and National Water Model streamflow are not used for
motion: they are forecasts or modelled values, and the governance rules keep
modelled discharge off ungauged reaches.

## How it works

- **Route.** `app/api/hydrology/flowlines/route.ts` accepts exactly one
  `cell` parameter on the 0.25° grid inside Kansas (anything else is a 400),
  queries 3DHP with `flowdirection=1 AND featuretype IN (1,4,5,6)`, bounds the
  response at 6 MB, rounds coordinates to 1e-5° and returns
  `kfm-3dhp-flowlines-v1` with `evidenceRole: EXTERNAL_CONTEXT_ONLY`, a
  `truncated` flag and the limitation text. Provider failure is a 503.
- **Cells.** At zoom 10+, the view requests up to 9 cells nearest the map
  centre (within ±0.4° longitude and ±0.3° latitude). Results are kept in a
  per-map cache of 36 cells; a failed cell waits 60 s before retrying. Cell
  completions and gauge updates share one geometry update on the next display
  frame. A ready cell can appear while the others are still loading. Cancelled
  responses cannot replace a newer request for the same cell. Switching off
  cancels queued geometry work; removing the map also aborts requests and
  detaches the synchronizer's listeners.
- **Geometry.** `app/water-flow-motion.ts` turns reaches into segments
  carrying distance along the reach (so streaks run continuously across
  vertices), gauge intensity, a moving/still flag, a trend tint and a random
  phase per reach.
- **Rendering.** `app/water-flow-layer.ts` is one MapLibre custom WebGL2
  layer (`scene-water-flow`) with depth testing against the terrain. Each
  segment is an instanced, screen-space ribbon shaded as a lit tube: bright
  crown, streaks with a bright head leading downstream, a finer ripple layer
  and a moving glint. Terrain heights are sampled up to 1,500 vertices per
  frame, nearest the camera first, and refreshed when the camera settles or
  the DEM loads; ribbons sit 4 m (× exaggeration) above the surface. Palettes
  follow the scene light: deep blue with white streaks by day, luminous cyan
  at dusk and night. The globe uses MapLibre's globe projection prelude.
- **Placement.** The layer sits above the basemap and below labels and data
  overlays, so gauges, labels and selections stay on top.
- **Animation.** Ambient motion runs at about 30 fps only while flowing water
  is visible and the runtime is ready. Battery saver hides the layer; reduced
  motion holds the water still (direction stays readable from the streak
  heads).
- **Status.** The Scene panel switch shows a live reading, for example
  "120 reaches with a USGS flow direction · 1 lit by a gauge reading", or
  "Zoom to 10 or closer", "No mapped flow direction in view" and
  "unavailable" when the provider cannot be reached.

## Boundaries and limits

- Motion shows mapped channel direction. It is not water velocity, wet
  channel extent, depth or flood level. A dry channel with a direction flag
  still animates unless a gauge on it reads zero.
- Ribbon width does not vary by stream size: the 3DHP fields this route reads
  carry no stream order or drainage area.
- Each cell returns at most 400 reaches, ordered by `hydrosequence`
  descending as in the existing `api/hydrology/direction` route. A truncated
  cell is reported as "some areas incomplete" in the reading.
- Canals, pipelines, lakes and reaches without a downstream flag are not
  drawn.
- A gauge more than 250 m from any mapped reach styles nothing.

## Validation

| Check | Result |
|---|---|
| Production build | PASS |
| TypeScript (`tsc --noEmit`) | PASS |
| Node test suite (`npm test`) | 939 tests: 937 pass, 0 fail, 2 skipped (existing Qwen installer tests that refuse root) |
| New `tests/water-flow-motion.test.mjs` | 9/9 pass: cell parsing and grid, cells for a view, strict payload parsing, gauge cues (missing, stale, zero, measured, trend), gauge snapping and falloff, geometry (continuous distance, dedupe, cue only on the gauged reach) |
| New `tests/water-flow-sync.test.mjs` | 4/4 pass: off makes no requests, zoom gate, placement below labels, gauge lighting, cache reuse, hidden gauge layer, failure state and retry wait, abort on switch-off, add failure isolated |
| Updated `tests/cinematic-scene-effects.test.mjs`, `tests/scene-studio.test.mjs` | New `waterFlow` key, looks, and the 33 ms motion tick |
| ESLint | 0 errors; new files 0 warnings |
| `smoke-local.sh` | New route listed; missing and off-grid cells return 400 |
| `make repository-topology` | PASS, 0 new drift |
| Rendered checks (headless Chromium, SwiftShader WebGL, live Mapzen DEM, harness inputs) | Terrain 3D at dusk and night: rivers drape in valleys and hide behind ridges; motion confirmed by frame differencing (about 78 % of river pixels change between frames 700 ms apart); measured gauge lights its stretch; zero gauge stills its stretch; no page or shader errors. |

**Harness disclosure.** The rendered checks used Playwright request
interception to serve, in place of the two providers the sandbox cannot reach:

- a 401-reach network derived from the Mapzen terrarium z12 DEM around the
  Cottonwood River (epsilon priority-flood fill, D8 flow, downstream vertex
  order); its main stem drains east, as the real river does;
- two synthetic gauges named "HARNESS synthetic gauge A/B" (a rising
  measured value and a measured zero).

Neither input ships with the Site. The flowline route itself was exercised
only through its 400 paths; its 3DHP response handling is covered by unit
tests over fixtures.

## Not covered

- Live USGS 3DHP and USGS gauge data were not seen rendered (blocked by the
  sandbox network policy).
- The standard light basemaps were unreachable, so renders use the offline
  Midnight style; the clear-sky palette was not seen rendered.
- Real GPU performance on phones and laptops.
- Saving, deploying or mirroring this source to the Site project.

### Frame-batching follow-up — 2026-10-10

The initial validation table above describes the original implementation, not
the subsequent Site delivery. A follow-up starts from Site v214 source
`11f1c546d56dcaec08454f99130350ce536328a2` and repository
`033f8466c28e7de32fcac95c441fa9f8cbeade2d`.

A deterministic synthetic Kansas view at zoom 11, centred at −97.2°, 38.1°,
delivers nine cells (1,800 reaches, 27,000 final segments) and gauge callbacks
before one display frame. Previously this rebuilt geometry nine times and
submitted 135,000 cumulative segments. It now builds once and submits 27,000:
80% less repeated geometry work. The test compares the entire final geometry,
including coordinates, downstream distance, gauge cues and terrain vertex
slots, against the unchanged geometry builder.

Five alternating Node trials on the same PC measured median completion work
of 62.97 ms before and 31.96 ms after. This is a synthetic scheduler/geometry
measurement, **not browser FPS, GPU time, provider latency or a general map-load
benchmark**. Timing is reported, not used as a flaky test threshold. The stable
acceptance checks are one update and byte-identical geometry.

The regressions also cover first-cell progressive display, truncated coverage,
failed cells, delayed responses after off/on, and removal with queued work.
The old code fails the burst, stale-success and teardown cases. Source requests,
cache limits, geometry simplification, gauge scope and motion speed are unchanged.
No new data is acquired or approved by these deterministic tests.

Executed follow-up checks: 26 focused tests and the full 990-test Site suite
passed with no failures or skips; TypeScript, the production build and focused
ESLint also passed. A separate browser smoke on the isolated local candidate
rendered Kansas hydrography around 38.48° N, 98.4° W. Its panel reported 2,311
directed reaches, one gauge cue and incomplete coverage, with no observed
console errors. Browser-control calls were sometimes slow during startup;
this is not a sustained responsiveness, mobile-device or hosted-browser pass.
Publication and repository review are recorded separately in delivery receipts.

## Interrupted camera updates — 2026-10-13

This repair starts from GoDaddy revision
`00576292b033542140e7b17bfc70f1c084107bf6`. The public Explorer's 12-second
interrupted-pan test at zoom 10.5 reproduced 43.9 FPS with ten selected
scientific layers and Flowing water enabled (2,311 directed reaches, one gauge
cue, incomplete provider coverage). Continuous motion reached 59.9 FPS.
Temporarily switching off only Flowing water restored 59.9 FPS in the interrupted
test; it was immediately restored. Source GeoJSON/specification signatures
remained unchanged. Earlier preview samples had different effect settings and
therefore did not establish equivalent hosted acceptance.

The water effect's own `moveend` listener still processed intermediate camera
stops, including geometry rebuilds as the wanted cell set changed. It now uses
the same microtask cancellation boundary as the Explorer camera: replacement
movement invalidates the old work; the genuine final stop requests the exact
final cells. Current river geometry remains visible during motion, as it already
does during an uninterrupted pan. Provider/gauge completions keep their existing
progressive display and next-frame coalescing. Disabling/removing the effect
invalidates queued camera work.

Terrain sampling also discards interrupted camera priority updates and avoids
sorting vertices for a flat 2D map. Terrain-enabled sampling retains the same
nearest-first ordering, height values and per-frame sample budget. No provider
payload, geometry builder, gauge semantics, reach/segment budget, source date,
cache/request limit, effect setting or motion speed changes.

Regression tests execute the actual callbacks with 48 camera interruptions,
preserve the current geometry without intermediate reads/requests/builds, and
compare final geometry with the unchanged builder for the exact final cells.
They also cover effect-off/removal cancellation and unchanged terrain segments.
Existing roots `app/`, `tests/`, and `docs/` own this display repair, callback
tests and explanation under Directory Rules v2 and accepted ADR-0029. This does
not admit source data or modify the private Sites deployment. Preview and
production verification with Flowing water enabled remain separate release
checks. Reverting this repair returns to the revision above without changing
stored data or preferences.

## Rollback

Switch **Flowing water** off, or choose **Plain**. It is off by default, so
existing preferences are unchanged. To remove it entirely, revert the commit;
no stored data, schema, URL or saved-workspace format is affected.


### Recovery reconciliation: bounded concurrent cell reads

The hosted detail-aware flowline contract is retained. At most nine cell reads
per map run concurrently; additional selected overview or regional cells wait
for a slot. Waiting cells keep the status loading. Queue refill uses the existing
selected cell identities, does not recalculate camera bounds, and pauses while
the camera moves. A settled camera update selects the current view; switching
the effect off or removing the map cancels pending work. Provider identity checks,
stream-order requirements, source timestamps, geometry budgets and the existing
terrain sampling behavior remain owned by their current implementations.


## Gauge matching performance — 2026-10-23

Base: hosted composition `1c89384ba274890fd7653d584287b7bd1970535e`. The
geometry builder previously scanned every reach segment for every gauge. It now
computes conservative reach bounds once per rebuild and selects candidates inside
the existing 250 m spherical snap radius before calling the unchanged exact
snapper. Original reach order, duplicate replacement, equal-distance ties,
downstream coordinates/distances, measured-zero behavior, gauge falloff, terrain
slots, truncation and all request/render budgets are preserved. Bounds are
transient; there is no new retained cache, provider call or source admission.

Three alternating baseline/candidate pairs, 12 timed builds per case after three
warmups, on Node 22.13.1 / AMD Ryzen 9 9950X measured these medians of trial
medians with 193 synthetic gauges:

| Segments | Baseline median | Candidate median | Less CPU time |
|---:|---:|---:|---:|
| 3,000 | 20.37 ms | 1.41 ms | 93.1% |
| 20,000 | 135.76 ms | 5.62 ms | 95.9% |
| 60,000 | 407.35 ms | 14.43 ms | 96.5% |

These are synthetic, spread-out Kansas reaches, **not browser FPS, real provider
latency, a dense worst-case guarantee, physical-phone performance or hosted
capacity qualification**. At 60,000 segments the candidate trial p95 values span
21.99–36.60 ms; garbage collection and geometry allocation still matter. Every
Float32 GPU byte, terrain vertex/slot and geometry count matched the baseline in
200 seeded cases with 25 gauges each. Checked-in radius-edge regressions cover
northern/southern Kansas, east/west and north/south boundaries, degenerate
segments, crossing reaches, duplicate identities, original indices and ties.

Run the opt-in diagnostic separately from ordinary CI:

```sh
node tests/water-flow.benchmark.mjs
# Optional explicit source file from an isolated baseline checkout:
node tests/water-flow.benchmark.mjs /absolute/path/to/baseline-water-flow-motion.ts
```

The diagnostic prints source SHA-256, CPU/Node identity, sample counts, medians,
p95 and GPU-buffer bytes; it makes no provider requests and adds no timing gate.
Existing `app/`, `tests/` and `docs/` own this implementation, regression and
explanation under the canonical Directory Rules v2 adopted by ADR-0029.

Separate stress observations remain open: parsing 100,000 observations took about
214 ms and rebuilding its 400-gauge playback frame about 37 ms in the initial
CPU-only trial. Aquifer polygon clipping took about 100 ms in its separate worker
path. Water/groundwater welcome rendering was exercised with SwiftShader software
WebGL at phone/desktop sizes; pause and reduced motion stopped scheduled frames.
Those checks do not qualify a physical GPU, long-duration memory stability, live
provider throughput, MySQL persistence or multi-user GoDaddy load. A synthetic
24-request in-process success-path check produced 24 concurrent upstream
flowline reads: the per-map nine-request client cap is not a shared server
admission/coalescing bound. Shared flowline admission remains an open follow-up,
so this change does not establish site-wide overload protection. The local
water-suite and browser results are recorded in the new generation receipt;
the earlier #5427 CI run failed an exact-frame browser assertion even though the
same five layouts passed locally. Concurrent merged #5429 moved its synthetic
touch-scroll origin off interactive controls; that correction is retained in
validation base `c336e8b38135d7110a79b44f038faee756006f21`. Its exact-head CI and
this candidate's final CI remain separate checks; no timeout or assertion is removed.

Rollback: revert this bounded gauge-filter/diagnostic change while retaining
newer unrelated work. Source data, policy, storage and deployment state need no
migration. This authoring change does not merge or publish the application.


### CI actionability follow-up

Initial performance head a23d8a43 passed CI build, types, the complete Node suite
and disposable MySQL integration, then failed the desktop River Pulse native
hit test for More → Status while evidence was open. The retained #5429 baseline
passed its own CI; the unchanged test also passed locally, including a desktop
run under 4× CPU throttling. The intermittent failure's root cause is not yet
established.

The browser helper now waits, within its existing 15-second actionability
deadline, for the scrolled target's centre to hit that target before sending
native input. It then retains the original viewport and strict hit-test
assertions. No force click, hidden evidence, CSS change, removed assertion,
timeout extension or reduced layout matrix is used. This is a bounded
paint/actionability qualification change, not a claim of a proven product
stacking fix. The successor receipt records the local five-layout pass and
leaves exact-head CI and independent review pending.

## River Pulse station observations

In River Pulse, choose a gauge and open **Station & basin**. The existing
USGS monitoring-location response supplies county, hydrologic unit code,
drainage area and contributing area. An absent area remains unreported.
The link uses the validated station identifier. These fields describe the
station and provide no basis for assigning the reading to the whole basin.
See [USGS station metadata](https://waterdata.usgs.gov/ks/nwis/uv?site_no=06889000)
and [daily mean query semantics](https://api.waterdata.usgs.gov/docs/ogcapi/gis/).

The adapter rejects incompatible series, units or statistics within a
station. A tie between conflicting newest revisions also fails closed,
including when both revision clocks are absent. A newer explicit revision
can supersede an older dispute. A rejected statewide batch can leave
other batches visible as partial context. The parser indexes frozen samples
by station for repeated playback. Refresh replaces the index with the data.

The chart counts numeric samples against rows returned after revision
selection. This ratio cannot establish expected reporting coverage.
A null final sample leaves Latest unreported. Isolated readings remain
visible and shaded breaks separate numeric runs across nulls or intervals
over 30 minutes for continuous data or one day for daily means. These
are display thresholds. A break alone cannot establish a gauge outage.
Daily means use the reporting date. The inspector retains qualification
and modification time independently of the observation clock.

Run the streamflow, river and water test families with Node after npm ci.
For a built loopback candidate, run tests/river-pulse.browser.mjs with
KFM_TEST_CHROME set to a Chromium executable. These use synthetic inputs.
Actual provider coverage, deployed behavior and release approval require
separate checks. No new source activation or private capture is involved.

### Following the map and inspecting a separate sample

The River Pulse inspector follows the selected gauge at the map clock.
A gauge may start reporting later than its neighbors. Until its first
sample, the inspector says **No sample at this frame**. After the frame
tolerance expires, the previous timestamp is labeled **Last sample** and
the inspector withholds the old value. **Latest in range** summarizes the
loaded series independently of playback. The provisional count announced
by the playback slider includes only reporting gauges, including measured
zero. A returned null can still have a source date, qualifiers, approval
status and revision time. Those details remain available even when every
value is null.

Select a point on the chart, move the sample slider or choose **Pin sample**
to inspect a row while the map clock moves. **Browse samples** starts with
the prior row when it has expired, or the first row if the gauge has yet
to report. **Follow map** returns to the frame without seeking. Replacing
the source rows clears a pin even when the observation time is unchanged.
The map keeps its existing tolerance, with no change to the provider query,
revision selection, gap rules or publication policy.

To verify with synthetic observations, run
`node --test tests/river-pulse-visuals.test.mjs tests/streamflow.test.mjs tests/streamflow-transport.test.mjs tests/water-flow-context.test.mjs`.
For browser review, step a second gauge before and after the selected
station's records. Check the empty and expired states, pin a zero or a
null, advance playback, return to the map, then refresh with replacement
rows. Repeat with keyboard and touch at narrow widths. Confirm that the
sample slider never changes the frame and that incidental pointer motion
does not pin a reading.

## Event Observatory replay coverage

In **Event Observatory → Timeline lanes**, the river lane shows support for
the selected station within the loaded window. Dark spans mean no supported
reading. The lane can start with a still-valid sample from before the window.
A continuous hold ends at the next record (including a missing value) or
after 30 minutes, whichever comes first. The calendar counts positive-duration
overlap. A frame exactly 30 minutes after a sample can still display it under
the existing inclusive tolerance. The chart plots only samples inside the
window. Dots mark isolated values. The range excludes readings carried in
from before the window. A measured zero remains a value.

**Daily means** use statistic 00003. Hatching shows the part of each returned
reporting date inside the replay. The UTC date boundary changes the displayed
date even when the replay starts off the hour. A daily mean contributes no
hourly observations, trend or continuous chart. Missing dates stay blank.
Only the returned rows are available. The chart cannot fill a date omitted
by the provider. Changing the form selection takes effect after loading.

To check locally, build the hosted composition and run
`node --test tests/event-atlas.test.mjs tests/streamflow.test.mjs tests/observatory-frame-data.test.mjs tests/river-pulse-visuals.test.mjs`.
With synthetic data at desktop and phone widths, check a replay from 23:30
to 00:30 UTC with a daily zero only on the second date. The lane should begin
halfway through. Select it and verify the reporting date and zero. For a
continuous series, follow a 0.0004 ft³/s reading with a null three minutes
later. The first frame must retain its precision and the second must show a
gap. Verify that Ask KFM stays above the readout and isolated dots.
These checks provide no live USGS, deployment or release evidence.

### Observatory startup and mobile controls

Event Observatory installs its layers once MapLibre reports that the style
is ready. The reference map can still be incomplete. Pending OpenStreetMap
tiles no longer delay the archive request. The existing source checks,
cancellation and frame commit still govern which time can be displayed.
An unavailable radar image cannot be replaced with a previous observation.

Open **Ask KFM** in the Observatory map toolbar. The button stays outside the
scrolling timeline. Closing the dialog returns to the same replay without
sending a question. The source catalogue retains its separate page help.

With a production build running on an isolated loopback instance, exercise the
same browser check as hosted CI using a local Chrome installation.

```sh
KFM_NODE_TEST_ORIGIN=http://127.0.0.1:5182 node --test --test-name-pattern=Observatory tests/river-pulse.browser.mjs
```

The 320 × 568 test holds reference tiles pending and serves a synthetic manifest.
It checks the committed clock, opening and closing help, and timeline clearance.
It does not establish provider availability or native device performance.

### Reading the Observatory archive calendar

Selecting an hour requests its UTC day. A replay can reuse a day only
when it loaded that day from midnight with the same station and river
resolution and the requested hour starts before the response ends.
Editing the window menu alone leaves the loaded interval unchanged.
Manual selection stops Follow today. Radar replay still steps through
the available mosaic times.

A dot means at least one radar, smoke or continuous gauge record overlaps
the hour. It does not imply a full hour of measurements. Daily means
supply date context only. A checked gap requires a complete check across
the hour. A partial response or an unfinished hour without confirmed
records is incomplete. Hours after the response cutoff stay unchecked
when the clock advances. Failed requests and future hours have separate
symbols. A gap cannot establish dry weather, clear air or zero discharge.

The date row and UTC hour column stay visible while scrolling the grid.
For a phone regression, load one hour starting at midnight. Change Window
to 24 hours without submitting, then select noon. Verify a new 24-hour
request and a noon clock. Select 13:00 and verify the same response is
reused. A manifest for another date must leave the frame uncommitted.
Run the Observatory browser command above and the event-atlas unit tests
with synthetic coverage, including a response ending partway through an
hour. Provider accuracy and delivered-site verification remain separate.
