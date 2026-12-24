<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/docs-root-readme
title: docs/ — Human-Readable Governance and Explanation Root
type: readme/root-readme
authority: documentation-boundary
version: v1.4
status: active
owners:
  - "@bartytime4life"
created: 2026-08-08
created_note: "2026-08-08 identifies the same-path root-README modernization revision recorded under Evidence review and triggers below, not the file's original repository-backed creation provenance, which predates this modernization and is outside this shallow-clone repository's available Git history."
updated: 2026-12-24
policy_label: repository-facing
owning_root: docs/
responsibility: "Define the docs/ responsibility boundary, navigation contract, exposure posture, validation expectations, and relationships to KFM authority roots."
truth_posture: "CONFIRMED current repository and adopted Directory Rules evidence / NEEDS VERIFICATION exhaustive nested inventory, external consumers, and independent stewardship"
related:
  - docs/doctrine/directory-rules.md
  - docs/adr/ADR-0029-adopt-directory-governance-standard-v2.md
  - control_plane/README.md
  - control_plane/document_registry.yaml
  - contracts/README.md
  - schemas/README.md
  - policy/README.md
  - tests/README.md
[/KFM_META_BLOCK_V2] -->

# `docs/` — Human-Readable Governance and Explanation Root

## Start here

| I want to… | Go to |
| --- | --- |
| See what the data says | [Kansas in charts](gallery/README.md): 19 charts from the 17 released datasets |
| Find and download a table | [Data catalog](gallery/data-catalog.md) |
| Understand how KFM works and check a number | [How KFM works](help/how-it-works.md) |
| Install, update or remove it | [Installation](installation.md) · [Uninstall](help/uninstall.md) |
| See how the parts connect | [How the parts fit together](help/suite.md) |
| Fix a problem or get a quick answer | [Troubleshooting](help/troubleshooting.md) · [Questions and answers](help/faq.md) |
| Use KFM in a project or a business | [Use KFM for a project](help/work-with-kfm.md) |

