# The county arrival

The first screen of every county page. In about seven seconds all of Kansas lines up by one figure, the visitor's county
rises last and brightest, the camera drops to it, and it lifts out of the ground in one piece.

## How a county gets its fact

One rule covers all 105 counties. `scripts/prepare-county-facts.mjs` applies it and writes the figures the page uses
(`app/county-arrival.generated.json`) and the [list of all 105](county-facts.md). Nobody picks a fact by hand.

**First, every county's facts are put in order, strongest first:**

1. First place in an everyday figure: people, age, height and shape of the land, rain, warmth, size, growth, cattle, crops,
   farms, jobs, towns.
2. Second or third place in one of those.
3. First place in an older or quieter record: river gauges, wells, bridges, birthplaces in the 1880 census, early censuses.
4. Second or third place in one of those, or the county's own record: a river that rose and fell, a first census of 1,000
   people or fewer, or how its borders came to be. A county's own record is never shown as a ranking.
5. Fourth or fifth place.

**Then the kinds are shared out.** Each county starts with its strongest fact. While one kind of fact is told by more than
seven counties, the county that gives up least moves to another of its own facts, of a kind at least two counties smaller.
A county that is first in Kansas at something everyday never moves. It stops when no such move is left.

A yearly figure uses its newest year with at least 70 counties. A ranking says how many counties had a figure when that is
fewer than 105. Two counties that would show the same rounded number don't get a place. No two counties share a sentence.
A river is only used if this site draws it on the map, within a kilometer of a gauge with at least 60 complete years.

The rule has been changed twice. After a first run, birthplaces were moved behind the everyday figures and more figures
were added. Then the owner found the facts too alike: 23 counties told a birthplace and 21 the age of a river gauge. The
sharing out was added, with more figures (jobs, yields, farm size, births, new homes, wells, the climb of the land), and
the age of a gauge gave way to what the river did. No kind is now told by more than ten counties. Neither change was made
for the sake of any one county.

Never used as a county's fact: whose land it was, a removal, a massacre or a disaster.

## The five or six facts under it

One rule covers all 105 counties (`app/county-picks.ts`). Nobody picks a fact by hand.

- The page looks at sixteen records, in the six topics of the map: rain, warmth; water in the wells, river flow; wheat,
  cattle, corn, soybeans; people, ages, jobs, new homes; earthquakes, water well records; borders, census peak.
- For each record it puts all the counties that have a figure in order. **From each topic the county shows the record where
  its place is farthest from the middle of that order,** at either end. When two are equally far, the one listed first is
  shown. Earthquakes count only toward the high end, because most counties have few.
- A record needs a figure for at least 40 counties in the year compared, or 20 for the wells, where fewer are measured.
- A topic with no record for the county is left out. If that leaves fewer than five facts, the county's next farthest
  record joins them.
- The record in the large sentence is not told again. The people count and the census peak are never both shown.
- Each fact shows its whole record as a small line, says how it changed in words, and leads to its own section. A place such
  as "2nd highest of the 42 compared" is written only for the ten counties nearest an end, and never for a shared figure.

Never used: poverty, income, health insurance, crime, deaths, storm damage, drought or disasters. Their tables are not read.

**Today** is the newest temperature from the nearest reporting airport and any weather alert that names the county, both from
two of the feeds the page's own Today part reads. They load after the page. When a source is down the line says so.

## What the picture means

- Every point of ground is a measured height (USGS 3D Elevation Program), as on the Light Table.
- The columns are solid ground with the county's own land on top. The beds of stone and clay in their sides are only a
  drawing of earth, not a record. Nothing shoots up from the ground.
- All columns use one straight scale. When all the figures are close together the columns start at a figure stated on
  screen instead of zero. A county with no figure stays flat and is not named.
- Gold lights are towns, one for every 100 people in the 2020 census. Where a light falls inside a town is not a record.
- When the smallest county is the subject, the scale is set so its own column can be seen, and the largest counties run out
  of the top of the picture.
- Where a fact is not a ranking there is no line-up. The county acts out its own record instead:
  - **A river** runs through the county as wide as the water its gauge measured, year by year, then stands at its leanest
    year and swells to its fullest. The width is in straight proportion, along the drawn course inside the county. A year
    not measured in full shows only the gray course.
  - **A first census** is one light for each person counted. Where a light stands is not a record, and the page says so.
  - **Borders** are the county's own old shapes, drawn as each began, or its neighbors' moving around it if it never changed.

## How it behaves

It plays once for each county in a visit, and never when the address points to a section, when the visitor asked for less
motion, or when data saving is on. They all get the finished picture. Any tap, key or scroll skips to the end. A returning
visitor's 3D loads only when they reach for the land.

The first picture is the one the opening view ends on: the same camera place (`CHOSEN_VIEW`), the same sun or moon
(`app/kansas-light.ts`) and the same towns. The opening also leaves its last picture in the browser's session, so it stays on
screen while the county page loads its 3D. Without it, the finished picture stands darkened until the 3D is ready.

The still version (`app/counties/still-fact.tsx`) is drawn on the server and tells the same fact as one flat picture. It
opens from the same button for less motion and without 3D, and it is simply there without scripts.

`scripts/prepare-county-arrival-stills.mjs` draws the pictures from the running page.

Tests: `tests/county-arrival-facts.test.mjs` checks every number against its source, `tests/county-picks.test.mjs` the rule for the
facts under it, `tests/county-arrival.test.mjs` the timing, scales and pictures, `tests/county-pages-http.test.mjs` the finished pages, and `tests/county-arrival.browser.mjs`
the behavior in a real browser.
