# Browser files kept from earlier builds: how much room is left (2026-11-22)

## Preload only final build assets — 2026-12-03

Opening the Terrain lab could request a missing `record-lab-*.js` file even
though the production build succeeded. With the pinned Vite 8.2.4 and
`@vitejs/plugin-rsc` 0.5.26, the RSC manifest collected dependencies before
Vite removed empty JavaScript placeholders created during CSS extraction.
React then emitted a module preload for a file that was never written.

`scripts/rsc-manifest-order.mjs` runs the existing RSC manifest hook in
`generateBundle`'s `post` phase, after Vite's CSS cleanup. It retains the
original handler and options. The manifest therefore includes the final
JavaScript graph and extracted styles. No retained assets are removed.

```mermaid
flowchart LR
    C[Extract CSS] --> R[Remove empty JavaScript placeholders]
    R --> M[Collect RSC preload dependencies]
    M --> V[Verify scripts and styles exist in client output]
```

The compatibility hook fails the build if its expected upstream plugin or
handler disappears. When upgrading Vite or the RSC plugin, review this hook
and remove it once the upstream manifest runs after CSS cleanup. Verify a
production build with:

```sh
npm run build
node --test tests/rsc-asset-manifest.test.mjs
```

The regression checks every referenced script and stylesheet in
`dist/client`, and checks that record lab client references keep their CSS.
The same tests run in the ordinary Node suite. Local build and browser checks
do not establish the deployed source or authorize GoDaddy publication.

## Keep durable runtime files out of client builds — 2026-12-03

The client build copies normal public resources and previously staged hashed
browser assets, including compressed variants. It filters the durable
`public/assets` directory by the same filename rule used for staging and copies
only regular files. Runtime caches and operator files keep their durable paths.
Newly emitted files take precedence in the build directory so staging can
detect a conflict with a retained filename.

An upgrade can start with older `dist/client/assets` output that already
contains copies of durable runtime entries. The prebuild recovery step skips
out-of-scope entries only when a same-name regular file or directory of the
same kind exists in durable storage. It still validates the browser files.
Fresh-build staging continues to reject unexpected entries. The existing
capacity limits and immutable-content checks apply, and staging retains the
historical browser files used by older tabs and rollback builds.

A disposable production build reproduced `CLIENT_ASSET_NAME_UNSAFE` by placing
synthetic files in the archive and terrain cache directories. The repaired
build completed starting from that failed output, copied the previous browser
file, and excluded 16 MiB of synthetic cache payload from its client output.
That measurement describes the fixture. Hosted cache contents and GoDaddy
publication require separate verification. Revert the build change to restore
the prior copy behavior.

## GoDaddy recovery guidance — 2026-12-01

The recovery candidate raises the entry allowance from **4,096 to 8,192** and
keeps the **256 MiB combined byte ceiling** and **64 MiB per-file ceiling**.
This provides temporary headroom while retaining every existing asset. It is
not a retention policy, a measurement of host memory, or proof of successful
GoDaddy publication. The exact inventory in the failed host build is unknown.
A previously served `/api/build` snapshot reported 4,026 entries and
143,874,968 bytes; that is an older build-start measurement, not the current
inventory or the count that triggered this failure.

Staging checks raw `dist/client/assets` entry count before skipping source maps,
then checks accepted assets and generated compressed siblings. It also checks
the union of retained `public/assets` entries and new candidate names before
retaining a file. Existing names count once in that union; all retained entries
count toward its entry allowance. Raising only the count allowance does not
bypass the byte, immutable-content, filename, or link checks.

Capacity errors keep their existing error message and now include the checked
scope, observed quantity, and limit on stderr, for example:

```text
CLIENT_ASSET_COUNT_LIMIT {"scope":"dist/client/assets","observed":8193,"limit":8192}
```

From the actual hosted application root, while builds and staging are idle,
use a provider-supported shell to inspect both folders without changing files:

