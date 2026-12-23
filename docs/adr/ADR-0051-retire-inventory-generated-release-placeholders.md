<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://adr/ADR-0051
adr_id: ADR-0051
title: "ADR-0051 — Retire inventory-generated placeholder release records"
type: adr
version: v1.1
status: accepted
effective_decision_status: accepted
owners: ["project-owner"]
owner_status: "Repository owner decides; CODEOWNERS routing is not acceptance."
reviewers_required:
  - Repository owner
created: 2026-12-22
updated: 2026-12-22
accepted_on: 2026-12-22
policy_label: public
truth_posture: "ACCEPTED retirement; section 2 describes the files before removal"
responsibility_root: docs/
owning_root: docs/
responsibility: "Record the decision to retire 25 inventory-generated placeholder files from release/ and how the topology baseline shrinks."
current_path: docs/adr/ADR-0051-retire-inventory-generated-release-placeholders.md
supersedes: []
superseded_by: []
evidence_snapshot:
  repository: bartytime4life/Kansas-Frontier-Matrix
  base_ref: main
  base_commit: ef34bdc3d76155a34cf8a0b43ff38237610e2bf7
  adr_index_blob: 97526efba517888bf29971628014f0710341b306
  directory_rules_blob: fd49a0b83e55cef52c1124281f093e263526898d
  topology_validator_blob: 127946db8aed2ad9b6e79ace1d42fe9abcc92199
  topology_baseline_blob: e5959c608463affe178fd6797970f19f1c2e6790
related:
  - docs/adr/INDEX.md
  - docs/adr/ADR-0029-adopt-directory-governance-standard-v2.md
  - docs/project-reality-and-delivery-plan.md
  - tools/validators/directory_governance/validate_repository_topology.py
  - tools/validators/directory_governance/repository_topology_baseline.json
tags: [kfm, adr, proposed, release, placeholder, topology]
notes:
  - "Accepted by the project owner on 2026-12-22 by choosing 'Delete them and keep a list' on a decision card. The merge of the proposal in PR #6596 was not the acceptance."
  - "Acceptance and removal land in the same change."
[/KFM_META_BLOCK_V2] -->

# ADR-0051 — Retire inventory-generated placeholder release records

> **Decision:** delete the 25 placeholder files under `release/` that only look
> like release records, keep one plain list of what was removed, and let the topology
> baseline shrink to match.

## 1. Status and authority

| Field | Current value |
|---|---|
| Source/effective status | `accepted` / `accepted`, 2026-12-22 |
| Scope | The 25 files listed in section 4.2, one packet README, and the references to them |
| Decision owner | Repository owner |
| Implementation maturity | Implemented in the change that accepts this record. Section 3 results come from a scratch copy |
| Governing authority | ADR-0029 and Directory Rules v2, unchanged |
| Supersedes / superseded by | None |

The topology baseline states that it `does_not_authorize_migration_or_deletion`. This
record exists to ask for that authority separately.

## 2. Evidence boundary

Everything here was read or run against `main@ef34bdc3` on 2026-12-22.

| Observation | Label |
|---|---|
| 79 files are placeholders carrying the sentence "Placeholder created from the current docs/domains markdown inventory." 25 are in `release/` and 54 are elsewhere | CONFIRMED |
| Each of the 25 holds only `status: PROPOSED`, its own path, one source document and that sentence. None holds data, a digest, a signature or a decision | CONFIRMED |
| 24 of the 25 have their own `KFM-TOPO-011` baseline entry because they sit directly in a lane instead of a domain folder | CONFIRMED |
| Deleting or moving them changes no hosted service | NEEDS VERIFICATION; no code reader was found by name search |
| Hosted checks on an implementing change | NOT RUN |

## 3. Context

`release/` now also holds real manifests and promotion records, such as
`release/manifests/hazards/kansas-county-storms-v1.json`. The placeholders sit beside
them with names of the same shape. A reader cannot tell a promoted dataset from an empty
one without opening each file, and one placeholder is named `run-receipt.dsse.json`, the
name of a signed receipt.

The delivery plan's Phase 0 asked for a rename and recorded on 2026-12-17 that any rename
or deletion needed an owner-approved baseline refresh. That was too broad.
`validate_baseline_transition` rejects additions, but accepts removed entries and entries
whose evidence strictly shrinks. Trying each option against that function gave:

