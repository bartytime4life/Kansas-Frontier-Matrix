<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/reports/deployment-readiness-20261202
title: Deployment evidence and next acceptance steps — December 2, 2026
type: report
version: v1.0
status: dated source and public-readback checkpoint; independent review pending
owners: ["@bartytime4life"]
created: 2026-12-02
updated: 2026-12-02
policy_label: public
current_path: docs/reports/deployment-readiness-20261202.md
owning_root: docs/
responsibility: distinguish deployment surfaces, observed source inputs and the next evidence needed for operational acceptance
truth_posture: CONFIRMED pinned source inventory and bounded public observations; UNKNOWN private Site deployment and operational acceptance; no release authority
related:
  - ../architecture/governed-api/DEPLOYMENT_RULES.md
  - ../runbooks/godaddy-node-hosting.md
  - ../runbooks/water-pilot.md
  - ../../apps/governed-api/README.md
[/KFM_META_BLOCK_V2] -->

# Deployment evidence and next acceptance steps

The public Node application reports application inputs matching the current
hosted source. Its pipeline still reports `setup-pending`, and the three
governed endpoints return HTTP 503. The Python API has a separate local
implementation; the preserved private Site's version history could not be
read through the current Sites connection. These are separate acceptance
tracks, not a single deployment state.

This checkpoint was recorded on **December 2, 2026, at 12:34 p.m. CST
(America/Chicago)**. Public connector reads ran from `18:34:13Z` to
`18:34:18Z`, with cache tolerance set to zero. It is a dated observation,
not a continuously refreshed status page or permission to deploy.

## Select the surface before planning delivery

