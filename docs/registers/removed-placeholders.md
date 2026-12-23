<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/removed-placeholders-2026-12-22
title: Placeholder files removed outside release/ on 2026-12-22
type: standard
version: v1.0
status: draft
owners: ["project-owner"]
created: 2026-12-22
updated: 2026-12-22
policy_label: public
owning_root: docs/
responsibility: "List the 43 empty placeholder files removed outside release/ and how to read them from Git history; not a policy, schema, source or release record."
truth_posture: CONFIRMED
related:
  - ../adr/ADR-0051-retire-inventory-generated-release-placeholders.md
  - ../../release/signatures/agriculture/removed-placeholders.md
[/KFM_META_BLOCK_V2] -->

# Placeholder files removed outside release/ on 2026-12-22

**None of these 43 files ever held a rule, a schema, a test case or a source description.**
Each one held only a proposed status, its own path, the documents that mentioned it and the
sentence "Placeholder created from the current docs/domains markdown inventory."

The project owner approved their removal on 2026-12-22. The 25 similar files in `release/`
were removed the same day under
[ADR-0051](../adr/ADR-0051-retire-inventory-generated-release-placeholders.md) and have
[their own list](../../release/signatures/agriculture/removed-placeholders.md).

Planning documents may still name these paths as places where a file could go one day. That
is a plan, not a sign that the file exists.

To read a removed file, run `git show <blob>` with its blob ID, or `git show c84f33ab20ae:<path>`.

