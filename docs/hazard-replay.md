# Hazard scenes under review

HOLD. These views derive graphics from the existing hosted client inputs. They create no publication route, data entitlement, forecast or warning. Keep each layer's source and limitations visible.

## Exploring a scene

- In radar controls, adjust bearing and tilt or select terrain. Base reflectivity stays a surface image. In Observatory storm details open **Explore radar detections in 3D**. Select one site, drag horizontally to orbit or use the sliders, and choose a detection. The display uses the existing deduplicated frame, so a station may have no displayed detections even when a scan exists.
- In the Kansas tornado record, choose an event with distinct endpoints on the Mercator map. Show the illustration, move its slider, or press **Replay path**. Tilt the camera and navigate independently. Playback advances over 12 display seconds and pauses on document visibility changes. Reduced motion and efficient mode keep manual seeking. The fixed-size symbol marks a fraction of the displayed straight Mercator segment. Surveyed damage widths, reported track length and F/EF ratings do not define its geometry or velocity.
- Under Geology choose **Fault traces** and inspect an eligible, sourced, fault-only line file through local preview. Show it and enable emphasis. The dark casing follows zoom and covers all line features in that file. Identification remains the user's responsibility. Keep inferred and mapped traces separate. There is no bundled statewide fault layer. Never infer a fault from a polygon edge or identify a causative fault from nearby events.
- Select a historical USGS earthquake. Expand the comparison to view event time relative to the selection, epicentral separation, initial bearing, magnitude and reported depth. The plot includes the loaded statewide catalog within 50 km and ±168 hours, regardless of the current time filter. Five nearest entries are listed. Use the event and KGS links for separate review. The app does not reconcile IDs, determine a mechanism, or predict future events.

## Reading the measurements

Distances use a sphere of radius 6371.0088 km. The station view projects range and initial bearing into local east and north. It preserves the product height reference and converts numeric thousands of feet to kilometers. A missing or bounded height suppresses the orange span. Cyan motion vectors span speed in mph times 1.609344 divided by six, in kilometers, along the reported direction of travel. This is a scale reference. The vertical multiplier is visual only. Radar detections are algorithm outputs. A separate Level II volume study is outside the hosted app.

## Review and rollback

Run `node --test tests/hazard-geometry.test.mjs` on Node 24. Run the hosted type check, build and map suites before acceptance. On desktop and 390×844, check keyboard, touch, frame changes, missing scans, extreme zoom, style replacement, terrain fallback, backgrounding, selection changes, reduced motion and unmount. Confirm a hidden preview leaves no casing and a point-only tornado has no replay. Confirm an unknown depth stays unknown. Check the replay cursor against terrain at oblique angles for occlusion. Release and publication remain on HOLD. Revert this patch as a unit. No data migration is required.

[NOAA radar products](https://www.ncei.noaa.gov/products/radar/next-generation-weather-radar) · [Kansas Geological Survey](https://kgs.ku.edu/kansas-earthquakes) · [USGS catalog](https://earthquake.usgs.gov/earthquakes/search/)
