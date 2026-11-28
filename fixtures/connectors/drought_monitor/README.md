<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/fixtures-connectors-drought-monitor-readme
title: fixtures/connectors/drought_monitor/ — USDM No-Network Fixtures
type: readme
version: v0.2
status: draft
owners: ["@bartytime4life — CODEOWNERS review route; source/rights acceptance remains separate"]
created: 2026-07-28
updated: 2026-11-28
policy_label: public
owning_root: fixtures/
responsibility: Hold synthetic connector examples and metadata-only offline inspection expectations for the USDM candidate, without storing admitted source payloads or deciding rights and release.
truth_posture: "CONFIRMED synthetic examples and one retained-archive metadata expectation; UNKNOWN source acceptance, coordinate semantics, geometry quality and source clocks"
related:
  - ../../../docs/sources/catalog/drought_monitor/drought-monitor.md
  - ../../../connectors/drought-monitor/README.md
  - ../../contracts/v1/source/source_descriptor/valid/valid_usdm_inactive.json
tags: [kfm, fixtures, drought-monitor, usdm, no-network, synthetic]
notes:
  - "The two response examples are synthetic. The dated inspection expectation records observed archive metadata only; no fixture establishes source conditions or admission."
  - "These fixtures exist before any live-fetch implementation, as required by the USDM ingestion profile."
[/KFM_META_BLOCK_V2] -->

# `fixtures/connectors/drought_monitor/` — USDM No-Network Fixtures

No-network fixtures for the U.S. Drought Monitor (USDM) connector lane. The two
response examples are synthetic; the dated inspection expectation describes
retained archive metadata and contains no feature values or current-condition claim.

## Contents

| File | Purpose |
|---|---|
| `gis_metadata_response.json` | Representative GIS metadata and polygon feature structure for one USDM weekly release. |
| `statistics_response.json` | Representative aggregate statistics REST service response for one USDM weekly release. |
| [`inspected_polygon_20261124.json`](inspected_polygon_20261124.json) | Actual capture identity and expected offline diagnostics for one retained ZIP; metadata only, not a synthetic condition response or admitted payload. |

## Posture

- **No network required.** These fixtures do not require any live connection and must not fetch from external endpoints.
- **Distinct provenance.** The response examples are synthetic. The inspection expectation records actual archive hashes, headers and metadata literals; it does not interpret DBF values or drought conditions.
- **Not source authority.** These fixtures support boundary tests and connector development only. They are not evidence, validated catalog records, policy decisions, or release objects.
- **Public-safe.** No sensitive, restricted, or person-level data is present.

## Artifact separation

GIS polygon products and aggregate statistics are **separate artifacts** even when they share a release week identity. Do not collapse them into one record type. See `connectors/drought-monitor/README.md` for boundary rules.

## Reproduce the dated inspection

The [offline inspector](../../../tools/validators/source/usdm_polygon_archive.py)
requires a caller-supplied local ZIP and expected SHA-256. It performs no download
or extraction. Run from the repository root, supplying the retained archive path:

```sh
python3 tools/validators/source/usdm_polygon_archive.py /path/to/USDM_20261124_M.zip \
  --expected-sha256 e9252336efd6375c574fa99993acab896cf0f67e6e716e0917e8c9d84a979a4f
```

The JSON result must equal `expected_facts` in the dated fixture. Its capture
time remains **2026-11-28T05:25:25.009382+00:00**, not the time the check is rerun.
The downloaded ZIP is retained outside Git and canonical RAW/WORK. CI uses
[synthetic archives](../../../tests/validators/test_usdm_polygon_archive.py);
the real-byte comparison is a separately recorded local check.

`INSPECTED` confirms bounded byte/header/index checks. The raw PRJ declaration
is geographic WGS 84; no EPSG code, transform, attribute units, valid/publication
clocks, geometry quality or rights acceptance follows. The candidate remains
disabled, proposed, unreviewed and unavailable for public release.

## Related

- `docs/sources/catalog/drought_monitor/drought-monitor.md` — product documentation
- `connectors/drought-monitor/README.md` — connector boundary and admission contract
- `fixtures/contracts/v1/source/source_descriptor/valid/valid_usdm_inactive.json` — inactive SourceDescriptor candidate
- `tests/schemas/test_usdm_source_descriptor_contracts.py` — boundary tests