| Removed path | Blob | What it was |
|---|---|---|
| `data/published/layers/archaeology/layer_registry.yaml` | `d663f5d6b099798f78cd06b6fd061af347ba2e06` | Looked like a layer registry; listed no layer |
| `data/registry/sources/agriculture/ks_mesonet.yaml` | `1ea9e72e04154ceefb16447072bc6968a7a9fac8` | Looked like a source record; described no source |
| `data/registry/sources/agriculture/nasa_hls.yaml` | `e2f273223a9dda8d364df8891360c442901e0961` | Looked like a source record; described no source |
| `data/registry/sources/agriculture/nasa_smap.yaml` | `3e5108014ee9b1676d22e435758797f0f4e2f0b9` | Looked like a source record; described no source |
| `data/registry/sources/archaeology/rights_profiles.yaml` | `1d4fa5dd81e54682262fc353d6b12a6962cbdc79` | Looked like a source record; described no source |
| `data/registry/sources/archaeology/sensitivity_policies.yaml` | `f1ccf9e81edfeb6ce0b45f1e129949863c24a335` | Looked like a source record; described no source |
| `data/registry/sources/archaeology/source_roles.yaml` | `21c6b6f818d554b2e46748c1a05fa3bb80673e57` | Looked like a source record; described no source |
| `data/registry/sources/archaeology/sources.yaml` | `f7931a06c663c95267bf2c65da6519cb5ab2c2cd` | Looked like a source record; described no source |
| `data/registry/sources/archaeology/steward_authorities.yaml` | `6d3992a82a56d76e79e515b299e460b05678255c` | Looked like a source record; described no source |
| `data/registry/sources/atmosphere/aqs.source.json` | `2899950cd366d9afe7c468baa45cacc65da139e9` | Looked like a source record; described no source |
| `data/registry/sources/hydrology/nhdplus_hr.source.yaml` | `0ba20bbae7ea3e9faf71e005fc97162b341da6ad` | Looked like a source record; described no source |
| `data/registry/sources/hydrology/wbd.source.yaml` | `fc0ee3ffb2c426cb560f41d6091d17d8d7213e5d` | Looked like a source record; described no source |
| `data/registry/sources/settlements-infrastructure/historical_gazetteer.yaml` | `539a93d15af271df09f7285d75ee9a953e304b87` | Looked like a source record; described no source |
| `data/registry/sources/soil/isric-soilgrids.yaml` | `c59520d57e290a273b30014dd57e888118f719b7` | Looked like a source record; described no source |
| `data/registry/sources/soil/ks-mesonet.yaml` | `3d60becd88b00cc55874a733068e27d5b108b7f9` | Looked like a source record; described no source |
| `data/registry/sources/soil/nasa-smap.yaml` | `6228fed8a8c7fe710dbfd403b52ad69149e4a359` | Looked like a source record; described no source |
| `data/registry/sources/soil/nrcs-gssurgo.yaml` | `d87433278da53d17be164dacbeebeccd949a8fb8` | Looked like a source record; described no source |
| `data/registry/sources/soil/nrcs-scan.yaml` | `8e9a441cd3adeac6c2a73b5f2f6e2a874ed13d8d` | Looked like a source record; described no source |
| `data/registry/sources/soil/nrcs-sda.yaml` | `2af133bca4afa9b0e7e825d9f9429127dca4b275` | Looked like a source record; described no source |
| `fixtures/domains/roads-rail-trade/invalid/missing_evidence_ref.json` | `4d8bdbb81d8723812072fb9bab03b6e7866471ae` | Looked like a test case; no test used it |
| `fixtures/domains/roads-rail-trade/invalid/operator_overlap.json` | `8166e8af00ade57c69f1be18f10a4998b07d0457` | Looked like a test case; no test used it |
| `fixtures/domains/roads-rail-trade/invalid/osm_as_legal_authority.json` | `eeb4ffc8500172c60316dd0c0c122e1e944cce7c` | Looked like a test case; no test used it |
| `fixtures/domains/roads-rail-trade/invalid/overprecise_historic_geometry.json` | `a57248e3e1268583b45b177cf6bfc28266438b83` | Looked like a test case; no test used it |
| `fixtures/domains/roads-rail-trade/valid/historic_route_claim/chisholm_trail.json` | `fa74a9140fa4065559ebc5a6bea528210803c9bb` | Looked like a test case; no test used it |
| `fixtures/domains/roads-rail-trade/valid/historic_route_claim/pony_express.json` | `822bd212a6a06e919c7f24cdaec64d43a2c930aa` | Looked like a test case; no test used it |
| `fixtures/domains/roads-rail-trade/valid/historic_route_claim/santa_fe_trail.json` | `59eb4202299b8c4881c8629c6db2f9a22d21710f` | Looked like a test case; no test used it |
| `policy/domains/flora/geoprivacy.yaml` | `2bb8992777e4baaeb43afcbfe0b4b70bbffc2c2c` | Looked like a policy; held no rule |
| `policy/domains/flora/rights.yaml` | `e3fb93c9781ba5f3597b9fa314f616ccba5aae07` | Looked like a policy; held no rule |
| `policy/domains/flora/sensitivity.yaml` | `892fac6f6811e03d9aa89dd035398acc00ff7b6e` | Looked like a policy; held no rule |
| `policy/domains/geology/public_safe_geometry.policy.json` | `885369629be7ef92a219b8ae07625bfaea13c505` | Looked like a policy; held no rule |
| `policy/domains/hazards/referrals.yaml` | `57fef2c554933e6f9bb41d8f8cd6757f6d262492` | Looked like a policy; held no rule |
| `policy/sensitivity/agriculture/aggregation_thresholds.yaml` | `31947ca3e468a967aed3fc5d44699130b7d588fd` | Looked like a policy; held no rule |
| `policy/sensitivity/flora/ethnobotanical.yaml` | `f50f6f49d4b56fc3591e29d165cba900a0f7a002` | Looked like a policy; held no rule |
| `policy/sensitivity/flora/ranks.yaml` | `7c7fc60fa7743fd4f58029aa72e5a3b32e0c2423` | Looked like a policy; held no rule |
| `policy/sensitivity/roads-rail-trade/critical-facilities.yaml` | `46f60d69cca6a855309bcf26edbfbae5e67a3ebd` | Looked like a policy; held no rule |
| `policy/sensitivity/roads-rail-trade/cultural-corridors.yaml` | `cbed0e7129f3a3641b48972fbab00b7c40342d0a` | Looked like a policy; held no rule |
| `schemas/contracts/v1/evidence/evidence-bundle.json` | `652f1e4f0968c0877df1bc515d58fce90412adae` | Looked like a schema; use `evidence_bundle.schema.json` |
| `schemas/contracts/v1/layers/layer_descriptor.fauna-profile.example.json` | `83efa5c3a0828b805a0f5937b5de4efd3e50866e` | Looked like a schema; an empty example |
| `schemas/contracts/v1/policy/redaction-receipt.json` | `d94db564ca83b2dbedcdf81207b36f2d6bb8699d` | Looked like a schema; use `schemas/contracts/v1/receipts/redaction_receipt.schema.json` |
| `schemas/contracts/v1/receipts/source-activation-decision.json` | `04f6074e63054d252a19ba30a71375b307d97062` | Looked like a schema; use `schemas/contracts/v1/source/source_activation_decision.schema.json` |
| `schemas/contracts/v1/source/source-activation-decision.json` | `886965fca543ecba660827890e2ddf45efb90fab` | Looked like a schema; use `source_activation_decision.schema.json` |
| `schemas/contracts/v1/source/source-descriptor.json` | `651fe3a7c5c7e359a7c9ed0a817676d20007f3a7` | Looked like a schema; use `source_descriptor.schema.json` |
| `schemas/contracts/v1/source/source_descriptor.json` | `42fa98837d53de8574ce6a0adee60b78d02d854f` | Looked like a schema; use `source_descriptor.schema.json` |

## Kept on purpose

Ten files with the same wording stay for now, and
[`nass_quickstats.yaml`](../../data/registry/sources/agriculture/nass_quickstats.yaml) was
replaced with a real source record.

- **Named by working tools or test files:** `nrcs-ssurgo.yaml` and `nrcs-gnatsgo.yaml` in
  `data/registry/sources/soil/`, and `data/registry/sources/agriculture/nass_crop_progress.yaml`.
- **The only file beside a README:** `artifacts/release/people-dna-land/release_manifest.json`,
  `connectors/usda-plants/source_descriptor.json`,
  `data/catalog/domain/atmosphere/pm25_2026/collection.json`,
  `data/proofs/atmosphere/pm25_2026/evidence_bundle.json`,
  `data/receipts/atmosphere/pm25_2026/validation_report.json`,
  `data/published/layers/settlements-infrastructure/mission_sites.layer.yaml` and
  `data/registry/sources/flora/usda_plants.yaml`. Each needs a decision about its folder.
