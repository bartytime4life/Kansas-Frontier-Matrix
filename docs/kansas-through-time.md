# Kansas through time

`/kansas-through-time` opens on a solid model of Kansas with a huge year standing behind it. Dragging the land, the year control or the arrow keys moves the year, and every county rises or sinks to its own figure. The page text, the statewide chart and the stories sit below the first screen.

## What a height means

- Every height is a released figure for that year. A year between two censuses stands at the census before it, and the line under the land says which.
- Measures with a normal (temperature, rain, drought, rivers, groundwater, growth) rise above or sink below a gold line. The thin lines on the cut sides count real units: 1 °F, 20% of the average rain, 25 feet of water. Rivers use a doubling scale and stop at 16 times the usual flow; the page says so.
- Counts and percentages are drawn from zero on an ordinary scale, so twice the height is twice as many. Color climbs faster than height, so small counts still show. Rivers stop at 4 times the usual flow. Colors: [chart-style.md](chart-style.md).
- A county with no figure is a flat gray plate, never a low column.
- The scale of a measure is fixed by its largest figure in any year, so a height means the same thing in 1900 and in 2020.
- Movement between years is a spring. It is only animation: the resting height is the figure.

The rules are in `app/kansas-through-time/time-stand.ts`, apart from the drawing, and are tested without a graphics card.

## The first screen

- It opens on the warmest year of the statewide record (2012) and asks the visitor to find the coldest (1912). Both come from the data, not from the text. Once 2026 is in, it opens on the newest year and says how that year ranks: [adding-a-year.md](adding-a-year.md).
- Resting on or next to the year of a [Kansas story](kansas-stories.md) offers that story. It opens beside the land.
- Sound is off until turned on. It plays one note for each new figure of the chosen county, or of Kansas, placed between the least and the most in its own record and rounded to a five-note scale. It is silent while a story is open, and storms and earthquakes are never played.
- `?county=riley` opens with that county chosen.

## Drawing

- `time-scene.ts` draws every shape in the boundary atlas as one mesh. A small table of heights and colors moves them, so one year costs one table write and three draw calls. Light stays on the land: nothing shines up from the ground, and a chosen county is marked by a pale top and a bright outline. Hills on the tops are shading from the USGS ground file; they add no height.
- The HTML carries a finished picture, `public/through-time/first-*.webp`. The 3D code loads after the page has. Redraw the pictures with `node scripts/prepare-through-time-stills.mjs <address>` after changing the land, the light or the camera.
- The HTML holds only the tables the opening picture and the stories need. The rest come from `/kansas-through-time/figures` after the page has loaded (`later.ts` lists them). A measure chosen before they arrive waits, and says so if they cannot be fetched; it never shows gray counties for figures that exist.
- When frames come slowly the scene draws fewer pixels, never fewer counties. With reduced motion every change is one step.
- Without 3D graphics, or with the Map button, the flat map does the same job. It also shows the Kansas Territory land that is now in Colorado, which the 3D view leaves out.

`tests/kansas-through-time.test.mjs` checks the figures and heights. The `kansas through time` tests in `tests/explorer-startup.browser.mjs` drag, use the keyboard, open a story and choose a county at three screen sizes and without 3D.
