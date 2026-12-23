# Research Labs scrolling repair — November 28, 2026

River Flow rendered its evidence, daily records and method below the first viewport, but ordinary scroll input could not reach them. The application-wide body lock supports the full-screen Explorer; River Flow had neither a document-scroll override nor a bounded scrolling container. Fort Larned, Drought Replay, Then & Now, Newspaper Pulse and the Research Notebook had the same missing setup.

## Change

A shared `/labs` layout marks the mounted Labs subtree. Its CSS allows document scrolling only while that marker exists. The marker uses `display: contents`, so it adds no layout box, landmark or focus target. Existing percentage heights, bounded panels, dialog isolation and print overrides retain their established owners.

The rule depends on mounted content, rather than stylesheet lifetime. Client navigation back to Explorer therefore releases the Labs override even when the router retains its CSS. The global map body lock is unchanged.

The instrument reading area is also a named, focusable region. Native clicks and normal Tab navigation can establish its keyboard reading context on short screens, while existing dialog focus containment remains in place. Chromium ignored Home after wheel scrolling in a short viewport and End after PageDown in the desktop County Pulse instrument. The focused reading region handles unmodified Home and End directly. Nested controls retain native caret navigation, and PageDown scrolls natively.

The all-card check also exposed a renderer failure: full-size time-series axis ticks referenced `yMetric`, a variable belonging to the separate relationship chart. River Memory loaded a verified bundle but fell back to an unavailable notice when its chart rendered. The time-series renderer now formats ticks with its own selected `metric`; the relationship chart keeps its independent X/Y metrics. Real bundled-source composition checks cover this failure path.

Wider CI also encountered a missing terrain completion announcement. The unchanged native desktop journey passed locally; its CI failure is not assigned a cause by that replay. Investigation did independently reproduce an existing notification race: each announcement left a timer that could clear a newer message. A prior timer erased Finish after only 100 milliseconds in the callback regression and after 415 milliseconds in the passively traced native terrain journey. Announcements now cancel their predecessor's timeout and release the timer on unmount. The shared Explorer implementation also checks each announcement's identity so a queued, cancelled callback cannot clear a newer notice, even if a numeric timer handle is reused. Both lifecycle suites execute that same source callback and cleanup; coverage includes overlapping messages, repeated identical messages, cancelled callbacks, zero-valued handles and separate component lifecycles.

A later native GPU trace exposed a separate presentation failure: an announced instruction expired with computed opacity still zero throughout its display interval. Timed notices therefore appear and clear immediately, without a CSS fade or slide transition. The existing 3,600-millisecond lifetime, identity guard, polite live region and noninteractive geometry remain intact. A bounded browser regression uses the actual server-rendered notice element and production CSS to verify full readability within the same task that makes it visible, before another animation frame. It also covers clearing, repeated completion text and desktop/phone viewport bounds. The unmodified terrain journey continues to require the actual Finish notice at full opacity and retains its source-value assertions.

## Coverage

The current registry has 34 stories: 15 guided investigations, nine bundled source instruments, four unbundled instruments and six planned entries. Default availability exposes 24 cards. The remaining entries are available through “All research”; their unavailable/development states remain intact.

Acceptance exercises actual card actions and mounted route/dialog content. It checks wheel, PageDown and End behavior on overflowing content, verifies genuinely short content fits, preserves dialog background isolation, checks horizontal overflow and confirms the Explorer lock after leaving Labs. Existing internal-scroller pages are measured at their own scrolling element. Independent keyboard checks begin after the previous native movement settles. The desktop County Pulse case presses End after PageDown starts and checks that the focused region handles it and reaches the final content.

A dedicated CI shard runs these journeys so the existing Explorer matrix keeps its deadline and coverage. The broad matrix excludes the Labs prefix to avoid running the new cases twice.

Run against a built local candidate with the existing browser harness:

```sh
KFM_NODE_TEST_ORIGIN=http://127.0.0.1:44522 \
KFM_WORKSPACE_SCREENSHOTS=/path/to/evidence \
node --test --test-name-pattern='^labs scroll' tests/explorer-startup.browser.mjs
```

The repair starts from the standalone hosted branch at `1daa98323b6094be80d2fdcc1e89f899d456fc60` and is reconciled with its later `4f9f587a6a` updates. It retains the hosted branch's shared announcement lifecycle, terrain recovery and crop inspector. The monorepo mirror and original dirty checkout are separate and were not modified. No datasets, provider settings, storage bindings or publishing settings change.

Actual test outcomes and public publication status belong to the associated pull request and delivery evidence. Source validation alone does not establish public deployment.
