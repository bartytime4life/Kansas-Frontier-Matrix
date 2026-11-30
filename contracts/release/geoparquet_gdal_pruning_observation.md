# Does the spatial filter skip the right row groups?

Status: **PROPOSED / FIXTURE_ONLY** · Profile: `kfm.geoparquet-gdal-pruning-observation.v1`

A correct result alone does not show whether a reader used spatial statistics.
This profile compares actual GDAL results with a full scan of the retained
points, then checks the reader's separate row-group selection diagnostic.
GeoParquet **1.1 remains the default**.

```mermaid
flowchart TD
  A[Four fixed Point/null records] --> B[Geometry with spatial statistics]
  A --> C[Same geometry without statistics]
  B --> D[Six spatial windows in the source CRS]
  C --> D
  D --> E[Native GDAL filtered results]
  A --> F[Independent scan of every decoded point]
  E --> G{Same identities and coordinates?}
  F --> G
  B --> H[Inspect actual row-group bounds]
  H --> I[Predict intersecting groups]
  E --> J[Retain native selected/total counts]
  I --> K[Compare counts without inventing group IDs]
  J --> K
  G --> L[Separate result and pruning observations]
  K --> L
```

## Four carriers, twenty-four queries

Each file contains the same four IDs/labels, three Points and one null geometry,
in two row groups. Two files use CRS84; two use EPSG:3857. In each pair,
`write_statistics=True` supplies native spatial bounds and
`write_statistics=False` removes them while preserving the Geometry logical
type, CRS, inline metadata and values. The latter also disables ordinary
statistics for non-geometry columns; the query uses only the spatial filter.

The pinned PyArrow writer emits **geospatial statistics without ordinary
BYTE_ARRAY statistics on the Geometry column**. The inspector verifies this
distinction. It checks each bound against the actual decoded points and reports
null counts from decoded values, without attributing them to absent ordinary
statistics.

| Window | Expected feature IDs | Groups predicted from the actual spatial bounds |
| --- | --- | --- |
| First group | 1, 2 | 0 |
| Second group | 4 | 1 |
| All groups | 1, 2, 4 | 0, 1 |
| Coarse empty | None | 0: the bounding rectangle intersects, but no Point does |
| Disjoint | None | None |
| Inclusive boundary | 4 | 1: the Point touches the filter boundary |

Every window runs on all four carriers. Query bounds are expressed in the
source CRS; projected bounds use independent spherical Web Mercator equations.
The full-scan oracle reads every point directly from the Parquet bytes and
applies inclusive rectangle containment. It does not use statistics to decide
the expected result. Native output must preserve the expected IDs, labels,
Point coordinates and order, with a **1e-9 degree** CRS84 tolerance. Null geometry
must not appear in a spatial-filter result.

## What the diagnostic proves

Pinned GDAL reports `PARQUET: selected/total row groups selected`. For a
statistics-bearing query whose predicted selection is nonempty, every emitted
count must match the verified footer. A missing diagnostic leaves pruning
**NOT_PROVED / HOLD**, even when coordinates are correct. Repeated consistent
counts are retained; a contradictory or malformed count fails.

The pinned source returns before printing this diagnostic when no group is
selected. It also does not print a selected count on its unpruned fallback
path. Those cases are explicitly **NOT_EXPOSED**; empty results do not establish
a zero scan, and correct results without statistics do not establish a physical
scan count. Individual selected group IDs are not logged. The report keeps
predicted group IDs separate from observed counts.

This is bounded Point/Geometry evidence. It does not prove Geography pruning,
geodesic filtering, arbitrary geometry shapes, corrupt statistics handling,
physical bytes read, query latency or the wider interoperability matrix.
Producer metadata/version loss and CRS-conflict acceptance remain separate
findings in the companion profiles.

## Execution and replay

The existing workflow authenticates the same immutable GDAL **3.13.2** image
and hash-locked PyArrow **25.0.0** wheel, regenerates the original 1.1/2.0 RC
controls, and obtains complete EPSG:3857 PROJJSON from the authenticated image.
It then runs each spatial query once with `CPL_DEBUG=PARQUET` and
`OGR2OGR_USE_ARROW_API=NO`. The latter selects the ordinary feature path whose
row-group diagnostic is inspected. No source CRS override is applied.

The pinned [feature-path switch](https://github.com/OSGeo/gdal/blob/b40672525acf3f5c4f29d8541aa7dcff1e18eb92/apps/ogr2ogr_lib.cpp)
and [row-group selection implementation](https://github.com/OSGeo/gdal/blob/b40672525acf3f5c4f29d8541aa7dcff1e18eb92/ogr/ogrsf_frmts/parquet/ogrparquetlayer.cpp)
explain these limits; source inspection does not substitute for execution.

New native commands retain their exact command, exit status, stdout and stderr
with a 60-second deadline and no retry. Containers use a read-only fixture mount,
read-only root filesystem, unprivileged UID, no network, no capabilities and
the existing memory/CPU/process bounds. The reusable consumer bootstrap keeps
its existing image-acquisition and job bounds.

The packet binds a clean commit/tree and **23 source inputs**. Replay verifies
the controls, image identity, four actual footers, every filtered result,
diagnostic and computed qualification. A separate `KFM_GDAL_PRUNING` log bundle
retains the complete binary packet. Native streams in unit tests are synthetic;
CI evidence is recorded separately.

```bash
python -m tools.experiments.geoparquet.run_gdal_pruning_probe --output /tmp/kfm-gdal-pruning
python -m tools.validators.release.validate_geoparquet_gdal_pruning_observation \
  --root /tmp/kfm-gdal-pruning --emit-log
```

Use a fresh output directory and clean checkout on the supported Docker runner.
Existing observations are never overwritten.

| Outcome | Meaning |
| --- | --- |
| Observation validation PASS | Retained bytes reproduce the declared observations |
| Qualification PARTIAL | All bounded result/count expectations hold; stated limits remain |
| Qualification HOLD | Numeric results hold, but a required selection trace is absent |
| Qualification FAIL | Results, counts or diagnostics contradict the tested expectations |
| Qualification/validation ERROR | Execution or evidence integrity failed |

Observation capture may succeed while qualification is FAIL or HOLD. The three
workflow packets report their own scope independently; reason codes in the
producer and CRS packets do not aggregate the pruning packet.

## Placement and recovery

The experiment belongs in `tools/experiments/geoparquet/`; executable replay
belongs in `tools/validators/release/`, its shape in
`schemas/contracts/v1/release/`, semantics here, and synthetic regression tests
in `tests/release/`. Runtime outputs remain in the runner's temporary artifact
directory. The authoring receipt belongs in `data/receipts/generated/` under the
existing accepted ADR-0029 placement decision. None of these files grants
release, adoption, migration, source-admission or deployment authority.

Revert this additive profile and workflow wiring together to recover the prior
candidate. Preserve the original producer and CRS receipts at their recorded
commits and the retained earlier native packets. Wider acceptance remains in
#2907 and #3374.
