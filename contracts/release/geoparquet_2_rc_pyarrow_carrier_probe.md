# GeoParquet 2.0 RC PyArrow Carrier Probe

Status: `PROPOSED_INACTIVE / PARTIAL / FIXTURE_ONLY`

Profile: `kfm.geoparquet-2-rc-pyarrow-carrier-probe.v1`

This bounded execution profile creates and inspects two tiny, wholly synthetic
Parquet carriers with exact PyArrow `25.0.0` bytes:

1. a retained GeoParquet `1.1.0` WKB baseline; and
2. a GeoParquet `2.0.0-rc.1` carrier whose root `geometry` column uses the
   Parquet `GEOMETRY` logical type over physical `BYTE_ARRAY` WKB.

The profile proves only one producer/inspector lane. It does not claim GDAL,
DuckDB Spatial, SedonaSpark, SedonaDB, or production interoperability.

## Deterministic input

Four generated feature identities are used with three Point WKB values and one
null. Coordinates are synthetic fixture values and are not Kansas observations,
facilities, parcels, source records, or public claims. Both carriers use two row
groups, no compression, no dictionary encoding, and an inline OGC:CRS84
PROJJSON identity in optional `geo` metadata.

## Finite result

- `PARTIAL` — both actual carriers are generated, digest-bound, readable, retain
  stable feature identity, labels and WKB, and the 2.0-RC footer exposes the expected
  native logical type; cross-engine and geospatial-pruning proof remain absent.
- `ERROR` — carrier bytes, digests, schema/footer, WKB, CRS, metadata,
  toolchain, declared result, or governance boundaries disagree.

`INTEROPERABLE_CANDIDATE` is not available to this profile.

### Reading failures and recovery

A readable Parquet container is not necessarily a valid carrier for this
profile. Both fixture roles must provide the required `geometry`, `feature_id`
and `label` columns and readable `geo` metadata whose `columns.geometry`
entry is an object.

```mermaid
flowchart TD
    M[Validate the manifest] --> P[Read the two Parquet files]
    P --> I[Inspect types, CRS, values and fixture identities]
    P -->|Cannot decode| E[ERROR with CARRIER_UNREADABLE]
    I -->|Cannot inspect the required structure| E
    I -->|A declared value disagrees| D[ERROR with finite mismatch codes]
    I -->|All fixture checks agree| R[PARTIAL: wider interoperability remains open]
```

| Input or observation | Result | Next action |
|---|---|---|
| Missing required column; missing, invalid UTF-8, invalid JSON or deeply nested `geo`; missing or non-object `columns.geometry` | `ERROR` with `CARRIER_UNREADABLE`; command exits 1 | Preserve the failing bytes and replace or regenerate the synthetic fixture through its producer. |
| Inline `geo.primary_column`, geometry `encoding` or `geometry_types` is missing, malformed or disagrees with this fixed Point-WKB fixture | `ERROR` with `GEOMETRY_METADATA_MISMATCH`; command exits 1 | Restore the geometry-column, WKB and Point declarations, then rebind the manifest to the retained carrier bytes. |
| A present `label` column has altered, null, non-string or reordered values | `ERROR` with `LABEL_MISMATCH`; command exits 1 | Restore the labels declared by the fixed fixture, then check both carriers again. |
| A geometry column declares a bounding box that is malformed or misses a fixture point | `ERROR` with `GEOMETRY_BBOX_MISMATCH` | Check the four CRS84 bounds against the three non-null points. The optional box may cross the antimeridian. |
| Feature IDs have a non-integer Arrow type or their values differ from the ordered fixture IDs | `ERROR` with `IDENTITY_MISMATCH` | Restore an integer column containing 1, 2, 3 and 4 in order. |
| `expected_semantics.geometry_wkb_sha256` disagrees with either carrier's ordered geometry hashes or null positions | `ERROR` with `WKB_DIGEST_DECLARATION_MISMATCH`; command exits 1 | Regenerate the manifest from the retained synthetic pair; check the geometry bytes as well as the whole-file digests. |
| Missing, changed or empty `kfm.source` or `kfm.correction_identity` | `ERROR` with `PROVENANCE_METADATA_MISMATCH`; command exits 1 | Regenerate the synthetic pair through its unchanged producer and verify both fixture identities. |
| A digest mismatch followed by an inspection failure | Both findings remain in the sorted, unique reason list | Check the manifest binding as well as the carrier structure. |
| The original valid pair is restored and checked again | `PARTIAL`, with the existing cross-engine and pruning reasons | Continue the separately governed interoperability work. |

The API and command emit finite reason codes for these input failures, without
including file paths, metadata values or exception text. Validation does not
rewrite either carrier or its manifest, retry a failed read, or repair input
automatically. The two four-row files are read serially through their Parquet
file handles, which close before the command exits. Unexpected runtime defects and process-control exceptions remain
exceptions. Restoring the original synthetic bytes tests recovery of this
validator only; it does not prove production-data correction or release rollback.

The [focused regression suite](../../tests/release/test_geoparquet_2_rc_pyarrow_carriers.py)
uses actual Parquet files for both roles and checks the API, command output,
input preservation and a subsequent valid read.

