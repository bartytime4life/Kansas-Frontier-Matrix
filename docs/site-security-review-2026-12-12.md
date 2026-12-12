# Public site security and reliability review — 2026-12-12

This review produced a focused transport hardening patch and a dependency update.
It covers selected public entry points and trust boundaries, rather than an
exhaustive security certification of KFM or its scientific datasets.

## Source and live-site identity

- Public application: GoDaddy Node composition `urdng3v1vk`.
- Current hosted branch: `a0-hosted-ai-web-20261017`.
- Baseline and live `/api/build` commit: `b36574e9945e88c1385495a3810424cec954bccc`.
- Live application input digest: `sha256:8a93734896a2e02020b6bf563cae8cbe50785e35ee25c7c812f4c787f5e359a2`.
- Monorepo default-branch readback: `b2bb838e253ecf5fc70871c559679e884bd72763`.

The provided monorepo checkout contains unrelated unfinished work. Changes were
made on an isolated branch based on the current hosted source. The monorepo,
preserved `apps/site/source` mirror, and public Node composition are separate
source surfaces. The root monorepo build/test/lint scripts intentionally report
`WORKFLOW_HOLD`; they do not validate this application.

The source audit initially used the stale local tracking revision `b4e1ca9e`.
A fresh remote read and live identity check established `b36574e` as current.
Git comparison confirmed that the affected relay, pipeline and upstream reader
files were identical between those revisions. Remediation uses `b36574e`.

## Findings and changes

| Priority | Finding | Change |
| --- | --- | --- |
| Medium | Enabled worker/pipeline POST handlers buffer bodies before checking signatures. Per-request limits did not bound concurrent buffering. | Share one process-wide budget across route bundles, both relays and the pipeline: at most four body readers and 4 MiB of reserved input. Refuse excess work with HTTP 503 and `Retry-After: 2`. |
| Reliability | Stream cancellation can remain pending after a timeout, and provider HTTP/declared-size failures left unread response bodies. | Stop readers on timeout/disconnect/overflow, cancel without waiting indefinitely for source cleanup, release locks and admission, and abort provider transport on every exit. |
| Low dependency advisory | The existing TypeScript matcher override selected affected `minimatch` 11.0.8. | Pin the same consumer to patched 11.0.10 and update the lockfile and existing compatibility assertion. Legacy minimatch callers retain their callable API. |

The dependency update addresses the maintainer's
[GHSA-3924-r96c-gp9w](https://github.com/isaacs/minimatch/security/advisories/GHSA-3924-r96c-gp9w).
No public KFM exploitation of that dependency was established.

The transport reader enforces declared and actual byte limits, exact declared
length, deadlines and cancellation. The reservation bounds buffered input;
temporary copies, framework buffers and socket buffers are additional allocations.
This protects application memory and provides backpressure, rather than promising
uninterrupted worker availability under every traffic pattern.

On the Node HTTP boundary, canceling an unfinished request stream destroys its
socket. Rejected uploads stop reading immediately and send their error response
with `Connection: close`; stream cancellation follows response completion or
connection loss. A shared asynchronous request context connects the delivery
layer and bundled routes without trusting client headers. A real loopback HTTP
test uses the pinned framework's request/response adapters and keep-alive clients
to verify busy, declared/actual oversize and timeout responses before closure.

Signature verification, nonce replay checks, owner approval, release checks and
disabled-runtime behavior retain their authority. Provider origin allowlists and
manual redirect refusal remain enforced. The pipeline recipe digest is unchanged:
`54a750f45cda9fcf9b092476f7dc30a81cf48d14accbfdf3ed2f7211593af3f2`.

## Live observations

Ordinary read-only requests on December 12 established:

- `www` returns HTTP 308 to the canonical HTTPS apex; the homepage returns 200.
- About, Privacy, science comparison, Data Library, Observatory and Notebook
  return 200. Two sampled stylesheet assets return 200 with CSS content types.
- Responses carry CSP, HSTS, `nosniff`, referrer and browser permission policies.
- The browser rendered the welcome and About pages. A map interaction exceeded
  browser-control deadlines; interactive map acceptance remains unverified.

These observations do not establish every provider's health, mobile performance,
accessibility conformance, scientific validity, or source admission. No load test,
exploit attempt, credential validation, production write or deployment was made.

## Validation

| Check | Result |
| --- | --- |
| Clean production `npm run build`, Node 22.13.1 | Passed, including public asset staging/compression |
| `tsc --noEmit`, Node 22.13.1 | Passed |
| ESLint on all changed code/test files | Passed; full repository lint also passed its existing nine-warning allowance |
| Final full application suite, Node 24.11.1 | **4,666 passed; 27 skipped; 0 failed**, 4,693 tests total |
| Additional built GoDaddy/pipeline HTTP checks, Node 22.13.1 | **22 passed; 0 skipped; 0 failed**, ephemeral loopback listener, authority-bearing services disabled |
| Full `npm audit`, December 12 | **0 known advisories** in the resolved dependency tree |
| Pipeline recipe comparison against unchanged baseline | Identical |
| Authenticated worker/publication round trips and replay refusal | Passed with local synthetic inputs |
| Concurrency, byte limits, timeout, disconnect and provider cleanup regressions | Passed |
| Authored diff whitespace checks | Passed |

The full suite includes the built Node HTTP policy checks. Skipped tests retain
their existing platform/configuration requirements; this run does not establish
their acceptance. Dependency audit results reflect the registry advisory data
available on the review date and are not a guarantee against unknown defects.

The initial full run on Node 22.13.1 exposed unavailable SQLite RTree/FTS5
extensions. The same three test families on an unchanged `b36574e` checkout
reproduced all 19 SQLite failures (7 passes, 19 failures). The already installed
Node 24.11.1 passes the RTree/FTS5 capability check. Its use is limited to test
commands; the machine's default runtime was not changed.

Checks exercise synthetic streams, temporary databases, signed local workers and
loopback HTTP, including unfinished uploads through the actual Node adapters.
They are local evidence, separate from GitHub CI and deployment.

## Delivery and remaining work

This is a source candidate. The live application still serves the baseline
commit. Merge, provider import/publish, deployment health and a fresh public
`/api/build` comparison remain separate delivery steps.

After publication, verify the deployed source identity and normal public routes,
then check representative map, search and export journeys on desktop and mobile.
A broader accessibility/performance review and a framework-compatible stricter
script policy are sensible later slices. Do not remove required hydration or map
capabilities by changing CSP without browser validation.
