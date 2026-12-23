<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/tools-cog-native-probe
title: Real synthetic COG probe
type: readme
version: v1.1.0
status: proposed; experimental; synthetic; no-adoption; no-release
owner: "@bartytime4life — repository review route; independent interoperability review pending"
created: 2026-12-01
updated: 2026-12-01
owning_root: tools/
responsibility: Explain a bounded real-TIFF experiment, its independent byte and raster checks, and its remaining acceptance limits.
policy_label: public; synthetic; non-authoritative
truth_posture: "CONFIRMED local real-TIFF checks with GDAL 3.10.3 / PROPOSED pinned native workflow / NEEDS VERIFICATION independent interoperability acceptance"
[/KFM_META_BLOCK_V2] -->

# Real synthetic COG probe

This experiment generates actual TIFF/COG files and checks their binary layout,
decoded samples, georeferencing, nodata, masks and overviews. It advances the
first real-raster proof in [the COG standard](../../../docs/standards/COG.md),
COG-P1-01/02. Its generated JSON is an experimental QA observation, not a
canonical evidence object, accepted COG profile or release decision.

```mermaid
flowchart LR
    S[Known synthetic raster] --> G[Two COG writes]
    G --> F[Full GDAL format checks]
    G --> P[All decoded pixels and masks]
    G --> R[Every tile byte extent]
    F --> O[Separate observations]
    P --> O
    R --> O
    N[Real malformed TIFF controls] --> O
    O --> H[PARTIAL acceptance; review remains]
```

## Fixed input and toolchain

The input is a 1024 × 1024, one-band Byte raster in EPSG:4326. Its grid covers
the synthetic box from (0, 1) to (1, 0); it represents no observed location or
source measurement. Values vary in aligned 4 × 4 cells, with a 64 × 64 nodata
corner. This makes the expected nearest-neighbor overviews unambiguous without
depending on a library's choice within a source cell. Every full-resolution,
overview and mask value is compared with independently constructed bytes.

Creation fixes 256-pixel tiles, no compression, two internal overviews, nearest
resampling, classic TIFF and one worker. CRS comparison explicitly retains the
traditional GIS data-axis mapping `[2, 1]`; it does not discard axis order.

The [native workflow](../../../.github/workflows/cog-native-probe.yml) reuses
the exact GDAL 3.13.2 image reference already pinned by the
[GeoParquet probe](../geoparquet/run_gdal_3_13_2_consumer_probe.py). It verifies
the image digest, Linux/amd64 identity and actual GDAL version. Native execution
has no network, read-only source files, dropped capabilities and bounded
memory, process count and temporary storage.

## What each control establishes

| File | Format observation | Independent raster or byte check |
|---|---|---|
| `valid.tif` | No warnings or errors | Every sample, mask, overview, CRS/grid and byte extent matches |
| `repeat.tif` | Same checks | A second write is byte-identical within the tested toolchain |
| `striped.tif` | Warnings/errors remain visible | Original pixels survive; the requested tile/overview profile is absent |
| `bad-leader.tif` | One tile leader is corrupted | Decoded values still match; structural errors remain distinct |
| `bad-pixel.tif` | Layout remains valid | Exactly one interior pixel differs from the independent reference |
| `truncated.tif` | Upstream result is recorded without assuming rejection | A tile extends past EOF and complete raster decoding fails |

The installed local GDAL 3.10.3 validator reports warnings for the striped
control and reports clean structure for the truncated control. These are
version-bounded observations. The native 3.13.2 run records its own API and CLI
results; a successful process exit alone never establishes acceptance.

[GDAL's COG CLI documentation](https://gdal.org/en/stable/programs/gdal_driver_cog_validate.html)
states that the command needs Python bindings and can return zero with warnings.
The probe requests `--full-check=yes` explicitly, preserves stdout/stderr and
compares CLI success with the API error list. Warning-free format checks,
decoded equality and in-file byte extents are separate criteria.

## Run and inspect

With GDAL and its Python utilities installed, a local developmental run is:

```sh
python3 tools/experiments/cog/native_probe.py --output /tmp/new-cog-probe
python3 -m unittest discover -s tests/release -p test_cog_native_probe.py -v
```

The output directory must be new or empty. Existing files are never replaced.
Add `--require-version 3.13.2 --native-cli` only in the pinned native environment.
A local run using another version does not establish 3.13.2 behavior.
The broader Python suite explicitly skips the GDAL-dependent tests if bindings
are absent; the dedicated workflow must execute them with the pinned image.

The workflow retains the six TIFFs, observations, image identity and immutable
source hashes as a 14-day artifact and as a bounded compressed log packet.
Generated QA files live in the runner's temporary directory, outside the source
checkout. An explicit gate records Git status and fails if the checkout changes.
The packet checksum covers the compressed bytes; its internal index covers
each retained file and binds the checkout commit/tree and source files.
The original bytes remain available for independent decoding and replay.

The workflow also runs a [Pillow raw-decoder consumer](pillow-consumer.md) on
those exact TIFFs. Its separate report checks all three decoded image levels,
fixed GeoTIFF declarations and byte ranges without calling GDAL or libtiff's
decoder. The existing hash-locked Pillow 13.0.0 dependency is reused. This
additional reader observation does not establish independent human acceptance.

## Remaining work and recovery

Acceptance stays `PARTIAL`: the native producer report covers one GDAL engine
family and a small synthetic fixture. The separate Pillow consumer adds raw
pixel and tag observations, without complete OGC conformance-class mapping or
independent interoperability approval. HTTP Range/CORS/cache behavior, broader readers,
BigTIFF, compression variants, production semantics and release remain open.
The existing 65-byte integrity fixture and current carrier defaults are unchanged.

If a check fails, preserve its packet and exact toolchain, then compare the
format, pixel, metadata and byte-bound findings separately. Do not normalize
warnings into success or overwrite the bad input. Revert this bounded tool,
tests, workflow, documentation and authoring receipt to remove the experiment;
no source or production artifact migration is involved.
