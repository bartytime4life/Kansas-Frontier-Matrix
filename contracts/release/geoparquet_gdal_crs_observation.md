# Which CRS does the reader actually use?

Status: **PROPOSED / FIXTURE_ONLY** · Profile: `kfm.geoparquet-gdal-crs-observation.v1`

Two CRS declarations can disagree while a map still displays plausible points.
This profile measures which declaration pinned GDAL 3.13.2 uses, whether it
rejects a conflict, and how it handles unknown CRS and spherical `GEOGRAPHY`.
It extends the [producer observation workflow](geoparquet_gdal_producer_observation.md)
with a separate byte-bound reader packet. GeoParquet **1.1 remains the default**.

```mermaid
flowchart TD
  A[Actual Parquet footer] --> B[Native CRS and logical type]
  A --> C[Inline geo metadata]
  B --> D{Declarations agree?}
  C --> D
  D -->|No| E[Invalid conflict fixture: measure rejection]
  D -->|Yes| F[Read and transform to CRS84]
  D -->|CRS unknown| G[Require transformation refusal]
  F --> H[Compare fixed coordinates and nulls]
  E --> I[Retain raw result and failure separately]
  G --> I
  H --> I
```

## Six bounded cases

Every carrier has four fixed Point/null records and two row groups. The
projected points use independent Web Mercator equations for a 6,378,137 m
sphere. Successful transformations must recover `(0,0)`, `(1,1)`, null and
`(-1,2)` within **1e-9 degrees**, with exact IDs and labels.

| Carrier | Native declaration | Inline declaration | Measured behavior |
| --- | --- | --- | --- |
| Projected authority | `Geometry`, `EPSG:3857` | Matching complete PROJJSON | Native CRS recognition and numeric reprojection |
| Projected PROJJSON | `Geometry`, complete native PROJJSON | Matching complete PROJJSON | Read the inline native representation, not only an authority string |
| Native-only projected | `Geometry`, `EPSG:3857` | No `geo` metadata | Native Parquet read; this file is not called conformant GeoParquet |
| Conflicting projected | `Geometry`, `EPSG:3857` | CRS84 | Mark input invalid and measure explicit rejection; correct coordinates alone cannot pass this case |
| Unknown CRS | `Geometry`, `srid:0` | `crs: null` | Preserve unknown status and refuse a CRS84 transformation |
| Spherical Geography | `Geography`, default CRS84, spherical algorithm | Matching CRS84 | Decode values and expose native `EDGES=SPHERICAL` metadata |

The conflict fixture is intentionally invalid and is sent directly to the raw
reader only in this isolated diagnostic. Its preflight posture remains
`INVALID_CRS_CONFLICT`; a successful read cannot admit it. A reader that respects
native CRS but silently accepts the contradiction gets a conflict-rejection
**FAIL**. An explicit CRS-conflict rejection is supported by the test oracle.
Container failure, timeout or an unrelated error cannot count as rejection.

The unknown-CRS case deliberately uses plausible longitude/latitude numbers.
Their appearance does not establish a coordinate system. Returning the expected
numbers still fails if the reader silently assumes a CRS instead of refusing
the requested transformation.

A qualifying refusal must leave the layer CRS unknown, return exit code 1,
report the missing source CRS, and emit no features. The pinned reader's exact
`crs not found: EPSG:0` diagnostic is also recognized: it attempts an EPSG lookup
for `srid:0`. This proves refusal with a null layer CRS, not general support for
local SRIDs. Empty GeoJSON output is allowed; partial features, unrelated CRS
lookup errors and malformed output fail the rejection check.

`GEOGRAPHY` coverage is limited to the actual native annotation, decoded
coordinates/null and GDAL's reported spherical edge metadata. Point decoding
does not prove geodesic distances, interpolation, antimeridian handling or the
other Geography algorithms.

## Evidence and execution

The workflow first regenerates the original 1.1 and 2.0 RC controls and runs the
existing pinned [GDAL consumer bootstrap](geoparquet_2_rc_gdal_consumer_probe.md).
That authenticates the exact image, version and control reads. It then obtains
complete EPSG:3857 PROJJSON from the same image's `gdalsrsinfo`, retaining its
command and exact output bytes. The independent coordinate oracle does not use
GDAL to compute expected results.

The image remains `ghcr.io/osgeo/gdal:alpine-normal-3.13.2` at immutable index
`sha256:6960891693c3463b8e2b498a915c7c9b10eeb93f155d5be14c2e3ffbede9fbb1`
on `linux/amd64`; PyArrow remains the hash-locked 25.0.0 wheel. The pinned
[reader source](https://github.com/OSGeo/gdal/blob/b40672525acf3f5c4f29d8541aa7dcff1e18eb92/ogr/ogrsf_frmts/parquet/ogrparquetlayer.cpp)
and [GeoParquet CRS rules](https://github.com/opengeospatial/geoparquet/blob/0c7fab74cf1177e2fe61df8eb7fcd1813b73e4aa/format-specs/geoparquet.md)
explain the expected boundary; execution evidence remains separate.

Each CRS-definition, layer-info and read command runs once with a 60-second
subprocess deadline. Containers have no network or capabilities, a read-only
filesystem and fixture mount, and an unprivileged UID. No CRS override is used.
The reusable consumer bootstrap keeps its existing acquisition and job bounds.
No local Docker permission or sandbox relaxation is required.

The report binds the clean commit/tree, **18 source inputs**, actual carrier
digests and every command/stdout/stderr stream. The validator reopens the
Parquet files, checks the intended fixture declarations, parses native layer
metadata and recomputes numeric comparisons and rejection outcomes. CI retains
both control and scenario files; a distinct `KFM_GDAL_CRS` log bundle permits
independent byte retrieval and replay.

```bash
python -m tools.experiments.geoparquet.run_gdal_crs_probe --output /tmp/kfm-gdal-crs
python -m tools.validators.release.validate_geoparquet_gdal_crs_observation \
  --root /tmp/kfm-gdal-crs --emit-log
```

Use a fresh output directory and clean checkout on the supported Docker runner.
No previous observation is overwritten.

## Interpreting outcomes

| Result | Meaning |
| --- | --- |
| Observation validation `PASS` | The retained files reproduce the declared observations |
| Qualification `PARTIAL` | All six bounded expectations hold; the wider matrix remains incomplete |
| Qualification `FAIL` | A reader result violates a tested value, metadata or rejection expectation |
| Qualification / validation `ERROR` | Execution or evidence integrity failed; no compatibility result follows |

The workflow can successfully retain a compatibility failure. Its summary prints
the producer and CRS qualifications independently. Neither packet authorizes
adoption, migration, source admission, release, deployment or publication.

Pruning, other engines, geodesic operations, other Geography algorithms and the
wider malformed-carrier matrix remain open in #2907/#3374. The producer's
provenance and version-loss findings remain independent. Revert this additive
profile, workflow wiring and successor receipt together for rollback; retain
the earlier producer packet at its recorded commit.
