# Hazard scenes under review

HOLD. These views derive graphics from the existing hosted client inputs. They create no publication route, data entitlement, forecast or warning. Keep each layer's source and limitations visible.

## Exploring a scene

- In radar controls, adjust bearing and tilt or select terrain. Base reflectivity stays a surface image. In Observatory storm details open **Explore radar detections in 3D**. Select one site, drag horizontally to orbit or use the sliders, and choose a detection. The display uses the existing deduplicated frame, so a station may have no displayed detections even when a scan exists.
- In the Kansas tornado record, choose an event with distinct endpoints on the Mercator map. Show the illustration, move its slider, or press **Replay path**. Tilt the camera and navigate independently. Playback advances over 12 display seconds and pauses on document visibility changes. Reduced motion and efficient mode keep manual seeking. The fixed-size symbol marks a fraction of the displayed straight Mercator segment. Surveyed damage widths, reported track length and F/EF ratings do not define its geometry or velocity.
- Under Geology choose **Fault traces** and inspect an eligible, sourced, fault-only line file through local preview. Show it and enable emphasis. The dark casing follows zoom and covers all line features in that file. Identification remains the user's responsibility. Keep inferred and mapped traces separate. There is no bundled statewide fault layer. Never infer a fault from a polygon edge or identify a causative fault from nearby events.
- Select a historical USGS earthquake. Expand the comparison to view event time relative to the selection, epicentral separation, initial bearing, magnitude and reported depth. The plot includes the loaded statewide catalog within 50 km and ±168 hours, regardless of the current time filter. Five nearest entries are listed. Use the event and KGS links for separate review. The app does not reconcile IDs, determine a mechanism, or predict future events.

## Reading the measurements

Distances use a sphere of radius 6371.0088 km. The station view projects range and initial bearing into local east and north. It preserves the product height reference and converts numeric thousands of feet to kilometers. A missing or bounded height suppresses the orange span. Cyan motion vectors span speed in mph times 1.609344 divided by six, in kilometers, along the reported direction of travel. This is a scale reference. The vertical multiplier is visual only. Radar detections are algorithm outputs. A separate historical Level II study opens from storm details.

## Review and rollback

Run `node --test tests/hazard-geometry.test.mjs` on Node 24. Run the hosted type check, build and map suites before acceptance. On desktop and 390×844, check keyboard, touch, frame changes, missing scans, extreme zoom, style replacement, terrain fallback, backgrounding, selection changes, reduced motion and unmount. Confirm a hidden preview leaves no casing and a point-only tornado has no replay. Confirm an unknown depth stays unknown. Check the replay cursor against terrain at oblique angles for occlusion. Release and publication remain on HOLD. Revert this patch as a unit. No data migration is required.

