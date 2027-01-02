# How every lab opens

Earthquakes, Tornado season and Daily air quality were the first three, on December 31, 2026. Heat and rain, Weather twin, County drought,
2012 drought replay and River flow came next, then Water chemistry, Soil profile, Sunlight and sky, and Terrain, then
Flint Hills fires, Kansas crops since 1866, Harvest ledger and the Cheyenne Bottoms pollen, then
Treaty lands, Kansans in Congress, Oil and gas, Boom and ghost towns, and Paper towns. The pieces are in `app/labs/lab-frame.jsx`.

1. `LabOpening` holds the question, in plain words.
2. `LabPicture` holds one large picture of the records. It keeps its height while the records load.
3. `LabSay` is one sentence that says what the picture shows, with its numbers and years.
4. `LabControls` holds at most two controls. Any others go in `LabMore`, "Change what you see".
5. Up to three `LabPart` pieces hold the detail, closed. A link to anything inside a part opens it, also when the records arrive late.
6. One more `LabPart`, "Sources and method", holds station numbers, file rows, codes and limits. They stay in the downloads too.
7. `LabEnd` is one small row: the report, the downloads, the links and saving.

Steps 1 to 4 fit a phone's first screen (390 by 664). `tests/labs-open-on-picture.browser.mjs` checks this; it runs like the menu test in
[site-navigation-20261223.md](site-navigation-20261223.md).

## Pages outside the labs

The Farm season planner, Grain markets and freight, and the Civic atlas open the same way since January 2027. They read `?county=`, and
`app/county-pick.tsx` is the county menu of the first two.
Latest Kansas numbers, the Surveyors' field notes and Historic places followed in the same month.

- The planner draws one well as ground above water. `scripts/prepare-farm-wells.mjs` says how each county's well is chosen.
- Grain markets draws bushels an acre in one county, because the site holds no prices or freight charges of its own.
- The Civic atlas draws how many people live in each county, with three doors: voting, budgets and laws.
- Latest Kansas numbers opens on the figure, of those checked every hour, that moved most for its size in the last week. Every subject is one
  closed line below. When the feed is down it shows `app/latest/saved.generated.json`, with its date (`scripts/save-latest-kansas.mjs`).
- The field notes open on a real page with one line outlined, ready to type. Three checked pages take turns by day. A page the visitor began comes first.
- Historic places draws one dot for each listing, and reads `?county=`. Anything the National Register lists as a "site" is left out, because
  some are archaeological (`scripts/prepare-historic-places.mjs`).
- Frontier trails draws the Park Service's own lines over the counties, and reads `?trail=` (`scripts/prepare-trails-map.mjs`). A cattle trail is
  always dashed, because it is a route that was studied and not an official trail.
- The county family tree is drawn on the server, and a tap on a county is an ordinary link. A name that would run into another one on a phone is left to the tree below.
- Downtown Garden City shows its whole sheet, because the sentence counts every building on it.
- Bridges, wildlife areas and drought share one opening, `app/explore/county-guide.tsx`, and all read `?county=`. Their pictures and figures come from
  `scripts/prepare-guide-maps.mjs`, which says what to save first. Drought asks for the newest week and shows the saved one, with its date, until it arrives.
- People and events (`/history/people-events`) opens on its entries by the ten years they begin in, from `app/history/people-events/years.generated.json`.
  Run `node scripts/prepare-people-events-years.mjs` after the list changes. A year is the first whole one in an entry's own date; an entry without one is counted, never guessed.
- The two map tools keep their own layout. On a phone the Event Observatory (`.event-workspace` in `app/globals.css`) shows four buttons, the map and the clock; "Dates" and "More" hold the rest.
  The Satellite library shows the dated picture, its day and its layer. Local time leads in both places where the Observatory shows a time, with the exact UTC time beside it.
- Walk-in hunting tracts are dots and counts only. Their contract numbers and notes stay out of the picture and the figures.
- A calculator starts with an example, and says that it is one.

## The pictures

- `dot-columns.jsx` stacks one dot for each record, by year or by month. The scale is ordinary and starts at zero. A year or month with
  nothing recorded says 0. The unfinished year is left out. Touch, a mouse or the arrow keys give the exact number, with its year.
- `rows-over-time.jsx` draws one bar for each day or week, in one or two rows on the same ordinary scale. Heat and rain, County drought,
  2012 drought replay, River flow, Soil profile and Sunlight and sky use it. Terrain uses it for a line across the land, with towns as `marks`. A day with no reading is hatched, never a zero. The line above the picture gives the exact
  figure and its date, by touch, mouse or arrow keys. Drought keeps the same four colors in every lab, from `drought-words.mjs`.
- `dots-over-time.jsx` draws one dot for each sample at its real date. A sample with too little to measure is an open ring, never a zero.
- `daily-air-quality/air-year.jsx` draws a year as twelve rows of days. A day with no reading is an empty outline, never a zero. A dot marks
  the days at or above the chosen level, so color is not the only sign.
- Flint Hills fires opens on its map. `LabOpening beside` stands a tall map whole on the left of a wide screen; on a phone the map shows the middle and
  moves to the county being read. The arrow keys go from the county that burns most to the one that burns least.
- `county-map.tsx` is the county map for Oil and gas and Paper towns. A touch picks a county, and the arrow keys go from the most to the least. It can print
  a number on each county. Oil is copper and natural gas is teal. A county with nothing listed is dark gray, never the lowest color.
- Treaty lands has its map with a line of dates below it, each at its real place in time. The arrow keys move from date to date.
- Kansans in Congress draws one row for each seat. Populist bars are striped, so color is not the only sign.
- Boom and ghost towns draws one line for each post office, from its opening to its closing. A dotted line has no closing year in the record.
- Kansas post offices has its map with the number open each year below it. A dot is an office with a known place; gold ones closed in the last
  five years. The sentence counts every office, with or without a dot.
- `crop-colors.mjs` holds one color for each crop, from [chart-style.md](chart-style.md). Wheat is always gold.
- No bar in a lab uses a logarithm. When a count is too small to see, its number is printed beside it.
- With no day in the address, the picture, the detail, the links and the report all start on the same standout day. Soil profile does the
  same with depth: the deepest one with readings on at least half of the days.
- Where Kansans came from uses the county map for 1875 and 1880. Each county prints its place in two or three letters. People are rose, from
  `people-color.mjs`, when one place is shown.
- Newspaper words draws each page as a sheet of paper: the top half is the first word, the striped bottom half is the second.
- Fort Larned opens on a photograph, with a small plan that fills in the side it stands on. A link to a building opens its part and its photograph.
  `LabOpening beside="photo"` puts a wide photograph on the left of a wide screen.
- Then and now opens on the two air pictures, one over the other, with the slider as its control. `beside="square"` keeps the whole square on a
  wide screen; a phone trims the top and keeps the bridge.
- County coverage colors each county by how many of its records there are. It opens on air quality, the only set with whole counties missing.
