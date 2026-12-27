# The county arrival

The first screen of every county page. In about seven seconds all of Kansas lines up by one figure, the visitor's county
rises last and brightest, the camera drops to it, and it lifts out of the ground in one piece.

## How a county gets its fact

One rule covers all 105 counties. `scripts/prepare-county-facts.mjs` applies it and writes the figures the page uses
(`app/county-arrival.generated.json`) and the [list of all 105](county-facts.md). Nobody picks a fact by hand.

1. **First place in an everyday figure**: people, age, height above the sea, rain, warmth, size, growth, cattle, crops,
   farms, and summer and winter temperatures. The order of the figures is fixed in the script.
2. **Second or third place** in one of the same figures.
3. **First place in an older or narrower record**: river gauges, bridges, birthplaces in the 1880 census, early censuses.
4. **Second or third place** in one of those.
5. **The county's own record**, for counties that lead nothing: borders that never moved, a long river record, a small
   first census, or how often its borders changed. These are never shown as a ranking.

A yearly figure uses its newest year with at least 70 counties. A ranking says how many counties had a figure when that is
fewer than 105. Two counties that would show the same rounded number don't get a place. No two counties share a sentence.

The rule was changed once after a first run: birthplaces were moved behind the everyday figures, and more everyday figures
were added. It has not been changed for the sake of any one county.

Never used as a county's fact: whose land it was, a removal, a massacre or a disaster.

## What the picture means

- Every point of ground is a measured height (USGS 3D Elevation Program), as on the Light Table.
- All 105 columns use one straight scale, stated on screen. Each line on a column is one more step of that scale. When all
  the figures are close together the columns start at a stated figure instead of zero.
- For population, each light on a column stands for the number of people stated on screen.
- When the smallest county is the subject, the scale is set so its own column can be seen, and the largest counties run out
  of the top of the picture.
- Where a fact is not a ranking there is no line-up. The county acts out its own record instead.

## How it behaves

It plays once for each county in a visit, and never when the address points to a section, when the visitor asked for less
motion, or when data saving is on. They all get the finished picture. Any tap, key or scroll skips to the end. A returning
visitor's 3D loads only when they reach for the land. Without 3D the finished picture stays.

`scripts/prepare-county-arrival-stills.mjs` draws the pictures from the running page.
