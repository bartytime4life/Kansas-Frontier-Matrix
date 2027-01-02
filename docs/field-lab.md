# The Field Lab

`/field-lab` is a place to test a guess about Kansas. A visitor picks up an instrument, guesses by touching or dragging, and real records answer. It is linked from the start page's menu, the top of `/science`, the links under every page and `/all-pages`. The other labs stay as they are.

Every test has the same four steps: touch, guess, run, know. The guess is always drawn in chalk. **If it glows, it is a record.** Nothing shoots up from the ground.

## The Drill

Touch a place, stack a guess of what is below, then hold to drill. The column is the nearest driller's log, layer by layer.

- **Records:** 245,750 Kansas Geological Survey water well logs (WWC5) in the map tiles under `public/data/subsurface/`. Only the tiles around the chosen spot are fetched.
- **Never blended.** One column is one log. A gap in a log stays a gap. Nothing is drawn between two holes.
- **The driller's words** give each layer its color and material. A layer with a doubt in it ("possible shale") or no plain material is drawn gray as mixed or unclear. "No odor" is not a doubt about the ground. In the site's older sorting (`app/subsurface-materials.ts`) it still is.
- **The feet are true and the pace is ours.** Harder words drill slower. When the log ends, the drill stops.
- The page says how far away the hole is and whether GPS or the land survey placed it. Half the logs stop by 65 feet, so a short one offers the nearest deeper log.
- **The first sentence** follows one rule: coal, then salt, then gypsum, then where the water stood, then the most common rock. The blue line is where the water stood on the day the well was made.

### Keep going down

When the log ends, **Keep going down** pulls the view back and stands the nearest deeper hole on record beside the water well, at one scale. The visitor marks a guess on a ruler down to 7,000 feet, then holds to drill.

- **Two holes, never one column.** The page gives the distance between them, the year and what the hole was.
- **Nobody wrote down the rock here** is plain gray. A hole with no names says so, and one button offers the nearest hole that has at least three.
- **Rock names** come from the state's list of tops. A name starts where somebody placed it and runs to its recorded end. With no recorded end its color fades out. The names, their order and their plain words are in `rock-names.ts`; the words follow KGS Bulletin 189.
- **Left out on purpose:** names of people, leases and companies, holes that were planned and never drilled, holes that turn sideways, and depths far past every neighbor. `deep.generated.json` counts each.

### Mines

One rule picks what is near (`nearestMine` in `mine-model.ts`): a mine with a depth in print, then an outline, then a mine that is underground or of something rare, then the nearest pit.

- **A depth in print:** the drill breaks into a hollow room. There are three, also offered at the start as **Drill into a mine**: salt at Hutchinson (KGS Bulletin 214, 1978), coal near Pittsburg (Bulletin 52 part 5, 1944), and lead and zinc near Treece (Open-File Report 83-2, 1983).
- **An outline and no depth:** the outline lies on the land over the words "Depth not recorded".
- **Only a point:** a small mark, and what was dug.
- Beside any old mine the page says to stay out. Places are rounded to a hundredth of a degree and shown as "less than a mile" or whole miles, with no name and no map, so the page is not directions to a mine.

### The packed files

`python3 -I scripts/prepare-deep-holes.py <download folder> public/data/field-lab` reads the Kansas Geological Survey's `ks_wells.zip`, `ks_tops.zip` and `wwc5_wells.zip`, its quarries and mines layer, and the Kansas Department of Health and Environment's map of coal mines from before 1977. It writes `public/data/field-lab/deep/`: an index, one file for each half degree of holes, one water file for each log tile, and the mines. Dates, prints and counts are in `app/field-lab/deep.generated.json`. The page fetches the index and one water file once a spot is chosen, and nothing else until somebody keeps drilling.

## The Rain Window

Slide a window over 18 months, from the July before a harvest to its December. The 76 harvests of 1950 to 2025 line up from driest to wettest for those months.