[All help pages](help/README.md) · [A tour of the website](help/website.md) · [Wiki](https://github.com/bartytime4life/Kansas-Frontier-Matrix/wiki)

The rest of this page is for people who maintain KFM or review a change.

**Start with a question.** [Explore a place](wiki/Home.md) · [Operate a private workspace](runbooks/README.md) · [Review a change](../CONTRIBUTING.md) · [Check the evidence](wiki/Project-Status.md)

[Browse all domain guides](domains/README.md#browse-by-domain) · [Find a provider](sources/catalog/INDEX.md#find-a-source-by-provider) · [Look up a county plan](focus-mode/counties/COUNTY_INDEX.md) · [Trace an earlier proposal](intake/exploratory/README.md#find-an-earlier-proposal)

## Find the document that owns the answer

| When you need… | Read in this order |
| --- | --- |
| A rule or a design decision | [Doctrine](doctrine/README.md) → [decision records](adr/README.md) → [architecture](architecture/README.md). [ADR-0029](adr/ADR-0029-adopt-directory-governance-standard-v2.md) records adoption even though the preserved standard carries its draft header. |
| A source and its limits | [Source catalog](sources/README.md) → [domain guides](domains/README.md) → [sensitivity](doctrine/sensitivity.md). A provider description alone grants no rights. |
| A procedure or recovery step | [Installation](installation.md) → [runbooks](runbooks/README.md) → [validation](../tests/README.md). Check the implementation in the selected checkout. |
| A proposal or an unresolved gap | [Intake](intake/README.md) · [backlog](backlog/README.md) · [registers](registers/README.md). Confirm acceptance before treating a proposal as a requirement. |
| A prior result | [Reports](reports/README.md) · [archive](archive/README.md) · [wiki sources](wiki/README.md). Carry the date, revision and scope forward. |

A folder README explains its own responsibility. If an older tour disagrees with a procedure, check the procedure against the relevant source and record the discrepancy. Keep the original observation available for audit.

## Reference collections

<details>
<summary>Design, mapping and interface studies</summary>

- **Map design.** [MapLibre reference](Master_MapLibre_Components-Functions-Features_v2.1_FULL.md) · [workspace concept](architecture/ui/unified-workspace.md) · [hazard interface](architecture/ui/firemap-inspired-hazard-workspace.md) · [smoke and atmosphere](architecture/smoke-atmosphere-hazards.md)
- **Visual identity.** [Logo](brand/logo/README.md) · [usage](brand/logo/USAGE.md) · [license](brand/logo/LICENSE.md) · [changes](brand/logo/CHANGELOG.md) · [annotated example](brand/examples/trust-shell-annotated.md)
- **Planning.** [Build reference](deep_research_report.md) · [county template](focus-mode/counties/_template/README.md) · [feature prompt](prompts/kfm-curated-feature-forge-agent.md) · [briefing plan](architecture/briefing-implementation-campaign-20260806.md) · [issue binding](architecture/briefing-live-issue-inventory-binding.md)

</details>

<details>
<summary>Standards, rights and historical decisions</summary>

- **Metadata.** [STAC Earth observation](standards/STAC-EO.md) · [KFM trust extension](standards/STAC_KFM_TRUST_EXTENSION.md) · [source roles](atlases/master-atlas-v1.1/24.1-source-role-anti-collapse.md) · [receipt mapping](atlases/master-atlas-v1.1/24.2-receipt-lifecycle-mapping.md) · [integration matrix](atlases/pass-10/integration-matrix.md)
- **Sensitive joins.** [Policy guidance](policy/README.md) · [sensitivity](policy/sensitivity/README.md) · [fauna](policy/sensitivity/fauna.md) · [people and places](architecture/people-place-joins.md) · [test guidance](policy/tests/README.md). Consult the [owning policy root](../policy/README.md) for controls.
- **Change history.** [Source catalog changes](sources/catalog/CHANGELOG.md) · [architecture lineage](archive/lineage/architecture/README.md) · [transition check retirement](governance/repository_transition_control_source.md) · [dependency review](security/alert-53-braces-2026-10-07.md)

</details>

<details>
<summary>September and October 2026 application work</summary>

Use these records to reproduce earlier decisions. Match a fresh checkout and served revision before reporting live behavior.

- **Data integration.** [Backfill](architecture/kfm-explorer-site-real-data-backfill-20260910.md) · [local data audit](reports/local-data-integration-audit-20261008.md) · [history library](reports/kansas-history-library-20261009.md) · [county records](reports/land-full-county-records-20261014.md) · [land workflow](reports/land-workflow-integration-20261014.md)
- **Explorer.** [Performance roadmap](reports/kfm-explorer-layers-animation-3d-performance-roadmap-20260911.md) · [map controls](reports/map-controls-tidy-20261014.md) · [radar opportunities](reports/nexrad-kfm-opportunities-20261007.md) · [underground endurance](reports/underground-browser-endurance-20261011.md)
- **Site mirror.** [Container repair](reports/site-mirror-container-repair-20261012.md) · [version 259 checks](reports/site-v259-ci-alignment-20261013.md) · [route safeguards](reports/site-route-safeguards-20261019.md) · [Focus Mode reconciliation](reports/focus-mode-mirror-reconciliation-20261018.md)

</details>

## Choose a guide for the current checkout

| Question | Owning guide |
| --- | --- |
| How do I start the local Studio and see which questions my archive can answer? | [Installation](installation.md) and [Studio workflow](runbooks/local-intake-studio.md) |
| How do I follow a historical review or interpret a checksum? | [Acceptance desk](runbooks/local-acceptance-evidence.md) and [local capture operations](runbooks/local-pc-data-store.md) |
| Did a SQL feed finish, record a hold or miss its expected cadence? | [Feed recovery](runbooks/sql-feeds.md#failure-and-recovery) |
| Which maps, science tools and report exports belong to the hosted branch? | [Hosted source guide](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/ccdf1e3d112420cf6eb82c16354a44bd289e0e09/README.md) and [qualification limits](wiki/Project-Status.md) |
| How should I update these pages? | [Documentation maintenance](runbooks/documentation-maintenance.md) |

<details>
<summary>Earlier tours, public readbacks and reading routes · October–November 2026</summary>

## New on the public site — November 23, 2026

| Want to | Go to |
|---|---|
| See what changed this month, with pictures | [Earlier project home: New on the public site](reports/project-home-autumn-2026.md#new-on-the-public-site--november-2026) |
| Check that a change is really live | [Hosting runbook readbacks](runbooks/godaddy-node-hosting.md#public-readback-2026-11-23-third) |
| Read every change in order | [Changelog](../CHANGELOG.md) |
| Know what is still broken or undecided | [Project status](wiki/Project-Status.md#public-site--november-23-2026) |
| Find how the screenshots were made | [README visuals: live site screenshots](brand/readme/README.md#live-site-screenshots--november-23-2026) |

## Reading routes recorded November 11, 2026

| Need | Start here |
|---|---|
| Current repository state and documentation audit | [Currentness review](reports/documentation-currentness-review-20261111.md) |
| Install or verify the repository Explorer | [Installation](installation.md#explorer-site-mirror) |
| Find every Explorer topic and dated implementation note | [Explorer documentation index](../apps/site/source/docs/README.md) |
| Replay a day, inspect a reading, or recover a stalled interval | [Observatory guide](../apps/site/source/docs/observatory-replay.md) |
| Maintain documentation without rewriting history | [Documentation maintenance](runbooks/documentation-maintenance.md) |

The October showcase and historical checkpoints below retain their original
source, media and acceptance scope. The currentness review does not requalify
every domain, release procedure, external URL or deployed application.


<p align="center">
  <a href="../README.md#take-the-tour"><img src="brand/readme/kfm-hero.svg" alt="Kansas Frontier Matrix — Place. Time. Evidence. An illustrated Kansas outline with rivers and a time sweep." width="100%" /></a>
</p>

> **New to KFM?** Start with the illustrated [project home](../README.md): an [illustrated feature tour](../README.md#take-the-tour), [two centuries of time depth](reports/project-home-autumn-2026.md#travel-through-time), [where the data comes from](../README.md#where-the-data-comes-from), and an honest [build status](reports/project-home-autumn-2026.md#build-status-at-a-glance). The pages below are the deeper library behind it.

<table>
  <tr>
    <td width="33%" valign="top"><a href="../apps/site/source/docs/water-flow-paths.md"><picture><source media="(prefers-color-scheme: dark)" srcset="brand/readme/kfm-feature-river-pulse-dark.svg" /><img src="brand/readme/kfm-feature-river-pulse.svg" alt="Illustration of River Pulse streamflow replay." width="100%" /></picture></a><br/><sub><strong>Water</strong> — <a href="../apps/site/source/docs/water-flow-paths.md">flow paths</a> · <a href="runbooks/water-pilot.md">water pilot</a></sub></td>
    <td width="33%" valign="top"><a href="../apps/site/source/docs/underground-explorer.md"><picture><source media="(prefers-color-scheme: dark)" srcset="brand/readme/kfm-feature-underground-dark.svg" /><img src="brand/readme/kfm-feature-underground.svg" alt="Illustration of the Underground 3D cutaway." width="100%" /></picture></a><br/><sub><strong>Underground</strong> — <a href="../apps/site/source/docs/underground-explorer.md">explorer guide</a> · <a href="../apps/site/source/docs/aquifers-groundwater.md">aquifers</a></sub></td>
    <td width="33%" valign="top"><a href="../apps/site/source/docs/history-comparison.md"><picture><source media="(prefers-color-scheme: dark)" srcset="brand/readme/kfm-feature-history-dark.svg" /><img src="brand/readme/kfm-feature-history.svg" alt="Illustration of comparing two years with a swipe divider." width="100%" /></picture></a><br/><sub><strong>History</strong> — <a href="../apps/site/source/docs/history-comparison.md">comparison</a> · <a href="runbooks/free-data-acquisition.md">acquisition</a></sub></td>
  </tr>
  <tr>
    <td width="33%" valign="top"><a href="../apps/site/source/README.md#date-bound-event-observatory"><picture><source media="(prefers-color-scheme: dark)" srcset="brand/readme/kfm-feature-observatory-dark.svg" /><img src="brand/readme/kfm-feature-observatory.svg" alt="Illustration of the Event Observatory radar replay." width="100%" /></picture></a><br/><sub><strong>Events</strong> — <a href="../apps/site/source/README.md#date-bound-event-observatory">observatory</a> · <a href="../apps/site/source/docs/smoke-imagery-bridges.md">smoke &amp; imagery</a></sub></td>
    <td width="33%" valign="top"><a href="../apps/site/source/docs/kansas-reference-layers.md"><picture><source media="(prefers-color-scheme: dark)" srcset="brand/readme/kfm-feature-roads-rail-dark.svg" /><img src="brand/readme/kfm-feature-roads-rail.svg" alt="Illustration of 1918 roads over today's network." width="100%" /></picture></a><br/><sub><strong>Infrastructure</strong> — <a href="../apps/site/source/docs/kansas-reference-layers.md">reference layers</a> · <a href="encyclopedia/chapters/11-settlements-infrastructure.md">settlements</a></sub></td>
    <td width="33%" valign="top"><a href="brand/evidence-drawer-microcopy.md"><picture><source media="(prefers-color-scheme: dark)" srcset="brand/readme/kfm-feature-evidence-drawer-dark.svg" /><img src="brand/readme/kfm-feature-evidence-drawer.svg" alt="Illustration of the Evidence Drawer." width="100%" /></picture></a><br/><sub><strong>Evidence</strong> — <a href="brand/evidence-drawer-microcopy.md">drawer language</a> · <a href="doctrine/trust-membrane.md">trust membrane</a></sub></td>
  </tr>
</table>

> **Tip**
>
> Want the 60-second version? Watch the [animated Explorer walkthrough](../README.md#see-it-in-action), or follow a [guided exploration](../README.md#things-to-try).

<sub>Illustrations, not screenshots or data products — see <a href="brand/readme/README.md">README artwork</a>.</sub>

<a id="practical-reading-routes--2026-10-08"></a>

<a id="explore-the-current-program--october-27-2026"></a>

## Historical program showcase · October 27, 2026

[![Recorded Flint Hills terrain display](brand/readme/kfm-tour-terrain.jpg)](brand/readme/kfm-tour-terrain.webp)

**Start with the map. Follow the source. Check the result.**

[Moving visual tour](wiki/visual-tour.md) · [Public app or monorepo?](../README.md#which-source-should-i-use) ·
[Performed tests](reports/documentation-showcase-qualification-20261027.md) · [Build and contribute](wiki/Getting-Started.md)

The picture is a dated Explorer renderer capture, with a finite animated version on
selection. It is not a live view or measured application performance. Public Node,
monorepo and preserved Sites checks have separate identities; this edition's
qualification record keeps them separate. Earlier routes below retain their dates.

## Scientific investigations · October 29, 2026

Use the [scientific-analysis guide](architecture/scientific-analysis.md) to turn a
map question into a testable study. It connects measurement support, correlated
uncertainty, spatial and temporal holdouts, Bayesian checking, causal reasoning,
inverse problems, and experimental design to four proposed Kansas investigations.
Primary references and existing repository interfaces are identified separately
from proposed analytical capabilities.

## Practical reading routes — 2026-10-21

| I want to… | Start here | Then use |
|---|---|---|
| Understand KFM | [Draft encyclopedia reader guide](encyclopedia/chapters/01-cover.md) | [Domain atlas](encyclopedia/chapters/05-master-domain-atlas.md) |
| Run or edit the public Explorer | [Node source, implementation and local checks](runbooks/godaddy-node-hosting.md#implementation-snapshot-2026-10-21) | [Correct checkout](runbooks/godaddy-node-hosting.md#choose-the-correct-source) |
| Work on the preserved Sites mirror | [Site setup](../apps/site/README.md) | [Repository installation](installation.md) |
| Understand AI and the second PC | [Current provider and placement boundaries](runbooks/godaddy-node-hosting.md#ai-and-second-pc-boundaries) | [Private capture and SQL](runbooks/godaddy-hosted-capture.md) |
| Review aviation work | [FAA intake and remaining holds](runbooks/aviation-intake-20261021.md) | [Public-app implementation snapshot](runbooks/godaddy-node-hosting.md#implementation-snapshot-2026-10-21) |
| Review photos and PDFs | [Local Intake Studio](runbooks/local-intake-studio.md) | [Governed capture handoff](runbooks/local-pc-data-store.md#add-downloaded-maps-pictures-and-documents) |
| Manage local data | [Local-PC store](runbooks/local-pc-data-store.md) | [Bounded acquisition](runbooks/free-data-acquisition.md) |
| Understand map capabilities | [Feature matrix](encyclopedia/chapters/09-master-feature-matrix.md) | [Explorer source guide](../apps/site/source/README.md) |
| Propose a new source or idea | [Intake triage](intake/triage-rules.md) | [Promotion criteria](intake/promotion-criteria.md) |
| Review a documentation change | [Validation plan](encyclopedia/chapters/15-validation-and-acceptance-plan.md) | [PR reliability](runbooks/pr-reliability-guide.md) |

Reading routes were reconciled against `main@91ca0314f0158736f69f953d7973457c19442fde`
and hosted `65d5657536e4c42a7a8ea0772ed12ca0b78bc939` on October 21. The public
application has its own root on `a0-hosted-ai-web-20261017`; `apps/site/source/`
is the separately preserved Sites mirror. The reports below retain their dated
observations. This navigation update does not refresh every child guide or
establish the current Published revision.

The [enrichment inventory and review report](reports/documentation-enrichment-20261008.md) accounts for the initial placeholder scan and validation limits.

The [v213 reconciliation checkpoint](reports/kfm-reconciliation-20261010.md) records the 2026-10-10 Site/local delivery and pending repository review.

The [KFM synchronization checkpoint](reports/kfm-synchronization-20261009.md)
records PC, GitHub, private Site and project-record alignment, recovery and
remaining review limits from 2026-10-09. The [reports index](reports/README.md)
retains the surrounding report history.

The encyclopedia links are draft reference aids; they do not alter the formal lane-placement hold or accepted Directory Rules. Source-specific guides and executable owning roots remain authoritative for their respective facts.

<a id="top"></a>



`docs/` is KFM's canonical human-readable governance and explanation surface. It explains doctrine, decisions, architecture, domain guidance, operations, source use, standards, security, drift, and verification without taking over the machine authority of contracts, schemas, policy, evidence, release objects, or lifecycle data.

> **Important**
>
> **Documentation is part of the working control system, but documentation is not sovereign truth.** A Markdown file, PDF, diagram, badge, pull request, or passing documentation check does not by itself create source authority, evidence closure, policy approval, release state, promotion, publication, or runtime behavior.

</details>

## Quick navigation

- [Purpose and authority](#purpose-and-authority)
- [Adoption and conformance](#adoption-and-conformance)
- [What belongs here](#what-belongs-here)
- [Inputs, outputs, and writers](#inputs-outputs-and-writers)
- [Exposure and sensitivity](#exposure-and-sensitivity)
- [Mutability, retention, and storage](#mutability-retention-and-storage)
- [Validation](#validation)
- [Ownership and review](#ownership-and-review)
- [Governing decisions and adjacent authorities](#governing-decisions-and-adjacent-authorities)
- [Direct-child map](#direct-child-map)
- [Evidence review and triggers](#evidence-review-and-triggers)

## Purpose and authority

| Field | Current contract |
|---|---|
| Root | `docs/` |
| Root class | Canonical governance and authority root |
| Primary responsibility | Human-readable governance, explanation, decision history, operational guidance, source guidance, standards guidance, and documentation lineage |
| Authority owner | Documentation responsibility under the adopted Directory Rules; repository review currently routes to `@bartytime4life` where CODEOWNERS applies |
| Normal consumers | Maintainers, reviewers, stewards, developers, operators, researchers, and other repository documentation |
| Public-path role | Repository-facing documentation only; not a normal data or runtime API |
| Trust posture | Cite or abstain; keep implementation, adoption, review, release, and publication claims bounded by evidence |

The adopted Directory Rules define `docs/` as the human-readable governance and explanation surface. They separate it from `control_plane/`, which projects accepted governance for machines; `contracts/`, which defines meaning; `schemas/`, which defines machine shape; and `policy/`, which decides admissibility.

## Adoption and conformance

**CONFIRMED:** ADR-0029 is accepted and adopts the exact Directory Rules v2 bytes at `docs/doctrine/directory-rules.md`. Under that adopted standard, every canonical root uses the `ROOT_FULL` README profile.

**CONFIRMED:** this file already existed at `docs/README.md`, so this change keeps the same path and upgrades the boundary description in place. No root, authority owner, lifecycle phase, schema home, policy home, release home, or public interface is created by this README.

**NEEDS VERIFICATION:** exhaustive conformance of every nested documentation lane, every external consumer, every historical alias, and independent stewardship is outside this root README's evidence boundary.

## What belongs here

Content belongs under `docs/` when its primary responsibility is to explain something to humans or record a human-readable governance decision. Typical families include:

- accepted and proposed ADRs plus decision history;
- architecture descriptions subordinate to accepted decisions;
- stable doctrine and operating law;
- domain and cross-domain human guidance;
- operational runbooks and maintenance procedures;
- human-readable drift, verification, and governance registers;
- security, threat, incident, and exposure guidance;
- source guidance, attribution notes, and human source catalogs;
- KFM and external standards guidance;
- curated atlases, reports, implementation references, and frozen historical documentation when their lane contract permits them.

### Prohibited authority collapse

The following do **not** belong here as their canonical writable authority merely because documentation describes them:

| Artifact or responsibility | Canonical authority family |
|---|---|
| Machine governance registers and projections | `control_plane/` |
| Semantic object/interface contracts | `contracts/` |
| Machine-valid object shapes | `schemas/` |
| Policy rule source | `policy/` |
| Executable validators, generators, operators, or pipeline code | `tools/`, `pipelines/`, `packages/`, `apps/`, or another execution root selected by role |
| RAW, WORK, QUARANTINE, PROCESSED, CATALOG/TRIPLETS, PUBLISHED data instances | `data/` lifecycle and accountability lanes |
| Receipts and proofs | Their governed `data/` accountability families |
| Release decisions, manifests, correction notices, and rollback cards | `release/` and the adopted release/data accountability families |
| Secrets or private credentials | Never committed to documentation |

> [!CAUTION]
> A document may **reference** any of these families. It must not become a parallel writable copy of their authority. When documentation and current implementation disagree, preserve the disagreement explicitly and route the correction through the owning authority.

## Inputs, outputs, and writers

### Inputs

Documentation may consume and explain:

- accepted doctrine and ADRs;
- current repository files, configs, contracts, schemas, policy, tests, workflows, manifests, and generated artifacts;
- evidence and release state when a claim depends on them;
- source terms, standards, and authoritative external references when currentness matters;
- bounded design lineage such as prior reports, atlases, and implementation plans.

Inputs do not gain authority merely by being cited here. Historical plans and generated prose remain lineage or proposal material unless stronger evidence upgrades them.

### Outputs

The root produces human-readable artifacts such as doctrine, ADRs, architecture notes, runbooks, domain guidance, source guidance, standards profiles, review guidance, reports, and documentation indexes. Machine projections derived from accepted documentation belong in `control_plane/` or another owning machine authority and must preserve their source relationship.

### Permitted writers

Normal writers are reviewed repository changes made by maintainers or authorized automation on feature branches. Writers must preserve stable identity, anchors, metadata, generated/mirror boundaries, and current truth labels where material.

Documentation automation may validate or propose changes. It must not use its own generated prose, metadata, receipt, badge, or pull request as human approval, evidence authority, release authority, or publication authority.

## Exposure and sensitivity

`docs/` is repository-facing and may be publicly readable when the repository is public. Treat that visibility as an exposure boundary.

Do not commit secrets, private endpoints, signed URLs, private personal data, restricted source material, protected exact locations, or other content whose rights or sensitivity posture is unresolved. For living-person, genomic, rare-species, archaeology, infrastructure, land/title, sovereignty, cultural, or harmful-precision material, documentation follows the same fail-closed posture as the rest of KFM: redact, generalize, stage, delay, abstain, deny, or quarantine as appropriate.

A public README may describe that a denial or redaction rule exists without leaking the protected payload or a sensitive reason that itself creates exposure.

## Mutability, retention, and storage

| Property | Rule |
|---|---|
| Physical storage | Tracked Git content unless a child lane declares a governed external or generated relationship |
| Mutability | Reviewed, versioned replacement; append-only history where the document class requires it |
| Retention | Durable for current authority and decision history; superseded material moves only through governed lineage or migration rules |
| Generated content | Edit the canonical source and regenerate; do not hand-edit a verified generated or mirrored output |
| Compatibility | Dual-read/single-write where an accepted migration requires an alias or tombstone |
| Deletion | Requires exact identity, inbound-reference review, migration/retirement evidence when applicable, and Git-recoverable rollback |

`docs/architecture/directory-rules.md` is a specific compatibility surface governed by ADR-0029; it must not evolve into a second Directory Rules authority.

## Validation

Documentation validation is evidence about repository quality, not proof of doctrine, implementation, security, release, or publication.

For changed Markdown, use the smallest repository-native check set that covers the actual delta. Depending on the file, that can include:

- `KFM_META_BLOCK_V2` validation and review-only document-registry comparison;
- Markdown structure, one-H1, heading-order, fence, table, alert, and HTML checks;
- repo-relative link, path, case, and fragment checks;
- stable anchor and inbound-reference checks when headings move;
- generated/mirror synchronization checks;
- documentation graph and stale-reference checks;
- secret, privacy, rights, and sensitivity review;
- repository-specific tests or workflows that directly govern the changed document family.

The `docs-meta-block` workflow is intentionally no-network for its validator path and treats its emitted document-registry delta as review-only. A green result does not mutate the registry or create authority.

### Negative checks

A documentation change should fail or be held when it would:

- create a second writable doctrine, contract, schema, policy, source, registry, release, receipt, or proof authority;
- claim implementation, deployment, review, release, or publication without supporting evidence;
- expose secrets, private data, restricted content, or unsafe precision;
- hand-edit a generated or mirror target instead of its canonical source;
- break a stable identity or known inbound anchor without compatibility handling;
- use an unaccepted governance proposal to authorize dependent structural work.

## Ownership and review

**CONFIRMED repository identity:** `bartytime4life/Kansas-Frontier-Matrix`.

**CONFIRMED named review route:** `@bartytime4life` is the currently verified named owner in accepted ADR-0029. Additional domain, architecture, policy, security, source, release, or documentation reviewers are required when a change crosses their responsibility boundary or significance warrants independent review.

**NEEDS VERIFICATION:** a complete independent documentation-steward roster and every nested lane's current CODEOWNERS route.

Escalate instead of guessing when a documentation change would alter authority, contradict an accepted ADR, change public-path behavior, expose sensitive material, create or retire a canonical lane, or require a destructive migration.

## Governing decisions and adjacent authorities

| Surface | Relationship to `docs/` |
|---|---|
| [`docs/doctrine/directory-rules.md`](doctrine/directory-rules.md) | Adopted placement law through ADR-0029 |
| [`docs/adr/ADR-0029-adopt-directory-governance-standard-v2.md`](adr/ADR-0029-adopt-directory-governance-standard-v2.md) | Accepted adoption decision and migration boundary for Directory Rules v2 |
| [`control_plane/`](../control_plane/README.md) | Machine-readable projection and governance-index root; cannot self-authorize doctrine |
| [`contracts/`](../contracts/README.md) | Semantic meaning authority |
| [`schemas/`](../schemas/README.md) | Machine-shape authority |
| [`policy/`](../policy/README.md) | Admissibility and policy-rule authority |
| [`tests/`](../tests/README.md) | Verification and regression evidence; passing tests are not publication authority |

## Direct-child map

The map below records the **adopted Directory Rules v2 canonical documentation lanes**, not an exhaustive listing of every current file or compatibility surface under `docs/`.

| Documentation area | Responsibility | Markdown files |
| --- | --- | ---: |
| [adr](adr/README.md) | Architecture decisions and decision history | 66 |
| [architecture](architecture/README.md) | System structure subordinate to accepted decisions | 105 |
| [archive](archive/README.md) | Frozen lineage, not current authority | 14 |
| [atlases](atlases/README.md) | Curated atlas collections | 23 |
| [doctrine](doctrine/README.md) | Stable kfm operating and trust law | 17 |
| [domains](domains/README.md) | Human domain guidance | 440 |
| [registers](registers/README.md) | Human-readable drift and verification views | 21 |
| [runbooks](runbooks/README.md) | Operational procedures | 170 |
| [security](security/README.md) | Threat, incident, and exposure guidance | 12 |
| [sources](sources/README.md) | Source guidance and human source catalog | 212 |
| [standards](standards/README.md) | Kfm and external standards guidance | 49 |

Counts include nested Markdown at `fcc5df77`. Other directories with Markdown in this snapshot appear below for discovery. These links confer no authority.

[atlas](atlas/README.md) (3) · [backlog](backlog/README.md) (1) · [brand](brand/README.md) (13) · [dashboards](dashboards/README.md) (40) · [dossiers](dossiers/README.md) (1) · [encyclopedia](encyclopedia/README.md) (21) · [expansion](expansion/README.md) (1) · [focus-mode](focus-mode/README.md) (232) · [governance](governance/README.md) (11) · [governed-ai](governed-ai/README.md) (1) · [intake](intake/README.md) (369) · [policy](policy/README.md) (5) · [prompts](prompts/) (5) · [quality](quality/README.md) (6) · [registry](registry/README.md) (6) · [reports](reports/README.md) (24) · [wiki](wiki/README.md) (21)

> [!NOTE]
> Current repository evidence also contains documentation artifacts and lanes beyond this canonical map. Their presence is implementation evidence, not automatic placement authority. Do not infer that an omitted current child should be deleted or migrated from this README alone; classify it against adopted Directory Rules, current consumers, and any applicable ADR before changing structure.

## Evidence review and triggers

**Reading-route review:** 2026-10-21 against the two source checkpoints above;
current behavior pointers only. No documentation authority or lane status changed.

**Boundary-contract evidence review:** 2026-08-08 against `main@1001a87233e0f23695b6b12e60c654f938e6ffb5`, `docs/README.md` blob `7254b81741822a7f1cfdffa74ee9caece50fbc38`, adopted Directory Rules blob `fd49a0b83e55cef52c1124281f093e263526898d`, and accepted ADR-0029 blob `b01322ef64f8c2b1ecb41de7ef4685b97cfa2a62`.

Re-review this boundary when:

- the `docs/` authority, root class, writer, consumer, exposure, sensitivity, or storage posture changes;
- a governing ADR is accepted or superseded;
- Directory Rules changes;
- CODEOWNERS or documentation validation coverage changes materially;
- a documentation compatibility deadline or tombstone phase arrives;
- drift, security, correction, withdrawal, or rollback affects documentation;
- a new canonical direct-child lane is admitted or an existing one is retired.

## Status

**CONFIRMED:** same-path root README modernization; adopted Directory Rules v2 and ADR-0029 evidence; repository-facing documentation boundary.

**NEEDS VERIFICATION:** exhaustive nested-lane conformance, external consumers, independent stewardship, and any structural migration not explicitly authorized by an accepted decision.

[Back to top](#top)
