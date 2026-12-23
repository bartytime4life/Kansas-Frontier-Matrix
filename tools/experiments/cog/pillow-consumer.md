<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/tools-cog-pillow-consumer
title: Read native COG fixtures with Pillow
type: how-to
version: v1.0.0
status: proposed; experimental; synthetic; no-adoption; no-release
owner: "@bartytime4life — repository review route; independent interoperability review pending"
created: 2026-12-01
updated: 2026-12-01
owning_root: tools/
responsibility: Explain a second decoder observation on the existing native synthetic TIFF controls and the boundaries of its pixel, range and raw GeoTIFF checks.
policy_label: public; synthetic; non-authoritative
truth_posture: "CONFIRMED local Pillow 13.0.0 replay of retained GDAL 3.13.2 TIFFs / PROPOSED combined native workflow / NEEDS VERIFICATION independent interoperability acceptance"
[/KFM_META_BLOCK_V2] -->

# Read native COG fixtures with Pillow

The [native probe](README.md) produces six real TIFF controls with GDAL. This
consumer reads those exact files with Pillow 13.0.0 and records the decoder
used for every image level. Every tile must use Pillow's `raw` decoder with
`use_load_libtiff` false. GDAL and Rasterio are not imported by the consumer.

```mermaid
flowchart LR
    G[GDAL produces six fixed TIFFs] --> B[Retained identical carrier bytes]
    B --> D[GDAL format, pixels, masks and CRS]
    B --> P[Pillow raw decoder: pixels, tags and ranges]
    D --> C[Compare hashes and every byte extent]
    P --> C
    C --> R[Separate reports; PARTIAL acceptance]
```

## Read the results

| Control | Pillow observation required | What remains separate |
|---|---|---|
| Valid and repeated COG | Exact 1024², 512² and 256² pixel arrays; identical carrier hashes | Full COG/OGC conformance |
| Striped TIFF | Original pixels, one image level and strip ranges | Requested tiled/overview profile is absent |
| Changed tile leader | All pixels still readable | GDAL's COG layout rejection remains meaningful |
| Changed interior pixel | Exactly one changed base pixel; both overviews unchanged | A readable file does not prove sample integrity |
| Truncated file | Base image read error and a range beyond EOF; both intact overviews readable | Successful overview reads do not repair the base image |

Each image level records its decoded SHA-256, dimensions, tile/strip geometry,
nodata tag, decoder names and read outcome. The base image's pixel scale,
tiepoint and selected GeoKeys must describe the fixed EPSG:4326 synthetic grid.
These are raw declarations: Pillow does not perform the GDAL CRS transformation,
axis-order or derived-mask checks. Overview georeferencing remains inherited
from the base image; it is not invented from missing overview tags.

The focused tests compare all carrier hashes, lengths and parsed byte extents
with the native report. They also replace libtiff's decoder with a failing
sentinel to prove it is not called, change the actual GeoTIFF pixel scale and
require rejection while all pixels remain readable. A separate process checks
that neither GDAL nor Rasterio is imported. All six inputs remain unchanged,
and the same valid input is read again after the negative controls.

## Run against retained native bytes

Use the repository's existing `crop-casma-tiles` dependency profile. Its
[input declarations](../../../pipelines/domains/soil/crop_casma_tiles/requirements-tiles.txt)
and hash lock already pin Pillow 13.0.0; no dependency pin changes here.

```sh
python tools/ci/install_python_ci.py crop-casma-tiles
export KFM_NO_NETWORK=1
export PYTHONPATH="$PWD/tools/ci/kfm_no_network:$PWD"
export KFM_COG_FIXTURE_DIR=/tmp/native-cog-packet/probe
python tools/experiments/cog/pillow_probe.py \
  --input "$KFM_COG_FIXTURE_DIR" --output /tmp/new-pillow-report.json \
  --require-version 13.0.0
python -m unittest discover -s tests/release -p test_cog_pillow_probe.py -v
```

The input directory contains the six TIFFs and the native `report.json`.
The output report must be new; existing reports and carriers are not replaced.
Each input is bounded to 2 MiB and observations to three image levels with at
most 512 ranges each. Permissive truncated-image mode and forced libtiff mode
are rejected. Python's opt-in network guard applies to the host reader; the
GDAL producer retains its separate Docker `--network none` isolation.

The [workflow](../../../.github/workflows/cog-native-probe.yml) generates the
TIFFs inside the existing immutable GDAL 3.13.2 container, reads them on the
host with pinned Pillow, and retains both reports in one checksummed packet.
The source index includes the consumer, tests, documentation, dependency lock,
installer, network guard and current authoring receipt. The earlier receipt
remains unchanged and binds its original immutable artifact revision.

## Limits and recovery

This experiment covers one uncompressed, classic-TIFF, single-band Byte grid.
It does not establish compressed/BigTIFF behavior, a general GeoTIFF reader,
COG layout validation, production semantics or independent human acceptance.
The existing 65-byte range-integrity contract remains fixture-only; these
observed ranges are not promoted to its canonical manifest. Other serving,
catalog, correction and release work remains separate.

Preserve the packet when a comparison fails. Read format findings, pixel
differences, raw metadata and byte bounds separately. Revert this consumer,
its tests, workflow integration, documentation and receipt to remove the
additional observation; no carrier default or source artifact is migrated.