| Option tried on a scratch copy | Result | Baseline entries |
|---|---|---:|
| Rename in place to `*.placeholder.*` | Rejected: adds waivers | 83 → 83 |
| Delete the 25 files only | Rejected: `release/signatures/agri-county-crop-progress-2026Q2-001/` becomes a README-only folder | 83 → 59 |
| Delete the 25 files and that folder's README | Rejected: `release/signatures/` becomes README-only | 83 → 59 |
| **Delete the 25 files and that README, and add a removal list in a domain folder** | **Accepted** | **83 → 59** |
| Move 24 into domain folders as `*.placeholder.*`, delete the DSSE file and that README, add the list | Accepted | 83 → 59 |
| Edit the contents and keep every name | Accepted, no baseline change | 83 → 83 |

## 4. Decision

### 4.1 Rules

1. The 25 files in section 4.2 are deleted. Git history keeps them.
2. `release/signatures/agri-county-crop-progress-2026Q2-001/README.md` is deleted with
   them. It is a guide to a signature packet that was never signed.
3. `release/signatures/agriculture/removed-placeholders.md` is added. It lists each removed
   path, its blob ID and the reason, and says that none was ever a release.
4. The baseline is regenerated with `--emit-baseline`. It must be a strict shrink of 24
   `KFM-TOPO-011` entries plus four paths leaving `path-grammar:uppercase`. No validator
   rule, expiry date or exception changes.
5. New files under `release/` must describe something that exists. Plans belong in `docs/`.

### 4.2 Files to retire

Paths are relative to `release/`.

| File | Blob | What it is | Replaced by a real release? |
|---|---|---|---|
| `manifests/agri-county-crop-progress-2026Q2-001.json` | `2b3b431e2d2e` | Planned 2026 Q2 crop progress; never built | Partly: `kansas-county-crops-v1` covers yearly crops, not weekly progress |
| `manifests/agri-soil-crop-suitability-v1-001.json` | `20717b51bc9f` | Planned soil suitability; never built | No |
| `manifests/hazards-r0001-v1.yaml` | `397d5adbdaef` | Planned storm-events release | Yes: `kansas-county-storms-v1` |
| `manifests/hazards-r0001.yaml` | `74facb495d47` | Planned storm-events release | Yes: `kansas-county-storms-v1` |
| `manifests/hazards-r0002-v1.yaml` | `328e1c10c1f2` | Planned flood-hazard context; never built | No |
| `manifests/hazards-r0002.yaml` | `05abfa499cb9` | Planned flood-hazard context; never built | No |
| `manifests/hazards-r0003-v1.yaml` | `59ae032c0f5d` | Planned fire detections; never built | No |
| `manifests/hazards-r0003.yaml` | `236e9b67aa24` | Planned fire detections; never built | No |
| `manifests/rel-fauna-density-grid-template.json` | `ba2c6462cad4` | Template row, never filled in | No |
| `manifests/rel-fauna-invasive-monitoring-template.json` | `0895e0de7a24` | Template row, never filled in | No |
| `manifests/rel-fauna-public-range-template.json` | `b766df925c90` | Template row, never filled in | No |
| `manifests/rel-roads-corridor-trade-v1-template.json` | `84f88b25818c` | Template row, never filled in | No |
| `manifests/rel-roads-graph-connectivity-v1-template.json` | `8c5da7d1e6d5` | Template row, never filled in | No |
| `manifests/rel-roads-historic-claim-v1-template.json` | `5d2ee42d1c24` | Template row, never filled in | No |
| `manifests/rel-roads-modern-network-v1-template.json` | `07d794fcd354` | Template row, never filled in | No |
| `manifests/rel-roads-rail-alignment-v1-template.json` | `64e579a44639` | Template row, never filled in | No |
| `promotion_decisions/hazards-r0001-v1.yaml` | `c8ad6b496c60` | Planned storm-events release | Yes: `kansas-county-storms-v1` |
| `promotion_decisions/hazards-r0001.yaml` | `79a49e6e8757` | Planned storm-events release | Yes: `kansas-county-storms-v1` |
| `promotion_decisions/hazards-r0002-v1.yaml` | `9a12a6655dd5` | Planned flood-hazard context; never built | No |
| `promotion_decisions/hazards-r0002.yaml` | `7792b4adf15d` | Planned flood-hazard context; never built | No |
| `promotion_decisions/hazards-r0003-v1.yaml` | `7341c8138040` | Planned fire detections; never built | No |
| `promotion_decisions/hazards-r0003.yaml` | `42284fc395f8` | Planned fire detections; never built | No |
| `rollback_cards/agri-county-crop-progress-2026Q2-001.json` | `b15f2e568533` | No release exists to roll back | No |
| `rollback_cards/rel-atmosphere-pm25-2026-001.card.json` | `ba00c2191e8b` | No release exists to roll back | No |
| `signatures/agri-county-crop-progress-2026Q2-001/run-receipt.dsse.json` | `b451e2c6dc76` | Named as a signed DSSE envelope; contains no payload or signature | No |

