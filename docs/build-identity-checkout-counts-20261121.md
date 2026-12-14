# Build identity: verify the published inputs, then read the checkout counts

Introduced 2026-11-21. Counter classification updated 2026-11-29.

Use the **application digest and file count** to compare the public Node application with a
tested checkout. Use `worktreeChanges` to understand which kinds of checkout entries Git
reported during the build. The counters alone cannot establish which source is published.

The current Node destination is GoDaddy application `urdng3v1vk`. Keep its evidence separate
from the original private Sites project; see the [hosting record](godaddy-node-preview.md)
for the destination and preservation boundaries.

## Verify a tested commit

Start in a clean, isolated checkout of the exact hosted-source commit that passed the required
checks. Record these results before comparing with the public site:

```sh
git rev-parse HEAD
git status --short
node scripts/build-identity.mjs --print
node scripts/build-identity.mjs --verify https://kansasfrontiermatrix.com
```

The local status must be empty, and `--print` must report `CLEAN_CHECKOUT` with `sourceCommit`
equal to the expected commit. An ignored application input or an index flag can hide a change
from Git's status, so empty status alone is insufficient. Record the local digest, file count,
commit, comparison result and observation time together. Both script commands leave the
generated build metadata untouched.

```mermaid
flowchart TD
    A[Exact tested hosted-source commit] --> B[Clean isolated checkout]
    B --> C[Print identity and confirm commit binding]
    C --> D[Verify public application digest and file count]
    D -->|Match| E[Continue live and recovery acceptance]
    D -->|Differ| F[Identify the source actually published]
    D -->|Unavailable or invalid| G[Resolve the missing identity evidence]
```

| Result | What it establishes | Next action |
| --- | --- | --- |
| `APPLICATION_INPUTS_MATCH` | The public digest and file count match the local application inputs. | Retain this evidence with the tested commit; complete the issue's live and recovery checks. |
| `APPLICATION_INPUTS_DIFFER` | At least one of those values differs. The command exits unsuccessfully. | Identify the observed version before using it as acceptance evidence for the candidate. |
| Connection, response or validation error | No valid comparison was obtained. The command exits unsuccessfully. | Resolve access or identity delivery and repeat the comparison. |

The verifier compares the **local inputs**, even if the local checkout is dirty. The clean
checkout and commit-binding checks above are therefore required to attribute a match to a
tested commit. The public `sourceCommit` can be null while its inputs match that clean checkout:
an unrelated host entry can make the host's whole checkout dirty.

A match covers application source inputs only. Built browser modules, live providers, settings,
model files, private stores and release approval need their own evidence. This check does not
publish or authorize a release.

## Check the declared commit separately

Use the following read-only command from the clean checkout of the tested
revision when a digest alone is insufficient. It reads the same public build
response once and leaves the generated metadata untouched.

```sh
node scripts/build-identity.mjs --verify-commit https://kansasfrontiermatrix.com
```

| Outcome | Exit | Interpretation |
| --- | --- | --- |
| `DECLARED_COMMIT_MATCH` | 0 | The file counts and input digests agree. Both checkouts declare the same valid commit and a clean state. |
| `DECLARED_COMMITS_DIFFER` | 1 | The application inputs agree, but the clean commit IDs differ. Documentation-only changes can produce this result. |
| `DECLARED_COMMIT_UNVERIFIED` | 1 | The inputs agree but at least one commit is missing, malformed or inconsistent with a clean checkout. |
| `APPLICATION_INPUTS_DIFFER` | 1 | Input digest or count differs, even if the commit IDs agree. |

The JSON includes the input outcome, both file counts and digests, and a
commit ID or `null` for each side. Invalid or unavailable input evidence
still exits unsuccessfully. An extra untracked file outside the input set
can leave the digest unchanged while making commit attribution impossible.
Keep that distinction visible. Do not infer a commit, delete host files or
change a release gate to obtain a match.

The public endpoint is a self-report. Keep separate evidence for Preview
and Published deployment IDs, the HTML and emitted assets served to the
browser, rollback continuity, provider data and owner approval. The original
`--verify` command continues to compare application inputs alone.

## Read the four counters

When `git status` in the build's checkout is not empty, the identity carries this field, for
example:

```json
{
  "worktreeChanges": { "trackedInputs": 0, "trackedOther": 0, "untrackedInputs": 0, "untrackedOther": 1 }
}
```

| Count | Meaning |
| --- | --- |
| `trackedInputs` | Tracked or staged changes affecting application input paths, including deletions and renames into or out of scope. |
| `trackedOther` | Tracked or staged changes outside the input scope, such as documentation, tests or generated outputs. |
| `untrackedInputs` | Untracked input files, or collapsed directories containing actual application inputs. |
| `untrackedOther` | Untracked files outside the input scope, or collapsed directories containing no application inputs. |

These are **Git entry counts**, not file counts. Git reports a wholly new directory as one
entry and a rename as one entry. The build log prints the same four counts.

