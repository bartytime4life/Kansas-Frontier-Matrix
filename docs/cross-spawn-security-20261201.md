<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/cross-spawn-security-20261201
title: Cross-spawn Windows dependency repair
type: implementation-note
version: v0.1
status: proposed; repository-candidate; human-review-pending
owners: ["@bartytime4life — repository review route; independent acceptance pending"]
created: 2026-12-01
updated: 2026-12-01
policy_label: public-doc; dependency-review; no-release-authority
owning_root: apps/
responsibility: Explain the bounded cross-spawn dependency repair, platform regressions and compatibility limits.
truth_posture: CONFIRMED lockfile and local regression evidence; native CI belongs to its exact run; deployment unverified
related:
  - ../package-lock.json
  - ../tests/cross-spawn-security.test.mjs
[/KFM_META_BLOCK_V2] -->

# Cross-spawn Windows dependency repair

Both Explorer dependency graphs resolved
`eslint 9.39.4 → cross-spawn ^7.0.6 → 7.0.6`.
[GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m)
affects that version when untrusted arguments reach a batch command through
Windows `cmd.exe`. The version match is confirmed; a remotely reachable
application exploit has not been established.

The [lockfile](../package-lock.json) now selects official **7.1.2** within
ESLint's existing range. The manifest, overrides, package dependencies and
unrelated lock entries remain unchanged. Only this package's version, registry
tarball URL and integrity hash change. npm's incidental optional-platform
removals were excluded and the resulting complete lock installed successfully.

## Why 7.1.2

The [7.1.0 release](https://github.com/moxystudio/node-cross-spawn/releases/tag/v7.1.0)
introduced the security fix. [7.1.2](https://github.com/moxystudio/node-cross-spawn/releases/tag/v7.1.2),
published November 29, also restores the correct batch-file directory for
commands resolved through PATH. It includes the intervening quoted-command
and trailing-whitespace handling. The package still supports Node >=8;
the application requires Node >=22.13.0. Repository Dependabot cooldowns
explicitly exclude security updates.

```mermaid
flowchart LR
    A[ESLint's locked dependency] --> B{Command kind}
    B -->|Native executable| C[Preserve direct arguments]
    B -->|Windows batch file| D[Resolve path and quote arguments]
    D --> E[Disable delayed expansion]
    E --> F[Reject CR and LF]
    F --> G[Forward literal arguments]
```

ESLint's inspected consumers include its environment-information commands,
`--init`, MCP startup and the configuration inspector. The inspector forwards
configuration flags to `npx`; a public HTTP route to this tooling was not found
in this bounded assessment. The mirror classifies ESLint as development tooling.
The separate hosted Node composition declares it in dependencies, so its lock
must be repaired independently.

## Verification and compatibility

The [regression suite](../tests/cross-spawn-security.test.mjs) resolves
`cross-spawn` through **ESLint**, rather than assuming a top-level package is
the affected copy.

| Check | What it establishes |
| --- | --- |
| Installed parser with modeled Windows filesystem lookup | Actual parser/escaping code preserves balanced batch quoting, neutralizes percent expansion, disables delayed expansion and rejects CR/LF. The lookup model is not a Windows runtime. |
| Quoted names, trailing dots/spaces/tabs and PATH resolution | Alternate command spellings retain batch handling; PATH commands keep their resolved directory. |
| Ordinary native executable round trip | Empty strings, spaces, quotes, backslashes, shell metacharacters, Unicode and embedded line breaks remain literal on the direct-executable path. |
| Native Windows batch forwarding | Real `cmd.exe` runs a temporary argument-echo fixture, synchronously and asynchronously, by absolute path and through PATH. |
| Native Windows negative cases | CR/LF is rejected before execution; quoted/trailing-name variants cannot execute the embedded harmless echo. Lookup failures remain failures. |

Local Node 24.19.0 execution passes five checks and explicitly skips the two
Windows-only checks on Linux. The same final suite against installed 7.0.6
fails three parser checks while the two controls pass.

The main repository permits Linux CI runners only; its existing Site build,
lint, typecheck and test lane remains unchanged. The separate hosted composition
adds a focused Windows job on Node 22.23.3, installing its complete lock without
lifecycle scripts. `KFM_REQUIRE_NATIVE_WINDOWS=1` makes accidental execution on
another platform fail rather than silently skip. The shared test and dependency
bytes are compared explicitly; that shared-library evidence does not establish
native Windows acceptance of the complete Site mirror. Consult the exact PR
job result before claiming native Windows success.

## Boundaries and recovery

Windows callers that previously supplied line breaks to batch files now receive
a synchronous `TypeError`; direct executable arguments keep their prior values.
Batch files that use unquoted `%~1` remain unsafe, and explicit
`options.shell` delegates shell semantics to Node. This repair does not claim
to make either use safe.

The main mirror starts at `6135abbee6d072595fab503d640a365c725d48bb`;
its successor receipt preserves the existing Site identity, historical overlays,
262 withheld paths and pending review. The hosted composition starts separately
at `e24015e022fd617b6a8b5c5079a01a909d95ea90`. Neither graph replaces the other.
An installed or deployed environment still needs its own version verification.

Rollback should restore the dependency lock and its tests/documentation together,
and reconcile the mirror selector/receipt when applicable. Restoring 7.0.6
restores the known affected version; prefer a reviewed forward correction.
Historical receipts remain immutable. This candidate does not dismiss an alert,
change repository settings, admit source data or deploy an application.
