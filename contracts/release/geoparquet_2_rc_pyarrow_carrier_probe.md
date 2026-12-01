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
  stable feature identity and WKB, and the 2.0-RC footer exposes the expected
  native logical type; cross-engine and geospatial-pruning proof remain absent.
- `ERROR` — carrier bytes, digests, schema/footer, WKB, CRS, metadata,
  toolchain, declared result, or governance boundaries disagree.

`INTEROPERABLE_CANDIDATE` is not available to this profile.

### Reading failures and recovery

A readable Parquet container is not necessarily a valid carrier for this
profile. Both fixture roles must provide the required `geometry` and
`feature_id` columns and readable `geo` metadata whose `columns.geometry`
entry is an object.

```mermaid
flowchart TD
    M[Validate the manifest] --> P[Read the two Parquet files]
    P --> I[Inspect columns, metadata, identities and WKB]
    P -->|Cannot decode| E[ERROR with CARRIER_UNREADABLE]
    I -->|Cannot inspect the required structure| E
    I -->|A declared value disagrees| D[ERROR with the existing mismatch codes]
    I -->|All fixture checks agree| R[PARTIAL: wider interoperability remains open]
```

| Input or observation | Result | Next action |
|---|---|---|
| Missing required column; missing, invalid UTF-8, invalid JSON or deeply nested `geo`; missing or non-object `columns.geometry` | `ERROR` with `CARRIER_UNREADABLE`; command exits 1 | Preserve the failing bytes and replace or regenerate the synthetic fixture through its producer. |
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