For these two fixed carriers, inline `geo` metadata must name `geometry` as
`primary_column`, declare that column's `encoding` as `WKB`, and give
`geometry_types` as `["Point"]`. Matching file digests and copied footer
declarations cannot make a nonexistent primary column, a different encoding
or a Polygon declaration agree with the actual Point WKB. Missing, null,
empty or incorrectly typed declarations also fail this fixed-fixture check.
Unrelated optional metadata remains allowed. Prior digest/declaration findings
remain visible, and restoring the original pair returns `PARTIAL` in the same
process. This checks the known fixture declarations; it is not a general
GeoParquet schema validator or a rule for arbitrary mixed or unknown geometry.

The four labels must match the manifest's schema-constrained
`expected_semantics.labels` in feature order. A fresh carrier digest and a
matching footer declaration do not make changed labels acceptable. Label
findings are retained alongside prior digest/declaration findings. This checks
the two fixed synthetic carriers; it does not establish arbitrary non-geometry
column equivalence or broader producer-consumer interoperability.

The ordered `expected_semantics.geometry_wkb_sha256` list must match SHA-256
digests recomputed from each carrier's actual WKB values. A null geometry uses
JSON `null`, not a string or the hash of empty bytes. Changed hashes, reordered
hashes and misplaced nulls produce `WKB_DIGEST_DECLARATION_MISMATCH`, even when
the whole-file digests and footer declarations agree. Both carriers are checked.
The independent fixed-WKB comparison remains: changing geometry and updating its
declared hashes together still produces `WKB_MISMATCH`. Existing digest and
declaration findings are retained. This verifies byte agreement for the two
synthetic fixtures; it does not authenticate a real source or establish
equivalence between different encodings of the same geometry.

The fixed source and correction metadata must also retain their original
values. A fresh digest or a preserved `kfm.synthetic=true` marker cannot
substitute for those identities:

| Metadata key | GeoParquet 1.1 control | GeoParquet 2.0-RC fixture |
|---|---|---|
| `kfm.source` | `fixture-only:no-source` | `fixture-only:no-source` |
| `kfm.correction_identity` | `synthetic-geoparquet-1.1-crs-v2` | `synthetic-geoparquet-carriers-v1` |

Provenance findings remain alongside prior digest/declaration findings.
Unrelated extra metadata does not invalidate the pair. This is a comparison
of the two known fixture identities, not arbitrary metadata equivalence,
authentication of a real source, or a repair of GDAL's separately observed
provenance loss. The original producer and carrier bytes remain unchanged.

### Native type and CRS agreement

The RC carrier must expose the structured Parquet `Geometry` type. Finding
the word `Geometry` somewhere in its display string is insufficient: a
`Geography` column can contain that word in its CRS text. Unsupported native
types return `RC_GEOMETRY_LOGICAL_TYPE_MISSING`.

For a native `Geometry` column, the probe also compares its declared CRS
identity with this fixture's required `OGC:CRS84` identity. It reads the native
`crs` property, including a PROJJSON object encoded as a JSON string. An omitted
native property uses Parquet's `OGC:CRS84` default. The two inline `geo` CRS
identities must still satisfy their existing checks; an inline CRS84 declaration
cannot override a conflicting or unknown native identity.

| Native declaration with inline CRS84 metadata | Result |
|---|---|
| `Geometry`, native CRS84 identity or omitted native CRS property | Remains eligible for `PARTIAL`. |
| `Geometry`, native `EPSG:3857`, unknown identity or malformed CRS object | `ERROR / CRS_SEMANTIC_CONFLICT`. |
| `Geography`, including CRS text containing `Geometry` | `ERROR / RC_GEOMETRY_LOGICAL_TYPE_MISSING`. |
| Native CRS conflict together with a stale manifest digest | CRS and prior digest/declaration findings remain visible. |

The same finite findings reach the CLI with exit 1 and no input/path diagnostics.
This compares declared identities in the bounded fixture; it does not resolve
arbitrary CRS definitions, authenticate their full semantics or axes, transform
coordinates, prove Arrow-extension metadata equivalence, or repair GDAL's
separately observed conflict acceptance. The generator, original carriers and
GeoParquet 1.1 default retain their bytes and existing scope.

## Exact package boundary

The execution workflow uses Python `3.12` and the PyPI manylinux x86-64 wheel
`pyarrow-25.0.0-cp312-cp312-manylinux_2_28_x86_64.whl` with SHA-256
`5d1dbf24e151042f2fa3c129563f65d66674128868496fb008c4272b16bdf778`.
The hash authenticates only that downloaded wheel in the declared hosted-runner
lane. It does not authenticate GDAL, DuckDB, Sedona, containers, or transitive
production artifacts.

## Explicit HOLDs

- GDAL producer/consumer execution;
- DuckDB Spatial extension integrity and query/pruning behavior;
- SedonaSpark and SedonaDB execution as distinct surfaces;
- Parquet-native geospatial row-group statistics and pruning correctness;
- projected/geographic CRS round trips beyond this one OGC:CRS84 fixture;
- GEOGRAPHY logical-type behavior;
- malformed/truncated carrier coverage outside focused negative tests;
- independent human review; and
- adoption, migration, release, deployment, publication, or public use.

## Rollback

Before merge, close the draft pull request. After an authorized merge, revert
the carrier family, workflow, tests, lock, generated receipt, and committed
synthetic bytes. No source or external-system cleanup is required.
