# The Light Table

`/light-table` is a second way to look at Kansas: a solid model of the state on a dark table that comes apart in layers. The regular map stays the default. The page is linked from the site menu, the Explore links under every page and `/all-pages`.

One rule decides what may be drawn: **if it glows, it is a record.** Every light is one row in a released file. The table, the dark and the soft edge of a light are the only mood.

![The Light Table closed, half open, fully open, with a line dropped in Finney County, from beneath, and without 3D](images/light-table/light-table-desktop.jpg)

## The layers

| Layer | One light is | Source | Drawn |
| --- | --- | --- | --- |
| People | A town with a 2020 census count, larger with more people | `public/data/kansas-places/v1` | 738 towns. One counted place has no location and is left out |
| Land | Not a light: the ground itself | USGS 3DEP heights, the same file as `/journey` | Stretched 40 times |
| Water | A well measured in winter 2015. Its thread is the depth to water | `data/kansas-groundwater-levels-v1` | 1,436 wells, stretched 15 times more than the land |
| Deep | An earthquake, larger with a higher magnitude. A ring marks a depth of exactly 5 km | `data/kansas-county-earthquakes-v1` | 4,602 earthquakes, 6 times deeper than true scale |

The page states each scale when its layer comes forward, and says once that the gaps between layers are only for viewing. Wells are points, never a smooth surface: a place with no well stays dark. A depth of exactly 5 km (614 earthquakes) is often assigned instead of measured, and the finding for one of those says so.

The plumb line reports the nearest record in each layer with its distance. Past 25 miles it says that nothing was recorded near there. It never says whose land a spot was.

Seen from beneath with the layers closed, the town lights show through the ground.

## Moving it

- Drag to turn, pinch or scroll to come closer, double-tap to go back. It never turns by itself.
- The handle pulls the layers apart by mouse, by thumb or by arrow keys. Two fingers spread up and down do the same. Two fingers spread sideways come closer.
- Tap a layer or its name to bring it forward. Tap a place, or choose a county from the list, to drop the line.

With reduced motion every change is a single step. Without 3D graphics the page draws the same records as a flat stack with the same controls. The findings are ordinary text, and each layer has its own shape as well as its own color.

## Files and speed

- `node scripts/prepare-light-table.mjs` packs the released files into `public/data/light-table/` and writes `app/light-table/records.generated.json`. It stops if a source file has changed from its published checksum. File names carry the hash of their contents.
- `app/kansas-model-3d.ts` is the solid model shared with the [opening view](opening-view.md).
- The HTML carries a finished picture. The model and towns load after it; wells and earthquakes load last. Nothing is drawn while nothing changes. When frames come slowly the scene draws fewer pixels, never fewer records.
- `node scripts/prepare-light-table-stills.mjs <address>` redraws the picture from a running build. Run it after changing the ground, the light or the camera.
- `tests/light-table.test.mjs` checks every drawn value against the source files. The `light table` tests in `tests/explorer-startup.browser.mjs` pull, choose a layer, drop the line and close it at three screen sizes and without 3D.