### 4.3 Non-effects

This decision does not release, withdraw or roll back any dataset, because none of these
files was a release. It does not touch the real manifests or promotion records, amend
Directory Rules, change the validator, or decide anything about the 54 placeholders
outside `release/`.

## 5. Consequences and risks

**Gains.** Every manifest, promotion decision and signature left in `release/` is real.
The waiver list drops by 24 of 83 entries.

**Costs.** `release/rollback_cards/` will hold only its README and domain folders. No real
rollback card exists yet for a promoted dataset, and the empty lane will show that.

| Affected surface | Required change |
|---|---|
| `.github/workflows/release-dry-run.yml`, `.github/workflows/rollback-drill.yml` | Both require the two rollback-card placeholders by name and content. Change them to require that no unreviewed root card exists |
| `docs/domains/hazards/RELEASE_INDEX.md` | Sections 7 and 10 show `hazards-r0001` to `r0003` as `released`. Mark them as planned |
| Fauna, roads and atmosphere `RELEASE_INDEX.md` files | Remove links to the retired files |
| Soil and atmosphere runbooks, `docs/domains/soil/CATALOG_CLOSURE.md`, `docs/registers/DRIFT_REGISTER.md` | Repair references; keep dated history as history |
| `release/signatures/README.md`, `connectors/noaa-storm-events/README.md`, `contracts/domains/hazards/README.md`, `data/catalog/domain/atmosphere/` READMEs | Repair references |
| `artifacts/qa/` conformance snapshots | None. They are dated evidence and stay as written |

**Main risk.** A reader this search missed may expect a file. The mitigation is a full
hosted check run on the implementing pull request before merge.

## 6. Alternatives considered

- **Move and rename to `*.placeholder.*`.** Passes the check and keeps the planning trail.
  Not preferred: `release/` would still hold 24 records of nothing, and the domain release
  indexes already record the plans.
- **Rename in place.** Rejected by the check. It would need a one-time exception in the
  validator, as the 2026-10-14 expiry renewal did, only to keep empty files.
- **Relabel the contents only.** Needs no baseline change, but leaves the misleading names,
  including the DSSE one.
- **Leave as is.** Keeps the problem the delivery plan ranks as Phase 0.

## 7. Implementation, migration, and compatibility

1. The owner accepted this record on 2026-12-22.
2. In one pull request: delete the files, add the removal list, repair references,
   update the two workflows and regenerate the baseline.
3. Update the Phase 0 entry in the delivery plan and issue #6508.

The other 54 placeholders are separate work. Renaming 52 of them changes no topology
finding, though tests, schemas and policies that read them need their own sweep. The other
two are `artifacts/release/people-dna-land/release_manifest.json` and
`data/catalog/domain/atmosphere/pm25_2026/collection.json`; both sit in baselined groups.

## 8. Validation and acceptance

| Check | State |
|---|---|
| Baseline transition for the proposed end state, run through `validate_baseline_transition` on a scratch copy | PASS |
| ADR index validator and its tests, for this record | See the pull request |
| `make repository-topology`, both workflows and link checks on the real deletion | See the implementing pull request |

The owner accepted this record explicitly. No independent review took place.

## 9. Rollback, correction, and supersession

Before implementation, revert the commit that adds this record. After implementation,
revert the implementing commit as a unit. Once that commit is on `main`, the check will
reject the restored waivers, so a later restore needs its own reviewed exception.

## 10. Security, rights, sensitivity, and sovereignty

Not applicable: the files hold no data, coordinates, personal information or licensed
material. Removing a file named as a signed receipt lowers the chance of it being mistaken
for a signature.

## 11. Open questions and verification backlog

- Which promoted dataset should get the first real rollback card?
- Should the 52 placeholders outside the baselined groups be renamed or retired?

## 12. Evidence and references

- [Delivery plan, Phase 0](../project-reality-and-delivery-plan.md#phase-0--honesty-pass-about-2-weeks)
- [Topology validator](../../tools/validators/directory_governance/validate_repository_topology.py)
- [Baseline expiry renewal, 2026-10-14](../intake/exploratory/repository-topology-baseline-renewal-20261014.md)
- [Issue #6508](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/6508)

## 13. Change history

| Date | Change |
|---|---|
| 2026-12-22 | Proposed |
| 2026-12-22 | Accepted by the project owner and implemented |
