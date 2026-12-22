<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://adr/ADR-0052
adr_id: ADR-0052
title: "ADR-0052 — Release promoted datasets into data/published with verified bytes"
type: adr
version: v1.0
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
truth_posture: "ACCEPTED release profile; section 2 lists what was run"
responsibility_root: docs/
owning_root: docs/
responsibility: "Define the one step that turns an owner-promoted CANDIDATE dataset into a released one in data/published/, and what that step does and does not check."
current_path: docs/adr/ADR-0052-verified-byte-release-into-data-published.md
supersedes: []
superseded_by: []
evidence_snapshot:
  repository: bartytime4life/Kansas-Frontier-Matrix
  base_ref: main
  base_commit: 90777a9956d91521fc528c6828934a5c51399533
related:
  - docs/adr/INDEX.md
  - docs/project-reality-and-delivery-plan.md
  - schemas/contracts/v1/release/release_manifest.schema.json
  - schemas/contracts/v1/release/published_release_manifest.schema.json
  - tools/validators/release/validate_release_manifest.py
  - tools/validators/release/validate_published_release.py
  - tools/release/publish_release.py
  - docs/domains/settlements-infrastructure/kansas-county-history.md
tags: [kfm, adr, accepted, release, publication]
notes:
  - "Accepted by the project owner on 2026-12-22 by choosing 'Add a real release step (ADR)' on a decision card for issue #6507. The card named this record, a second manifest profile that allows a release after a byte check, and the county history release."
  - "Acceptance and the first release land in the same change."
[/KFM_META_BLOCK_V2] -->

# ADR-0052 — Release promoted datasets into `data/published/` with verified bytes

> **Decision:** add one closed manifest profile for a released dataset, and one owner-run
> tool that copies a promoted dataset's bytes into `data/published/`, checks them, and
> writes that manifest. The existing candidate profile does not change.

## 1. Status and authority

| Field | Current value |
|---|---|
| Source/effective status | `accepted` / `accepted`, 2026-12-22 |
| Scope | Datasets whose CANDIDATE manifest has rights `APPROVED`, sensitivity `PUBLIC_SAFE` and an owner `APPROVE` promotion decision |
| Decision owner | Repository owner |
| Implementation maturity | Implemented in the change that accepts this record; first use is `kansas-county-history` v1 |
| Supersedes / superseded by | None |

## 2. Evidence boundary

Read or run against `main@90777a99` on 2026-12-22.

| Observation | Label |
|---|---|
| `release_manifest.schema.json` strict profile requires `lifecycle_state: CANDIDATE`, `execution_mode: FIXTURE_ONLY` and every governance flag `false` | CONFIRMED |
| 17 datasets have an owner `APPROVE` record in `release/promotion_decisions/` and stay CANDIDATE because of that rule | CONFIRMED |
| `data/published/` held only README files | CONFIRMED |
| The new validator and tool pass 12 unit tests, and the county history release validates | CONFIRMED (local) |
| Hosted checks on this change | NOT RUN at time of writing |

## 3. Context

