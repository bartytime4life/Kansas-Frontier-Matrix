<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/tools-pmtiles-native-consumer
title: Independent PMTiles and MVT consumer probe
type: readme
version: v1.2.0
status: proposed; experimental; synthetic; no-release
owner: "@bartytime4life — repository review route; independent interoperability review pending"
created: 2026-12-02
updated: 2026-12-02
owning_root: tools/
responsibility: Explain native reads of fixed synthetic PMTiles/MVT bytes and disposable gzip and one-leaf variants.
policy_label: public; synthetic; non-authoritative
truth_posture: "CONFIRMED local GDAL 3.10.3 observation; native GDAL 3.13.2 candidate execution requires workflow evidence; broader interoperability remains PARTIAL"
[/KFM_META_BLOCK_V2] -->

# Independent PMTiles and MVT consumer probe

The existing [browser fixtures](../../../packages/maplibre/tests/browser-fixture/pmtiles-archives.json)
already exercise PMTiles 4.5.0 and the MapLibre renderer's MVT decoder. This
experiment reads those **same committed bytes** through GDAL's PMTiles/MVT
drivers, then repacks the base into gzip and one-leaf controls with the same
decoded payloads.
It adds an independent engine observation for issue #3374, without
changing fixtures, production readers, carrier defaults or release authority.

```mermaid
flowchart LR
    F[Hash-verified existing PMTiles bytes] --> J[Existing JavaScript reader and renderer]
    F --> G[Independent GDAL reader]
    F --> C[Disposable gzip and one-leaf variants; isolated member faults]
    C --> G
    G --> I[MVT IDs and typed properties]
    G --> P[Projected coordinates and CRS]
    G --> D[Driver diagnostics and read completion]
    M[Disposable malformed and changed-coordinate controls] --> G
    I --> R[Separate observations and same-process recovery]
    P --> R
    D --> R
    R --> H[PARTIAL interoperability; review remains]
```

## What is compared

The fixed manifest and all four source archives must match their SHA-256
digests before GDAL runs. Base and replacement each contain three synthetic
Points at zoom zero, with MVT extent 4,096; the empty archive has no tile.
These are invented markers with no source measurements or private locations.

