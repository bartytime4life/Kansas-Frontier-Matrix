# Capture a live basemap warning

The public capture follows the aircraft journey in
[#5779](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/5779).
It preserves the published page's actual responses and existing diagnostic
trace. It does not deploy, admit data, repair a warning or replace the synthetic
Kansas Sky suite.

~~~mermaid
flowchart LR
  I[Match public application inputs] --> M[Aviation globe]
  M --> K[Explore Kansas Sky]
  K --> F[Select observed aircraft]
  F --> C[Follow → Orbit]
  C --> W[Native wheel → Free map]
  W --> R[375×844 → 1440×900]
  R --> B[Midnight navy]
  B --> V[Verify identity again]
  V --> E[Retain trace, network and screenshots]
~~~

## Open the actual aircraft controls

The source-backed entry URL includes both topic=aviation and topics=aviation,
plus base=aviation-chart, proj=globe and basemapTrace=1. The first parameter
bypasses welcome; the second restores the topic bar's **Explore Kansas Sky**
button. That button enables the parent airspace layer and aircraft layer,
opens their disclosure and focuses the aircraft selector.

The nested Kansas Sky checkbox can be checked while its parent airspace layer
is off. In that state the aircraft selector is not mounted. This explains why
finding that checkbox alone did not complete the November 30 TinyFish journey;
it is not evidence that aircraft selection is absent from the application.

## Run one bounded sequence

Use a clean checkout of the intended hosted composition, Node 22.23.3 and a
non-root Chrome environment with its sandbox enabled. No package installation
or application build is needed for the capture itself.

~~~sh
KFM_PUBLIC_BASEMAP_CAPTURE=1 \
KFM_PUBLIC_BASEMAP_ARTIFACTS=/tmp/kfm-public-basemap-capture \
node tests/public-basemap-capture.mjs
~~~

The explicit opt-in and artifact path are required. Store artifacts outside
the checkout. The origin is fixed to the public KFM site. The runner computes
the checkout's application-input digest and compares the public /api/build
profile, application, digest and input count before navigating and afterward.
A mismatch holds the capture; matching source inputs do not establish build
bytes, deployed Git commit, settings or operational recovery.

The dedicated **Public basemap diagnostic capture** workflow runs for changes
to this capture on hosted-branch PRs and supports manual workflow dispatch
where GitHub makes the workflow available. It uses a disposable profile,
read-only repository permissions, no secrets and no schedule. Every run makes
one sequence with an eight-minute interaction budget and a ten-minute job
limit. Follow the investigation's limit of two sequences/ten minutes; do not
push repeated capture changes without inspecting the preceding evidence.
Ordinary Node tests only exercise local observation/identity boundaries.

## Read the packet

| Observation | What it establishes |
| --- | --- |
| Identity before/after | Public application inputs match the pinned capture checkout. |
| Aircraft option | AAL1179 was present, or a named substitute makes this a different scenario. |
| Follow/Orbit | Pressed camera control and a later native movement event were observed. |
| Wheel | A real Ctrl-wheel reached an unobstructed canvas, a later zoom event occurred, and the camera returned to Free map. |
| Resizes | Both actual viewport sizes and corresponding native resize events were observed; aircraft selection remained. |
| Midnight | The real select change produced a Midnight style-load event and retained the selected aircraft and any earlier first failure. |
| First failure/view | The native event-time record and later conservative view relation; neither proves exact screen coverage or ongoing tile failure. |

The process exits successfully only after every required step and both identity
checks complete. Its outcome is **SEQUENCE_COMPLETED**, not “bug fixed.”
Warnings, page exceptions and console-error counts remain observations even
when the sequence completes. Missing controls, data, identity or diagnostic
capability produce **INCOMPLETE**, a nonzero exit and the available evidence.
AAL1179 absence is recorded; an empty selector is not evidence of no traffic.

The artifact contains capture.json and its SHA-256, per-stage full sanitized
native traces, and PNG screenshots with their digests. The report includes the
first failure, current first-failure view, counters and the last twelve trace
events at each stage. Full stage traces retain the native ring's available
events. Pretty-printed report markers in the job log carry the same JSON and
digest, so the report can be retained after the fourteen-day artifact expires.
Verify the digest after removing GitHub's per-line timestamp prefixes; do not
treat log truncation or a missing end marker as a complete report.

## Coverage limits

Network observation starts before the first page navigation. It records
bounded, sanitized **page-target** events and separate relief, vector, aircraft,
catalog and other lanes. Worker and server-to-provider traffic are not
captured. Request IDs become capture-local numbers; raw URLs, tile coordinates,
headers, bodies and error text are omitted. Cancellations stay separate from
non-cancelled failures. HTTP/CORS status is retained only when actually observed.
The first failure per lane survives history eviction; dropped/unmatched events
and request-map overflow remain explicit.

The native trace already excludes source coordinates and payloads; the exporter
additionally allowlists fields and finite labels. Missing native counters are
invalid, not zero. Its own dropped-event, uncorrelated-tile and collector-error
counts stay separate from the browser network counters. A bounded history may
be incomplete even when all UI steps finish.

Screenshots need visual review. Headless software WebGL is not a hardware or
full-image parity result. Timing agreement does not establish exact network
request-to-map-tile identity, and a clean later view does not explain an earlier
failure. Keep provider transport, HTTP, decode, local renderer, stale-source
and retained-warning alternatives open until the evidence distinguishes them.

This workflow is unrelated to docs/godaddy-hosted-capture.workflow.yml, which
is a source-pipeline scheduler template. Do not activate that scheduler for
this read-only investigation. The loopback-only tests/kansas-sky.browser.mjs
continues to substitute fixture providers and must not target production.
