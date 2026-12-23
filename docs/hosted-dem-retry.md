# Hosted terrain retry

A temporary elevation-tile outage could leave the hosted Explorer showing
**DEM loading** even after valid tiles returned. The automatic Mapzen retry
keeps the source and its worker actors. MapLibre 6.9.0 skipped decoding a retried
tile in the `loading` state when it already had an actor. Manual Retry rebuilt
the sources and avoided that path.

```mermaid
flowchart LR
    A[Loaded terrain] --> B[Tile refresh returns 503]
    B --> C[Automatic retry after six seconds]
    C --> D[Same source receives valid PNG]
    D --> E[Retained worker decodes the tile]
    E --> F[DEM ready; camera preserved]
```

The hosted npm build now applies the bounded correction already verified in
[main PR #6211](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6211).
The existing `prepare:maplibre` step checks the exact package version and all
three input hashes before writing. Unknown bytes stop the build. Repeated
builds accept only the recorded patched hashes, including a partially applied
known patch from an interrupted build.

| Changed package files | Purpose |
| --- | --- |
| `src/source/raster_dem_tile_source.ts` | Permit the existing actor to decode a tile retried as `loading`. |
| `dist/maplibre-gl.mjs` and `dist/maplibre-gl-dev.mjs` | Deliver that same condition in both published ESM bundles. |
| Automatic source-map references in those bundles | Remove links to upstream maps that no longer describe the modified bytes. |

Worker/shared assets, license, public API, package version and npm dependency
resolution remain unchanged. The three output hashes match the separately
tested main patch; acceptance still belongs to each graph's own candidate.
The recipe is [hash-pinned](../scripts/maplibre-dem-retry.patch.json), and
[the build step](../scripts/apply-maplibre-dem-retry.mjs) applies it before Vite
bundles the application or same-origin worker assets are prepared.

## Native regression

The [CI journey](../.github/workflows/hosted-terrain-retry.yml) runs the actual
hosted application and installed MapLibre worker in sandboxed Chrome. Every
successful synthetic Terrarium tile encodes 450 metres. It first loads terrain,
forces genuine HTTP 503 responses on refresh, then restores only transport.
The application's normal retry timer must recover the same source and at least
one previously errored tile. Numeric elevation, camera, native source events,
render frames and page errors are checked. A retained fallback height while
tiles remain loading does not count as recovery.

The first unpatched candidate `23944c96e5257e20c21f601468232a2b045c88a8`
fails in [run 46373703517](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/46373703517):
33 successful recovery responses arrive, but 21 tiles remain loading. Its
report SHA-256 is `f0bd1357389b9d07249a70d7d4f918825bcde213e7bbd059da11410964fc6ba8`.
The fixed candidate must pass the same assertions and deadlines before this
repair is accepted. Exact JSON bytes, input/dependency hashes, build identity
and response observations are retained for 14 days, including on failure.

This synthetic outage does not identify the cause of the earlier live-provider
failure in [#5779](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/5779).
It does not establish production deployment, real-device behavior or governed
elevation evidence.

## Verify both repairs together

This candidate also carries the [welcome-focus repair from #6224](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6224).
When Layers opens Farm planning during welcome dismissal, newer tool navigation
owns focus even if the old Layers control unmounts. Deliberate visitor focus
changes still take precedence. The actual-callback regression exercises this
handoff alongside the terrain patch tests.

| Journey | Required result | Evidence |
| --- | --- | --- |
| Welcome → Layers → Farm planning | The newly opened tool receives focus on desktop and mobile. | Core navigation cases and welcome callback tests. |
| Temporary DEM outage → automatic retry | Previously errored tiles decode at 450 m, using the same source and camera. | Hosted terrain retry report. |
| Map selection → refresh → failure → reselection | Identity, tabs and focus follow the actual Drawer lifecycle. | [Evidence Drawer continuity report](evidence-drawer-continuity.md). |
| Complete hosted composition | Build, types, Node, HTTP/database and the browser matrix pass together. | Core CI jobs. |

Run all three workflows at one commit. The terrain and Drawer reports must name
the same clean source commit and application-input digest; the installed patch
and runtime asset hashes remain separately verifiable. Earlier separate reports
retain their original scope and do not establish this combined result. Passing
this bounded comparison still leaves independent accessibility, longer sessions,
governed data and release/rollback acceptance to their existing trackers.

## Updating or removing the patch

For a dependency update, first reproduce this lifecycle against the proposed
upstream package. If upstream repairs it, remove the recipe, build-step call
and patch-specific tests together, retaining the native regression. Otherwise
review new input/output bytes and rerun the native case plus the normal hosted
checks; do not bypass a digest failure. Before integration, abandoning this
branch leaves the prior build unchanged. A later rollback should use a reviewed
inverse change that preserves intervening source and runtime data.

The bounded `scripts/build-verified.sh` entrypoint applies the same patch before
invoking Vinext directly. Keep both build entrypoints aligned when removing it.