The [delivery plan](../project-reality-and-delivery-plan.md) set Promise 1 (#6507) as done
when `data/published/` holds a real released file with checksums. The candidate manifest
contract was written for fixtures only: it cannot say anything was released, because a
"release" there would mean claiming checks no code performs. The project owner's promotion
decisions were therefore the only authority behind the public site's downloads.

Turning on the candidate profile's flags would have been the smallest edit, but it would
make the flags lie: no code resolves references or verifies bytes for that profile, and its
fixtures and generated receipts pin it as inactive.

## 4. Decision

### 4.1 Rules

1. A released dataset has two manifests. The CANDIDATE manifest stays as it is. A published
   manifest, `release/manifests/<domain>/<dataset>-<version>.published.json`, supersedes it
   through `lineage.previous_release_manifest_ref`.
2. The published manifest follows
   [`published_release_manifest.schema.json`](../../schemas/contracts/v1/release/published_release_manifest.schema.json):
   `profile_status: ACTIVE`, `execution_mode: VERIFIED_BYTES`, `lifecycle_state: PUBLISHED`,
   `release_state: RELEASED`, audience `PUBLIC`, rights `APPROVED`, sensitivity `PUBLIC_SAFE`,
   a stated license, and a `published_root` under `data/published/`.
3. Governance flags say only what the tooling checks. `references_resolved` and
   `artifacts_verified` are `true` because the validator checks them. `promotion_authorized`,
   `release_authorized`, `publication_authorized` and `public_use_allowed` are `true` because
   the owner's promotion decision approves them. `policy_evaluated`, `review_authenticated` and
   `signatures_verified` stay `false`: no policy engine, review authentication or signing
   exists yet, and the schema refuses `true` for them.
4. Only [`tools/release/publish_release.py`](../../tools/release/publish_release.py) writes
   into `data/published/`. It copies the candidate's DATASET and REPORT files byte for byte,
   writes `sha256sums.txt` beside them, and writes the published manifest. It refuses if a
   candidate file no longer matches its digest, if rights or sensitivity are not approved, or
   if any referenced decision fails the approval contract. At least one approval is required.
   It never rewrites a published file.
5. [`validate_published_release.py`](../../tools/validators/release/validate_published_release.py)
   checks a published manifest against the repository: identity hash, every artifact's bytes,
   the checksum list, local references, all approving decisions and the candidate's DATASET,
   REPORT and EVIDENCE_BUNDLE entries. CI runs it on every `*.published.json`.
6. A new [promotion decision](../../contracts/release/promotion_decision.md) approving
   a dataset carries the candidate's `spec_hash` in `candidate_spec_hash`. It must match
   the recomputed candidate identity and `lineage.previous_release_manifest_spec_hash`.
   The 17 original decisions named candidates by path. On 2026-12-22 the project retrospectively
   paired the exact decision file digests with the candidate hashes at those paths.
   This preserves a repository snapshot. It cannot establish which bytes the owner reviewed.
   The exception requires all three values in `LEGACY_DECISION_BINDINGS`. Backdating a new
   decision or adding a field to an old decision fails to reproduce those pins.
7. Every file under `data/published/` other than README files must be declared by a published
   manifest. The one inventory placeholder the owner chose to keep is allowed only at its pinned
   digest.
8. A release is never edited in place. A correction is a new version directory and a new
   published manifest; a withdrawal follows the dataset's rollback section.

**Implementation boundary.** The schema recognizes archived IDs for compatibility.
The release tool and validator check the full binding, decision set, review label,
run, evidence, rollback and time ordering. Both reject `HELD` and `DEGRADED` candidates.
Repository authorization fields express declarations in this profile. Keep operational
publication on **HOLD** until separate signed release requirements are satisfied.
A passing byte check neither verifies a signature nor establishes a hosted deployment.

### 4.2 First release

`kansas-county-history` v1 (approved 2026-12-17): three data files and the validation report
in `data/published/settlements-infrastructure/kansas-county-history/v1/`. The folder held
only a README, so the topology baseline swaps one `KFM-TOPO-009` entry for its strict
successor (59 entries before and after).

## 5. Consequences

- Promise 1 can close: `data/published/` holds released bytes with checksums.
- [#6611](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6611) carried the other 16 releases to main and updated county history lineage.
- `data/published/` is git-ignored, as `data/processed/` is; released files are force-added.
- The live site still serves its own checksummed copies; this record does not change the site.

## 6. Alternatives considered

| Option | Why not |
|---|---|
| Flip the candidate profile's flags to `true` | The flags would claim checks no code performs, and it breaks the fixture contract and its receipts |
| Count the live site's downloads as the release | Leaves the governed lifecycle with no released state at all |
| Wait for a policy engine and signing | Blocks every dataset on machinery with no owner or date |

## 7. Validation

```bash
python tools/validators/release/validate_promotion_decision.py --fixtures
python -m unittest tests.validators.test_validate_published_release -v
python tools/validators/release/validate_published_release.py --all
python tools/validators/directory_governance/validate_repository_topology.py --trusted-baseline-ref origin/main
```

## 8. Rollback

For an approval-contract regression, revert only the corresponding contract patch as a unit.
Keep HOLD, the archived bindings and released v1 files intact. Never regenerate an approval
to satisfy a test.

The original ADR rollback was broader. Revert the change that adds this record. That removes the profile, tool, validator, the
published files and the published manifest, and restores the baseline entry. The CANDIDATE
manifests and promotion decisions are untouched by this record, so nothing else moves.