```sh
node scripts/stage-public-client-assets.mjs --inventory
node --input-type=module <<'NODE'
import { readdir } from 'node:fs/promises';
console.log(JSON.stringify({
  scope: 'dist/client/assets',
  entries: (await readdir('dist/client/assets')).length,
}));
NODE
```

The first command inventories retained entries and bytes; the second reports
the raw source count, including source maps. Neither predicts the next build's
complete candidate union. If hosted execution is unavailable, leave its
inventory unverified. Capture the failing scope/count and exact source revision
before retrying a reviewed candidate.

Do not remove `public/assets` wholesale: it can also hold archive or terrain
caches, besides assets needed by open tabs and rollback builds. Do not delete
online compressed variants. This recovery performs no cleanup. The 4,096-entry
examples, estimates, and development-folder cleanup below are historical
observations, not current GoDaddy recovery instructions. Hosted build completion,
served identity, and browser asset loading still require separate verification.

## Original 4,096-entry limit — 2026-11-22

Every build stages its browser scripts and styles into `public/assets`
(`scripts/stage-public-client-assets.mjs`) and never removes one, so that a page opened before
a publish can still load its scripts after it. The framework then copies `public/assets` back
into the build's own output. Staging checks both the emitted build and its combined retained
set against **4,096 entries** or **256 MiB**:

```
Error: CLIENT_ASSET_COUNT_LIMIT
```

A build that stops there does not publish. Because nothing is pruned, each publish moves the
host closer to that point, and nothing outside the host can list the folder to see how close it
is.

This was met on 2026-11-22 in a development checkout that had been built about 200 times since
2026-11-13: 4,097 entries and 168 MB, 201 versions of the main page script among them. Clearing
the two ignored folders (`dist/` and `public/assets/`) let it build again. CI is not affected,
because it builds in a fresh checkout.

## What is known about the public host

The host keeps the folder between publishes. On 2026-11-22, 291 script and style files from
builds made since 2026-11-13 were still served by the public site, 32 versions of the main page
script among them. With their compressed copies that is at least 845 entries and 34 MB. Publishes
made before 2026-11-13 are not in that count, so the true figures are higher by an unknown
amount.

At the rate seen in those builds (about 26 entries a publish) the entry limit is somewhere
between roughly 60 and 125 publishes away. That is an estimate from a lower bound, not a
measurement.

## What changed

The build now records how much of each limit was used when it started, in the identity file it
already writes, so `/api/build` shows it:

```json
"retainedClientAssets": { "entries": 1912, "bytes": 81234567, "entryLimit": 4096, "byteLimit": 268435456 }
```

- Counts only. No file name is published.
- The build log prints the same line: `Browser files kept from earlier builds: 1912 of 4096
  entries, 77 of 256 MB`.
- The figures are from the start of the build, before its own new files are added. One publish
  adds at most a few hundred entries.
- `sourceDigest`, `sourceFileCount`, `--print` and `--verify` are unchanged: the comparable
  identity still covers application inputs only. The field is absent when the folder is absent
  or empty, as in CI.

## What it does not do

It does not prune anything and does not raise a limit. After the next publish the real numbers
will be on `/api/build`. Then the choice is between removing files that no build since some
date has used (which needs a reliable record of what each build used), raising the limits, or
clearing the folder at a quiet hour and accepting that pages left open across that publish must
reload.

## Inspect a checkout before reviewing cleanup

From the hosted application root, run this while the build and staging processes are idle.

```sh
node scripts/stage-public-client-assets.mjs --inventory
```

The command inventories `public/assets` without writing to the checkout. It reports the current
entry and byte counts, compression variants whose same-name uncompressed file is absent, and
temporary files named by the staging process. Unrecognized entries and links are counted.
Candidate names appear only in the command output. A candidate requires review against active
and rollback releases before disposal. Ordinary hashed files, including files from earlier
builds, remain outside the candidate list.

## Refuse a known over-capacity candidate before retaining it — 2026-12-02

