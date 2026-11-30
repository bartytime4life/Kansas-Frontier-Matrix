# Reviewed water: hosted browser boundary

The hosted Node control must stop an export as soon as its selection or release
is superseded. A refresh, failed evidence read, expiry or unmount cancels the
whole export. Both export responses must be successful HTTP responses, match the
selected station and reviewed package, and still be approved when the download
is created. A release-shaped error body cannot authorize a download.

The **Reviewed water browser** workflow exercises the built anonymous Node app,
its actual read routes and a new disposable MySQL schema. This is the hosted
composition described in [the Node deployment guide](godaddy-node-preview.md).
The [original private Site boundary](governed-water.md) remains a separate
composition. Neither result establishes a real USGS release or deployment.

```mermaid
flowchart LR
  U[Native Chrome controls] --> A[Built Node read routes]
  A --> G[Signature and projection checks]
  G --> M[(Disposable MySQL)]
  A --> E[Station evidence]
  E --> D[Native JSON download]
  R[Refresh or withdrawal] --> C[Cancel pending export]
```

## What the browser proves

| Transition | Required result |
| --- | --- |
| Synthetic package staged, no active head | No reviewed release; visibility cannot be enabled |
| Synthetic approval committed | Both station features reach the actual map source |
| Select station B using the keyboard | Evidence and downloaded observations contain only B and the same package |
| Hold a real evidence response; withdraw; refresh | The request is cancelled, no second download appears, the map layer is removed |
| Restore the fixture, then corrupt its projection | Recovery preserves selection; corruption withholds data and disables export |
| Restore the original fixture projection | The same selected station and package return |

Every read phase compares row counts and SHA-256 fingerprints for all five
pipeline tables plus a private sentinel table. Setup, commit, withdrawal and
restoration are deliberate fixture writes between those comparisons. Restoration
is a test operation, not a production rollback or approval procedure.

The fixture retains the existing synthetic snapshot bytes and source observation
times. Only synthetic review, release and expiry times move relative to the run.
An ephemeral Ed25519 key signs its test delegation. No operational credentials,
database, upstream capture, live host or approval is used.

## Evidence and reproduction

The workflow checks out the exact PR head, installs the lockfile, builds the app,
then runs the opt-in case in `tests/explorer-startup.browser.mjs`. The MySQL
bootstrap is restricted to the workflow's loopback service port. The app reaches
that service at its inspected Docker bridge address through the existing private
network validation. These guards are not relaxed for the test.

The 14-day `reviewed-water-browser` artifact contains the bounded JSON report,
native download, test output and server log. The report binds its Git commit/tree,
application build identity, 25 source-file hashes, original and instrumented
renderer hashes, browser/runtime versions, actual response bytes, download bytes,
store comparisons and UI states. A digest and numbered base64 chunks in the job
log allow the JSON report to be independently reconstructed. A failed run retains
its partial report with `completed: false`.

Native keyboard input activates real controls; no React handler is invoked by the
test. The existing renderer diagnostics observe the built MapLibre class.
Off-origin traffic is blocked and the basemap is isolated. Governed read requests
continue to the actual Node server; the cancellation case pauses delivery of an
actual server response rather than fabricating its contents.

For the export regressions alone, run:

```sh
node --test tests/governed-water-export-selection.test.mjs
```

On Node 24, `--test-isolation=none` can be used in a restricted local runner.
Native Chrome/MySQL execution belongs in the disposable GitHub CI workflow.
This focused case does not establish independent review, full accessibility,
long-running device performance, private Site/D1/R2 behavior or exact replay of
the separate `water-readiness-20261128` real-USGS recovery packet.
