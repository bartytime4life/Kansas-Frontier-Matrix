<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/release-removed-placeholders-2026-12-22
title: Placeholder release records removed on 2026-12-22
type: standard
version: v1.0
status: draft
owners: ["project-owner"]
created: 2026-12-22
updated: 2026-12-22
policy_label: public
owning_root: release/
responsibility: "List the placeholder files removed from release/ under ADR-0051; not a signature, release, withdrawal or rollback record."
truth_posture: CONFIRMED
related:
  - ../../../docs/adr/ADR-0051-retire-inventory-generated-release-placeholders.md
  - ../README.md
[/KFM_META_BLOCK_V2] -->

# Placeholder release records removed on 2026-12-22

**None of these files was ever a release, a signature, a promotion decision or a rollback
card.** Each one held only a proposed status, its own path, a source document and the
sentence "Placeholder created from the current docs/domains markdown inventory."

The project owner approved their removal on 2026-12-22 through
[ADR-0051](../../../docs/adr/ADR-0051-retire-inventory-generated-release-placeholders.md).
This list covers all of `release/`. It sits in the signatures lane because the most
misleading file was named as a signed receipt.

To read a removed file, run `git show <blob>` with its blob ID, or
`git show c4545744a72d:<path>`.

| Removed path | Blob | What it was |
|---|---|---|
| `release/manifests/agri-county-crop-progress-2026Q2-001.json` | `2b3b431e2d2ee19f460190bbfa58525b2cb5ab82` | Planned 2026 Q2 crop progress; never built |
| `release/manifests/agri-soil-crop-suitability-v1-001.json` | `20717b51bc9f7c791f2d6bd2b0aeef5d337c9d67` | Planned soil suitability; never built |
| `release/manifests/hazards-r0001-v1.yaml` | `397d5adbdaef542b929f8c8202e9aafc60316f37` | Planned storm-events release |
| `release/manifests/hazards-r0001.yaml` | `74facb495d47fa3c2e7e58d98a1b9e74c9189bed` | Planned storm-events release |
| `release/manifests/hazards-r0002-v1.yaml` | `328e1c10c1f2d16763b7ca470559a2b67fabb381` | Planned flood-hazard context; never built |
| `release/manifests/hazards-r0002.yaml` | `05abfa499cb9dd615316c05455abc133ed1f5db8` | Planned flood-hazard context; never built |
| `release/manifests/hazards-r0003-v1.yaml` | `59ae032c0f5dce515550dae565bc23df2be3a5d7` | Planned fire detections; never built |
| `release/manifests/hazards-r0003.yaml` | `236e9b67aa24380493c3698dbf1285c999f48160` | Planned fire detections; never built |
| `release/manifests/rel-fauna-density-grid-template.json` | `ba2c6462cad4abb21e5136c5478f53a5bfe81b71` | Template row, never filled in |
| `release/manifests/rel-fauna-invasive-monitoring-template.json` | `0895e0de7a2497af2a544fa760b6d72d1d920e77` | Template row, never filled in |
| `release/manifests/rel-fauna-public-range-template.json` | `b766df925c90698d3e98e3d6726d5e62142d7164` | Template row, never filled in |
| `release/manifests/rel-roads-corridor-trade-v1-template.json` | `84f88b25818cea5703b0bce9d665fda88f83b5ff` | Template row, never filled in |
| `release/manifests/rel-roads-graph-connectivity-v1-template.json` | `8c5da7d1e6d51e90a47f0f0a4b4ac0a3aa4f9a55` | Template row, never filled in |
| `release/manifests/rel-roads-historic-claim-v1-template.json` | `5d2ee42d1c24133f2a4edc4bb42358424c029860` | Template row, never filled in |
| `release/manifests/rel-roads-modern-network-v1-template.json` | `07d794fcd354750906a7deda73ab2efa6bb421a8` | Template row, never filled in |
| `release/manifests/rel-roads-rail-alignment-v1-template.json` | `64e579a4463931c8a62e146d227335b9231cde51` | Template row, never filled in |
| `release/promotion_decisions/hazards-r0001-v1.yaml` | `c8ad6b496c6066ef375677c21808a22b6beeebb0` | Planned storm-events release |
| `release/promotion_decisions/hazards-r0001.yaml` | `79a49e6e875710714af1530526523f7e318607c7` | Planned storm-events release |
| `release/promotion_decisions/hazards-r0002-v1.yaml` | `9a12a6655dd5a0cc30682dd1a308ce5b8f1c5e2d` | Planned flood-hazard context; never built |
| `release/promotion_decisions/hazards-r0002.yaml` | `7792b4adf15d6da4f4cde7357605a1fee3604d7b` | Planned flood-hazard context; never built |
| `release/promotion_decisions/hazards-r0003-v1.yaml` | `7341c8138040ac7d88c1fbe95275f1beea48d5d4` | Planned fire detections; never built |
| `release/promotion_decisions/hazards-r0003.yaml` | `42284fc395f8ea72182033b752f807f7956cc65a` | Planned fire detections; never built |
| `release/rollback_cards/agri-county-crop-progress-2026Q2-001.json` | `b15f2e568533ec45e217ebb0de287b6f9467c6c5` | No release exists to roll back |
| `release/rollback_cards/rel-atmosphere-pm25-2026-001.card.json` | `ba00c2191e8b190059e729d6c70bf8c69d4fc2da` | No release exists to roll back |
| `release/signatures/agri-county-crop-progress-2026Q2-001/run-receipt.dsse.json` | `b451e2c6dc769f1d5c4bfb67d80d09fafc046b56` | Named as a signed DSSE envelope; contains no payload or signature |
| `release/signatures/agri-county-crop-progress-2026Q2-001/README.md` | `4bade74af9f7aca55a93e15cd129a47ac8cdda51` | Guide to a signature packet that was never signed |