The original staging loop bounded only the emitted files. A small build could
therefore append to an almost-full retained directory and cross a limit. Staging
now counts the union of the candidate filenames and all retained entries before
it appends any new retained file. Existing filenames count once, and generated
Brotli/gzip siblings are included in the candidate set.

```mermaid
flowchart TD
    B[Validate emitted files and generate compressed siblings] --> I[Read retained entries and file sizes]
    I --> U[Count retained entries plus new candidate names]
    U --> C{Within both limits?}
    C -->|No| H[Stop with the existing capacity error]
    C -->|Yes| S[Verify immutable names and stage new files]
    H --> R[Inventory and review capacity before retrying]
```

| Situation | Staging result |
|---|---|
| 4,095 retained entries plus two new names | `CLIENT_ASSET_COUNT_LIMIT`; neither new file is retained |
| Retained regular files plus new files exceed 256 MiB | `CLIENT_ASSET_BYTE_LIMIT`; the retained directory is unchanged |
| The final union reaches a limit exactly | Allowed; an identical retry reuses the same files |
| One script fits but its compressed siblings would cross the entry limit | Refused before any of that build's files are retained |

All retained entries count toward the entry limit. All retained regular files,
including unrecognized files and staging temporaries, count toward the byte
limit; links are not followed. Existing immutable-content and link checks still
apply. A rejected compressed candidate may have generated siblings in
`dist/client/assets`; it adds no files to `public/assets`.

This is a capacity snapshot, not a transaction lock. Serialize builds and
cleanup against the same directory; a second writer can invalidate a preflight.
The `/api/build` field remains a measurement from build start, not current
post-staging headroom. Obtain the read-only inventory above before deciding how
to recover capacity. Staging never prunes older assets or raises either limit.

## Tests

`tests/build-identity.test.mjs` checks the counts, that the limits equal the ones the staging
step enforces, that no file name is written, and that `--print` is unchanged.
`tests/build-identity-http.test.mjs` accepts the field on `/api/build` only with these four
positive integers.
`tests/public-client-assets.test.mjs` checks that the inventory distinguishes paired variants
from candidates, refuses a linked inventory directory, and leaves the files intact. It also
reproduces the retained-count, retained-byte and compressed-sibling overflow cases, verifies
no retained writes on rejection, and exercises exact-boundary retries and recovery. Byte-limit
fixtures use sparse temporary files; no production assets are removed by these tests.

## Observe candidate union without staging — 2026-12-05

While the hosted application's staging/build processes are idle, after a reviewed candidate's emitted assets (including any generated transport siblings) are already present, run:

```sh
node scripts/stage-public-client-assets.mjs --forecast
```

This is a read-only projection of the observed `dist/client/assets` set plus retained `public/assets`; it does not create either directory, generate compressed variants, stage, prune or publish. It counts source-map entries against the raw source directory limit but excludes them from the union. Regular retained bytes include unrelated files; every retained entry counts. Same-name candidate/retained files must have identical length and digest. A link, type mismatch or differing immutable bytes is a conflict. All reported values are counts, not public file names. A `HOLD` result returns exit 1 for projected count/byte overflow or immutable conflicts; a malformed or unsafe candidate refuses as the existing staging path does. `OBSERVED_FIT_ONLY` is not authorization or proof of future fit: `compressionSimulated:false`, `cleanupAllowed:false`, `applyAllowed:false`. Run only with idle writers, because this is not a transaction lock. An observed candidate can omit later emissions, source-side compression, static resources elsewhere in `public`, active/rollback manifests or physical/transient disk usage. Do not treat the forecast as a retention policy or a signed release decision.

The normal build path is unchanged. Exercise the exact-boundary, immutable conflict, unknown retained entry, no-write and missing-directory fixtures using `node --test tests/public-client-assets.test.mjs`. Revert the isolated forecast change to remove this optional observation command; no retained files or settings need rollback.