[NOAA radar products](https://www.ncei.noaa.gov/products/radar/next-generation-weather-radar) · [Kansas Geological Survey](https://kgs.ku.edu/kansas-earthquakes) · [USGS catalog](https://earthquake.usgs.gov/earthquakes/search/)

## Inspect the Oklahoma Level II study

Open storm details → **3D Level II · Kansas and Oklahoma** and choose KTLX. Download the original [Open Radar Data archive](https://github.com/openradar/open-radar-data/blob/main/data/KTLX20130520_201643_V06.gz) separately and select the compressed file. It represents KTLX on May 20, 2013 from 20:16:43.850 to 20:20:50.143 UTC. The study follows its own acquisition clock. There is no map overlay or synchronization with Kansas observations.

The browser verifies 9,548,976 bytes and SHA-256 `772e01b154a5c966982a6d0aa2fc78bc64f08a9b77165b74dc02d7aa5aa69275` against the [registry](https://github.com/openradar/open-radar-data/blob/main/open_radar_data/registry.txt) value pinned in the client. This is an identity check only. The case-specific decoder requires Web Crypto and gzip DecompressionStream. It cannot read arbitrary Level II files. No archive is bundled, fetched automatically, uploaded or saved by this viewer. Closing releases the scene and aborts an unfinished load.

The decoder retains 571,483 valid message 31 REF gates from 17 sweeps at ≥20 dBZ and ≤80 km slant range. The [beam model](https://arm-doe.github.io/pyart/API/generated/pyart.core.antenna_to_cartesian.html) uses a 4/3 effective Earth radius. Positions use floating-point kilometers. A slice includes gate centers within 2 km either side of its northing before display rounding. Counts include occluded and offscreen samples. Tap to inspect the nearest rendered point. Reflectivity does not supply wind vectors or confirm a tornado. Never use this archive for warnings.

Run `node --test tests/level-two.test.mjs`. Manually verify wrong-file rejection, cancellation, focus return, portrait scrolling, pause on background, reset and reopening. At 35 dBZ expect 277,997 gates and 48,493 in the slice centered 8 km north. At 20 dBZ the individual sweeps sum to 571,483. Check memory on low-end devices before acceptance. HOLD remains in effect. Revert the study change as a unit to remove it.

## Kansas Level II archive review

HOLD. In Observatory storm details select **3D Level II · Kansas and Oklahoma**. Choose a station and review window, or choose an independent date. Open the [Unidata archive](https://unidata-nexrad-level2.s3.amazonaws.com/index.html) manually, navigate by UTC year/month/day and station, download a full volume and select it locally. Availability is unverified. Avoid metadata and partial products. Use **Choose another scan** to inspect a different volume. The replay shows acquisition within one volume, with no interpolation between files.

| Station | NWS context | Suggested UTC review window |
| --- | --- | --- |
| KICT · Wichita | [Andover, April 29 local](https://www.weather.gov/ict/event_20220430) | 2022-04-30 01:00–01:45 |
| KDDC · Dodge City | [May 24 outbreak](https://www.weather.gov/ddc/24may2016severewx) | 2016-05-24 23:00 through May 25 00:30 |
| KGLD · Goodland | [Sharon Springs, October 12 local](https://www.weather.gov/gld/October122021SharonSpringsTornado) | 2021-10-13 00:15–00:45 |
| KTWX · Topeka | [Lawrence–Linwood](https://www.weather.gov/eax/28May2019_Tornadoes) | 2019-05-28 22:45–23:45 |

These are human-selected search intervals around reports. A volume must overlap the half-open interval. The tornado drawer offers a second entry point in the Mercator study. It sorts stations by distance to the SPC start and uses the record date under the existing CST convention (06:00 UTC to next 06:00 UTC). A gold cross shows the reported start within 80 km in the radar reference plane. The radar display cannot determine touchdown, precise synchronization, damage or wind from reflectivity. Independent mode removes event association.

Kansas local inputs have no pinned catalog identity. A computed SHA-256 identifies bytes only. Structural checks require AR2V, matching header and ray IDs, matching RVOL position within 0.05° per axis, a start and end of volume, and supported 8-bit REF encoding. See [NOAA interface documents](https://www.roc.noaa.gov/interface-control-documents.php) 2620010 and 2620002. The reader accepts raw or gzip inputs including length-prefixed BZh records with block and stream CRC checks. Limits include 96 MiB each for input and expanded file, 4 MiB per compressed record and its output, 1,024 records, 20,000 rays, 32 sweeps, 20 minutes and 1.5 million retained samples. These limits can reject legitimate scans. Legacy message 1 and randomized bzip2 blocks are unsupported. Structural checks do not certify completeness. Local data never enters the governed catalog.

Run `node --test tests/level-two.test.mjs tests/kansas-volume.test.mjs`. Kansas unit fixtures are synthetic. Before acceptance verify each site using an original archived volume and independent decoder, station coordinates, UTC range, counts, sweep angles, a sampled gate and cross placement. Record digests and compare desktop/mobile memory, cancellation and gestures. No external archive bytes belong in this patch. Revert the Kansas change as a unit to retain the Oklahoma study.

### Storm Lab and measured scans • HOLD

Open Observatory storm details. **Storm Lab · simulation** runs a fictional prairie scene. Drag to change the viewing direction, adjust relief, or enable optional lightning in Night outbreak. Reduced motion starts paused. Inspect 3D echoes freezes the synthetic grid at that instant. Repeat to refresh. The base inset and inspector sample the same procedural field. The terrain is a perspective height field, not surveyed Kansas elevation. No simulation represents a report, historical reconstruction, forecast or warning.

For observations, close the lab and choose **3D Level II · Kansas and Oklahoma**. Select a Kansas station and its report window. Follow a UTC link, save the original volume and select it locally. A matching digest means byte identity with the tested file only. Each scan accumulates over several minutes. Matching a review window does not associate any individual echo with a tornado.

The six source URLs, SHA-256 values, first radial UTC, durations in milliseconds, sweeps and retained counts are in [storm-samples.json](../app/observatory/storm-samples.json). No archive payload is bundled. Keep downloads outside the checkout. For local reproduction, set KFM_RADAR_SAMPLE_DIR to the directory containing all six original filenames and run:

```sh
KFM_RADAR_SAMPLE_DIR=/path/to/scans node --test tests/kansas-volume.test.mjs tests/level-two.test.mjs tests/storm-lab.test.mjs
```

Without that variable the tests check metadata and fixtures offline. Independent comparison used MetPy 1.7.1 Level2File. For every REF block, compute slant range as first_gate + index × gate_width in km. Keep 0 < range ≤ 80 and reflectivity ≥ 20 dBZ. Count by exact decoded dBZ across all sweeps. All six sweep counts, sample totals and histograms agreed (3,640,876 samples). This comparison does not validate every coordinate, geolocation, tornado attribution or warning use. Preserve HOLD for broader acceptance.
