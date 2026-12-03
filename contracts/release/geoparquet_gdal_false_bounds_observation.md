# Can incorrect spatial bounds hide unchanged features?

Status: **PROPOSED / FIXTURE_ONLY** · Profile: `kfm.geoparquet-gdal-false-bounds-observation.v4`

A successful file read does not establish that its spatial statistics describe
its features. This profile changes the first row group's bounds while preserving
every data-page byte. It compares filtered native reads with a full scan of the
actual Point records. The v2 repair arm reads every row of that known malformed
fixture and writes a separate carrier with rebuilt statistics. Both the original
failure and the repair's native results remain visible. GeoParquet **1.1 remains
the default**. Version 4 retains that fixture and the `null-first/` family,
then adds `null-last/`: two Points followed by two null rows. Each family tests
the same mutation and rebuild while keeping empty native bounds distinct from
absent statistics. These are expected invariants; actual native outcomes come
from the retained packet, not this contract.

```mermaid
flowchart TD
  A[Original four Point/null records] --> B[Correct bounds]
  A --> C[No statistics]
  D[Translate the first two Points to 20 and 21 degrees] --> E[Donor footer]
  B --> F[Keep every original data-page byte]
  E --> G[Substitute only the footer]
  F --> G
  G --> H[False bounds: data and statistics disagree]
  B --> I[Full native read and four spatial windows]
  C --> I
  H --> I
  A --> J[Independent full-scan expected identities]
  I --> K{Same records and coordinates?}
  J --> K
  H --> L[Bounds preflight records REJECT]
  H --> R[Full checksum-verified read of every row]
  R --> S[PyArrow writes a new file and recomputes bounds]
  S --> T[Verify exact correct-control bytes and all metadata]
  S --> I
  K --> M[Retain the observed behavior separately from evidence validity]
  L --> M
  T --> M
```

## A bounded eight-byte substitution

All four queried files contain IDs 1–4, their fixed labels, Points `(0, 0)`,
`(1, 1)`, null, and `(-1, 2)`, in two row groups. They use native Geometry with
CRS84 and matching inline metadata. PyArrow **25.0.0** writes uncompressed,
non-dictionary pages with checksums.

| File | First group's declared bounds | First group's actual bounds | Role |
| --- | --- | --- | --- |
| `correct-bounds.parquet` | `[0, 0, 1, 1]` | `[0, 0, 1, 1]` | Positive control |
| `no-statistics.parquet` | Absent | `[0, 0, 1, 1]` | Missing-statistics control |
| `false-bounds.parquet` | `[20, 20, 21, 21]` | `[0, 0, 1, 1]` | Deliberately invalid spatial statistics |
| `rebuilt-bounds.parquet` | `[0, 0, 1, 1]` | `[0, 0, 1, 1]` | Full-read rewrite of the malformed input |
| `translated-donor.parquet` | `[20, 20, 21, 21]` | `[20, 20, 21, 21]` | Retained footer donor; not queried |

The donor has the same schema, metadata, WKB lengths and page layout. Replacing
the correct file's footer with the donor's changes **eight bytes**, all in the
first group's spatial bounds. Inspection requires identical original data
regions, an exact donor footer, identical non-geospatial footer fields and key
metadata, unchanged second-group bounds, and successful page-checksum-verified
full reads. A changed payload, relocated chunk, altered metadata, different
donor layout or truncated footer invalidates the observation.

The independent bounds check records `REJECT` for the false-bounds file because
its declared rectangle does not contain its decoded Points. The native probe
deliberately reads that synthetic file to observe the engine's behavior. This
fixture inspector is not a general carrier-admission validator or a deployed
guard. The malformed input is not evidence of a regression on conforming data,
nor does this profile establish an upstream obligation to detect incorrect
statistics without scanning the data.

## Rebuild from rows, retain the original failure

`rebuild_fixture` accepts only the selected exact synthetic four-record layout.
The original family remains the default. The all-null-first family requires
`null_first=True`; the all-null-last family requires `null_last=True`.
Selecting both flags or supplying a file from another family is rejected.
It reads
the complete malformed file with page checksum verification and no spatial
predicate, then uses PyArrow **25.0.0** to write a new file with native statistics,
the same two-row grouping, uncompressed pages and checksums. Exclusive creation
refuses an existing result or symlink target. The original malformed input stays
intact and remains a negative native-read case.

The rewrite explicitly registers the fixture's GeoArrow WKB extension before
reading. A fresh interpreter otherwise materializes plain binary and loses the
native Geometry annotation on write. A subprocess regression test rebuilds the
retained input without prior fixture generation and requires exact control bytes.

Replay repeats the full-read rewrite in memory and requires:

- exact equality with the recorded rebuilt bytes and the correct control;
- unchanged original data-page bytes, IDs, labels, nulls and WKB coordinates;
- equality of all fixture metadata, including the three provenance values and
  serialized Arrow schema;
- the same Geometry/CRS and row-group layout, with bounds that cover the actual
  decoded points.

