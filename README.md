# Kansas Frontier Matrix Explorer

Explore Kansas by place and time. Choose a layer, check its source date and save enough context for someone else to repeat the investigation.

[Open the map](https://kansasfrontiermatrix.com/) · [Browse all guides](docs/README.md) · [Read the map key](docs/map-key-and-source-dates-20261106.md) · [Check the hosted build](docs/godaddy-node-preview.md)

**Which application is this?** This branch contains the public Node application. [Private Studio](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/fcc5df777150e40430b7570833297a6c00fb1141/docs/runbooks/local-intake-studio.md) runs separately. The [preserved Site](docs/SITE_PRESERVATION.md) has its own history and recovery instructions.

## Explore, investigate and export

| Task | Where to begin | What to keep with the result |
| --- | --- | --- |
| Choose a question or inspect source rows | [Science directory](docs/science-custom-work.md) · [source desk](docs/kansas-source-desk-continuity-20261208.md) | Place, period, filters, units, page and source edition. A new source read may return different rows. |
| Compare weather, pollen or biodiversity | [Weather runs and corn heat](docs/weather-study-reports-20261208.md) · [pollen core](docs/kansas-pollen-core-20261208.md) · [GBIF groups](docs/biodiversity-record-figures.md) | Observe the unit of analysis: a station-day, a sediment sample or an indexed record. Each has different coverage limits. |
| Save or share an investigation | [Report guide](docs/scientific-reports.md) · [backup and recovery](docs/kansas-research-report-portability-20261207.md) | A local draft can carry the applied values, source references and limits. Use a JSON backup for later editing or HTML for a readable copy. |
| Choose a dated map layer | [Satellite library](docs/satellite-library.md) · [Fauna map](docs/fauna-map.md) · [terrain diagnostics](docs/terrain-readiness-diagnostics.md) | Preserve provider, acquisition or event date, map extent and availability. A transparent tile can contain no usable observation. |
| Identify the application that actually shipped | [Build readback](docs/build-identity-checkout-counts-20261121.md) · [asset forecast](docs/godaddy-node-preview.md#assess-candidate-and-retained-assets) | Match the served application inputs and exercise the affected view on desktop and phone. |

## Before combining two sources

[Compare pinned records](docs/collection-browser-usability.md#comparison-desk--november-11-2026) by their full identities. Check units, geographic coverage, observation intervals and collection methods. A missing field is unknown. If a passage changes on a return visit, reopen the source before quoting across parts. See the [reader limits](docs/collection-browser-usability.md#detect-changes-on-return-to-a-previously-read-part).

## Run a focused check

Use a disposable checkout with the locked dependencies and a Node version satisfying [package.json](package.json). From the application root on Linux, run

```bash
npm ci
node --test tests/archive-field-reader.test.mjs tests/record-comparison-ui.test.mjs tests/collection-browser.test.mjs
```

For local development use `npm run dev:local`. The separate `npm run dev` command builds and starts the server. Keep private archives and credentials outside the checkout. The [hosting guide](docs/godaddy-node-preview.md) covers build identity and retained assets. These source checks leave deployment and release on **HOLD**.