| Example Git entry | Classification | Why |
| --- | --- | --- |
| Input moved from `app/page.tsx` to `docs/page.tsx` | One `trackedInputs` entry | Removing the original input changes the application, even though the destination is outside its scope. |
| New `worker/` directory containing two input files | One `untrackedInputs` entry | The directory contains observed inputs; Git collapses it into one entry. |
| New directory containing only hidden files, Python bytecode caches or excluded browser assets | One `untrackedOther` entry | None of its contents enter the application digest. |

The counter correction uses the inputs already observed for the digest to classify collapsed
directories. It examines both ends of a rename, and only the destination of a copy because the
original remains in place. The examples above are illustrative paths, never host readback.

Zero input-change counts do not prove a digest match. Git may ignore an input or hide tracked
edits through `assume-unchanged` or `skip-worktree`; the byte comparison remains authoritative.

## What it does not do

- It publishes **no path or file name**. `/api/build` is public, and a host's stray file names
  are not application identity.
- Counter classification does not change the identity profile, digest algorithm, input scope,
  commit-binding rules or `--verify` comparison. Editing the script itself changes the source
  digest just like any other application input.
- The field is absent on a clean checkout, when Git is unavailable, and when the only
  difference is one that `git status` cannot see (the `assume-unchanged` and `skip-worktree`
  cases, which already report `WORKTREE_MODIFIED`).

## Historical observation

The 2026-11-21 record followed public observations on 2026-10-19, 2026-11-01 and 2026-11-19:
`WORKTREE_MODIFIED` and a null commit appeared even when the public digest and file count
matched a clean checkout. A rebuild over an existing build at `804132d1` remained
`CLEAN_CHECKOUT`. That historical test did not identify the host's changed entry and does not
establish the identity of a later publication. Naming a host entry still needs access to
`git status` on that host.

<a id="december-14-readback"></a>

## December 14 readback

At approximately 13:06 UTC on 2026-12-14, [the public build record](https://kansasfrontiermatrix.com/api/build)
for `urdng3v1vk` reported a null commit and `WORKTREE_MODIFIED`. Git reported
one `untrackedOther` entry and zero in each other category. The table records
that observation and clean comparisons. All rows had 1,559 application inputs.

| Source | SHA-256 of application inputs |
| --- | --- |
| Public record and clean merges #6462, #6463, #6464 | `1fc453908d36733a07965d5be9fe768409dc6e49d16e7abf5f5158c913851cb2` |
| [#6472 merge, 2d2de35f](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/49292412958/job/151662983389) | `7b6b929ee4c32e0d9b54ff75b3dbac530dc683ecf352d99b319e9edf3d81c970` |
| [#6473 merge, b4b8b064](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/49292458637/job/151663142003) | `a7575d96dcdaf47d7f59f9160c2997b529631d42125a12a1e902da5092cca9a4` |

**Why the digest differs.** Running `--print` at each of 11 consecutive
first-parent merges from #6461 through #6473 found three matches.
[Only tests changed](https://github.com/bartytime4life/Kansas-Frontier-Matrix/compare/90612d1798d0b4296ab9ced63db38db65c45a7ac...5f0b25bd1c73c8824b3ba8d9e58c0776c4b9cd5e)
between the first and last match. The first later divergence was #6466,
which changed `scripts/local-data/warm.mjs`. The [seven subsequent merges after #6464](https://github.com/bartytime4life/Kansas-Frontier-Matrix/compare/5f0b25bd1c73c8824b3ba8d9e58c0776c4b9cd5e...b4b8b064e715edc463e5bc841378466758e6e1a0)
changed 10 files under `app/` and five under `scripts/`. Even the verifier
itself counts. No unique published commit can be inferred from the match.

**Why the commit is absent.** In a disposable checkout of `5f0b25bd` with
Node 24.24.0, both a fresh build and a repeat build reported `CLEAN_CHECKOUT`.
The repeat retained 573 assets totaling 13,851,110 bytes, the same totals
as the public record. Adding one synthetic, untracked text file at the
repository root and rerunning the identity writer reproduced every public
field. Removing only that fixture restored the clean SHA with the same digest.
This isolates the commit check. It cannot identify the host entry or prove
which browser bytes were served.

**Resolve the remaining uncertainty.** Record the provider's Published
revision and build time separately from Preview and branch HEAD. If the
original build checkout is available, inspect `git status --porcelain=v1 --untracked-files=normal`
privately there at the identity step. Expand a collapsed directory with
`--untracked-files=all` only in the private console. Keep names out of
public logs. Compare a fresh isolated build of the recorded revision with
the public declaration before changing anything. Never discard unknown
files or relax the commit check. Keep release approval on HOLD until the
candidate, delivery, recovery and required signed checks are verified.

## Tests

[Identity tests](../tests/build-identity.test.mjs) exercise real Git checkouts: unrelated host
entries, mixed changes, renames across the input boundary, new application roots, excluded-only
directories and changes hidden from Git status. They also check that private fixture names
never appear in the published identity. The [built HTTP tests](../tests/build-identity-http.test.mjs)
check the served identity and accept the field only with `WORKTREE_MODIFIED` and these four
non-negative counts.