The operation does not copy the correct control file. A regression test removes
that control before rebuilding and still requires the exact expected bytes.
Changing rebuilt data, metadata, commands, streams or reported checks invalidates
replay. A native omission from the rebuilt file is retained as a repair failure
and makes the CLI/workflow fail, even when the original malformed observation is
otherwise valid.

This is a bounded repair experiment for three known synthetic files. It is not a
generic repair service or an admission gate. An unknown input still requires
validation of geometry, metadata, provenance, completeness and resource bounds;
rewriting its statistics alone cannot establish correctness or release authority.

## Twenty reads with separate expectations

Each of the four queried carriers runs these five commands once:

| Read | Expected feature IDs from actual data | What it checks |
| --- | --- | --- |
| Full read, no spatial filter | 1, 2, 3, 4 | Native decoding still sees every record, including null geometry |
| Original-group window | 1, 2 | False displaced bounds must not redefine the expected result |
| Unchanged-group window | 4 | The unaffected group remains a positive control |
| All-features window | 1, 2, 4 | Detect partial results that silently omit the first group |
| Donor-window query | None | A selected bounding rectangle need not contain a matching Point |

The full-scan oracle decodes every actual Point and applies inclusive rectangle
containment. It never consults statistics to decide expected feature IDs.
GDAL output must retain the IDs, labels, order, null behavior and coordinates
within **1e-9 degrees**. Boolean substitutions, nonfinite coordinates, extra
features and incomplete identities fail comparison.

Native `PARQUET: selected/total row groups selected` diagnostics are retained
separately. They must be well formed, internally consistent, and bounded by
the actual two groups. The report describes whether they match the declared
bounds. **Differing from invalid bounds is not a failure**: ignoring those
bounds and returning the correct features is a safe fallback. Missing counts
remain `NOT_EXPOSED`; the probe does not infer zero scans, physical I/O or
individual selected group IDs.

## A separate family starts with two null rows

The five files under `source/null-first/` have distinct provenance metadata and
the same IDs and labels as the original family. IDs **1 and 2 have null geometry**;
IDs **3 and 4** are Points `(0, 0)` and `(1, 1)`. The original family and its file
bytes remain unchanged. Only the second group's finite bounds are displaced to
`[20, 20, 21, 21]`; the first group's null bounds and every data-page byte survive.

```mermaid
flowchart LR
  N[Group 0: IDs 1 and 2 are null] --> F[Full read must retain IDs 1 through 4]
  P[Group 1: IDs 3 and 4 are Points] --> F
  P --> Q[Point window must return IDs 3 and 4]
  P --> M[Displace only group 1 bounds]
  M --> R[Read all four rows and rebuild]
  R --> C[Recover exact control bytes including both nulls]
  N -. no scan-count inference .-> Q
```

| First-group state | Native statistics present | Reported bounds | Decoded bounds |
| --- | --- | --- | --- |
| Correct, false, donor and rebuilt controls | Yes | `[null, null, null, null]` | `null`: no Point exists |
| No-statistics control | No | `null`: no statistics object | `null`: no Point exists |

PyArrow 25 reports no geospatial type list for the all-null group. It is not a
zero-area rectangle at the origin, an empty Point geometry, or a missing row
group. A bounds check is vacuously satisfied for that group; it does not establish
anything about the engine's scan behavior.

Each null layout's four queried files has these five native reads. The windows
are identical, but the expected identities follow the actual Point rows:

| Read | Null-first expected IDs | Null-last expected IDs |
| --- | --- | --- |
| Full read, no spatial filter | 1, 2, 3, 4 | 1, 2, 3, 4 |
| Point-group window | 3, 4 | 1, 2 |
| First-point window | 3 | 1 |
| All-features window | 3, 4 | 1, 2 |
| Donor window | None | None |

These checks distinguish a complete full read from a spatial query that excludes
null geometry. A full read that silently loses either null row fails, even if all
non-null Points remain. Native counts remain descriptive: where an all-null
bounds object occurs, `predicted_groups_from_declared_bounds` is `null` for a
spatial query. If a count is exposed, its comparison is `UNDETERMINED`; without a
count it remains `NOT_EXPOSED`. The report neither invents a group selection nor
turns empty bounds into proof of zero physical I/O.

`null_first` contains this family's carriers, mutation, twenty queries, original
qualification and separate repair qualification. Its commands and captured
streams have a `null-first--` prefix, and replay requires the separate read-only
fixture mount. Tampered null counts, substituted families, forged predictions
and changed command/stream bytes invalidate replay.

## A separate family ends with two null rows

The five `source/null-last/` files retain IDs **1 and 2** as Points `(0, 0)`
and `(1, 1)`; IDs **3 and 4 have null geometry**. Distinct source and correction
metadata bind this layout. Only the first group's eight finite-bound bytes are
displaced. The trailing group's all-null bounds, both null rows and every data
page stay unchanged. The rebuilt file must recover the exact correct-control
bytes, including both trailing nulls, even in a fresh interpreter without the
control file available.