**The empty fixture tests reader tolerance, not format conformance.** Its root
directory encodes zero entries (`00`), while [PMTiles v3 section 4.2](https://github.com/protomaps/PMTiles/blob/8b8ddea4dbff1b0104cf2bebf2f7ff35c91b41d5/spec/v3/spec.md#42-encoding)
requires the entry count to be greater than zero. Both tested readers accept
these bytes, but that behavior does not make the archive conforming. Zero
header tile counts also mean *unknown*, not proof of a conforming empty archive.
The report calls this group `three_decoded_controls` and records this limit;
consumer success is not a reason to weaken the production header validator.

| Observation | Required behavior |
|---|---|
| Archive identity | Exact committed bytes, unchanged after inspection |
| Layer and feature count | One `markers` layer; three, three and zero features |
| MVT identity | Preserve `mvt_id` values: base 101/202/909; replacement 202/303/919 |
| Properties | Preserve revision strings and the Boolean `synthetic` value |
| Geometry and CRS | Point geometry in EPSG:3857, data-axis order `[1, 2]` |
| Coordinates | Independently compute Web-Mercator coordinates from fixed integer tile coordinates, within 0.0000001 metre |
| Recovery | Re-read the valid base after the negative controls; reproduce the initial observation |

**GDAL's feature ID is not the MVT feature ID.** The report retains both. GDAL
exposes the original MVT ID in the `mvt_id` property and assigns its own local
feature ID; comparing the local ID directly with the MVT ID would falsely
report lost identity.

## Why an empty iterator is insufficient

| Control | Expected observation |
|---|---|
| Tolerated empty fixture (zero-entry root; nonconforming) | Successful decode, zero features, no driver diagnostics |
| Bad magic / truncated header | Read error |
| Truncated tile / malformed protobuf | Read error or driver diagnostics; never a successful empty control |
| One changed Point coordinate | Successful format decoding with exactly one semantic coordinate mismatch |

Preliminary GDAL 3.10.3 reads with OGR exceptions disabled returned empty
iterators and driver failures for the two damaged-tile controls. The probe
explicitly enables GDAL and OGR exceptions and also retains numeric driver
diagnostics. Its damaged-tile reads return errors; a zero feature count alone
cannot establish success. The native pinned version records its own result;
an expected rejection is a successful negative test, not positive carrier
qualification.

The coordinate mutation changes one byte of the first Point's MoveTo argument,
shifting x from 1,920 to 1,921 without changing the archive length. This separates
format readability from content equality. Original and derived inputs remain
unchanged during inspection.

## Gzip member boundaries

PMTiles v3 has separate [internal and tile compression fields](https://github.com/protomaps/PMTiles/blob/8b8ddea4dbff1b0104cf2bebf2f7ff35c91b41d5/spec/v3/spec.md#33-compression).
Internal compression applies to the root directory, metadata and leaf
directories; tile compression applies to tile payloads. The gzip enum is `0x02`.
The nine gzip cases below have one root entry and no leaf directory.

| Derived control | Internal compression | Tile compression | Expected native observation |
|---|---|---|---|
| `gzip-internal` | Gzip root and metadata | None | Same features, properties, CRS and coordinates as base |
| `gzip-tile` | None | Gzip | Same semantics as base |
| `gzip-both` | Gzip root and metadata | Gzip | Same semantics as base |
| Root CRC change / truncated trailer | Gzip; root damaged | Gzip | Error or diagnostic; no successful semantic match |
| Metadata CRC change / truncated trailer | Gzip; metadata damaged | Gzip | Error or diagnostic; no successful semantic match |
| Tile CRC change / truncated trailer | Gzip | Gzip; tile damaged | Error or diagnostic; no successful semantic match |

Each negative changes exactly one member: either one CRC byte or removal of
the last four trailer bytes. Header offsets, section lengths and the root's
stored tile length are recomputed, including for truncated members. This keeps
the malformed gzip stream distinct from an accidentally broken archive layout.
Python's gzip reader separately checks each retained member; exactly the
declared damaged section must fail. GDAL records its own read and diagnostic
outcome. Neither observation is inferred from the other.

The three positive controls preserve the complete decompressed metadata and
MVT payload. Tests independently decode the root varints and check stored
lengths, compression flags and non-overlapping sections. Their native results
must equal the original base observation, apart from the archive filename.
After all gzip and leaf cases, the same process rereads the unchanged base.

Gzip uses compression level nine, no filename and a zero timestamp. Repacking
twice on the same toolchain must reproduce the bytes. **Identical deflate bytes
across different zlib versions are not promised.** The report retains Python,
build/runtime zlib versions, compressed/decoded member hashes and exact carrier
hashes. Compare the original payloads and native semantics separately from
the compressed-byte identities.

Local GDAL 3.10.3 preserves all three positive controls and rejects all six
damaged streams. All eight original observations remain unchanged. This is a
bounded observation; the pinned native workflow must supply its own evidence.
The existing JavaScript/browser lane has not been extended to these new gzip
variants, and these results do not establish general compression conformance.

## One leaf-directory level

Six additional cases route the same tile through one leaf. Under the
[directory-entry rules](https://github.com/protomaps/PMTiles/blob/8b8ddea4dbff1b0104cf2bebf2f7ff35c91b41d5/spec/v3/spec.md#41-directory-entries),
a root entry with run length zero points into the leaf section. Its length is
the **stored leaf length**, and its offset is relative to that section. The
leaf's tile entry has run length one and a tile-relative offset of zero.
Internal compression applies to each leaf independently.

```mermaid
flowchart LR
    R[Root: tile ID 0; run 0] -->|leaf-relative offset 0; stored leaf length| L[Leaf: tile ID 0; run 1]
    L -->|tile-relative offset 0; stored tile length| T[Original z0 MVT payload]
```

| Derived case | Internal compression | Tile compression | Required observation |
|---|---|---|---|
| `leaf-uncompressed` | None | None | Same complete native observation as base, except filename |
| `leaf-internal-gzip` | Gzip root, metadata and leaf | None | Same observation as base |
| `leaf-tile-gzip` | None | Gzip | Same observation as base |
| `leaf-both-gzip` | Gzip root, metadata and leaf | Gzip | Same observation as base |
| `leaf-gzip-crc` | Gzip; only leaf CRC damaged | Gzip | Leaf member fails independently; native error or diagnostics |
| `leaf-gzip-truncated` | Gzip; only leaf trailer truncated | Gzip | Leaf member fails independently; native error or diagnostics |

The root pointer uses the actual stored leaf length even after truncation;
metadata, other members and their section bounds remain valid. Independent
tests decode both directories, check positive lengths and relative offsets,
and compare the complete decompressed metadata and MVT payload with the base.
The three header tile counts remain one. A damaged leaf must never become a
successful semantic match; the unchanged base must still recover afterward.

Local GDAL 3.10.3 preserves all four controls and rejects both damaged leaves.
All eight original and nine gzip observations and their bytes remain unchanged.
The report adds `leaf_cases` and three checks, for 13 checks total. The pinned
native workflow supplies its own engine observation. This covers one leaf
containing one tile, with either no compression or a single gzip member per
section; multiple leaves and mixed tile/leaf root entries remain untested.

## Run and replay

```sh
python3 tools/experiments/pmtiles/native_probe.py --output /tmp/new-pmtiles-probe
python3 -m unittest discover -s tests/release -p test_pmtiles_native_probe.py -v
```

Output must be new or empty and outside the repository and input directory.
For independent replay, `--fixtures` accepts a directory containing the five
original hash-verified files; the exact source contract cannot be substituted.
Use `--require-version 3.13.2` only with the pinned native environment. Tests
explicitly skip native cases when GDAL is absent; a skip is not a pass.

The [dedicated workflow](../../../.github/workflows/pmtiles-native-probe.yml)
reuses the existing immutable [GDAL 3.13.2 image pin](../geoparquet/run_gdal_3_13_2_consumer_probe.py).
It verifies the Linux/amd64 image identity and actual engine version, then runs
without network, with read-only source mounts and bounded resources. Source
hashes, actual carrier bytes and results are retained in a checksum-bound log
packet and a 14-day artifact. A clean-checkout gate prevents source writes.
The report stays `PARTIAL` with `authority:NONE` even when all checks pass.

## Placement, limits and rollback

`tools/` owns the experiment, `tests/release/` its synthetic checks, `.github/`
native execution and `data/receipts/generated/` authoring accountability.
The existing browser-fixture lane remains the sole source of these fixtures.
Temporary QA outputs are not canonical proof, manifest, catalog or release
records. This bounded child follows the existing experimental tooling pattern;
it does not graduate the broader experiment family or create an authority root.

Coverage is limited to these uncompressed and single-member-gzip, zoom-zero
Point archives, with a direct root entry or one leaf. Lines, polygons, other
zooms, multiple leaves, mixed tile/leaf roots,
other compression methods, concatenated members, wider
malformed inputs, actual HTTP/cache behavior, production source semantics,
independent human review and release acceptance remain open. The existing
JavaScript tests are separate evidence; this workflow does not re-run a browser.

On failure, retain the report and exact toolchain, inspect format diagnostics
separately from geometry/property differences, and rerun the unchanged valid
control. Revert this experiment, its tests, workflow and authoring receipt to
remove it. No data migration, source activation or deployment is involved.
