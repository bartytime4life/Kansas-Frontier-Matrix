# The Light Table

`/light-table` is a second way to look at Kansas: a model of the state drawn in light, that comes apart in layers. The regular map stays the default. The page is linked from the site menu, the Explore links under every page and `/all-pages`.

One rule decides what may be drawn: **if it glows, it is a record.** Every light is one row in a released file. The dark and the soft glow around a light are the only mood.

![The Light Table at rest, a county raised, the wells of 1975 and the earthquakes of 2015](images/light-table/light-table-desktop.jpg)

## The layers

| Layer | One light is | Source | Drawn |
| --- | --- | --- | --- |
| People | One hundred people in a town's 2020 census count. A town's lights lie on the ground around it and cover more land where there are more people. Where one light falls is not a record | `public/data/kansas-places/v1` | 738 towns, each with at least one light. One counted place has no location and is left out |
| Land | A measured height | USGS 3DEP, through the site's own elevation tiles | About 56 times taller than life |
| Rivers | A named river of stream order 6 or more | `data/lab-sources/light-table-paths` (USGS 3DHP) | 37 rivers, laid on the ground |
| Water | A well measured in winter 2026. Its thread is the depth to water | `data/kansas-groundwater-levels-v1`, then `data/kansas-state-well-levels-v1` after winter 2015 | 1,568 wells, about 1,330 times deeper than life |
| Deep | An earthquake, larger with a higher magnitude. A ring marks a depth of exactly 5 km | `data/kansas-county-earthquakes-v1` | 4,602 earthquakes, about 8.5 times deeper than life |

The page states each scale when its layer comes forward, and says that the gap under the ground is only for viewing. Wells are points, never a smooth surface: a place with no well stays dark. A depth of exactly 5 km (614 earthquakes) is often assigned instead of measured, and the finding for one of those says so.

The panel reports the nearest record in each layer with its distance. Past 25 miles it says that nothing was recorded near there. It never says whose land a spot was.

## A county rises

Choosing a county lifts it out of the state in **one solid piece**, so its real outline and shape stay readable. (An earlier version split it into floating slices, which people found hard to understand. Do not bring that back.) Light traces the border, the county lifts, and a line of light climbs from the lowest ground to the highest while the feet count beside it. Brighter ground is higher. Lines at an even number of feet cross the top and run down the cut sides. Its largest towns, its main rivers and its highest and lowest ground are named.

Every county is drawn about 30 times taller than life, gentler than the state's 56, which would turn every draw into a spike up close. The scale is the same for all 105, so a flat county looks flat. The page states it, and the feet between lines.

## 1910 to 2025

Play runs the years in about 55 seconds: towns at each census, then the ground lifts and the wells appear winter by winter from 1961, then earthquakes flare on their own dates from 2014. Each year shows only what was counted, measured or recorded then. A town or well with no figure goes dark, and nothing is filled in. After winter 2015 the wells are the ones the state still reads, mostly in the west, and the page says so. Only magnitude 2.5 and up plays, because smaller ones were often missed before 2014. No cause is claimed. The slider stops on any year.

The play slows down for the five stories in `app/kansas-stories.ts` since 1910 (`STORY_YEARS`; a test fails when a new story is missing there). The flight goes to the place, its counties are outlined on the ground with a steady light, its towns are named, and the page links to the whole story. Nothing flashes or falls: some of these are hard history. Earlier stories are not in the play, because too few towns have a count before 1910.

## Sharing

Share holds two things. **Send this view** copies a link (or opens the phone's own share sheet) that gives back the pull, layer, place, year and angle; `app/light-table-address.ts` writes and reads it, and anything wrong in a link is ignored. **Fill the screen** is for a room full of people: larger words, no links away from the model, and after two minutes without a touch everything goes back for the next person. Browsers that cannot fill the screen, such as an iPhone's, do not show that button.

## Moving it

- Drag to turn, pinch or scroll to come closer, double-tap to go back.
- The handle lifts the ground over the visitor by mouse, by thumb or by arrow keys. Two fingers spread up and down do the same. Two fingers spread sideways come closer.
- Tap a layer's name to bring it forward. Tap a place, or choose a county from the list, to raise that county. With the ground already lifted, a tap drops a line through every layer instead.

With reduced motion every change is a single step: a county is simply up, and the years cut between three fixed views. Without 3D graphics the page draws the same records as a glowing flat stack with the same controls, years included. The findings are ordinary text, and each layer has its own shape as well as its own color.

## Files and speed

- `node scripts/prepare-light-table.mjs` packs the released files into `public/data/light-table/` and writes `app/light-table/records.generated.json`. It stops if a source file has changed from its published checksum. File names carry the hash of their contents.
- `node scripts/prepare-light-table-ground.mjs` packs the USGS heights: one file for the state, a lighter one for the first view, and one for each county, fetched only when that county rises.
- `app/ground-of-light.ts` draws the land, `app/county-rise-3d.ts` the county, `app/light-table-years.ts` and `app/light-table/years-3d.ts` the years, and `app/light-table/scene.ts` the camera and the hands.
- The HTML carries a finished picture. The model, towns and rivers load after it, then wells and earthquakes, then the finer ground on larger screens. The years load only when Play is pressed. Nothing is drawn while nothing changes. When frames come slowly the scene draws fewer pixels and ground points, never fewer records.
- `node scripts/prepare-light-table-stills.mjs <address>` redraws the picture from a running build. Run it after changing the ground, the light or the camera.
- `tests/light-table.test.mjs` checks every drawn value against the source files. The `light table` tests in `tests/explorer-startup.browser.mjs` pull, choose a layer, raise a county and play the years at three screen sizes and without 3D.