| Surface | Source and runtime | Evidence in this review | Next useful work |
|---|---|---|---|
| [Public Explorer](https://kansasfrontiermatrix.com) | GoDaddy Node app `urdng3v1vk`; standalone branch `a0-hosted-ai-web-20261017` | Public input digest and file count match a clean checkout of `21fa66ee`; governed reads return 503 | Verify browser assets and same-candidate desktop/mobile/restricted states; diagnose the finite unavailable response and rehearse recovery under [#4418](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/4418) |
| Preserved private Explorer Site | Existing Sites project and its own saved-version/deployment history; retained D1/R2 bindings | Manifest identifies the project; native `get_site` and version-list reads return `NOT_FOUND` through this connection | Restore access to the existing project, then pin its actual deployed version and source; preserve project, URL, audience, bindings and history |
| [Python Governed API](../../apps/governed-api/README.md) | Monorepo `main@e016c8b2`; local WSGI app and optional systemd template | Fifteen versioned reads, three legacy routes, process liveness and bounded logging exist in source | Validate the intended installed service and real consumer/recovery path under [#4416](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/4416) |
| [Compose review image](../../infra/docker/README.md) | Application-free Python image, one loopback service declaration | No application payload, startup command or container health check | Keep it a review/build surface. Application packaging would be a separately reviewed implementation with an explicit target and rollback |

The public Node application uses `/api/governed/v1/*`; the local Python water
family uses `/v1/*`. Similar names do not prove a shared process, store,
candidate, configuration or deployment. The original Site and public Node
composition also retain distinct histories. Do not create another Explorer
or a replacement Vercel deployment to resolve this evidence gap.

## What the public source comparison establishes

The public [build identity endpoint](https://kansasfrontiermatrix.com/api/build)
returned these values, reproduced by
`node scripts/build-identity.mjs --print` in a clean checkout of the exact
[hosted commit](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/21fa66eeae1e0183968ff8d24ee71078880847c8):

| Field | Observed and locally reproduced value |
|---|---|
| Profile | `kfm.godaddy-application-inputs/v1` |
| Application | `urdng3v1vk` |
| Source commit | `21fa66eeae1e0183968ff8d24ee71078880847c8` |
| Checkout state | `CLEAN_CHECKOUT` |
| Input file count | `1607` |
| Input digest | `sha256:c631823bd3c1bde21f6fa67e5b855be05be4e48b020b67dfd587610420bd7fc3` |

This is **application-input parity**. The
[identity implementation](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/21fa66eeae1e0183968ff8d24ee71078880847c8/scripts/build-identity.mjs)
excludes compiled build bytes, generated browser assets, live data, settings,
models and release authority. The endpoint's `sourceCommit` is a reported
source identity, not an independently authenticated deployment attestation.
No provider publish action or actor was inspected in this review.

The [pipeline status](https://kansasfrontiermatrix.com/api/pipeline-status)
returned `{"configured":false,"state":"setup-pending"}`. The connector reported
HTTP 503 for each of:

- [`/api/governed/v1/bootstrap`](https://kansasfrontiermatrix.com/api/governed/v1/bootstrap)
- [`/api/governed/v1/layers`](https://kansasfrontiermatrix.com/api/governed/v1/layers)
- [`/api/governed/v1/evidence`](https://kansasfrontiermatrix.com/api/governed/v1/evidence)

The connector did not expose those error bodies or response headers. Direct
executor reads were denied by the network proxy; the direct identity checker
also could not fetch the site. No network settings were changed. Therefore
this checkpoint does **not** renew the December 1 body/hash observations in
#4418, correlate a request with server logs, establish the cause of the 503s,
or prove safe recovery. `setup-pending` and 503 are observations; causation
between them remains unverified.

## Private Site identity remains unresolved

The hosted source's
[preserved manifest](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/21fa66eeae1e0183968ff8d24ee71078880847c8/.openai/hosting.json)
names `appgprj_6aa0b1c41bc08191bfd86003920f1631`, with `DB` and `BUCKET`
bindings. It is a source reference, not a fresh audience or deployed-version
readback. The Sites connector returned project-not-found for that exact ID.
That response does not prove deletion, a replacement project, or a change to
the historical URL. Resolve account/project access before comparing saved
versions or making a same-Site recovery plan. No source credential, save,
deployment, audience change or storage operation was requested.

## Evidence needed to move acceptance forward

| Track | Evidence already available | Remaining acceptance |
|---|---|---|
| Code candidates | [#6318](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6318), [#6319](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6319) and [#6320](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6320) contain bounded fixes and matched-head checks | Independent review and normal integration; CI alone does not accept a real source or installed system |
| Real water package, [#4415](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/4415) | November 28 `water-readiness-20261128` packet records 193 observations and a HOLD | Retain the original capture/candidate/package IDs, complete rights/evidence/reviewer checks and obtain finite outcomes for that exact candidate; a fresh provider fetch would be a different capture |
| Hosted consumer and recovery, [#4418](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/4418) | Public input parity above; prior synthetic Node/MySQL proof is separately recorded | Same-candidate rendered states, accessibility, restricted/error handling, served-asset identity, operator readback and predecessor recovery; private Sites evidence stays separate |
| Atlas acceptance, [#3396](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/3396) | Existing integration requirements and linked component work | One candidate-bound matrix covering data, API, UI/map, evidence, policy, accessibility, quality/security, observability and correction/rollback; accountable owners and an independent reviewer |
| Retained proof, [#2906](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/2906) and #4415 | Issues identify retained synthetic packets and artifact expiry | Inspect and retain the native packet bytes before the issue-listed **December 14** deadline; existing log results do not substitute for packet inspection |

Keep source data on the owner's PC. Nothing here changes the held real
package's active rows, release decisions or null predecessor. Application
delivery, source admission, independent review and operational acceptance
remain separate decisions. Completing this documentation does not close any
of the linked acceptance issues.

## Reproduce and correct this checkpoint

For source inventory, read
[`main@e016c8b2`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/e016c8b2d793a687b3b3b3576a5ef12b4fd021ac),
especially the [dispatcher](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/e016c8b2d793a687b3b3b3576a5ef12b4fd021ac/apps/governed-api/src/governed_api/main.py),
[local service](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/e016c8b2d793a687b3b3b3576a5ef12b4fd021ac/infra/systemd/kfm-governed-api.service)
and [Compose declaration](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/e016c8b2d793a687b3b3b3576a5ef12b4fd021ac/infra/compose/docker-compose.yml).
No application suite, image build, real-source replay or installed-service test
was run for this documentation checkpoint.

For another public observation, record its time, retrieval method, exact
source comparison, returned fields and unobserved boundaries. Append a new
dated checkpoint when the runtime changes; preserve this one and its authoring
receipt. Correct an inaccurate guide through a reviewed successor with the
same documentation checks. No runtime rollback is implied by a prose change.
