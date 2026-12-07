# DeFlock community-reported ALPR areas

## Scope and status

This standalone hosted Explorer addition provides an optional layer in **Transportation & movement**. It reads OpenStreetMap nodes using the ALPR tagging convention documented by DeFlock. It is not a DeFlock-hosted API, a complete camera inventory, a feed of plate reads, or a KFM released dataset. The layer is off by default and is not a category starter.

**Implemented:** generalized report cells, per-cell counts, source details, opacity, selection, attribution, a current-only time posture, and fail-closed source errors. **Needs verification:** actual deployed-provider access, Kansas coverage, desktop/mobile WebGL acceptance and physical-device performance. Source code and synthetic tests do not establish publication, source admission or independent sensitivity approval.

## Data meaning, rights and sensitivity

- Fixed sources: `https://overpass-api.de/api/interpreter`, then the OpenStreetMap France community instance `https://overpass.openstreetmap.fr/api/interpreter` when the first fails (see *Provider fallback* below). The exact query is exported as `DEFLOCK_QUERY` in the existing live-context adapter directory. It selects the Kansas administrative area (`ISO3166-2=US-KS`, admin level 4), then nodes tagged `man_made=surveillance` and `surveillance:type=ALPR`. The area object must also be returned; missing/ambiguous areas fail instead of becoming a false empty result. Ways and relations are outside this first node-only profile.
- Data: © OpenStreetMap contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). [OSM attribution and copyright](https://www.openstreetmap.org/copyright) are linked on the map. DeFlock's software license does not replace OSM's data license. The generalized data response remains available through the same route with explicit ODbL attribution.
- Reports can be incomplete, stale, misclassified or duplicated in the real world. Deduplication rejects repeated OSM node identities; distinct nodes can still refer to one device. Counts are mapped reports, not verified devices, operational coverage, or a safety/routing assessment. No reports never means no cameras.
- KFM's exact-infrastructure sensitivity posture is unresolved for this source. The server reduces positions to deterministic 0.05° grid cells (approximately 4.3 × 5.6 km in Kansas), withholds exact points, OSM node IDs, operators, directions, images, notes and all other tags, and caches only that projection. Cells can extend across the state boundary and are not administrative outlines or field-of-view polygons. Exact-point display requires a separately reviewed policy change.
- The OSM database timestamp and KFM retrieval timestamp remain distinct. Neither proves a camera's installation date, observation date, current presence or operating state. Historical frames hold this layer; the implementation does not fabricate time series.
- This context is not claim-bearing evidence. AI, admission, EvidenceBundle construction, source approvals, signed publication recipes, releases, the second-PC worker and persistent data stores are unchanged.

## Request and display bounds

The browser uses `/api/live-context?feed=deflock-alpr`. Extra query parameters, duplicate parameters and historical dates are rejected before source access. The source URL, geography and query are fixed; no visitor coordinates or arbitrary upstream URL are accepted. Redirects are not followed. The response budget is 2 MiB, the node budget is 5,000, and each provider has a 20-second deadline. Querying one extra node makes cap overflow fail rather than silently truncating.

One provider check is shared per server process. Only normalized cells are cached, for up to one hour. A read with no fresh snapshot (the first read after startup, an expired snapshot, or the first read after a cooldown) starts that check, and every reader waits for it for at most 10 seconds, inside the browser's 15-second request budget. A check that answers in time returns its validated snapshot directly. A slower check keeps running without the visitor, and the route returns HTTP 503 with the check-in-progress message until it finishes. Expired data is withheld.

A check that fails at every provider clears the cached result and applies a retry cooldown that starts at one minute and doubles with each consecutive failed check, up to 15 minutes. Requests inside the cooldown return the time until the next eligible check. A successful check resets the cooldown. Checks run on demand, and each process starts with its own cache and cooldown. The HTTP response is `no-store` to avoid an extra cache beyond the explicit process cache. Replica-wide load remains an operational qualification item.

### Provider fallback — December 7, 2026

The live route returned 503 for hours at a time because the single provider, `overpass-api.de`, was unreachable or refusing requests. The OpenStreetMap France instance served the same query with current data in about 5 seconds. A check now tries the two fixed instances in order, with a 20-second deadline each, so a full failed check ends in about 40 seconds. A check starts with the instance that last answered, so a long main-instance outage costs one failed request per hourly refresh, not two. Both instances serve the OSM database and pass the same parser, redirect refusal and size limits. The payload's `source` names the instance that answered, and its `upstreamUpdatedAt` remains that instance's own OSM database time. `maps.mail.ru` was considered and left out because it answers with a redirect, which this adapter refuses.

Each failed provider attempt logs one line, `{"event":"deflock_provider_failure","provider":"<host>","reason":"<class>"}`. The reason is one of `status <code>`, `timeout`, `network`, `unreadable response` or `invalid response`, never a provider body or message. After a Publish, these lines show whether the main instance is failing from the host.

The existing browser request lifecycle owns queueing, hiding and obsolete-result cancellation. Turning off the layer cancels its browser consumer. A shared bounded server read may finish for other consumers. No polling is added. The map receives at most 5,000 cells, draws fills/outlines, and shows counts from zoom 8. Source failure clears displayed cells through the existing context lifecycle. Basemap changes restore the selected layer. No new renderer dependency is introduced.

## Placement and authority

The initial base was hosted branch `a0-hosted-ai-web-20261017` at `b09a9b5fa2c62999d4c228573a69fcfbdbbecbb1`, tree `57e40a5e24844bc8ba726598523a1cb12a8cc0b9`. This is the existing separate GoDaddy application composition, not a new monorepo root. Local reconstruction from the prior checkout was verified against that exact tree before editing. The subsequent base update `a53e8af5eb591d870e423be3d28db2a32e3deadf` (keyboard navigation, PR #5550) was incorporated before final validation. Main and the standalone branch have different layouts.

Directory Rules v2, adopted by [ADR-0029](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/2782f3e2793f125b192e7f238b8a406acc4ad44c/docs/adr/ADR-0029-adopt-directory-governance-standard-v2.md), owns placement. Applying §§5, 10–12: app-local source normalization belongs with the existing deployable's context implementation (`app/deflock.ts`); bounded request code extends its existing `app/api/live-context/` boundary; navigation, keys, drawer fields and source/action traces extend their existing owners; regression checks belong in `tests/`; behavior and source limits belong in `docs/`. Outcome: **PLACE within the existing hosted composition**. No new canonical source, policy, contract, registry, evidence or release home is created. `DIR-PLACE-002`, `DIR-PLACE-007`, `DIR-DATA-004` and `DIR-SOURCE-003` preserve the separate admission/publication boundary.

## Verification and rollback

`tests/deflock.test.mjs` uses synthetic records, including malformed, inactive, duplicate, over-cap, unsafe-tag and upstream-error cases. It exercises generalization, deterministic cell identities, concurrent reads, cache age, failure cooldown, response limits, route parameter rejection, default-off selection and MapLibre style restoration/visibility. Existing transport, context lifecycle, source registry, drawer and temporal tests provide adjacent coverage. Record actual run results in the PR; this document is not a passing receipt.

Rollback is a focused inverse of this addition before any separately authorized publication. The default-off source can be disabled immediately; no database migration, persisted source payload, signed source approval or lifecycle rollback is needed. Keep any future deployment/correction record separate from this source PR.

## Source evidence inspected

- [DeFlock](https://deflock.org/) and [project README](https://github.com/FoggedLens/deflock/blob/master/README.md): OSM-backed community mapping. DeFlock is a project reference, not an official government assertion.
- [DeFlock node query](https://github.com/FoggedLens/deflock/blob/master/serverless/alpr_cache/src/alpr_cache.py), inspected blob `f4f62358c25941c0e28073c6c6041bd08fa057ec`: the two node tags used above. This older cache producer establishes tagging, not current DeFlock infrastructure or refresh guarantees.
- [OSM license](https://www.openstreetmap.org/copyright): attribution and ODbL data terms.
- [DeFlock data pipeline](https://github.com/flockhopper3/deflock-data/blob/main/README.md): downstream tile alternatives exist, including frozen legacy tiles. They are not used in this change; direct public tiles would bypass KFM's chosen generalization boundary.

Research checked October 28, 2026 (America/Chicago). Upstream references may change; no current Kansas camera count is claimed.