- **Records:** statewide monthly rain (NOAA nClimDiv) and statewide yields (USDA NASS), packed by `scripts/prepare-field-lab.mjs`.
- **The slow change** over the years, a quadratic curve, is taken out of both rain and yield. The match is the correlation of what is left.
- **Luck.** "Could it be luck?" deals the harvests to the wrong years 2,000 times and tries every window the visitor tried each time. The line to beat is what luck passes one time in 20. It is about 0.22 for one window and 0.37 for all 171.
- The page says "follows the rain" only when the match passes luck's line and is 0.45 or more. Below that it says "only a loose match" or "no clear pattern".

| Window | Wheat | Corn |
| --- | --- | --- |
| January to December | 0.22 | 0.43 |
| September before to May | 0.57 | 0.09 |
| October before to April | 0.66, the best of 171 | |
| June to August | | 0.45 |

Planting and harvest dates come from USDA's [Usual Planting and Harvesting Dates](https://www.govinfo.gov/content/pkg/GOVPUB-A-PURL-gpo22297/pdf/GOVPUB-A-PURL-gpo22297.pdf).

## The Microscope

Pick a depth in a tube of mud from Cheyenne Bottoms, guess how much of its pollen is grass, then count the grains one by one.

- **Records:** G. G. Fredlund's 1995 pollen counts, from the North American Pollen Database (NOAA NCEI). A sample holds 26 to 500 counted grains.
- **The counts are real and the order is ours.** The paper record gives totals, so the grains are dealt in a random order.
- "Count them 200 times" deals the same grains 200 ways. The number to trust is where 19 in 20 of those counts stay within 5 points. It is 222 grains at 15.4 meters.
- When the count is done the lens shows every grain at once, sorted by kind, so each slice is that kind's share.
- Pollen in mud is not a map of what grew. Some plants shed much more than others, and the page says so.

## The Seismograph

983 stones in a sieve, one for each recorded Kansas earthquake of magnitude 2.5 or more from August 1981 to December 2025 (USGS). Guess how many reach 3.5, shake, then guess again at 4.

- 300 reached 3, 75 reached 3.5 and 13 reached 4. The largest was 4.9, in Sumner County in November 2014.
- Fewer instruments watched before 2014, so the paper can't show by itself how much the shaking grew. It counts the past and predicts nothing.
- When the shaking stops the view moves in: the stones that are left are set out, largest that fit, in the order the earthquakes came. Thirteen or so also carry a county and a year.
- The stones really push on each other (`seismograph-stones.ts`). The same start always settles the same way.

## The River Gauge

Draw the line you expect, then let the water in. It opens on the Arkansas River at Garden City. The other 151 gauges with 30 or more full years load only when someone asks for another river.