The `null_last` packet and `null-last--` command/stream prefixes keep the twenty
reads and their repair qualification separate. Replay rejects family substitution,
wrong mounts, missing null rows, changed streams and forged predictions or
qualifications. The all-null-last group has the same distinction between present
empty bounds and absent statistics as the leading-null group. Its position does
not establish a scan count, group selection or a fallback mechanism.

Both earlier families and all ten of their carrier files remain unchanged.
This third layout adds a bounded observation; its result must be measured by the
native run and must not be inferred from the all-null-first result.

## Reading observed outcomes

| Observed behavior | Qualification meaning |
| --- | --- |
| Correct results, including a full-scan fallback | Bounded result check passes; overall scope remains PARTIAL |
| Exit 0 with missing, extra or incorrect features | FAIL, even if selection counts match the false bounds |
| Exit 1 on the malformed file, no features, unexplained diagnostic | HOLD: refusal is observed, but deliberate statistics rejection is not proved |
| Exit 1 with partial features, or refusal of a positive control | FAIL |
| Deadline, signal or other execution failure | ERROR |
| Changed packet, file, command, deadline, stream or qualification | Evidence validation ERROR |

A green observation workflow requires valid replay **and all five rebuilt-file
queries in each family to pass**. Overall compatibility can still be **FAIL** because the
original malformed file omits records. `repair.qualification` contains only the
five rebuilt-file results and remains **PARTIAL** when they pass, reflecting its
bounded scope. `null_first.repair.qualification` and
`null_last.repair.qualification` each cover five additional rebuilt reads.
An execution error in any family, or failed/unproved rebuilt results in any
family, fails the CLI/workflow. No failed original
result is rewritten as passing interoperability.

## Execution and replay

The existing workflow authenticates the immutable GDAL **3.13.2** image and
hash-locked PyArrow **25.0.0** wheel using the original 1.1/2.0-RC controls.
The packet binds a clean commit/tree and **28 source inputs**, and retains
**60 native reads** across the three false-bounds families. Each command
uses the ordinary feature path, a read-only fixture mount and root filesystem,
unprivileged UID, disabled container network and existing resource limits.
It retains command arguments, exit status, stdout and stderr with a
**60-second deadline**, no retry and partial output on timeout.

```bash
python -m tools.experiments.geoparquet.run_gdal_false_bounds_probe \
  --output /tmp/kfm-gdal-false-bounds
python -m tools.validators.release.validate_geoparquet_gdal_false_bounds_observation \
  --root /tmp/kfm-gdal-false-bounds --emit-log
```

Use a fresh output directory on the supported Docker runner. Replay checks the
actual carrier bytes, eight-byte substitution, full-scan rebuild, oracle, authenticated
controls, exact commands, all streams and computed outcomes. Its distinct
`KFM_GDAL_FALSE_BOUNDS` bundle preserves the complete packet. Unit-test native
streams are synthetic; native execution evidence is retained separately.

The [pinned GDAL reader source](https://github.com/OSGeo/gdal/blob/b40672525acf3f5c4f29d8541aa7dcff1e18eb92/ogr/ogrsf_frmts/parquet/ogrparquetlayer.cpp)
provides implementation context. Source inspection does not replace execution.
The producer, CRS, ordinary pruning and false-bounds packets keep separate
scopes and qualifications. This v4 profile replaces the current false-bounds
execution contract at the same paths. The v1 packet and authoring receipt remain
bound to historical commit `4047d2a14ff986eef73d030c67f534a4e455f47d`; v2 repair
and registration evidence remains at `72d5fea07bed8853ed2cdcd6b77e52e6d9020142`
and `ce92623eb52167c498ac4d27b60639d4305ee7e8` respectively. The preceding v3
profile and its two-family evidence remain replayable at their recorded revisions,
including `31823069a948a712fb37b7d8f6b9d03ed6078761`.

## Remaining scope and recovery

This profile covers one displaced, finite bounding rectangle over two-dimensional
geographic Points. It does not cover inverted/NaN/oversized bounds, false type
statistics, other malformed metadata, projected or Geography false bounds,
empty/wider geometries, other null-group layouts, other engines or production admission.
Producer version/provenance loss and CRS-conflict handling remain separate gaps.
The rebuild does not repair GDAL's writer, establish a 2.0 migration route, or
measure arbitrary-carrier/full-scan performance.

Under accepted ADR-0029, experiment code belongs in `tools/experiments/geoparquet/`,
executable replay in `tools/validators/release/`, shape in
`schemas/contracts/v1/release/`, semantics here and regression tests in
`tests/release/`. Runtime observations stay in the runner artifact directory;
the authoring receipt belongs in `data/receipts/generated/`.

Revert this additive profile and its workflow wiring together to recover the
preceding candidate. Earlier receipts and packets remain immutable at their
recorded commits. Wider acceptance stays in #2907 and #3374.
