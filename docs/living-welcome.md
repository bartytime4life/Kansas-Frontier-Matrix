# Capability welcome · 2026-10-21 candidate

## Compact homepage chooser — December 6, 2026 candidate

The owner requested more visible views and less homepage card space. The
desktop atlas and tablet map cards retain one saved map thumbnail, the full
title, catalogue status, and the existing Open, Preview, Sources and Add
actions. Detailed descriptions remain available through Sources and the chosen
map panel instead of being repeated in every atlas/tablet card. On phones the
centered carousel remains swipeable, retains a concise description, and reduces
the deck from 342 to 270 CSS pixels (card height from 276 to 204); short viewports
retain their scrollable fallback. The research entry retains all five links and
the browser-local saved-investigation notice. Image size hints follow the smaller
thumbnails; existing saved frames, source clocks, provenance, keyboard paths,
focus restoration, selection and network admission are unchanged.

The existing hydrated browser composition matrix now adds per-card height
budgets, visible action counts, card-local containment, overflow and 44px
native-action geometry. It includes desktop, tablet, short laptop, landscape,
320px phone and zoom-equivalent dimensions. The existing swipe, focus,
attribution and scroll journeys remain intact. Run:

```sh
KFM_NODE_TEST_ORIGIN=http://127.0.0.1:5182 node --test \
  --test-name-pattern='welcome content stays composed|welcome categories scroll|welcome cards open directly' \
  tests/explorer-startup.browser.mjs
```

Rendered browser acceptance remains pending. Local Chromium launch was
attempted but the configured executable was missing; no browser assertion
completed. Verify exact-head CI and physical iPhone Safari separately from
source review. Placement reuses the existing welcome implementation, browser
test and human documentation (Directory Rules / accepted ADR-0029); the
hosted composition remains separate. Revert the candidate commit to restore
the previous sizes. No publication, hosting configuration, data or release
gate change is included.

## Browser regression checks for chooser scrolling and notices

The hydrated Explorer suite exercises the chosen-map disclosure at 1280 × 800, 1363 × 936 and 1440 × 720. At 1440 × 720 it also sends wheel input in both directions at the panel's left edge, beside it and directly below it. The assertions track both scroll positions and check that the same explanation remains reachable in its existing expanded or collapsed state. The expanded panel consumes its own available scroll range and passes wheel input to the chooser at its boundaries.

A separate check opens Engineering & infrastructure at 681 × 468 and 390 × 844 and records the live notice and mobile action row bounds as soon as the notice appears. The notice must be readable immediately and clear the action row. The 681 × 468 test reproduces the effective CSS viewport of the November 15 observation. Native browser zoom and physical iPhone Safari still require their own runs.

Run against the built loopback application with the suite's provider isolation.

```sh
KFM_NODE_TEST_ORIGIN=http://127.0.0.1:5182 node --test \
  --test-name-pattern='welcome categories scroll through the chosen-map panel|category notice clears the mobile map actions' \
  tests/explorer-startup.browser.mjs
```

Record the exact tested commit, Chromium version, viewport and case diagnostics. When `KFM_WORKSPACE_SCREENSHOTS` is set, the scroll journey saves the disclosure at both states and on exit. For a failed case, retain the measured target and scroll or overlap geometry. Keep hosted observations and release decisions in the browser acceptance record.

## Keep the newer desktop atlas — November 19, 2026

The owner requested retaining the newer atlas presentation after a 1280 × 720
live screenshot showed the older-looking card grid. Desktop atlas eligibility
now follows width only: at least 1101 CSS pixels, outside the full-window
preview. Shorter laptop windows keep the map, left topic rail, record search
and chosen-map panel. The existing scroll containers keep their own bounded
viewport geometry; no theme, typography, map content or data boundary changes.

The existing narrow/tablet and phone/short-landscape carousel rules are unchanged.
Selections, topic filters and record-search drafts survive height changes and
round trips through narrow layouts. Component regressions exercise initial
dimensions, media changes and listener cleanup. The real browser composition
matrix explicitly requires the atlas at 1280 × 720, 1280 × 600 and 1101 × 500,
retaining content, hit-target, credit, scrolling and focus assertions. Local
rendered evidence and exact-head CI must be reported separately from these
regression definitions; this document alone is not browser acceptance.

Placement reuses the existing `app/living-welcome`, `tests` and `docs`
responsibility roots under Directory Rules / accepted ADR-0029. Rollback is a
revert of the component, style comment, paired tests and this guidance. No
stored-preference migration, provider capture, service installation, hosting
change or publication follows from the source change. The older dated 761-pixel
height requirement below describes history and is superseded by this section.

## Expanded-panel geometry follow-up — November 15, 2026 candidate

Exact-head focused-welcome job 132975734999 in run 43767480914 tested
`ce5e646d07a094c909bc60d91323f061e2a95762`, whose tree matches merged source
`1b61903fe5fc6196ddd2cc03104807abd2fc9fb5`. It reported 29 passes and one
failure. The complete 1363 × 936 hovered-panel wheel case and 390 × 844
touch-carousel case passed. The 1280 × 800 case failed at
`real expanded explanation has no inner overflow`: the expanded content
naturally overflows there. That invalid test premise must not be reported as
a demonstrated failure of wheel forwarding. Full Explorer job 132975735129
also reported this same premise failure alongside the two short-window Status
wheel failures: 157 passes, three failures, no cancellations and five opt-in
performance/diagnostic skips. It found no additional failure.

The revised test retains real closed-panel no-overflow assertions at both
sizes and the real expanded no-overflow assertion at 1363 × 936. At 1280 × 800
it instead requires measured inner range, starts native wheel input within
that range in both directions and requires the outer chooser to stay still.
It then checks downward handoff at the real bottom boundary and upward handoff
at the real top boundary. Inner wheel distance is bounded from the measured
range; the natural panel's height is not constrained. Pointer hit-testing,
fixed-panel geometry, viewport containment and unchanged document position
remain asserted throughout.

The separate 220px synthetic fixture and horizontal/modifier checks remain
unchanged. No welcome runtime handler, timeout, skip, source permission or
touch listener changes. At candidate authoring, the combined follow-up passed
129 focused tests, the production build and TypeScript verification. Its complete
standalone Node rerun passed 2,993 tests with zero failures and 25 explicit skips.
The first local attempt had 2,982 passes, five failures and 23 skips because a
tracked hosting-metadata fixture was omitted by the sparse checkout. Restoring
the exact base bytes in the isolated checkout corrected that setup omission;
no hosting value or candidate source changed. Both attempts are retained in
`KFM-STATUS-SCROLL-FOLLOWUP-EXECUTION-20261115`.

The revised rendered assertions are pending exact-head CI at authoring.
Existing CI supplies the failing comparison, not a result for this candidate.

The earlier local Chromium socket failure never created a page. It remains
separate from completed GitHub browser assertions. Viewport emulation and
synthetic modifier events do not prove physical-device behavior or native
zoom/pinch. The retained intercepted-API case passed in the identical-tree
merge navigation run after its PR-run timeout; its root cause is unresolved.
The separate mobile notice overlapping a return label is also outside this
correction. Neither observation is claimed fixed by these changes.

Placement retains the current tests/docs ownership and generated-work receipt
lane under accepted ADR-0029 and Directory Rules. Rollback reverts this bounded
test/guidance change with its paired Status correction, retaining evidence.
Neither the previous merge nor this candidate establishes public deployment.

## Desktop explanation wheel handoff — November 15, 2026 candidate

Independent public-UI verification, alongside inspection of hosted source
`0dc7bb6d8a34ee6ced5ee061bdba80d65bf662b7`, reproduced a wheel dead zone over
`.welcome-focus` at 1363 × 936. Public build metadata did not establish an exact
deployed commit or built-byte identity. The explanation
had no internal scroll range; outer scrollTop stayed 187 over the panel and
changed from 187 to 667 over surrounding space with the same requested gesture.
The explanation remained visible. This is distinct from the historical removed
`.welcome-preview-brief` card and does not establish a disappearing-panel failure.

This candidate preserves the fixed atlas layout and installs a native wheel
listener only on its current chosen-map panel. Inner scrollable content keeps
native wheel handling while it has range. At an inner boundary, an unmodified
vertical gesture moves the welcome scroller only when that scroller has room.
The handler respects deliberate overscroll boundaries and does not intercept
horizontal-dominant input, Ctrl/Meta/Alt/Shift gestures, editable controls or
already-canceled/noncancelable events. Cleanup follows topic/layout changes and
unmount. No touch listener, permission change or data admission is introduced.

This is a bounded candidate, not a demonstrated browser-engine root-cause repair.
A non-passive listener has input-path cost; line-mode conversion approximates
text metrics. A gesture still consumed by inner content is left native; later
boundary gestures are forwarded rather than dividing residual distance. A native
layout solution would be preferable if separately shown to preserve positioning,
credit clearance and scrolling across input methods.

The 1280 × 800 and 1363 × 936 browser cases assert a hit inside the panel,
both wheel directions, fixed visibility and unchanged document position.
Closed panels and the expanded 1363 × 936 panel use real no-overflow geometry;
the expanded 1280 × 800 correction checks natural inner consumption
and boundary handoff as described above. A separately labeled 220px fixture
checks constrained inner consumption and handoff. Native horizontal input and
synthetic modifier events check noninterception; synthetic events do not
establish browser zoom. The existing touch-carousel matrix includes 390 × 844.
All cases retain the `welcome categories scroll` focused CI prefix.

Keyboard focus inside the chosen-map panel keeps that topic selected when the
pointer passes over another card. This keeps the open map notes and their focus
in place. Pointer previews resume on the next card entry after focus leaves the
panel. Clicking a card still opens its map.

For PR #5867, local validation passed the 119-test focused suite, production
build and TypeScript verification. Local Chromium aborted before page creation
because socket creation was denied. Later GitHub results are recorded above:
the 1363 × 936 full wheel case passed; the expanded 1280 × 800 test premise
failed. This follow-up's local results and pending rendered acceptance are
recorded above. Native zoom/pinch,
physical trackpad/touch, additional expanded-credit combinations and public
behavior retain their own boundaries. No public deployment is asserted.
Placement reuses the existing hosted application, tests and docs under AGENTS
and accepted ADR-0029 / Directory Rules §§5, 7.2, 10.1 and 14. Rollback reverts
the bounded candidate change without changing source permissions or stored data.

## Desktop atlas · 2026-11-05 candidate

On wide, tall screens (at least 1101 px wide and 761 px tall, outside the
full-window preview) the welcome uses the atlas layout, `data-layout="atlas"`:
the live map is the page, the 22 topics are a rail down the left that scrolls
with the page, and one panel over the map describes the chosen topic. Before
this the desktop page was a wall of 22 identical cards four abreast that hid the
map; the owner asked for the map to be seen.

