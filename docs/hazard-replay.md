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

HOLD. In Observatory storm details select **3D Level II · Kansas and Oklahoma**. Choose a station and review window, or choose an independent date. Select **Replay archived scans** to retrieve the matching sequence in UTC order, or choose a UTC button to inspect one scan. No archive request occurs until a scan or sequence is requested. The UI shows total transfer size. A sequence loads one file at a time and advances at 16× acquisition speed. Camera and filter settings carry forward, with an unavailable sweep reset to all sweeps. Gaps are skipped. Pause to inspect a gate. Closing aborts work. Hiding the page pauses replay or cancels an unfinished transfer.

The same controls appear for matching SPC record dates and stations. Automatic access is limited to the reviewed files listed below. A time match is context only. Other dates and stations retain manual file selection. On a 404 the viewer stops. Use **Manual downloads** for the matching UTC scan, then open it with **Local archive**. The viewer does not automatically contact another provider. For other dates open the [Unidata archive](https://unidata-nexrad-level2.s3.amazonaws.com/index.html) manually, navigate by UTC year/month/day and station, download a full volume and select it locally. Avoid metadata and partial products. Use **Choose another scan** to inspect a different volume. There is no interpolation between files.

| Station | NWS context | Suggested UTC review window |
| --- | --- | --- |
| KICT · Wichita | [Andover, April 29 local](https://www.weather.gov/ict/event_20220430) | 2022-04-30 01:00–01:45 |
| KDDC · Dodge City | [May 24 outbreak](https://www.weather.gov/ddc/24may2016severewx) | 2016-05-24 23:00 through May 25 00:30 |
| KGLD · Goodland | [Sharon Springs, October 12 local](https://www.weather.gov/gld/October122021SharonSpringsTornado) | 2021-10-13 00:15–00:45 |
| KTWX · Topeka | [Lawrence–Linwood](https://www.weather.gov/eax/28May2019_Tornadoes) | 2019-05-28 22:45 to May 29 00:05 |

These are human-selected search intervals around reports. A volume must overlap the half-open interval. The tornado drawer offers a second entry point in the Mercator study. It sorts stations by distance to the SPC start and uses the record date under the existing CST convention (06:00 UTC to next 06:00 UTC). A gold cross shows the reported start within the study radius in the radar reference plane (120 km for KTWX, 80 km elsewhere). The radar display cannot determine touchdown, precise synchronization, damage or wind from reflectivity. Independent mode removes event association.

Kansas local inputs have no pinned catalog identity. A computed SHA-256 identifies bytes only. Structural checks require AR2V, matching header and ray IDs, matching RVOL position within 0.05° per axis, a start and end of volume, and supported 8-bit REF encoding. See [NOAA interface documents](https://www.roc.noaa.gov/interface-control-documents.php) 2620010 and 2620002. The reader accepts raw or gzip inputs including length-prefixed BZh records with block and stream CRC checks. Limits include 96 MiB each for input and expanded file, 4 MiB per compressed record and its output, 1,024 records, 20,000 rays, 32 sweeps, 20 minutes and 1.5 million retained samples for unrecognized files. Exact pinned hashes use the recorded count up to 1.6 million. These limits can reject legitimate scans. Legacy message 1 and randomized bzip2 blocks are unsupported. Structural checks do not certify completeness. Local data never enters the governed catalog.

Run `node --test tests/level-two.test.mjs tests/kansas-volume.test.mjs`. Kansas unit fixtures are synthetic. Before acceptance check the projected cross against the survey and confirm device performance. Record digests and compare desktop/mobile memory, cancellation and gestures. No external archive bytes belong in this patch. Revert the Kansas change as a unit to retain the Oklahoma study.

### Storm Lab and measured scans • HOLD

Both dialogs use the browser’s native selectors. A menu attached to the page behind a modal cannot receive pointer input. In the built Observatory, open **Layers → Storm cells & rotation**. Check station and study in **3D Level II** and environment and camera in **Storm Lab** with a mouse, touch and keyboard. After loading a scan, check sweep, height and strength. Confirm the chosen value changes and the study stays open. With the picker closed, press Escape. The dialog should close, the source panel should stay open and focus should return to the launcher. Repeat with the Close button.

Open Observatory storm details. **Storm Lab · simulation** runs a fictional prairie scene. Drag to change the viewing direction, adjust relief, or enable optional lightning in Night outbreak. Reduced motion starts paused. Inspect 3D echoes freezes the synthetic grid at that instant. Repeat to refresh. The base inset and inspector sample the same procedural field. The terrain is a perspective height field, not surveyed Kansas elevation. No simulation represents a report, historical reconstruction, forecast or warning.

For observations, close the lab and choose **3D Level II · Kansas and Oklahoma**. Select a Kansas station and its report window. The direct source links remain available for manual verification. A matching digest means byte identity with the tested file only. Each scan accumulates over several minutes. Matching a review window does not associate any individual echo with a tornado.

The 20 source URLs, SHA-256 values, first radial UTC, durations in milliseconds, sweeps and retained counts are in [storm-samples.json](../app/observatory/storm-samples.json). No archive payload is bundled. Keep downloads outside the checkout. For local reproduction, set KFM_RADAR_SAMPLE_DIR to the directory containing all 20 original filenames and run:

```sh
KFM_RADAR_SAMPLE_DIR=/path/to/scans node --test tests/kansas-volume.test.mjs tests/level-two.test.mjs tests/storm-lab.test.mjs tests/archive-replay.test.mjs
```

Without that variable the tests check metadata and fixtures offline. The opt-in suite checks exact bytes and decoded summaries. On December 18, 2026 MetPy 1.7.1 Level2File and KFM agreed across 12,478,243 samples in 20 files (including 2,338,824 in ten Topeka volumes), including reflectivity, sweep number, scan-relative milliseconds and mean sweep elevation. For reproduction, iterate REF rays and retain finite values ≥20 dBZ at slant range first_gate + index × gate_width in (0,120] km for KTWX and (0,80] km otherwise. Compare in acquisition order. For R = 6371 × 4/3 km, x = range × cos(elevation), y = R + range × sin(elevation), use height = hypot(x,y) − R and arc = R × atan2(x,y). Project arc by azimuth to east and north. Maximum absolute per-axis difference was under 0.000004 km. This measures numerical agreement with the shared beam model, not physical accuracy.

### Delivery boundary and rollback

The Event Atlas GET handler accepts a single reviewed SHA-256 identifier. Only listed Unidata objects may be requested. It checks exact length and digest before returning no-store, external-context bytes. Two concurrent requests per process, 20 MiB per object, no redirects or disk cache. No event ID or coordinates are sent to the provider. The client checks the digest before decoding and rejects inconsistent summaries. On failure, stop and offer retry or local loading. No fallback to simulations. These files are not promoted to the KFM catalog. Revert the retrieval change as a unit to restore local-only inspection. No database changes. Keep HOLD pending physical device and hosted review.

### What the scans cover

These checks use selected [NOAA Storm Events detail records](https://www.ncei.noaa.gov/pub/data/swdi/stormevents/csvfiles/) from the c20261119 CSV revisions. UTC conversions use each record’s stated CST−6 or MST−7 offset. They do not replace the SPC record or link radar echoes to individual tornadoes. The available span includes short gaps.

| Site | Scan span UTC | Selected Storm Events context |
| --- | --- | --- |
| KICT | April 30, 2022 · 01:10:40–01:31:14 | 1016768 and 1016769 cover 01:10–01:31 across Sedgwick and Butler counties. |
| KDDC | May 24, 2016 · 23:15:18–23:41:22 | Several Ford County events overlap, including 641018, 641022 and 641027. This is part of the outbreak. |
| KGLD | October 13, 2021 · 00:22:14–00:40:33 | 983517 at Sharon Springs spans 00:25–00:33. |
| KTWX | May 28, 2019 22:59:41 to May 29 00:01:19 | [Douglas 816448](https://www.ncei.noaa.gov/stormevents/eventdetails.jsp?id=816448) spans 23:05–23:32. [Leavenworth 830798](https://www.ncei.noaa.gov/stormevents/eventdetails.jsp?id=830798) spans 23:32–00:00. |

Distances use the archived station position and the event start with a spherical Earth approximation. A slant gate limit does not guarantee low-level coverage at that horizontal distance.

### Reading the 3D reflectivity distribution

In Event Observatory, open Layers → Storm cells & rotation. Choose Storm Lab for a fictional snapshot or 3D Level II for measured data. The colored buttons below either volume set minimum reflectivity. Select 20 to restore every retained strength. Sweep, slice and time filters remain in effect. Each bar counts gates in a 5 dBZ band starting at its label and excluding the next label. The last includes all values ≥70 dBZ. Bar heights are relative to the largest current bin. A blank bar means no retained gates in that band under the current filters.

The peak and highest retained sample are independent extrema and may refer to different gates. Height is relative to radar level or the fictional grid base, independent of vertical exaggeration. Counts include offscreen and occluded samples. A gate count is not a storm area, and the highest sample is not a cloud top. No matching samples means the filtered set is empty.

For narrow-screen review, open a frozen snapshot at 390 × 844. Confirm the heading clears the Close lab control. Change the threshold, then rotate and zoom. Only the threshold should change the counts. Check that the measured and synthetic views never share labels or data.

### Lawrence–Linwood coverage and acceptance

Select KTWX and the NWS report window, or select the May 28 Lawrence–Linwood tornado in the SPC drawer. Replay ten volumes (130.6 MB) or choose 23:31:52 UTC for the county transition. The first volume starts before 23:05 and the last ends after midnight. The nine gaps between files range from 7.725 to 9.327 seconds. A radar samples different locations at different times. This sequence brackets the reported event without supplying continuous observations or a surveyed damage path.

Using the archived station position and a spherical Earth, the reported start is about 77 km away, the county transition about 97 km and the end about 113 km. KTWX uses 120 km slant range for both local and archive scans. Its original three file hashes are unchanged. Gate counts increase under the new range filter. Distant beams can overshoot low-level features. Other stations keep their 80 km limit.

On a candidate host, exercise a reviewed single scan first. Verify HTTP 200, application/octet-stream, exact length and SHA-256 against the sample list. A successful tornado catalog response alone does not verify radar delivery. Confirm replay reaches scan 10 in order, preserves the viewing angle and ends at 00:01:19.132 UTC. Check cancellation and the unavailable route state. Keep HOLD until hosted and device checks are complete. Revert the Linwood changes together so the original 80 km filter and matching counts return together.

### Inspect the storm by height

Single-scan cards compare the retained gate count with the largest file
count in the selected window. A longer bar alone says nothing about tornado
intensity. Select a scan, or open a fictional Storm Lab snapshot. Expand
**Echoes by height and strength** and tap a cell or use both selectors.
Columns follow the 5 dBZ palette. Rows are 3 km intervals above radar or
simulation base, with separate bins below zero and at or above 15 km.
Within each hue, opacity is 0.25 plus 0.75 times the square root of the
count divided by the largest current count (ratio inside the root). Zero
is transparent. The scale changes with filters and time. Use the exact
readout to compare counts. Verify that height exaggeration and rotation
leave the counts unchanged. This display does not establish storm depth.
