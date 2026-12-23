# What does pinned GDAL actually write?

Status: **PROPOSED / FIXTURE_ONLY** · Profile: `kfm.geoparquet-gdal-producer-observation.v1`

A command can successfully rewrite a geometry column while changing its format
version or losing provenance. This probe measures those outcomes separately for
GDAL **3.13.2**, using the two existing four-row PyArrow **25.0.0** carriers.
GeoParquet **1.1.0 remains the KFM default**. This profile cannot qualify a
GeoParquet 2.0 producer or the wider interoperability matrix.

```mermaid
flowchart LR
  A[1.1 control + 2.0 RC carrier] --> B[Authenticated GDAL 3.13.2]
  B --> C[NO: legacy geometry]
  B --> D[YES: native geometry + geo metadata]
  B --> E[ONLY: native geometry without geo metadata]
  C --> F[Inspect all six actual Parquet footers]
  D --> F
  E --> F
  F --> G[Compare IDs, labels, nulls, WKB, CRS and provenance]
  G --> H[GDAL native readback]
  H --> I[Retain observations and compatibility failures separately]
```

## The three output modes are different

The pinned [writer implementation](https://github.com/OSGeo/gdal/blob/b40672525acf3f5c4f29d8541aa7dcff1e18eb92/ogr/ogrsf_frmts/parquet/ogrparquetwriterlayer.cpp)
and [driver options](https://github.com/OSGeo/gdal/blob/b40672525acf3f5c4f29d8541aa7dcff1e18eb92/doc/source/drivers/vector/parquet.rst)
declare the following behavior. Each execution must still inspect the actual
output bytes; this table is not an execution result.

| `USE_PARQUET_GEO_TYPES` | Expected physical / logical type | Expected `geo` metadata | Does this establish a 2.0 RC writer? |
| --- | --- | --- | --- |
| `NO` | `BYTE_ARRAY` / no native geometry annotation | `version: 1.1.0` | No |
| `YES` | `BYTE_ARRAY` / native `Geometry` | `version: 1.1.0` | No; native types alone do not change the declared version |
| `ONLY` | `BYTE_ARRAY` / native `Geometry` | Absent | No; native Parquet without `geo` is not conformant GeoParquet 2.0 |

The [pinned GeoParquet specification](https://github.com/opengeospatial/geoparquet/blob/0c7fab74cf1177e2fe61df8eb7fcd1813b73e4aa/format-specs/geoparquet.md)
requires the `geo` key and a matching version. It explicitly distinguishes
readable native geospatial Parquet from conformant GeoParquet. The probe does
not override the writer's metadata, relabel 1.1 output, or restore lost keys.

## What is measured

Both inputs are rewritten in all three modes: **six output files**, each with
four records and two requested row groups. Fixed options use WKB, no compression
and no covering bbox. The independent PyArrow inspection checks:

- actual footer physical/logical type, native CRS and inline CRS;
- IDs, labels, Point coordinates, null geometry, WKB digests and row-group shape;
- actual `geo` metadata and whether its version survives the rewrite; and
- every source `kfm.*` metadata value, including synthetic source and correction
  identity. Missing or changed values are **FAIL**, even when geometry survives.

GDAL then reads each output back to GeoJSON through an OGC:CRS84 transform. The
packet retains both command lines, exit status and hashed stdout/stderr. A new
validator recomputes every case from actual carriers and readback bytes; changed
files, hashes, commands, modes, status claims or governance flags are rejected.

The native/default CRS is authoritative. This fixture expects CRS84 and rejects
projected or conflicting declarations. Synthetic unit coverage of that rejection
does **not** claim execution of the wider projected/conflicting-CRS engine matrix.

## Exact tools and execution boundary

The [existing consumer profile](geoparquet_2_rc_gdal_consumer_probe.md) runs first
against freshly generated and validated carriers. It authenticates the same
immutable OSGeo image index
`sha256:6960891693c3463b8e2b498a915c7c9b10eeb93f155d5be14c2e3ffbede9fbb1`,
selects `linux/amd64`, verifies GDAL 3.13.2 and reads both original carriers.
The producer uses that exact image reference. PyArrow's existing hash-locked
25.0.0 wheel remains unchanged.

Every container runs without network, capabilities or privilege escalation,
with a read-only filesystem and source mount. Writes use one dedicated output
mount owned by the unprivileged runner UID; no permission relaxation is needed.
Producer writes and readbacks have a 60-second subprocess deadline. A timeout
retains partial stdout/stderr and fails that command without retry. The reused
consumer bootstrap retains its existing image-acquisition timeouts and the
20-minute workflow limit. Only image transport acquisition is retried.

The packet binds the clean Git commit/tree and thirteen workflow, contract,
schema, runner, validator, test and installer inputs. CI retains actual binary
carriers, image logs and reports for 14 days. A checksum-bound compressed log
bundle also permits independent retrieval and replay of those bytes. A digest
is an integrity binding, not a signed attestation or reviewer acceptance.

## Reading the result

| Field | Meaning |
| --- | --- |
| Validator `PASS` | Retained observations match the actual files and declared commands |
| Qualification `FAIL` | A measured rewrite loses metadata, changes the format version, or fails a value/type/CRS/readback check |
| Qualification `HOLD` | No measured loss, but this bounded route still does not qualify a 2.0 producer |
| Validator `ERROR` / failed command | Missing, malformed or contradictory evidence; no compatibility claim |

**A green observation workflow can retain a compatibility FAIL.** Its summary
prints the qualification outcome and failed checks. This preserves useful
negative evidence without confusing the probe's correctness with the writer's
fitness for migration. There is no successful adoption outcome in this profile.

On a supported unprivileged Docker runner, after installing the repository's
`project-test` and `geoparquet-pyarrow-25` profiles:

```bash
python -m tools.experiments.geoparquet.generate_pyarrow_25_carriers --output /tmp/kfm-gdal-source
python -m tools.experiments.geoparquet.run_gdal_3_13_2_producer_probe \
  --source /tmp/kfm-gdal-source --output /tmp/kfm-gdal-producer
python -m tools.validators.release.validate_geoparquet_gdal_producer_observation \
  --source /tmp/kfm-gdal-source --output /tmp/kfm-gdal-producer --emit-log
```

Use a fresh output path and a clean checkout. The runner refuses to overwrite
prior producer observations. Local Docker unavailability is not grounds to
relax the sandbox; the dedicated GitHub workflow provides the native lane.

## Still open

The separate [CRS and spherical Geography reader profile](geoparquet_gdal_crs_observation.md)
in the same workflow records projected/native CRS authority, conflict rejection,
unknown-CRS transformation refusal and spherical edge metadata. Its results are
separate from this six-write packet and must be bound to the same tested head.

Wider projected/conflicting CRS coverage, geodesic calculations, other GEOGRAPHY
algorithms, malformed-carrier matrices,
geospatial pruning, DuckDB, SedonaSpark and SedonaDB remain unexecuted by this
profile. Provenance restoration or rejection during migration needs an explicit
design; this probe does not invent that policy. Issue #2907 and the wider #3374
work remain open. No release, source admission, publication or deployment state
changes.

Rollback removes this additive profile, schema, runner, validator, tests,
workflow and authoring receipt together. Existing consumer evidence and the 1.1
default remain independently available.
