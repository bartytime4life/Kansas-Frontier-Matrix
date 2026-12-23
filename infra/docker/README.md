# Docker review-image boundary

`infra/docker/` contains a payload-free Governed API review image. It checks a
pinned base image, hash-locked build tooling, bounded OS package repairs, and a
non-root final user. It does not package or start the API or the Explorer Site.

| Path | Role |
|---|---|
| [`Dockerfile.governed-api`](Dockerfile.governed-api) | Digest-pinned Python 3.14 review image with a non-root final user |
| [`governed-api-requirements.lock`](governed-api-requirements.lock) | Hash-locked build dependencies |
| [`.dockerignore`](.dockerignore) | Allowlist for the Docker build context |

The former Explorer Web placeholder Dockerfile and npm overlay were retired with
the old monorepo app. The historical local Site source mirror is documented in the
[v74-derived mirror record](../../apps/site/README.md).

## Validation

The bounded OS upgrade includes `apt` and `libapt-pkg7.0`, with a build-time
minimum of 3.0.4 for each. Debian's [DSA-6607-1](https://lists.debian.org/debian-security-announce/2026/msg00526.html)
fixes CVE-2026-109518 in that trixie version. Both APT acquisition commands use
`Acquire::Retries=0` before the build verifies the installed APT versions:
the [Debian tracker](https://security-tracker.debian.org/tracker/CVE-2026-109518)
identifies nonzero retries as a prerequisite. Signature verification remains
enabled; no unauthenticated-package, insecure-repository or scan exception is
introduced. A transient acquisition failure fails the build instead of retrying.
These package floors are build assertions, not substitutes for the image scan.

The Python 3.14.10 slim-trixie digest is refreshed without changing Python's
version or Debian suite. The install also verifies the Debian trixie floors
for `libpcre2-8-0` (`10.46-1~deb13u3`, [DSA-6530-1](https://security-tracker.debian.org/tracker/DSA-6530-1))
and for `libssl3t64`, `openssl`, and `openssl-provider-legacy`
(`3.5.7-1~deb13u3`, [DSA-6531-1](https://security-tracker.debian.org/tracker/DSA-6531-1)).
These floors reject the preceding security revisions and accept newer Debian
revisions carrying those fixes.

The bounded upgrade also includes `zlib1g`, with a build-time minimum of
`1:1.3.dfsg+really1.3.1-1+deb13u1`. Debian's
[DSA-6613-1](https://lists.debian.org/debian-security-announce/2026/msg00532.html)
fixes CVE-2026-76844 and CVE-2026-85091 in that trixie security update. The floor
uses Debian package ordering, including its epoch and security revision; the
upstream zlib version string alone does not identify a backported fix. A stale
package or unavailable security update fails the build. The Python base digest,
APT signature checks, bootstrap retry restriction, and scan thresholds remain
unchanged.

The bounded upgrade also includes `libzstd1`, with a build-time minimum of
`1.5.7+dfsg-1+deb13u1`. Debian's
[DSA-6657-1](https://lists.debian.org/debian-security-announce/2026/msg00579.html)
fixes [CVE-2026-124851](https://security-tracker.debian.org/tracker/CVE-2026-124851)
in that trixie security update. On 2026-11-26 the newest checked
`python:3.14.10-slim-trixie` digest
(`sha256:22eafb37…`) still ships the vulnerable `1.5.7+dfsg-1`. The floor is a
minimum, not an exact pin, so a later Debian security revision still builds while
a stale package or missing security update fails the build. No Trivy ignore entry
or threshold change was added.

The bounded upgrade also includes the shadow packages `login.defs` and
`passwd`, each with a build-time minimum of `1:4.17.5-0+deb13u1`. That trixie
security revision fixes
[CVE-2026-150246](https://security-tracker.debian.org/tracker/CVE-2026-150246),
which Trivy reported as HIGH on 2026-12-17 against the base's `1:4.17.4-2`. As
with the other floors, a later Debian security revision still builds, while a
stale package or missing security update fails the build. No Trivy ignore entry
or threshold change was added.

Trivy's displayed title is not package-attribution evidence by itself. For the
2026-11-09 findings, its JSON identifies the Debian `zlib1g` package and Debian
Security Tracker source; CVE-2026-76844 has an unrelated webpack title but a zlib
description. Debian lists both CVEs against the old trixie source package and
backports the same upstream fix. CVE-2026-85091's published upstream range starts
at 1.3.1.2, so that narrower non-blocking trigger must not be asserted for 1.3.1
without qualification. These package findings do not establish an attacker path,
application exposure, or exploitation of this payload-free review image.

From the repository root:

```bash
python -m unittest discover --start-directory tests/infra --pattern 'test_*.py' --verbose
docker build --file infra/docker/Dockerfile.governed-api --tag kfm/governed-api:security-scan infra/docker
```

The [`infra-compose-smoke`](../../.github/workflows/infra-compose-smoke.yml)
workflow tests the static Compose boundary and builds the placeholder image.
The [`security`](../../.github/workflows/security.yml) workflow scans that image.
Those checks provide bounded input and image evidence; they do not establish a
running service, deployment, release, or publication.

The pip and ensurepip bootstrap installers are removed after the hash-locked build tools are
installed. Pip's bundled libraries have their own versions; upgrading a
top-level package does not replace those copies. Ensurepip carries another pip
wheel, so uninstalling pip alone does not remove the bootstrap surface. The build asserts that both are
absent and that the retained setuptools, wheel and packaging versions match
the lock. This final image has no installation or application entrypoint.
The build still uses pip for the bounded, hash-verified installation. Removal
applies to the final filesystem view. The pinned base layers remain part of the
image history. The inventory can separately report libraries vendored by
retained packages, such as setuptools' bundled packaging.
The security workflow scans the resulting image for vulnerabilities
and secrets, with fixed HIGH/CRITICAL findings failing the job.

## Retained image inventory

The security job records Docker's built-image ID with `--iidfile` and supplies
that immutable local ID to both the existing vulnerability/secret scan and a
separate CycloneDX inventory. Both use the local Docker image source. The ID is
Docker's content-addressed image/config identity, not a pushed registry manifest
or release digest. The mutable display tag is not the scan subject.

```mermaid
flowchart LR
  A[Checked-out source and build inputs] --> B[Built image ID]
  B --> C[Vulnerability and secret gate]
  B --> D[CycloneDX package inventory]
  C --> E[Recorded scan outcome]
  D --> F[Validate image and source binding]
  E --> F
  F --> G[Four-file diagnostic artifact]
```

[`collect_review_image_evidence.py`](../../tools/ci/collect_review_image_evidence.py)
rejects an image-ID mismatch, missing or duplicate SBOM subject, wrong Trivy
version, empty package inventory, redirected input, changed source bytes, or
unexpected output file. It binds the actual checkout commit/tree and five
source-file SHA-256 hashes, including the workflow, helper and three build
inputs. The checkout must match the triggering GitHub SHA; for a PR that can be
GitHub's synthetic merge, distinct from the advertised PR head.

| Retained file | Contents |
| --- | --- |
| `image-id.txt` | Exact local Docker image ID from the build |
| `sbom.cdx.json` | Trivy 0.73.0 package inventory for that same image |
| `image-evidence.json` | Image/SBOM/source bindings, run identity, declared scan scope and reported step outcome |
| `SHA256SUMS` | Checksums for the three files above |

The artifact is named `review-image-governed-api-<run-id>-<attempt>` and retained
for 14 days. The job also prints a gzip/base64 copy between
`KFM_REVIEW_IMAGE_EVIDENCE_BEGIN` and `KFM_REVIEW_IMAGE_EVIDENCE_END`, allowing
byte replay through a text-only log reader. Verify `SHA256SUMS` after decoding.
The allowlisted packet excludes raw Docker configuration and secret findings.

Inventory and packaging can run after the vulnerability scan fails, retaining
that negative outcome for diagnosis. The original failed step still fails the
job and `security-result`; artifact creation never overrides it. A failed build
cannot produce an inventory. Inventory generation does not perform another
vulnerability or license acceptance check: Trivy's
[CycloneDX mode](https://github.com/aquasecurity/trivy/blob/v0.73.0/docs/guide/supply-chain/sbom.md)
disables security scanning unless scanners are requested explicitly.

The packet is **unsigned CI diagnostics for this payload-free placeholder**.
It does not bind the separately executed CodeQL, dependency-review or Scorecard
results to an application release. License clearance, authenticated provenance,
signature verification and broader #3366 acceptance remain open. Cross-check the
native job/step outcome, run attempt, checkout tree and source hashes before
using the packet; its own reported outcome is not independent authentication.

The [focused regressions](../../tests/ci/test_review_image_evidence.py) exercise
synthetic image/SBOM mismatches, changed source, failure propagation and log
replay without running a container or scanner. The existing full Python workflow
collects them on every PR. Real build and scan validation belongs to GitHub CI.

Revisit these bindings when the build context, image purpose, Trivy version,
scanner scope, workflow inputs or artifact contents change. Reverting the
evidence change restores the prior tag-based scan and removes packet retention;
it does not alter an application deployment or authorize a release.

Rollback reverts the image change and rebuilds the prior pinned review image.
It does not alter an API deployment, the Site or its stored data. Retained
historical scanner results must not be represented as a scan of a newer image.