- The middle year carried 104 cubic feet a second before 1970 and 0.3 since 1990. The years 1970 to 1986 were not recorded and stay a gap.
- **Only 32 of the 152 gauges show a clear change**, and the page says "no clear change" for the rest.
- What the drop is due to comes from the [Kansas Geological Survey](https://www.kgs.ku.edu/Hydro/UARC/background.html), for this river only.

## The Storm Counter

Every recorded tornado since 1950 hangs from the cloud under its decade. Guess the 2000s, count, then leave out the weak ones.

- All tornadoes: 553 in the 1950s and 1,131 in the 2000s. Rated 2 or stronger: 163 and 90.
- This can't say whether Kansas has more tornadoes. NOAA's [tornado questions page](https://www.spc.noaa.gov/faq/tornado/) says weak ones are found more often now, and old ratings often came from [newspaper accounts](https://www.spc.noaa.gov/publications/mccarthy/tor30yrs.pdf).
- No deaths, injuries, damage or sound.

## The Loom

The open bench. Choose a place and two kinds of record, guess whether they move together, and weave. Each year (or month) is one thread, from its place among one thing's highs and lows to its place among the other's. Threads side by side rise together, an hourglass means one goes up as the other goes down, and a tangle means no link. It opens on summer heat and corn in Osage County.

- **Records:** 27 kinds, for Kansas and its 105 counties, from files the site already publishes (`scripts/field-lab-bench.mjs`). Each place is one file of about 8 KB, fetched only when it is chosen.
- **Fair tests.** The slow change (a quadratic curve) comes out of yearly records first, and the usual season out of monthly ones. A pair needs 20 years or months in common. Counts that only drift, such as people and jobs, are used as the change from the year before.
- **Not allowed together:** two things worked out from the same measurements, such as drought and rain. The menu says why.
- **Luck.** The second thing's years are dealt out wrong 2,000 times, in runs of 5 years or 12 months. The line to beat is what luck passes one time in 20, and it rises with every test a visitor runs. We checked this by turning one record back to front, which breaks any real link: about 6 pairs in 100 still pass.
- **Left off after that check:** monthly drought (it changes too slowly for six years of months), earthquakes (nearly all came in one burst) and energy totals (used as yearly change instead).
- Below a match of 0.45 the page adds "loosely". It always says that a link isn't a cause, and "No clear link" gets the same page as any other answer.
- **The town counts** in the first menu won't weave. They open a question of their own: of 7,312 census counts of Kansas towns, 30 in 100 start with 1 and 4 in 100 with 9 (Benford's law).

[Every dataset, and what tests it](field-lab-datasets.md) lists each dataset and lab on the site, with the tool that uses it or the reason none does. "Show the work" on the Loom opens the same list.

## Could it be luck?

The River Gauge and the Storm Counter deal the years to the wrong places 2,000 times (`luck.ts`). Years move in runs of five, because wet years come together and single years would make luck look too weak. The climb in all tornadoes is within luck's reach (215 of 2,000 did as well). The fall in those rated 2 or stronger is not (13 of 2,000).

The pile of wrong orders picks its own grain size (`heapShape` in `luck.ts`), so it fills most of the picture on any screen.

## The next step

Every answer ends with one button that begins "Next:" and follows from what was just found. The rules are in `next-step.ts`.

| After | Next |
| --- | --- |
| A deep hole or a mine | The nearest river gauge, with its distance |
| The Rain Window | The same crop against winter warmth (wheat) or summer heat (corn) |
| The Microscope | Drill at Cheyenne Bottoms |
| The Seismograph | Drill in the county of the largest earthquake |
| The River Gauge | Rain against that river when the Loom holds the same gauge, otherwise drill in its county |
| The Storm Counter | Rain against tornadoes |
| The Loom | The tool that looks closer at one of the two things, otherwise drill in that county |

The next tool opens set up and waits for a guess, and the Back button returns.

## What a visitor can keep

- **Fact card:** one sentence under 20 words with its source. It can be saved as a picture, copied, or kept in the notebook on the device.
- **Take the data:** a CSV of exactly the rows used, with the source and method in each row.
- **A link** reopens the same place or months with the answer hidden until someone guesses: `?tool=drill&at=-100.9413,38.453` (add `&deep=1` for the deep hole or `&land=1` for the mine near it), `?tool=drill&mine=salt` (or `coal`, `lead`), or `?tool=rain&crop=wheat&months=2-10`. Month 0 is the July before harvest. The others are `?tool=microscope&depth=1540&deal=1`, `?tool=seismograph&size=3.5`, `?tool=river&gauge=07139000`, `?tool=storms`, `?tool=loom&place=20139&with=heat-summer.corn` and `?tool=loom&spool=towns`.

## Without 3D, with less motion, with a keyboard

Only the Drill uses 3D. Without it the Drill runs the same steps on a flat drawing (`drill-flat.ts`). With less motion, each press goes down one layer and nothing slides. Every control is a button, a menu or a slider that arrow keys move, and every result is also text.

## Files

- `app/field-lab/`: `front.tsx` is the first screen, `drill.tsx` and `rain.tsx` the instruments, `drill-model.ts` and `rain-model.ts` their arithmetic, `lab-facts.ts` the facts and tables, `lab-state.mjs` the links.
- The Drill below the water wells is `deep-model.ts` and `deep-data.ts` (holes), `rock-names.ts`, `mine-model.ts` and `mine-land.tsx`. `tests/field-lab-deep.test.mjs` checks them.
- The other four each have an instrument (`microscope.tsx`), its arithmetic (`-model.ts`), its drawing (`-paint.ts`) and its packed records (`.generated.json`). They share `stage.ts` (the canvas), `luck.ts` and `tool-facts.ts`.
- The Loom is `loom.tsx`, `loom-model.ts` (the arithmetic), `loom-paint.ts`, `loom-things.mjs` (every kind of record), `loom-map.tsx`, `loom-towns.tsx` and `loom-list.tsx`. The list of datasets is `every-dataset.mjs`; after a change run `node scripts/prepare-field-lab-list.mjs`.
- `node scripts/prepare-field-lab.mjs` packs the records. `node scripts/prepare-field-lab-stills.mjs <address>` redraws the front pictures from a running site.
- `tests/field-lab.test.mjs` checks the packed files and shown numbers against their sources, and all 171 windows against a second calculation.

## The Field Kit

Two experiments done outdoors, with things people already own. They stand under the seven tools as **Now go outside**. A visitor guesses, goes out, comes back with a number, and sees it among the real records. Their own number is always in chalk. **If it glows, it is a record.**

- **Nothing measured reaches the site.** It is kept in this browser under `kfm-field-kit-v1` (`kit-store.ts`). "Forget" buttons under "Show the work" clear it. A fact card, a download or a notebook entry is made on the device.
- **A sent shadow** is written after the `#` in a link, which browsers don't send to the site, and is taken out of the address once read. It holds the nearest town, the day, the stick and the shadow. The visitor sees that before sending.
- **Place** is a county and a town from a list. The device's location is never asked for.
- Once an experiment is open it needs no signal, and its steps print on one page (`PaperSheet`).
- "See an example" is worked out, not measured, and says so everywhere, the card included. Nothing from it is kept.

### The Shadow Stick

The length of a stick's shadow at midday gives how far north a person is (`shadow-model.ts`).

- **The sun** comes from `app/sun-chart.ts` (NOAA's equations). The bending of light by air is taken out. The tests check every month, at three latitudes, against the night sky's separate equations.
- **The band** joins a quarter inch in the reading, a quarter of the shadow's soft edge, and a stick leaning one degree. That is about 20 miles on January 2 and more than twice that in June. The lean matters most. More tries narrow it; tries that disagree widen it.
- A result far from the chosen town is asked about ("Was that centimeters?") and never changed without a yes.
- **The size of the Earth:** 360° divided by the angle between two people's shadows, times the miles between their towns from south to north. If the days differ, the sun's own movement is taken out. Places too close together get no number. From Liberal and Oberlin, 192 miles apart, one try at each end could land from about 22,000 to 29,000 miles; the real distance through the poles is about 24,860.
- The sticks on the curved ground are drawn far too tall, and the page says so. The land on the globe is Natural Earth's 1:110m outline (public domain, from the `world-atlas` package), turned so Kansas is on the sunlit edge. Redraw it with `node scripts/prepare-field-kit.mjs <land-110m.json>`.

### The Star Count

How many stars a person can see inside Orion, or inside the Summer Triangle when Orion is not up in the evening (`stars-model.ts`).

| Fainter limit | 3 | 4 | 4.5 | 5 | 5.5 |
| --- | --- | --- | --- | --- | --- |
| Orion | 4 | 8 | 11 | 22 | 29 |
| Summer Triangle | 2 | 6 | 13 | 27 | 47 |

- The stars are the site's own list (`docs/night-sky.md`), corners left out. Stars closer than 4 minutes of arc are joined, because an eye can't split them. The list stops at magnitude 5.5, so a higher count is reported as darker than it can measure.
- The page offers the next evening with the sun 15° down, the pattern 32° up, and no bright moon in the sky, before 11:30 at night. It doesn't know about clouds.
- The glow of the sky is a drawing. Counts are never sent anywhere. The page points to [Globe at Night](https://globeatnight.org/) for people who want to take part.