- **Same DOM, same hooks.** Every card keeps its class names, aria-labels,
  order, Preview and + actions; the rail is the grouped field restyled to one
  column. The carousel (phones) and the tablet grid are untouched. The root
  still scrolls with `scroll-padding-block: 20px`, so the browser scroll
  journeys at 1280 × 800 and 2732 × 1463 keep their contract.
- **The map shows from the start.** On desktop the stage shows the chosen
  topic's map immediately (`weather` until a visitor points at another) and
  keeps its slow drift while motion is on; it still pauses on reduced motion,
  a hidden tab, an open dialog or the story lab. Elsewhere the default
  statewide map stays static until a category is engaged, as before.
- **The focus panel** (`.welcome-focus`) names the topic's group and position,
  its map look and scene, the map's lede from `CATEGORY_MAPS`, its facets, the
  category glimpse, and the topic's limitation. Its three actions are the
  card's: open the map, full-screen preview, add to the combined map. Hover or
  keyboard focus on a rail row changes the panel; it admits no data.
- **Less chrome, more map** (2026-11-06; the owner said map space is the
  premium feature). The rail narrows to `min(316px, 23vw)` with 46 px rows,
  the panel narrows to 336 px and shows only the name, map look, a two-line
  lede, the three actions and the limitation; its facets, glimpse and "In the
  record" block fold under one disclosure (`.welcome-focus-more`, closed until
  opened, so every hook stays in the DOM). The stage caption chip keeps the
  map name, key, preview layers and credit and drops the lede the panel
  already carries.
- **No selection tray on any layout** (2026-11-06; the owner asked for a
  cleaner screen, then for the phone tray to go too). The tray that repeated
  the chosen topics across the bottom is gone. A card's ✓ (and on desktop the
  focus panel's "✓ In my map") shows what is chosen, and the toolbar gains
  **Open my map** with the count of chosen topics (`.selection-open`, the same
  hook the browser journeys press). On phones, where the toolbar has room for
  one primary, it stands in for Explore freely while topics are ticked. Cards
  remove topics; the first chosen topic supplies the view, as the combined-map
  contract states, so the tray's Map style choice is retired with it.
- **The stage caption** (map name, preview layers and their source clocks)
  shows beside the rail as a chip; the toolbar floats top-right over the map.
- **"The Kansas record"** reads as a list of story rows at the end of the rail.
  On phones (2026-11-07) it is one button on the map's caption row, top-right
  beside the preview caption (`.story-launcher` is the map stage's sibling, so
  it shares that row; the caption narrows to leave it room), and nothing is
  reserved under the card rail any more: the 64 px strip the retired tray used
  to claim whenever a topic was ticked goes back to the map.
- **The record is one step away.** The hero carries one search box with a
  scope: newspapers 1864–1960 and archive texts open the data library with the
  search already asked (`/data-library?q=…&source=…`, which `search.tsx` now
  reads from the address bar), collections open the library's finder
  (`?find=…`), and a place keeps the existing `onSearch` into the map. The rail
  ends with two rows, the public data library (189 collections, 56 mapped) and
  the newspaper and text archive. The focus panel's "In the record" block lists
  up to four of the topic's own collections (`app/living-welcome/record-links.mjs`,
  one per source family, mapped ones first, each with its library link and,
  when it has geometry, a map link) and two period search words for the
  newspapers. They are links; the welcome fetches and admits nothing.
  `app/recovered-topics.mjs` now holds the topic mapping, titles and URLs that
  `recovered-collections.ts` re-exports, so the welcome and its tests share them.

Integration qualification preserves this atlas layout alongside the visible
**Options → Map notes** source disclosure. Preview and Add are adjacent 44px
actions within the compact rail row; they do not share a 54px row vertically.
Record-search controls retain 44px height. Expanded provider credits reserve
their 48px strip beneath both the fixed chosen-map panel and map caption.
The atlas heading row does not trap the toolbar in a lower stacking context;
its Options popup remains above the chosen-map panel at 1280 × 800 as well.
Browser acceptance measures these painted controls and preserves all 22
categories, record links, direct map entry, compact carousel and editable tools.

Rollback: remove the `[data-layout=atlas]` block at the end of `welcome.css`,
the `desktop` state, record search and `.welcome-focus-record` block in
`welcome.jsx`, and `record-links.mjs`; nothing else depends on them.

## Geographic previews · 2026-11-04 correction

The owner asked for real things represented on real maps. The seven specimen
and schematic overlays, generated WebP assets and their asset manifest are
removed. Each preview uses the existing MapLibre renderer and actual source
layers, with geographic camera motion rather than animated illustrations.

| Preview | Real mapped content |
| --- | --- |
| Flora | Flint Hills aerial imagery, 1.5× display terrain and NLCD 2021 30 m vegetation classes |
| Fauna | GBIF Animalia 2025 occurrence density, coarse source zoom ≤6, on a labelled Kansas vector map |
| Ecology | Big Blue River / Tuttle Creek imagery and terrain, NLCD and published WBD boundaries |
| Land | BLM township and section reference lines over Kansas 2024 aerial imagery, zoom 11.3 |
| History | KDOT 1918 roads and abandoned rail near Abilene–Salina |
| Evidence | The actual Shawnee County Census 2020 polygon, name and population from the loaded source record |
| Public safety | DeFlock / OSM generalized 0.05° report cells around Wichita; exact sites stay withheld |

Dates and short source keys remain visible on phones. Animal records include
specimens and observations and do not measure abundance, absence, habitat or
migration. ALPR reports do not verify devices or current operation. Survey
lines do not establish ownership. These are provider context, not KFM releases.
Failed animal tiles hide the incomplete aggregate and report unavailability.
Comparison, pause, reduced motion and one map renderer are retained. Preview
layers and closer cameras leave working-map defaults unchanged.

This supersedes the specimen source release ee8f6ef. The original mobile
map-first carousel and landscape centering fix are retained. Provider publication
and source validation remain separate checks.


## Mobile topic builder · 2026-11-03 candidate

Current navigation is described in [Mobile topic builder](mobile-topic-builder.md).
Cards now add/remove topics; **Open my map** applies their combined starter
layers and leaves the map visible. **Edit topics** restores the applied choices.
The user can choose which selected topic supplies the basemap and camera.
Explicit Preview, source notes, aviation controls and recorded demonstrations
remain available. The implementation records below describe earlier states;
their validation claims do not establish acceptance of this candidate.

## Scientific background previews · 2026-11-03 candidate

All 22 categories retain their existing layout, hover/focus interaction, map
camera, projection and slow drift. Basemap-only gaps now use existing Explorer
renderers inside the same preview map; they do not change working-map defaults.
The removed floating glimpse card remains absent.

| Cards | Scientific or dated reference layers in the background |
| --- | --- |
| Engineering | KDOT state bridges over the real 3D display DEM |
| Transportation | KDOT roads and active rail |
| Aviation | Pinned FAA airspace volumes over the chart and terrain |
| Weather | Current dated NOAA radar and NWS alert areas |
| Hazards | Separately sourced alerts, satellite fire detections and fire reports |
| Water | Published USGS/NRCS WBD boundaries over rivers and lakes |
| Groundwater | KGS regional saturated-thickness classes |
| Geology | USGS earthquakes, terrain and the existing recorded-log spotlight |
| Terrain | Real display DEM, elevation tint and hillshade at the existing 1.5× scale |
| Ecology | NLCD 2021 land cover and published watershed boundaries |
| Agriculture | The supported USDA NASS CDL 2024 crop classification at field scale |
| History | KDOT 1918 roads and abandoned rail references |
| Land | BLM PLSS township references |
| People | 2020 Census county population-density prisms |
| Government | Census reference districts for the 119th Congress |
| Places | County and watershed reference boundaries |
| Science | A current dated NOAA satellite frame, when available |
| Sky | Current calculated daylight and twilight on the globe |
| Flora | NLCD 2021 classified landscape context at 30 m |
| Fauna | Annual GBIF Animalia records in coarse hexagons and KDWP provider management areas on the opened map; source periods remain separate |
| Evidence / Public Safety | 2020 Census county source geography |

Animal-record density reflects published records and collecting effort;
management boundaries and vegetation do not establish animal presence or habitat suitability.
Public-safety geography does not imply crime, court or live incident coverage.
River Pulse remains an opened-map operation; hover does not start the managed
gauge network. Dates, calculated solar time, loading, empty and unavailable
states remain in the existing map caption. Classification readiness waits for
tile loading to finish; successful tiles cannot mask another failed tile.
Comparison and category changes remove the additional rasters or hide solar
context. Reduced motion, pause, hidden-tab behavior and one renderer are retained.

Bounded live checks on 2026-11-03 returned valid 512×512 PNGs for the existing
NLCD 2021 and CDL 2024 services over a Kansas sample. These are individual
availability checks, not proof of complete statewide coverage or current-year
conditions. This candidate has not been published.

Local validation passed: production build, TypeScript, 134 focused/adjacent Node
cases and seven Chromium browser journeys. The two new desktop/phone journeys
exercise the actual classification and solar renderers with isolated synthetic
tile transport, category cleanup, unchanged working-map selection and a provider
outage. Existing hover geometry, explicit Preview and aviation journeys also pass.
Those fixtures establish rendering/lifecycle behavior separately from live data.

## Glimpse card removal · 2026-11-03 candidate

The category chooser no longer renders the sticky “Choose your first glimpse” /
“Inside this map” card. Its reserved desktop column and compact scroll padding
are removed, giving the category grid the available width and mobile viewport.
Category buttons still open their maps; explicit Preview actions retain the
expanded demonstrations, aviation controls, source notes and Return behavior.
The scrolling checkpoints below describe the earlier panel layout.

Local validation: production build, TypeScript, 40 welcome component cases and
15 isolated Chromium browser cases passed. Browser coverage includes desktop,
tablet, 320px/390px phone scrolling, touch swipes, direct map entry and explicit
previews. This change has not been published.

The [Direct workspace entry · 2026-10-31](#direct-workspace-entry--2026-10-31)
record describes the prior single-card navigation. Earlier implementation and
validation records are retained as history.

## Scrolling acceptance checkpoint · 2026-11-01

**CONFIRMED published application inputs; bounded browser acceptance.** This
checkpoint supersedes the pending scrolling-verification statements in the
historical records below. It does not qualify every Explorer feature or provider.

GoDaddy's Published tab identified `2e69221653da540598901779b1cbd71a2a317079`.
The public `https://kansasfrontiermatrix.com/api/build` response at approximately
20:06 UTC returned application `urdng3v1vk`, 1,162 source files and
`sha256:ae52c7f86fb2243022881d153d6ddc5ff68e175accdb201fc280486b19ed8802`.
That digest and count exactly matched an independently checked-out clean tree
of the published commit. The endpoint itself reported `WORKTREE_MODIFIED` and
no commit; the digest comparison, rather than that missing commit field, binds
the application inputs. This identity excludes built bytes, live data, settings,
models and release authority.

GitHub comparison established that the published commit is five commits ahead
of #5669's merge `022f43a5ceac8e00fb9d994396da147335b468bb`, with no divergence.
Both #5664 and #5669 are therefore included. #5669's final-head workflow
[41268210532](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/41268210532)
has now completed successfully: focused welcome/draft, core delivery and
performance jobs. The formerly pending core-delivery result is historical CI
evidence, not a fresh run against today's newer source.

Live Chrome checks used measured CSS viewports of 2732×1463, 1280×800, 829×823,
390×844 and 320×569. Existing browser zoom required calibrating emulation
dimensions; requested dimensions were not treated as measured CSS dimensions.
The context remained visible while browsing; wide-desktop wheel input reached
the panel end and then advanced the chooser. At 829×823 the 197px panel handed
separate downward and upward wheel gestures to the chooser. At 390×844,
protocol-dispatched touch swipes scrolled the panel and handed subsequent swipes
to the chooser at both boundaries. A narrow-phone swipe also moved the panel's
content. Source-note Escape restored its opener, Return restored the original
Preview action, and eight consecutive rail arrow selections left one selected
category and one preview canvas. No new scroll trap was demonstrated in these
bounded checks.

Fresh source verification used hosted base
`db7e87f98ffc2f4c299fa300ae35d185cb863a71`: production build and TypeScript passed;
the ordinary Node suite passed 2,442 cases with 25 explicit skips and no failures.
Twenty-five adjacent browser cases passed, covering direct map entry, delayed
startup state, Layers focus handoff, keyboard journeys, dialog close reachability
and responsive composition. The original focused browser command passed 8/8.
Three additional browser cases
passed: small wheel-delta streams at 829×823 and touch swipes at 390×844 and
320×568. They reach both inner boundaries using trusted input, then require a
new gesture to move the chooser in each direction. The focused CI selector now
includes these cases. Fixture transport and disposable browser profiles preserve
live stores and settings.

**Limits:** browser-generated touch and small wheel streams do not establish
physical-phone touch, physical-trackpad inertia, Safari/Firefox or screen-reader
acceptance. Local Chromium 156 fixture results, historical CI, and live-provider
observations remain distinct. No deployment or publication was performed in
this verification session. No application, layer selection, stored preference,
dataset, provider or hosting configuration is changed by this review increment.

Placement retains existing `tests/` conformance, `.github/workflows/` execution
wiring and `docs/` guidance under the inspected hosted AGENTS and accepted
ADR-0029/adopted Directory Rules. The superseded unversioned PDF was unavailable
in this checkout. Rollback reverts these three review files; no store migration
or published-application rollback is required. Independent review remains open.

## Responsive quality follow-up · 2026-10-31 candidate

Follow-up verification found all compact full-card geometry checks passing in
[job 124725773917](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/41264974617/job/124725773917),
but nested wheel handoff still failed at 829×823 and 320×568 after scripted
scroll jumps. Real wheel input handed off successfully in temporary browser
checks at 829×823 and 320×569. A frame-based settling hypothesis then failed four
of eight focused journeys, including two new settling timeouts; it was rejected.
All three draft-persistence journeys passed in that focused run.

The scroll journeys now complete each mouse-scroll gesture before starting the
next boundary check, using the protocol's mouse gesture source. They reach the
brief's upper and lower boundaries through real wheel input before asserting
handoff, rather than treating a scripted scroll jump as a completed gesture. The original
handoff assertions remain in place, and diagnostics record root and inner scroll
positions, overscroll policy and the pointer's target. Exact-head acceptance
remains NEEDS VERIFICATION until its own focused CI result completes. The
independent focused job runs the five scroll and three draft journeys alongside
the full suite, with the same isolated providers and disposable browser profiles.
It does not replace full acceptance or confer release authority.

The complete-gesture journey with real boundary setup passed seven of eight
focused cases, leaving only 829×823. That failure recorded a 197.515625px compact
panel with a valid pointer target and an unchanged parent scroll position.
The candidate now rounds the compact maximum height down to a whole CSS pixel,
retaining the previous height as a fallback where CSS rounding is unsupported.
This removes the measured fractional scrollport; exact-head CI must establish
whether it resolves the remaining handoff failure. The manual viewport-height
budget and short-landscape flow fallback retain their existing behavior.

**CONFIRMED CI finding; PROPOSED correction.** The browser job for hosted commit
`3b1b41b81a0622cb5c685a24a2250f542cb04556` passed all four new wheel/scroll
journeys but failed full-card reachability at 320×568 and 640×360. Compact panels
now use at most 24% of the viewport height. At widths up to 1100px and heights up
to 480px, the panel follows the page's normal scroll flow: this deliberately
trades persistent context for enough room to operate a complete category card.
Desktop and taller compact windows retain the sticky context panel. The existing
all-category geometry checks remain strict; a 320×568 wheel journey is added.

The same CI run found three draft-persistence journeys selecting a title field
while Reports was in its current default dashboard view. Those journeys now
activate the visible **Edit report** control before editing. The assertions for
independent report/story storage, immediate navigation and reload remain intact.
This corrects the acceptance journey, not the report persistence implementation.

Evidence: [browser job 124719634568](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/41262905561/job/124719634568).
Rendered acceptance of this follow-up remains NEEDS VERIFICATION until its own
browser job completes. Local build/type checks cannot establish browser geometry.
Placement uses the same existing presentation, test and documentation roots
described below. Rollback reverts this three-file follow-up together; no data,
provider, settings or publication change is involved.

## Welcome scrolling repair · 2026-10-31 candidate

**PROPOSED release; not published.** The ordinary chooser now keeps its category
information beside the scrolling cards. Desktop uses a reserved sticky column;
tablets and phones use a compact sticky panel above the cards. The panel's own
long content remains scrollable, with normal gesture handoff at its boundaries.
Responsive scroll padding leaves room for keyboard-focused cards below it.

The fixed decorative map no longer takes pointer input while browsing categories.
Previously, scrolling the heading away exposed a fixed map canvas outside the
normal scroll chain: wheel gestures there could stop moving the chooser. The
panel also left the viewport with that heading. The single renderer, category
selection, source clocks and attribution remain separate from these layout rules.
Expanded previews retain their own controls and hide the chooser's context panel.

Validation records must distinguish the public reproduction from the candidate:
real browser wheel input reproduced the disappearing panel and the exposed-map
scroll trap. The candidate's production build, project TypeScript check and 39
existing welcome-component cases pass locally. Added hydrated browser regressions
cover desktop, tablet and phone geometry, wheel input below the panel, and nested
scroll handoff. Local rendered candidate acceptance is NEEDS VERIFICATION because
the executor refused its preview listener with EPERM; hosted CI and independent
visual review remain separate. No live correction or provider-data claim follows
from those source checks.

Placement follows the adopted Directory Rules/ADR-0029 and this standalone
composition's AGENTS instructions: existing application presentation, conformance
and human-guidance files only. Rollback reverts the two presentation files,
browser regressions and this note together; no data or settings migration is
involved. Merge and publication remain separate owner-controlled transitions.

## Cinematic category stage · 2026-10-30 candidate

**PROPOSED release; implemented candidate, not published.** Starting evidence:
hosted branch `a0-hosted-ai-web-20261017` at
`372c052a97a975b8b3401f9230e97da522cffda3`, tree
`e390e2bde30ed60799d6e39ad2e9c8575f70736f`. The local validation snapshot was
reconstructed from the connector's exact commit files and verified to that
entire Git tree; its local snapshot commit is not the upstream commit.

A single click/tap or Enter on a category now opens its existing map preview
across the welcome window. A fine-pointer hover previews immediately and enters
the same stage after 650 ms of continued interest. Leaving before that deadline
cancels it. Tab focus alone keeps the grid in place. Once the stage opens, moving
into the map does not make the cards reappear underneath the pointer.

The active category has a compact edge panel. All 22 categories remain in a
horizontal bottom rail, derived from the existing shared taxonomy. Click/tap,
Left/Right (wrapping), Home and End select another category. The rail scrolls
without creating a second renderer or loading unselected category scenes.
Selecting the current rail item preserves the layer-comparison setting.
Return/Escape restores the original card and grid scroll position; another
Escape dismisses the welcome. Source notes remain a separately dismissible
modal, recorded tours remain opt-in, and the category-map action still enters
the existing Explorer workspace. Pause and reduced motion retain still scenes.

The rail is included in geology spotlight obstruction measurements. Controls
remain at least 44px; short landscape layouts use two independently scrollable
edge panels. Provider attribution keeps its reserved bottom strip. Source clocks,
missing/unavailable states, limits, and publication status are unchanged.

### Placement, validation and rollback

This edits only existing presentation files in `app/living-welcome/`, existing
`tests/`, and this `docs/` file in the separately governed hosted composition.
The placement basis is accepted [ADR-0029](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/adr/ADR-0029-adopt-directory-governance-standard-v2.md)
and the [adopted Directory Rules](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/doctrine/directory-rules.md): responsibility before subject,
no parallel authority home, no lifecycle or compatibility-root migration.
The supplied unversioned Directory Rules PDF was not available locally; the ADR
identifies it as a superseded lineage artifact, not the current placement authority.
The supplied Living Atlas interface PDF was consulted as proposed design lineage,
particularly persistent-map, source-clock and presentation-versus-evidence boundaries.

The component suite exercises settled/cancelled hover, touch and keyboard entry,
all category choices, modal/visibility/disposal cancellation, rail wrapping,
paused scrolling and restored focus/scroll. The existing browser journeys are
updated for the new explicit stage-to-notes flow and include rail geometry,
actual pointer/touch input and screenshots. Deterministic tests and build checks
do not establish rendered browser acceptance, GPU performance or live-provider
correctness. This session's sandbox refused a loopback listener (`EPERM`), so
local Chrome candidate acceptance remains **NEEDS VERIFICATION**. Exact-head CI
results and visual review must be attached separately; no unrun browser check is
claimed passing.

Risk: an incorrect responsive layout could obscure a control or map feature;
a hover/focus race could move a visitor unexpectedly. The deadlines, explicit
exit, modal handling and focused regressions constrain those risks. Performance
savings and frame rates are not claimed. Rollback is a focused revert of this
presentation change; no data, credentials, schemas, release recipes, dependencies,
stores, hosting settings or migrations change. Merge and publication are separate
owner-controlled steps.


## Fauna and public-safety entries · 2026-10-29

The welcome now derives 21 entries from the existing shared topic taxonomy.
**Fauna & wildlife** appears in Earth & environment and **Crime &
public safety** in People & place. Both reuse the existing card, dialog,
keyboard navigation, category-map entry and Layers catalogue controls.

The two previews use landscape and civic reference geography with no provider
starters or verified footage. Their dedicated glimpses and source limitations
explain that animal observations, crime reports, court records and live
emergency incidents are not connected. Existing Observatory occurrence context
is linked separately; optional DeFlock plate-reader reports retain their own
meaning and are never automatically switched on. Neither a wildlife inventory
nor a crime/safety score is inferred from these maps.

The welcome count says to explore each map's coverage and source limits so a
category's presence does not promise a connected feed. Details, classification,
placement and rollback are recorded in [Category maps](category-maps.md#fauna-and-crime-justice--public-safety).
These entries change navigation and presentation; governed Fauna evidence,
source admission and publication require their existing separate checks.

The later [Fauna data and metadata update](fauna-map.md) connects the opened
map to existing GBIF Animalia aggregates and KDWP management polygons. The
historical October29 description above does not describe those later defaults.

## Start-page rendering repair · 2026-10-28

This follow-up starts from public composition
`bd562032da270cab2ffc7dfc70ec30a730b7214e`, preserving the nineteen categories,
their map looks, recordings, source clocks, entry controls and chosen pixel density.

The preview now becomes visible on the first rendered frame after its selected
style loads. Previously it also waited for `map.loaded()`, which includes
optional provider and terrain sources: a source that remained pending could
leave a usable map permanently transparent, including with reduced motion.
Renderer readiness is not a claim that all tiles or observations have loaded.
Existing loading, empty, unavailable and dated-source disclosures remain
independent. A rejected style installation reports unavailable without exposing
its exception and a deliberate category retry re-reads that style document.
WebGL context loss hides the preview and marks its parent status unavailable;
source refreshes cannot clear that renderer failure. A new rendered frame
restores both visibility and parent status. The context/status regression failed
before that follow-up correction.

A welcome opened in a hidden tab defers its idle renderer startup until visible.
Queued startup is cancelled on hide/dismissal, visibility changes reuse the same
engine, and an already-running asynchronous operation retains its cancellation
guard. This does not suspend or replace the installed Explorer service.
Pointer highlights retain one owned animation-frame callback, stop during
pause/reduced motion, and cancel pending writes when the welcome closes.

Deterministic regressions cover a styled frame with unresolved optional sources,
style rejection/retry, context loss, hidden startup, duplicate visibility events,
pointer bursts and cleanup. The pending-source regression failed before the
renderer repair. These are behavior/operation-count checks, not physical GPU,
FPS, live-provider, field-INP or long-duration memory qualification. Rendered
browser and exact-head CI results belong to their separately recorded run.

Placement reuses existing `app/living-welcome/`, `tests/` and this `docs/`
responsibility under accepted ADR-0029 / Directory Rules. No source data,
geometry, dependency lockfile, AI model/database, account, DNS, access policy or
release control is changed. Rollback reverts this focused source change; no
store migration is required. Public publication remains on hold.

## Preview performance follow-up · 2026-10-27

This follow-up starts from hosted-branch commit
`d38a574f8ece9cba4fe210f6bec3631a1042d8c0` (tree
`d65636b0935ed1aecbcb441f750cce86c645d494`), including #5516/#5517.
The nineteen category glimpses and real-map identity are reused.

A deterministic counterexample confirmed that selecting A, B, then A while A's
style document is pending rebuilt A twice. A generation check now gives only
the latest application ownership of the shared promise and style-load callback.
The new regression fails against the base engine and passes against the fix.
The welcome retains at most 48 tiles (32 for touch-first, 24 in Battery saver),
or the existing smaller budget. Selected pixel density stays intact. Battery
saver uses still category cameras; intentional category navigation still works.
These are configured limits, not measured RAM savings or production FPS gains.
The first measurement attempt exposed a 40px expanded Pause control (and the
Return control was configured at 36px). Both now have 44px minimum hit areas,
checked by the responsive browser matrix as well as the performance journeys.
The next rendered journey caught Escape from Pause/Resume removing the focused
button and leaving focus on the document body. Returning from an expanded view
now focuses its persistent Expand control in the layout commit; a second Escape
can dismiss the welcome. Both the component regression and native-key journeys
cover this exact sequence.
The same first run also exposed an older source-text assertion coupled to the
replaced style-key guard. It now checks only the style-loading boundary; the
existing supersession/retry and new A→B→A tests execute those behaviors instead.

The first slow-network run at `5bdbb193eac9831bc60eff7ed3e562172c1e3b9a`
observed first content paint near 9.7 seconds and hydration near 15.5 seconds on
the emulated phone. That journey failed at the undersized Pause control, so it
is a partial diagnostic, not acceptance. Build inspection found no compressed
JS/CSS siblings, although the pinned server already negotiates them. The
existing postbuild asset-staging script now creates deterministic Brotli and
gzip siblings for hashed JS/CSS of at least 1 KiB, verifies immutable destinations
and stages those variants with their original files. Only smaller variants are
kept. Original content and filenames stay unchanged; source datasets, HTML,
API responses, media and private/reflected content are outside this operation.
No runtime/dependency replacement or provider/cache-policy change is required.
Unit checks decode the variants byte-for-byte and exercise repeat/conflict
handling. The existing real HTTP asset tests now cover Brotli/gzip/identity
negotiation, exact decoded content, HEAD, Vary and hidden variant URLs. Build-byte
savings are not substituted for remeasured network, paint or interaction times.

An independent CI job measures the actual built/hydrated application at desktop
1440×960 and emulated phone 390×844 at 2× density, including 4× CPU slowdown,
80 ms network latency and 200,000 bytes/second throughput. The phone is also
tested with reduced motion. JSON reports and screenshots are retained in the
`welcome-performance` Actions artifact for 14 days. Reports bind to the exact
checked-out source and browser version. They contain first paint, observed LCP,
time to hydrated welcome, request bytes, input event delays/durations, automation
readiness times, long tasks, animation-frame callback gaps, main-thread task,
script/layout/style time and three post-GC reopen-cycle heap samples. The test
also verifies one shared preview canvas, no automatic tour decoder, teardown,
pause/resume, reduced motion and entry into the real aviation category map.

The 15-second readiness and 32 MiB retained-renderer-heap checks are coarse
failure guards, not production service objectives. Frame callback cadence is
not rendered FPS. Input observations are not field INP, the short-run LCP is
not a Core Web Vitals population result, and GC samples exclude workers,
native/GPU allocation and thermal effects. Empty style documents and unavailable
provider APIs deliberately isolate UI/resource handling; these measurements
cannot qualify realistic provider-tile rendering, provider health, physical
mobile performance or long-session leaks. Live-provider and physical-device
acceptance remain NEEDS VERIFICATION. The local sandbox denied listeners and
Chrome execution, so rendered claims must come from CI, not local syntax checks.

The preceding #5517 run
[40561242835](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/40561242835)
passed install/build/types, the Node suite, MySQL and fire browser checks, but
failed one welcome row-position assertion and two workspace navigation cases.
The row test mixed native focus scrolling with layout movement; it now prevents
scroll for that assertion, while separate native keyboard/scroll journeys stay
in place. The workspace failures remain unresolved evidence until a new run;
they are not declared inherited or passing. No timeout or functional assertion
is removed to hide these failures.

Placement remains within existing `app/`, build-owning `scripts/`, `tests/`,
`docs/`, the existing package manifest and platform `.github/workflows/`
responsibilities under adopted Directory Rules / ADR-0029.
No new source, release/proof home, storage format, dependency or host setting is
introduced. Rollback reverts this follow-up commit. Review and exact-head CI are
separate from merge, deployment and publication authority.

## Matched performance network accounting — 2026-12-05

The existing `kfm-welcome-performance/v1` report's legacy `network.requests` counts same-origin request starts with a session, whereas `network.transferredBytes` sums loading-finished events across scopes. Keep those historical fields unchanged; they are not a matched numerator and denominator. The additional `networkMatched` receipt pairs same-origin request attempts with the final completion event using both CDP session and request identity, and reports bounded aggregate counts/bytes by client assets, card images, welcome media, map runtime, API and other. It stores no URL, query or filename. Redirected/superseded, failed, pending, dropped and invalid-byte observations are explicit; redirect, failed and pending transfer bytes are excluded. Incomplete tracking cannot establish a complete transfer total. Compare the new matching scope only with same-scope future runs, never reinterpret legacy totals. The fixture retains its software WebGL, isolated providers, emulated CPU/network and no-live-acceptance limitations.

## Category layer glimpses · 2026-10-27 candidate

**CONFIRMED source behavior and local checks; hosted acceptance is a separate gate.**
The owner selected the existing real-map welcome as the visual direction and
requested more thoughtful category demonstrations with performance first. The
shared nineteen-category taxonomy and its map looks stay in place. Each topic
now has its own short demonstration: what the map previews, something to look
for, the next available tool, and the relevant source/display limitation.
A shared desktop brief describes the selected category; phones get the same
material in the existing category dialog. Preview is presentation only and does
not activate an investigation layer or admit a source.

The default statewide map is static. Camera drift runs only while a category is
engaged or explicitly expanded, and stops on ordinary departure, modal opening,
global pause, hidden tabs or reduced motion. An interrupted category flight lands
on its intended view before holding, so resuming cannot strand the map between
category destinations. The expanded map hides the entire grouped category field;
its later grid rule no longer overrides the fullscreen visibility rule. There is
still one welcome map,
loaded after paint, and one selected capture at most. No new renderer, font,
image, model, dependency or large media asset is added. Existing map-resolution
preferences are retained rather than reducing cartographic label quality.

Recorded Explorer captures start with a lazy still. A requested native video
plays once, with pause/replay, hidden-tab/global-pause handling, failure recovery
and decoder cleanup on replacement or dismissal. Opening a category no longer
starts an animated WebP decoder. Science no longer reuses a terrain recording
as a satellite demonstration; Geology no longer reuses groundwater footage as
an earthquake demonstration. Those categories use the real map glimpse and
explicitly disclose the absence of a verified matching recorded tour. Other
reused recordings keep their original context label, time and limitations.

Science's preview now reads the existing fixed NOAA satellite-frame adapter and
selects one checked current catalog frame. GeoColor and the separately dated
visible-band fallback remain distinct. The existing 90-minute source freshness
bound is reapplied before drawing; stale or failed frames stay absent. Radar
retains its own freshness rule. Held previews do not poll either manifest;
expiry checks still clear stale frames. Style reads have a 15-second deadline,
provider JSON/manifest reads 12 seconds, and pending reads are coalesced locally.
Loaded, empty, unavailable, closer-zoom and provider-tile states are distinct.
A count describes returned source records, not a claim that every record is
visible or that a tile loaded successfully. A failed style can be retried by
reselecting its category. The full River Pulse network remains behind the
opened map's controls; it is not fetched on hover just to decorate the welcome.

The supplied Living Atlas v0.1 design (a PROPOSED design, not runtime evidence)
and Google Earth Patterns reference informed the persistent map, purposeful
views, visible source clocks and bounded motion. Current category/source modules
govern the actual behavior. Placement reuses this standalone composition's
existing app/, tests/ and docs/ responsibilities under adopted Directory Rules
and accepted ADR-0029; no schema, contract, registry, lifecycle or proof home is
created. The preserved Site and read-only sources/ references are untouched.

Local qualification: 61 focused welcome, map-engine, playback and satellite
checks passed; production build and TypeScript passed. Changed-file lint has
zero errors and one inherited unused terrain-destructuring warning. The reused
local dependency installation is not an exact-lock qualification. A local
production server could not listen (EPERM), so actual hydration, layout and native
video acceptance run in the existing isolated CI browser suite. That suite now
checks category-specific content, poster-only opening, native requested video
play/pause and source limits, and retains welcome screenshots with the existing
14-day workspace artifact. Provider APIs are unavailable fixtures and off-origin
traffic is blocked: this is not hosted provider-health acceptance.

The first exact-head delivery run, [40559833962](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/40559833962)
at `9b0dc07f83f231628d696d95a16419b7146c3546`, passed exact-lock install,
build, types and both MySQL checks. The Node suite reported 1,960 cases:
1,940 passed, one failed, 19 skipped. The old capability-preview test still
expected automatic image animation and lacked the new playback-helper import.
This patch-caused test migration was omitted from the initial focused run; it
is not attributed to the environment. The follow-up checks poster-only behavior
across pause, visibility and category changes, retaining archive/provenance and
uncaptured-domain checks. Explicit native playback/error cleanup remains covered
by the new demo tests and the required browser cases. Browser stages were skipped
after the suite failure; only the follow-up exact-head result can qualify them.

Performance protection is bounded to idle motion, decoder admission, polling,
request deadlines and source reuse. No production FPS, energy, memory or Core
Web Vitals gain is claimed without measurement. Exact-head CI, manual rendering,
physical/other-engine checks, real upstream imagery and long-session behavior
remain separate evidence. Roll back by reverting this source change; no browser
storage migration, data reset, host-setting change or publication is included.

## Chat mode follow-up · 2026-10-24

GoDaddy Preview was independently verified at clean commit
`7ee04f68c55b8dd450ebaf1df6c43ee0fa428b2c`, application digest
`sha256:c5a1d14b49b71d97126dadb5f8334834cb7aefd92763678cff4df8d4e24e9b99`.
Its header tips measured 1,331px across a 1,363px desktop viewport; Previous,
Pause/Resume, Next, Find focus and Escape return worked. Production still
reported `934766fdfadbfd96f14e094f0301f9a34b981dd4` at this checkpoint.

The Preview sequence Find → close → header Chat exposed a remaining mode bug:
Chat reopened discovery. The header now explicitly selects Ask through the
existing composer handoff, preserving the unsent draft and explicit return
control. It sends no request. A focused callback regression and all five
existing responsive browser cases cover this sequence and draft preservation.

The available acceptance browser reports WebGL2 unavailable and offers no
device or reduced-motion emulation. Desktop composer/geometry observations
are separate from the isolated CI matrix; actual hosted phone, reduced-motion,
source-credit and River Pulse acceptance remain unverified in this browser.
No source data, evidence controls, settings or private stores change.

## Header, Chat and first paint · 2026-10-24 candidate

**CONFIRMED in the isolated candidate; production publication is not established.**
The current public page still displayed All questions & tools during this review,
even though PR #5447 removed it from the hosted source. Do not infer a deployed
revision from that observation. This change builds on that removal.

The information carousel now occupies the full second header row. Its text is
unmasked and unclamped, with separate 44px Previous, Pause/Resume and Next
controls. Hover, keyboard focus, hidden tabs, reduced motion and the shared
animation preference still suspend automatic rotation. Explicit pause survives
those temporary interruptions. The offscreen item is inert. Manual navigation
does not activate a layer until the current tip is chosen. The duplicate
carousel inside the phone welcome and its exclusive styles are removed.

Chat retains one header home, uses a conversation symbol, and opens the existing
composer with keyboard focus. It reveals the map workspace when opened from a
retained Reports or Stories workspace without discarding their drafts. Opening Chat dismisses the welcome and its source
strip; Escape/Close returns focus to the triggering control. Find shares this
handoff. Explicit kfm-chat=1 links bypass the welcome. No question is sent merely
by opening Chat, and evidence selection, source policies and inference settings
are unchanged. In the isolated preview inference correctly reported Awaiting
owner setup; successful answers were not tested.

The initial guide state is unresolved until URL/history and device preferences
are restored. Server markup and the identical first client render show an opaque
Opening the atlas cover and hide the map shell. The decision then removes the
cover in the same commit that mounts the graphical welcome or reveals an
intentional destination. This avoids exposing the underlying map while waiting
for the decision, without reintroducing an alternate chooser. Existing explicit
opt-out and destination handling remain; device storage is not cleared.

Geometry is owned by the Explorer's existing globals.css lane: 110px desktop
header, 126px phone header, shared by map, welcome and panel offsets. Below 1000px,
Time/Layers/Places remain in the Map menu. Find stays a visible 44px search icon
below 1100px (short landscape uses the existing Find tab in Chat); below 500px Effects uses its labelled
icon button, and at 380px or less Chat keeps a shorter visible label and full
accessible name. The tradeoff is less vertical map space for a readable tip row. Short landscape
(501px or wider, at most 480px high) instead fits tips into the command row and
uses a 54px header with a labelled chat icon. This preserves the space required
by River Pulse’s sticky heading and touch controls.

Placement basis: Directory Rules.pdf responsibility protocol and compatibility
handling, accepted ADR-0029 v1.5 and canonical docs/doctrine/directory-rules.md,
plus the verified GoDaddy composition's existing app/, tests/ and docs/ lanes.
No root, policy, contract, source registry or data lifecycle changes. The original
Sites composition and synced project reference files are untouched.

Source base: a0-hosted-ai-web-20261017 at
291cbf394209520b38af72fcad91d7dfc5da1aee; all 1,537 source blobs matched remote
Git identities before editing. No open PRs were returned during overlap checks.

Validation before the landscape follow-up: production build, TypeScript and whitespace checks passed;
full Node suite: 1,757 PASS, 19 SKIP, zero failures. Fifty-five focused navigation,
welcome, pause and focus regressions passed. Existing tests that still extracted
the retired guide's callbacks/styles now exercise the retained graphical welcome.
A new Chat dependency was added to its existing navigation harness.

Native browser inspection of the candidate covered 320, 390, 768 and 1280px
widths, all six tip texts on the narrow phone, 44px tip targets, Chat from the
welcome, composer focus and Escape return. Server HTML returned status 200,
data-startup=pending and the cover, with no retired chooser text. These checks do
not prove a frame-by-frame slow-network startup. The existing CI browser suite
now includes first-frame sampling, SSR cover checks and five responsive Chat
cases; that automated browser execution and independent review remain open.
The first terminal suite attempt was constrained by EPERM on listening sockets;
the reported complete result is the subsequent preview-capable runtime run.

The first exact-head CI run passed build, TypeScript, the full Node suite,
disposable MySQL and fire browser acceptance, then exposed River Pulse clipping
at 568×320 before startup browser tests could run. The follow-up compacts the
landscape header and adds that viewport and full text bounds to acceptance.
That failed run is not a passing acceptance result. The next CI run passed all
five River Pulse layouts, then caught hidden phone Find triggers in county-search
acceptance. Find is restored as a visible, named search icon on normal phone and
tablet layouts; the existing county-search cases remain unchanged. PR #5454 was
merged externally at head 201c462c7d828b25a2cfb489075f04f410efbb29 while
acceptance was still running. The Find correction is a separate follow-up based
on hosted 63fb2ac9795251d16837f6a817b3c7b0b73d0d82, not part of that merge.
The first follow-up run passed all county-search layouts, then found an aviation
test still clicking the former direct Layers button on compact screens. Its
navigation helper now chooses the rendered direct/mobile entry or the actual
Map-menu Layers entry, retaining strict native pointer reachability checks.
The next run passed that suite, first-frame startup sampling and all five new
Chat/tip layouts, then found source credits overlapping time at 911×600. The
existing horizontal native-control arrangement now applies through 640px height,
keeping the information button stable and its scrollable credits above time.
The original credit/time clearance assertion remains unchanged.

Rollback: revert the candidate commits. No migration, storage deletion, host
configuration, merge or publication is part of this change.


## Single welcome surface · 2026-10-23 candidate

**CONFIRMED source change; candidate browser appearance NEEDS VERIFICATION.**
The animated “Kansas is full of stories” surface is now the only startup chooser.
The older “What would you like to explore?” dialog, its All questions & tools
entry, duplicate checkbox/exit controls, mission-only question catalogue and
exclusive CSS have been removed. Six layer recipes remain in the existing
Layers controls. Search, Ask, topic destinations, source notes and map help keep
their existing owners and evidence boundaries.

The lightweight welcome component loads with the Explorer; only its WebGL scene
engine remains deferred. There is no second dialog during a delayed download.
Escape, explicit device-local opt-out, manual reopening and destination-link
bypass remain supported. Existing storage keys are retained to honor user
preferences; unrelated device storage is never cleared. A blocked storage write
cannot persist a preference across unmount/reopen.

Graphical changes keep the heading and every topic readable during previews,
move the search focus outline to the rounded field boundary, use 44px toolbar
and Scene notes targets, and stack cards on screens at or below 420px for longer
labels. The scene remains illustrative, with its synthetic-terrain caption and
source limitations. The tradeoff is a slightly larger initial UI module and a
longer phone scroll, while the heavy engine stays deferred.

Placement: inspected Directory Rules.pdf and current main ADR-0029 v1.5
(accepted) / docs/doctrine/directory-rules.md. Changes stay in the verified
hosted composition's existing app/, tests/ and docs/ responsibility lanes;
no roots, source registries, contracts or release homes are added. This does
not change the original Sites composition or any dataset lifecycle state.

Source base: hosted a0-hosted-ai-web-20261017 at
1f9c2a83b0963734ee84b6e83be3e8127bb0bdfd. The isolated source snapshot was
verified against every remote Git blob before editing. No open PRs were
returned by the GitHub pulls API during the overlap check.

Validation: production build, TypeScript checking, and five focused test files
(startup, welcome, layer recipes, demos and playback) passed locally. Candidate browser acceptance is not claimed: the production
server could not bind a listening socket (EPERM) in this execution environment.
The existing CI startup browser suite is updated to hold the deferred scene
engine, check there is no alternate chooser, preserve keyboard/storage checks,
and require readable headings/cards during hover. CI results are separate
from these local checks. Review narrow phone, landscape, desktop, source-strip
access, Escape/reopen, reduced motion, all topic destinations and delayed scene
loading before merge. No deployment or publication is performed here.

Rollback: revert the cleanup commit. No data migration, storage deletion or
host configuration change is needed.

## Synthetic scenes removed · 2026-10-26

The three.js scenes that stood behind the categories (`app/living-welcome/scenes/`,
including the transportation traffic staging recorded here on 2026-10-22), their
smoke script and their tests are removed. The welcome now shows each category's
real map instead; see "Live map behind the categories" below. The removed code
remains in the repository history.

The current candidate replaces the welcome's representative footage with animated
captures of the actual Explorer. The legacy footage modules, original recordings
and their rights manifests remain as rollback/authoring inputs; the welcome no
longer imports or mounts their players. It does not deploy a GoDaddy release.

## Navigation and options

All 19 categories and their facets come directly from `app/layer-workspaces.ts`.
There is no second domain taxonomy. The welcome groups them under the four
`TOPIC_GROUPS` headings, and each card carries a three-colour sketch and the name
of its map look from `app/category-maps.ts`.

Hovering, opening details or previewing a category does not activate layers,
change map time, request AI output or admit data. Two explicit actions do:

- **Open the {map look}** (primary) calls `onMap`, which runs `openCategoryMap`.
  It applies that category's basemap, renderer (2D, 3D terrain or globe) and
  camera, switches on its few starter provider-context layers additively, and
  filters the Layers catalogue to the category. Nothing the visitor already
  switched on is turned off, and map time is unchanged. A small dock on the map
  then names the map look and offers 2D/3D/Globe, relief, sun direction, reset
  and the category's layers.
- **Explore {category} sources** keeps the existing topic callback and opens the
  Layers catalogue without changing the map.

Facets describe the workspace; they are not independent data-activation
controls. Aviation and Government have their own specialized basemaps (an
aviation chart and a civic map; see `docs/category-maps.md`) and their own
illustrative scenes.

## Animations and scope

`CapabilityPreview.jsx` mounts only the chosen animated WebP, or its existing
poster when paused, hidden, reduced-motion or failed. Opening details holds the
background still. Expanded viewing uses the welcome window and retains Return,
Pause and Escape; it does not invoke browser fullscreen. Focus moves to Return
when a detail selection opens expanded viewing.

The 16 animations derive from the source-bound recordings already described in
`scripts/welcome-demos/runtime-assets.json` and `app/living-welcome/map-demos.mjs`.
They show recorded software output, not current observations or a live tutorial.
Source clocks and limitations remain attached. Contextual reuse for geology,
ecology, engineering, people, government, land and hazards is labeled explicitly.
Aviation, Sky and Evidence have no verified capture: they show that limitation and a
working destination instead of invented animation. Capturing those three actual
workflows remains open work.

**Removed 2026-12-06.** `CapabilityPreview.jsx` now plays the selected
`public/welcome/demos/*.webm` recording and its poster; no component read the
animated WebPs. The 16 WebPs under `public/welcome/animations/`, their
`build-animations.py` generator and provenance manifest were deleted, together
with the 111 earlier stock and historical motion clips under
`public/welcome/motion/` (their `catalog.mjs`, `motion-catalog.mjs`,
`motion-clips.json`, `kansas-history.json`, `prepare-kansas-history.py` and
`scripts/welcome-history/` inputs), the unmounted `TimeEmblem` hourglass sprite
and the unreferenced `public/og.png`. All of it was still deployed and publicly
served (about 168 MB). Recover any of it from Git history if a later design needs it.

### Live map behind the categories

The domain stage is a live map, not an illustration. `DomainStage.jsx` lazily
loads `app/living-welcome/map-engine.mjs`, which keeps one non-interactive
MapLibre map behind the welcome. Its native attribution control lives in the
reserved `.welcome-map-attribution` strip, supplied by `DomainStage` from the
same document. The welcome map retains ownership, so style/source changes update
that exact control and disposing the preview removes it. Explorer credits stay
in the main map's information/fullscreen host; returning to welcome never borrows
or replaces either map's control.

The 2026-11-06 source correction removes the source-strip dependency on Explorer
startup. Deferring the main map had left the strip empty even though the preview
had its own control inside the covered stage. Regression checks exercise the
preview-only strip, unchanged native-node identity, disposal, and independent
Explorer/fullscreen ownership. The follow-up browser contract checks the native
preview control in its new strip, including its map identity and removal on
welcome dismissal. It awaits the owned source update and both fixture links
before measuring credit geometry. The same empty attributed source is added to
inline preview styles as well as fetched style documents; original style and
terrain bindings remain intact, and the main map is not modified by that fixture.
This corrects the prior assumption that all preview styles came through fetch.
Credit count (two fixture links), source text, visible geometry, hit testing and
keyboard access remain required. Explorer scale chrome must be absent or hidden
before deferred startup, then exist and be visible after dismissal. These are
updated ownership/readiness expectations; exact-head browser execution is still
separate evidence. No deadline, skip or count assertion was relaxed. The existing
`focused-welcome-and-drafts` CI job now also selects all nine `welcome content
stays composed` viewport cases; the full core matrix remains unchanged.

- **Which map.** `app/welcome-map-view.ts` takes each topic's basemap, view
  (2D, 3D terrain or globe) and camera from `CATEGORY_MAPS`, the same look the
  category opens with in the Explorer. The base map choice decides the preview.
  3D terrain looks get their own Terrarium DEM source; globe looks the globe
  projection.
- **Before a choice.** Until a visitor points at, focuses or pins a category,
  the stage shows the Explorer's default vector map over the whole state. So
  providers that are off by default (Esri imagery, the Kansas aerials, USGS
  topo and the Terrarium DEM) are requested only for a category the visitor
  chose to preview.
- **Its data.** A previewed category also shows its starter layers. The engine
  calls the Explorer's own `applyOfficialContextState` with only those
  starters visible, so tiles and GeoJSON are styled exactly as in the
  Explorer; GeoJSON starters (counties, earthquakes, alerts) are read from the
  same `/api/live-context` adapters and shared between previews for five
  minutes. Radar shows its newest advertised scan from `/api/noaa-radar/frames`
  (`setNoaaRadarObservationTime`), only while that scan passes the Explorer's
  freshness rule; the caption gives the scan time, and a stale or unavailable
  frame list shows no radar and claims none. The rule is applied again on every
  draw, and a selected radar preview is re-checked every minute (a new frame list
  every two), so a scan that ages past it leaves the map and the caption. GOES imagery and river gauges need
  live controls (the satellite frame list or the River Pulse adapter) and are
  left out of previews (`WELCOME_PREVIEW_SKIPPED_STARTERS`); they appear when
  the map is opened. The caption names the map, its view, the data drawn at the
  preview's zoom and its basemap credits.
- **Motion.** While the welcome plays, tilted and globe views turn slowly about
  their centre and flat maps ease gently in and out (`welcomeDriftLeg`). Pause,
  reduced motion, a hidden tab and open details hold the camera still.
- **Switching.** A pointer sweep across the cards restyles once it settles
  (220 ms). A preview with the same basemap and view only moves the camera.
  Styles are resolved by the engine and passed whole to `setStyle`, because
  `setStyle`'s `transformStyle` waits for the previous style to load and would
  stall every later preview after one provider failure.
  The style applied or pending is tracked by basemap and view, apart from the
  selected topic, so topics that share a style (Science and Sky, or Evidence
  and the default map) can take turns while it loads and it still applies.
- **Ready.** The map fades in on its first frame after a real style has loaded
  with its tiles settled. MapLibre's `idle` would also wait for the camera to
  stop, which the drift never does.

`tests/welcome-map.test.mjs` covers the views, the terrain and globe styles and
the drift; `tests/welcome-map-engine.test.mjs` drives the real engine against a
stand-in map for shared pending styles, superseded styles and readiness; `tests/living-welcome.test.mjs` covers the
default-map rule. Provider tiles cannot be reached from the development
container, so the rendered maps were checked by their provider requests, not by
eye.

## Time instrument

`TimeEmblem` now uses the transparent generated hourglass delivery sprite and
CSS keyframes: ten seconds of sand transfer followed by a 0.8-second half-turn.
The button has no visible border, fill, rounded container or shadow; keyboard
focus remains visible. This is decoration, not a playback timer or data-coverage
claim. Animation preference, hidden-tab and reduced-motion gates retain a still
frame. Hover/focus/tap calendar controls and source-loading states are preserved.
The generation/normalization record is next to the existing time artwork.

## Authority, placement and rollback

ADR-0029 identifies `docs/doctrine/directory-rules.md` as the canonical human
placement authority. Its responsibility protocol and the existing standalone
composition place UI in `app/`, browser delivery images in `public/`, authoring
conversion in `scripts/welcome-demos/`, regression checks in `tests/` and this
behavior record in `docs/`. Directory Rules.pdf was located, but its text/page
reader returned no readable content; the accepted canonical repository doctrine
and ADR were inspected instead. No new root, contract home, lifecycle transition,
source admission, data migration, policy change or Sites synchronization occurs.

Base source is the hosted composition at `a2755f07efe4bd01c2ed89b2cd392dc1d7b27ad9`.
The complete local base tree was verified against GitHub tree
`cc40874d1cfe1253d534af32a9d6564bd0885e0c` before authoring. Roll back by reverting
the candidate commit. Retained original assets make this dependency-closed; no
stored data or home-PC inference setup needs changing.

## Verification boundary

Build, type checking, changed-component lint and targeted component regressions
are engineering evidence only. A local production preview was attempted on port
4187; the environment denied `listen` with EPERM. No rendered candidate, actual
hover/flip smoothness, small-phone geometry or live-provider end-to-end acceptance
is claimed. Keep delivery a draft pending browser acceptance and independent
review; no merge, publish, deploy or promotion is authorized here.


## Guided category glimpses — 2026-10-27

Status: proposed implementation; changed-build visual and production-performance acceptance remain NEEDS VERIFICATION.

The starting page keeps its single real MapLibre preview and the existing 19-topic taxonomy. Each card now names a category-specific glimpse and indicates whether recorded tours or guided starting points are available. This is presentation of existing provider context, not admission or release of new records. Reused recorded captures retain their context labels and original clocks; no new footage is invented.

The shared glimpse is available below 1,100 pixels instead of disappearing there. Selecting a category still opens its source-aware details. Entering the expanded map adds a compact guide with a look-for prompt, limitations, source-notes access and a direct entry into that category’s map. Categories with starter overlays offer Hide/Show starter layers for a before/after comparison; this hides the starter overlays and population prisms while retaining the basemap and elevation. Categories without previewable starter overlays use their map and guided starting point; the UI does not offer a comparison that would do nothing. River gauges remain excluded from hover previews; aviation volumes and calculated sky tools still require the opened workspace.

Performance constraints: one preview map, no additional media assets, no automatic video download, no style rebuild for comparison. Hidden overlays do not initiate new payload requests or radar/satellite refreshes. A request already in flight may complete into the cache, but cannot reveal a hidden overlay. Restoring loaded data reuses the cache. Motion/pause updates no longer call show(topic); only a topic change selects a new preview. Existing pointer settling, render budget, cache limits, hidden-tab pause and reduced-motion behavior remain in force. These are implementation constraints, not measured production-speed claims.

Placement: existing app/living-welcome owns welcome presentation and preview behavior; tests owns its behavior checks; this existing docs narrative owns explanation and acceptance limits. Directory Rules responsibility-based placement and accepted ADR-0029 apply; no new root, data store, schema, policy or release home is created.

Validation: regression tests exercise every category’s guide and destination, reduced-motion comparison and category resets, late payload completion while hidden, deferred provider requests and cached restore without style rebuild. Production build and TypeScript checking completed locally. Browser acceptance of this candidate remains blocked by local listen EPERM; do not transfer observations of the older public page to this candidate.

Before release: inspect 1280×800, 390×844 and 568×320; keyboard Return/Escape/Tab and nested details; guide scrolling without obscuring map navigation; all 19 correct destinations; unavailable/empty/stale source captions; hiding/restoring overlays while a request resolves; provider attribution. Measure cold/warm startup, long tasks, network bytes, category-switch latency and memory on representative mobile hardware against the exact base. Check that the new card copy and responsive guide do not push essential entry controls out of reach. No universal frame-rate or Core Web Vitals result is claimed.

Rollback: revert this bounded welcome change; no provider, store, hosting configuration, DNS or published data rollback is involved.

## Expanded preview failure handling — 2026-10-28

The expanded demonstration checks map unavailability before category identity,
loading and comparison copy. A failure without a category identifier is global
preview failure, including when starter overlays are hidden. Initial loading and
reports from a previous category still show “Preparing the category map…” until
the selected category reports readiness. A failed provider remains separate from
a failed map. Both callback failures and rejected engine initialization notify
the welcome owner. A later successful preview replaces the failure message.

The existing status region, design, source notes and full-category-map action
are retained. Component and engine regressions cover missing/stale identifiers,
disabled WebGL, failed initialization, provider failure, switching, recovery,
comparison and both map-entry callbacks. The hydrated browser suite additionally
exercises WebGL/construction failure, keyboard notes/return/map entry, readable
scrolling guidance and comparison recovery at 1280×800, 390×844 and 568×320.
These isolated provider fixtures establish UI behavior, not live provider health.
Repository integration targets the existing hosted source branch; production
publication remains a separate operation. Rollback is a revert of this correction.


## Flora and vegetation

The 22-category starting page includes **Flora & vegetation**. Its map opens
NLCD 2021 land cover, offers annual GBIF plant-record hexagons and USDA crop
layers, and keeps source dates, rights and occurrence limits explicit. See
[Flora data, controls and boundaries](flora-map.md).

## Cinematic keyboard navigation — 2026-10-30

The demonstration actions immediately precede Return in native DOM focus order.
From Return, Shift+Tab reaches Source notes & demonstrations, then the category's
map action. Tab follows the same path forward. The category rail follows the
scene controls in DOM order; its existing absolute positioning preserves the
visual composition. No positive tabindex, page-wide Tab handler or focus trap
is introduced for the non-modal welcome.

The category buttons form a named horizontal toolbar with one Tab stop: the
currently selected category. Left/Right select and focus adjacent categories,
wrapping at either end; Home/End select the first/last. An accessible description
explains these keys. The two scroll buttons remain independently tabbable, and
mouse selection, settled hover and touch use their existing handlers.

Only entering the cinematic stage moves focus to Return. Closing source notes
restores their exact opening action before paint. Return and Escape still restore
the original chooser card and scroll position, even after selecting another
category in the rail. Reduced motion can disable Pause without adding a dead
keyboard stop.

Placement follows the inspected Directory Rules.pdf responsibility rule and
ADR-0029: the existing standalone hosted composition owns presentation in
`app/`, regression checks in `tests/`, and this behavior record in `docs/`.
No root or lifecycle boundary changes. The authoring baseline is hosted commit
`7a4ea2c4a9cc20903214fd8a6f6a0215f69a67c1`; its complete tree was matched locally
to `f1ffd0fd2822c5c7255e03efc816f069a6495512` before editing.

Regression coverage includes native forward/backward navigation, rail re-entry,
arrow/Home/End selection, nested-dialog focus restoration by Escape and pointer,
Return/Escape restoration, primary map entry, and desktop, tablet, narrow phone
and landscape reduced-motion layouts. Local and CI acceptance results belong
to the pull request's exact-head evidence. Isolated provider fixtures establish
UI behavior, not live source availability, physical-device or screen-reader
qualification. GitHub review, source integration, hosted Preview acceptance and
public publication remain separate. Rollback is a revert of the correction;
no provider, data, hosting configuration or stored preference migration occurs.


## Direct workspace entry · 2026-10-31

Selecting a category card now opens its actual map and its category-filtered
Layers panel in one action. Keyboard focus enters that panel after welcome
dismissal; users can toggle sources, change opacity, inspect data and clear the
topic filter immediately. Existing category starter sets and source boundaries
remain authoritative. Water animation defaults are unchanged.

Hover and keyboard focus retain the map glimpse and card highlight while the
card grid stays in place. They never schedule the former 650 ms transition into
a full-window demonstration. Each card has a separate **Preview** action for
that optional stage, preserving Aviation zone modes, the Geology recorded log,
source notes, comparison controls, pause/reduced-motion behavior and the category
rail. Return/Escape restores the Preview button and chooser scroll position.

Placement stays in the existing standalone `app/`, `tests/` and `docs/` roots
under the accepted Directory Rules / ADR-0029 responsibility boundaries. This is
navigation and focus behavior, with no dataset, dependency, model, database or
release-policy change. Revert the source commit to roll back; no store operation
is needed. Public publication remains on hold. Browser and CI results are
recorded separately from authoring and do not establish release authority.


## Isolated browser engine interception — 2026-11-05

The ordinary startup fixture intercepts provider API requests and blocks off-origin
network access. It does not intercept the built map-engine asset: repeated
navigation can invalidate Chrome's paused asset request before a matching Network
event is available, producing an unconfirmed `Invalid InterceptionId`.
Only the delayed-scene Layers handoff and interrupted-dismissal cases explicitly
opt into engine interception. Their checks still require a real paused engine
request, release it, and verify that late loading neither reopens welcome nor
steals focus. Calling the delay helper without opting in fails immediately.

The error tracker still rejects unconfirmed invalid IDs, mismatched cancellations,
non-cancel failures and unrelated protocol errors. No assertion, timeout, skip or
provider-isolation boundary is relaxed. Unit coverage checks both interception
modes; the hydrated isolation test fetches the actual built engine and confirms
that only its API probe is paused. These are test-harness changes, not a repair
claim about a live application defect or fresh hosted acceptance.

## Layers opening preserves subsequent focus — 2026-11-05

Opening Layers schedules focus after its committed render. On a slower browser,
that callback could run after Browse had already received keyboard focus, move
focus back to Close, and cause Enter to close the panel instead of opening the
catalogue. The delayed ordinary opening now preserves focus already inside the
panel. It still brings focus into the panel when focus remains outside, and an
explicit map-feature inspection still scrolls to and focuses its requested
control. Cancellation of obsolete opening frames is unchanged.

The hydrated regression places a newer Browse focus choice between the initial
compact-panel focus and the queued animation frames, then uses native Enter to
verify that Browse activates and Layers stays open at 390 and 768 pixels.
Both cases fail on the unchanged application. Existing workspace navigation
checks retain coverage of outside-focus entry, explicit inspection targets,
missing-target fallback and cancellation. Local acceptance uses a built
loopback candidate with synthetic API fixtures and blocked external requests;
it does not qualify live providers, physical devices or hosted deployment.

Placement follows the accepted Directory Rules text pinned by ADR-0029:
the existing standalone `app/` root owns presentation behavior, `tests/` owns
regression checks, and `docs/` records behavior and evidence boundaries. The
older Directory Rules.pdf was unavailable in this workspace. No responsibility
root or data lifecycle changes. Rollback is a revert of this correction; no
stored preferences, database, provider configuration or release policy changes.
Source review, merge, deployment and public publication remain separate states.

## Map entry preserves a newer keyboard choice — 2026-11-06

Opening a category map queued an unconditional second-frame focus on **Edit
topics**, separately from welcome dismissal. If a visitor moved to Layers or a
chart input before that callback ran, it could take focus back. Edit topics
reopens welcome, so a following Enter could activate a different action than
the visitor had selected.

Map entry now captures its originating control and shares dismissal's first
committed frame. It focuses Edit topics only while focus remains at that origin
or on the document body and welcome has closed. Ordinary dismissal sees that
destination and preserves it; a newer keyboard choice is preserved by both
callbacks. No UI layout, browser wait, timeout, skip or assertion is changed.

The actual page callbacks are exercised together in
`tests/welcome-dismissal.test.mjs`, including direct cards, nested source notes,
the default destination, newer Layers/chart/help focus, and a focus change
between queued frames. The new preservation regressions fail against retained
`f33deb1` source and pass with this correction. This establishes the callback
ordering defect; fresh exact-source browser acceptance remains separate. The
first stateless 320-pixel dock test's 30-second timeout in CI run `42187125808`
has no established cause and is not claimed fixed by this change.

Placement remains within the existing `app/`, `tests/` and `docs/` responsibility
roots described above. Rollback is a revert; no data, stored preferences,
provider settings, hosting configuration or publication state changes.

### Escape ownership across expanded previews (November 11, 2026)

An expanded category preview owns Escape before preferences or topic-filter
disclosures left open behind it. Source notes still close first and restore
their trigger; the next Escape returns to the original preview card. Once the
categories are visible again, an open disclosure keeps its normal close and
summary-focus action before a further Escape dismisses the chooser. Active
disclosures containing the focused control retain their own priority.

The repair preserves the current cards, category order, responsive layout,
preview content and water-animation defaults. Component tests cover retained
background preferences and filters; the existing browser journey retains its
close-button geometry, native input, modal isolation and focus assertions,
and now explicitly checks the restored preferences close step. Original
failing CI and local reproduction remain separate from candidate validation.

Implementation, tests and this document stay in their existing ownership
roots under Directory Rules / ADR-0029. No new source, schema, data release or
runtime authority is introduced. Revert this focused source/test/document
change to roll back; deployment and publication remain separate.

## Card pictures and the chosen-map showcase — 2026-12-05

The owner reported on 2026-12-04 that the main page had "lost its neat preview
of what each card will do visually", asked for it to be fixed and made "even
better", and then asked for "a truly enticing and dazzling experience, just
like pulling up all the information and showing it in amazing visuals", "even
fancier and informative visually". That request supersedes, for this panel, the
2026-11-06 preference for the smallest possible chosen-map panel; the live map
remains the page, and every earlier control, hook and source boundary is kept.

What had gone missing: the cards themselves showed no picture, the recorded
Explorer tours were reachable only through Preview → Source notes &
demonstrations, and eight topics had no visual at all outside the live map.

What each card now shows:

- **A picture of its own map.** `scripts/welcome-demos/capture-card-stills.mjs`
  opens each card's full-window preview in the production build, waits for the
  map and its starter layers, and saves that frame (640 × 360 WebP, plus a 160 px
  reduction) under `public/welcome/cards/`. `app/living-welcome/card-stills.json`
  records each frame's capture time, map name, the layer line the preview showed
  and the file's size and SHA-256. Cards load the picture lazily; the three-colour
  sketch stays behind it, so a picture that fails to load leaves the sketch.
- **Desktop atlas rail:** the picture stands beside the card's text at the card's
  full height, with the number of recorded tours on it. The card whose map is on
  screen keeps a quiet marker after the pointer moves on, because the panel and
  the map otherwise had no visible tie to a card.
- **Tablet grid:** the picture is the card's banner, with the number of recorded
  tours on it. The card's own text carries its count of catalogued collections.
- **Phone carousel:** a picture at the head of each card; card height is unchanged.
- The Research workspace card is a set of tools, not a map, and has no picture.
- **Full-window preview:** each "choose your next story" card carries a faded
  picture of its map. It is a CSS background; the rail's layout is unchanged.

The chosen-map panel (`app/living-welcome/FocusShowcase.jsx`) now:

- opens on the chosen card's picture, labelled "Sample · <capture date> ·
  <capture time, Central>", with the panel's existing heading on it; pressing
  the picture opens the same full-window live preview as the Preview action. A
  picture saved while one of its sources did not answer reads "source missing"
  in place of the time;
- lists the topic's recorded tours as picture tiles. A tour's video is still
  requested only when its tile is pressed (`CapabilityPreview` gained an
  `autoPlay` prop used only for that press), it plays in the picture's frame with
  its source clock and limitation, and reused captures are labelled "Related
  tour". With motion paused or reduced, a pressed tile shows the captured still
  and its disabled control, as the Source notes dialog already did;
- sums the topic up from what is actually there (`FocusFacts`), in two parts.
  *In the catalogue*: one mark for every collection the data library files
  under the topic, lit where the collection has map geometry, on a scale set by
  the fullest topic, with the count beside it and, where any have geometry,
  that count too — the wording the panel's record list already uses. A topic
  with nothing filed shows no catalogue line rather than a row of zeroes. *On the map now*: one row
  for each layer the preview map is showing, in the stage caption's own words —
  a dated frame's source clock ("scan 10:35 AM CST", "GeoColor 9:40 AM CST"),
  the calculation time of a calculated layer, the number of records the provider
  returned, or the plain reason nothing is drawn ("no records returned",
  "closer zoom needed", "loading…", "unavailable"). The rows read the same
  `onPreviewState` report as the map caption, are shown only for the chosen
  topic once its preview map is ready, say "map preview unavailable" when that
  map failed, and name the view when a map has no starter layers. The airspace
  preview reports its FAA edition there; an edition that is not current is
  drawn, counted and marked as aged, never shown as current.

Truthfulness. A card picture is a dated sample of provider context, never a
current observation: the manifest carries `authority: "NONE"` and `live: false`,
the large picture carries its capture date and time where it is shown, and Map
notes explains it. The live map behind the cards is unchanged and remains the
current view; the "On the map now" rows report that live map, not the picture,
and every value in them is one the map engine reported — nothing is estimated,
and a count is the number of records the provider returned, not a claim about
how many exist. Record counts are the counts of the links the panel already
listed; the welcome still admits no data. No tour bytes are requested by
opening, hovering or choosing a card.

Room. The panel is taller than before on tall windows. It gives the room back
in steps so nothing that fitted before now scrolls: opening "About this map &
its records" turns the picture into a banner and sets the tour tiles and the
glance aside until it closes; below 880 px of window height the picture is shorter;
below 781 px it is a banner and the glance is hidden; below 661 px the panel is
the heading-only panel it was. At 1500 × 900 and larger the panel is 384 px wide.
Measured closed and expanded heights for all 22 topics fit without inner
scrolling at 1363 × 936; every closed panel fits at 1280 × 800.

Bytes. 22 pictures (8–75 kB each), 22 reductions (1–6 kB) and 16 tour tiles
(1–5 kB): about 0.7 MB in total, of which a desktop visit loads the 22
reductions and one large picture per chosen card.

Refreshing the pictures: `npm run build`, then
`node scripts/welcome-demos/capture-card-stills.mjs [topic ...]`. The tool
refuses a frame whose layers are still loading or unavailable and keeps the
previous picture. `tests/welcome-card-stills.test.mjs` fails if a file and the
manifest disagree.

Accuracy pass, 2026-12-05. The owner asked that the preview carry "the most
accurate data along with imagination". Findings and what was done:

- The first set of pictures was saved shortly after midnight. Twenty were saved
  again in daylight the same morning with current provider data (fuller radar
  and alert areas, a daylight GeoColor frame, the day side of the sky globe).
  Geology keeps its 12:19 AM frame: the morning frame caught its record card
  cut by the top edge. Crime & justice keeps its earlier frame (below).
- The three-meter row reported a calculated layer (the sky globe's daylight
  band) as "nothing to draw", and reduced every layer to a dot. It is replaced
  by the per-layer rows above, so the panel states the live map's own values.
- The airspace reference pinned in this build is NASR cycle 2026-10-29, which
  the app's own edition check reports as expired on 2026-12-05. The panel now
  shows that as "expired edition · NASR 2026-10-29". Replacing the pinned FAA
  reference is outside this change.
- NOAA's newest GeoColor frame was older than the app's 90-minute freshness
  limit for part of the morning; the preview correctly reported the layer as
  unavailable then, and the picture was saved once a fresh frame arrived.

Two pictures carry a known qualification, both recorded in the manifest:

- **Terrain & elevation** keeps the upper middle of its preview (`frame` in its
  manifest entry). In the capture browser one USGS 3DEP elevation tile request
  returned 503 on each attempt and left a flat gap in the steeply pitched
  foreground; the kept part is the same view where the relief was fully drawn.
- **Crime & justice** (`public-safety`) shows its Wichita basemap without report cells.
  The DeFlock / OpenStreetMap Overpass source answered "unavailable" on every
  attempt on 2026-12-04 and 2026-12-05 (the public Overpass server answered
  "at capacity" when asked directly), and its layer line says so. The panel
  labels that picture "source missing", and its live row reads "unavailable"
  while the source is down. Re-run the tool for `public-safety` when that
  source answers; nothing else depends on it.

Verification on 2026-12-05 (local production build, headless Chrome):
`tests/welcome-card-stills.test.mjs` (new) and `tests/living-welcome.test.mjs`
pass, as do the capability, playback, demo-asset and other `welcome-*` unit
suites. Browser journeys and their results are listed in the pull request. No
deployment or publication was made.

Placement stays within `app/living-welcome/`, `public/welcome/`,
`scripts/welcome-demos/`, `tests/` and `docs/`. Rollback is a revert of this
change; no data, stored preference, provider setting, hosting configuration or
publication state is touched.

## Stable native topic input at startup — 2026-12-05

The grouped welcome is already a usable input surface when hydration completes. Its native card buttons must not inherit the former constellation's moving, fading or decorative transitions, including a change from inactive to centered/focused. Keep the button at its layout position with opacity 1 and no entrance animation or transition; decorative motion may remain on noninteractive previews and wrappers. Do not weaken the existing first-frame input assertion.

The 390×844 delayed-startup test failed at the unchanged #6391 base, PR head and merged hosted head (runs 47489920053, 47555721709 and 47565662894). The same test samples the first hydrated card with the animation clock slowed, checks hit ownership and computed transition/transform, then dispatches native touch or mouse input and verifies the map handoff and saved state. Exact candidate CI and physical-device acceptance are separate requirements; a repair is not proof of publication.

### Research card height budget — December 6, 2026

The compact chooser's research card measured 260 px (atlas) and 308 px (tablet
grid) against its 252 px budget in CI, where the page falls back from Inter to
the runner's default sans-serif. Atlas now uses 2 px row gaps; the full-width
tablet card puts **Compare counties** on the same row as its three links. Every
44 px action, the kicker, description, collection count and browser-local
notice remain. Measured with CI's fallback font: 248 px atlas, 242.5 px grid.


### Terrain preview loading repair — 2026-12-07

The Mapzen source omits an explicit minimum zoom. The welcome style now supplies
MapLibre's default of zero instead of passing `minzoom: undefined`, which the
renderer rejects before `style.load`. Tests validate the actual object supplied
to MapLibre; JSON serialization would remove the invalid property and conceal
this failure. USGS 3DEP keeps its explicit minimum zoom of six.

A source-free asynchronous style error now reports the preview unavailable and
allows a later selection to retry. Optional source errors remain separate from
renderer availability. While terrain loads, or if its renderer is unavailable,
the welcome retains the existing saved terrain frame with its capture date,
provider and display-scale label. This sample is removed on the first rendered
frame and is never described as live. The live caption describes the Flint Hills
camera and the actual 1× Mapzen display scale. Pause and reduced-motion behavior
continue to control the real map camera.

## Where the start page question goes (2026-12-26)

- "Drought" opens Agriculture & soils with the Drought Monitor on, statewide, instead of the crop picture.
- A county or town opens by itself when it is the only match. Several matches, such as Wichita the city and Wichita
  County, stay listed for the visitor to choose. A failed county list also leaves the list open.
  Closing the chat panel or leaving the map while the lists load cancels it.
- Other words open the one matching topic map, narrow the topic cards, or go to Find.
- The left rail and the phone heading have a dark backing, because a light map behind them made the text unreadable.
