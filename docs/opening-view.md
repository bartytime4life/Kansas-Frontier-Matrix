# The Kansas model

The front door is one screen: Kansas as one solid block of land, with three controls. **Place** finds or taps a county or town. **Topic** changes what the whole state shows. **Time** goes from the first record to now. The older map, with every layer, is the "Expert map" in the menu.

## Which address shows what

| Address | Page |
| --- | --- |
| `/` with nothing after it | The model (`server/opening-view.mjs` hands it to `app/kansas/page.tsx`) |
| `/kansas`, `/map`, `/arrive` | The model |
| `/?map=expert`, `/explorer` | The expert map (`app/page.tsx`) |
| `/?` and anything after it: saved, shared and embedded views of the older map | The expert map, exactly as before |

The model keeps what it shows in its address: `for` (a kind of work), `topic`, `show` (the choice inside a topic), `year`, `place` and `with` (the county it is compared with). `app/arrive/model-address.ts` reads and writes it. A latest year is left out, so a kept link moves on when new figures come out. A word it doesn't know is ignored. People keep these addresses, so the ids in `app/arrive/topics.ts` and `app/arrive/roles.ts` must not change. A step inside the model at `/` first gives that step the address `/kansas`, because Back to a bare `/` could otherwise be answered with the expert map's data.

## The six topics

| Topic | Now | Over time |
| --- | --- | --- |
| Weather | The last hour of radar, wind and temperature at airports and National Weather Service alerts, smoke drawn in the past 24 hours | Warmth and rain since 1895 |
| Water | River gauges, drought | River flow since 1896, winter water levels in wells since 1961 |
| Farms | | Wheat since 1926, soybeans since 1940, corn since 1958, cattle since 1975 |
| People | | People since 1860, jobs since 1998, new homes since 1990 |
| Ground | Hills | Water well records since 1975, cumulative oil and gas holes by year-end starting with 1900 (with separate pit, quarry and mine counts), earthquakes since 1981 |
| History | Today's counties | County lines since 1855, and a link to Kansas through time |

Only one topic is ever on the land. `app/arrive/topics.ts` holds each choice's colors, words and source. The yearly figures come from the site's released tables (`app/arrive/figures.ts`). The page carries only the table its address asks for; the others come one at a time from `/api/kansas-figures`, under an address that changes when a figure does.

Rules the words and colors keep:

- A missing figure is gray and reads "No figure". It is never zero. Years without a figure for any county are not on the line of years, and winters with fewer than 20 counties measured are left out of the wells.
- A county takes the driest drought level that covers at least half of it, and the thickest smoke drawn over any part of it.
- Temperatures older than two hours are shown as the last ones, with their time. When a source is down the page says so in plain words.
- Without an answer from the alerts source the card says nothing about alerts. Silence is not an all-clear.
- Two counties get a "times" sentence only where a ratio means something. Warmth, river flow and well levels are only shown side by side.
- History says when lines were drawn. It never says whose land a county was.
- A color belongs to the legend. The hills shade it a little; the time of day does not change it.

`node scripts/prepare-well-records.mjs` rebuilds the well records per county and year from the Kansas Geological Survey's WWC5 file. `node scripts/prepare-deep-wells.mjs` rebuilds "Wells and mines" from the Drill’s own files and assigns records to the current county boundaries.

"Wells and mines" counts dated holes in each county through the end of the selected year.
The first point includes earlier holes. In the December 16, 2026 snapshot, 63 of the 136 holes
in the 1900 total predate 1900. The 339,766 dated holes through 2025, 95,297 undated records,
643 later records and 7 outside the county polygons reconcile to 435,713 source records.
Mine and pit estimates come from maps in that snapshot and stay fixed as the year changes.
The Kansas Geological Survey supplies well and quarry records. Coal mine outlines come from
the Kansas Department of Health and Environment.

The card lists undated holes separately and warns visitors to stay out of old mines. It shows only county totals. The Drill opens at the center of the selected county.

## Kansas for your work

The first screen offers eight kinds of work: farmer, engineer, scientist, economist, government official, historian, archaeologist and teacher. Choosing one replaces the six topics with up to six maps picked for it, and opens a card with three pages, the tables to download and, where needed, what the records can't do. "See the county" then opens the part of the county page that fits. "Change work" goes back.

- `app/arrive/roles.ts` holds all of it. A new kind of work is one more entry, made only of maps, pages, map layers and tables the site already has; `tests/model.test.mjs` checks each one.
- Each kind of work offers two or three questions. Selecting a question opens the relevant map and year, with the answer in the heading, the first line or the map colors. Keyboard focus moves to the heading.
- On a phone, questions appear in “Tools and data”. The card closes when you choose a question. On short landscape screens, the work controls sit beside the menu so the timeline stays accessible.
- A role changes what is offered first. It hides nothing, asks for nothing and is kept only in the address (`/kansas?for=farmer`), not on the device or the server.
- A county's card has one more button once a kind of work is chosen: "Tools for farmers here". It opens the same pages, questions and tables in the card's place, and its × or Escape goes back to the county. `app/arrive/role-links.ts` sets each page that can show one county to that county. The county is kept only in the address.
- A button pressed before the model's code has arrived is remembered by a line of script in `app/kansas/page.tsx` and answered as soon as it can be.
- A chosen county's name and figure move down just enough to stay clear of the heading.
- Where eight buttons don't fit (a phone narrower than 360 or no taller than 640 pixels), one list holds them, and the card opens from "Tools and data".
- Archaeologists are told that places of archaeological sites are left out on purpose. No role may offer them.

## The card

Before a topic is chosen the card opens on the one fact that sets the county apart, the same as on its own page (`docs/county-facts.md`), then says what is in force and the temperature there now. Two counties are compared by temperature, or by their facts when an airport nearby is silent, with the alerts in force in either one under them. The chosen county is lit as one warm shape with a broad border, and the rest of the land goes quiet; under a topic's colors only the rest goes quiet, so a color keeps its meaning.

With a topic: one large figure, one or two sentences with the date, the county's whole record as a line, the source, and three buttons: See the county, Compare, Save or share. `app/arrive/answers.ts` writes all of it from the records. Compare takes a second county from the search box or from a tap on the land. Save keeps the county in My places, in this browser. Share sends the address.

## Playing the years

Every map with a line of years has a Play button. It starts at the first year when the newest is showing, goes on from the year in view otherwise, and stops at the newest. Only published years are shown, with nothing made up in between. A gap of more than a year lasts up to three times as long. `app/arrive/pace.ts` never lets a color change more than three times a second, because faster flashing can harm people. It slows down for visitors who ask for less motion. Another map, a year chosen by hand, or leaving the tab stops it. Another county doesn't. Figures are not read aloud while they play, and the address is written once it stops.

## The weather of this hour

*Weather, now* lays NOAA's own radar pictures on the land (`app/arrive/use-radar.ts`), with the wind and the alerts (`app/arrive/weather.ts`).

- The newest picture comes when Weather is opened. The other pictures of the last hour, about fifteen, come only when somebody plays them or moves the line of time. Nothing plays by itself.
- Each step is one picture NOAA took, cut to the next without a blend, at most about twice a second. The time on screen is always the time of the picture on the land. Where two pictures lie further apart, the wait is longer.
- A picture that didn't come leaves the land bare and the page says so. Another picture never takes its place.
- After 15 minutes without a new picture the page says nothing newer has come in. After an hour the radar is "not available" and nothing is drawn.
- NOAA's colors are shown as they are. The page calls an echo rain or snow from 15 dBZ up; anything weaker is "faint echoes", which can be light snow or drizzle, but also birds or dust.
- The radar sees what is in the air. The words say "on the radar", because rain can dry up before it reaches the ground.
- Arrows lie on the land at airports and point where the wind is going. Longer is stronger. A diamond is calm air, or wind without a steady direction. They are measured, so they don't drift.
- An alert the Weather Service drew a shape for, such as a tornado warning, keeps that shape. Any other alert tints the counties it names. Tints lie under the rain, so they never change what its colors say.

## Show me around

The first screen has one button, *Show me around*. It walks five views (`app/arrive/tour.ts`): the wells falling, the tornadoes of 2007, one county close up, the cut, and the weather now. Each stop is a view the address can name, so Back, a sent link and Close all leave the visitor somewhere real. Nothing plays by itself: the visitor presses Next. A touch of the land ends the tour where it stands. The tour's words stand only over the view the tour chose: the browser's Back, another topic, a county or a year ends it.

The county stop shows the county this browser has kept, or Sedgwick. On a short phone the title gives its place to the sentence and stays for screen readers.

## Room on a phone

Kansas is about twice as wide as it is tall, so on an upright phone the screen's width decides how large the land is, and room is left over above or below it. How much depends on the topic: some have a legend and a row of choices, and History has neither. So on an upright phone at least 641 points tall, the page measures the room between the words and the controls and stands the land in the middle of it (`--mid`, set in `model.tsx`). Shorter screens, a chosen county and the cut keep their own fitted places.

## Stories on History

*History*'s line of years stops at every year the county lines changed and at every one of the twelve checked stories (`app/kansas-stories.ts`), each in the year it happened: Nicodemus stands at 1877 and Greensburg at 2007, though their maps on *Kansas through time* stand at the next census. At a story's year the page says its date, title and place, names and outlines its counties, and links to the whole story. Only that one line of each story travels with the model. Every county of a story is outlined, not only the first.

Towns appear on *History* as dots, from post office opening dates. A town of today (a city or a Census named place, 742 in all) gets its dot from the year a post office first opened under the town's own name in its own county, in the Blevins and Helbock list *US Post Offices* (2021, CC0). 695 have such an office; the other 47 are never shown, and the page says so. No year is guessed. The year is that of the office, not of the town: Leavenworth's first office was named "Leavenworth City", so Leavenworth arrives in 1871. The words always say "had a post office under their name", never "was founded". The list and its corrections are the Post offices lab's (`data/lab-sources/post-offices/`, `scripts/prepare-post-offices.mjs`), so they exist once. The years are made by `scripts/prepare-town-posts.mjs` into `app/arrive/town-posts.generated.json`, which is fetched only for *History*. The places table was not used for this: it knows a town only from the first census table that lists it, which is 1900 or 1910 for most.

## Tornadoes

*Weather* has a choice *Tornadoes*: every tornado the Storm Prediction Center recorded as starting in Kansas, 1950 to 2025, one year at a time. A line joins the reported start and end; it is not the damage it did. A tornado with no reported end is a dot, and no end is made up. Stronger ones are thicker and drawn last, so a weak one never hides them. Counties are tinted by how many touched them, which counts a long path in each county it crossed; the number in the title counts each tornado once.

The page says that early years are undercounted. Ratings are called F before 2007 and EF from then on.

`node scripts/prepare-tornado-paths.mjs` packs the paths from the Tornado Season lab's file (`public/labs-data/tornado-tracks-*.json`) into `app/arrive/tornado-paths.generated.json`. They travel with the subject's table from `/api/kansas-figures?id=tornadoes`, only when somebody chooses it (about 47 KB packed). Run the script again when that file changes.

A tornado with no reported end is drawn as a filled circle. A canvas strokes nothing for a line with no length, so until January 2 2027 these dots were missing from the 3D land, though the flat map had them.

## Turning it and coming closer

A drag turns and tilts the land. The wheel or two fingers bring it closer, up to five times, around the pointer. Once closer, a drag moves it, and two fingers still turn it. A drag never chooses a county. The same things work from one small button, "Turn and come closer", which opens five more; on a small screen it makes way for a county's card. `app/arrive/hold.ts` holds the arithmetic.

- However it is turned, the whole state fits the space between the words and the controls.
- A county chosen while the land is close comes to the middle and stays close.
- The stars stand in the north, so they go out when the land no longer faces north.
- Turned or close, "See the county" opens the county page from its own beginning instead of handing over the picture.
- Inside another site's frame the wheel and touch belong to that site. The mouse and the buttons still work.
- The turn is not kept in the address.

## Names close up

As the land comes closer, names appear in order: large towns, rivers, then small towns (`app/arrive/near-names.ts`). How many people a town needs, and how large a river must be, depends on how many pixels the land takes, so a phone and a desktop fill up alike. A name that would cover another, the words, the card or a button is left out. River names show only where the rivers are drawn.

The card's round button, or a second tap on the county, brings the chosen county closer until it fills its space, with its figure still beside it; the same button, or closing the county, brings the whole state back. Then the county's own file of heights loads (70 to 160 KB, more than four times finer), and its rivers and lights are drawn again, thinner. Nothing of this is asked for before somebody comes closer, so the page starts as fast as before.

## The cut through the ground

Ground > The cut takes the front of the land away along a line from Colorado to Missouri and shows what water well drillers wrote down under it, to 300 feet. `app/arrive/cuts.ts` holds the rules.

- There are 52 lines, 4 miles apart. Each is split into steps of 2 miles, and each step shows one real log: the deepest within 2 miles of the line. Two logs are never blended, and nothing is drawn between them. Where nobody logged the ground, or not so deep, it stays dark. About 9 steps in 10 have a log, and half of all logs stop by 65 feet.
- The colors are six kinds, sorted from the driller's words by the Drill's own rules. Shale and coal share one color, and so do limestone and gypsum. A short blue bar is where the water stood when that well was made.
- Depths are drawn about 1,100 times deeper than life on a wide screen and about 3,000 times on a phone. The page says "more than 1,000 times", which a test checks.
- The handle moves the line, and a tap on a stripe opens the Drill at that same log. A chosen county brings the line to its middle, and its card says what the deepest log there found, with a button to the Drill. So everything works from a keyboard too.
- The line is in the address as its latitude (`line=37.66`).
- `node scripts/prepare-cuts.mjs` packs the logs from the Drill's files into `public/data/subsurface/cuts/cuts.json.gz` (228 KB). It is asked for only when somebody opens the cut. Run it after `public/data/subsurface` changes.

## What is real in the live view

| On screen | Source |
| --- | --- |
| Height of the sun, moon and stars, the moon's phase, light and shadow | Calculated for the current minute (`app/night-sky.ts`, `app/moon.ts`) |
| Ground | USGS 3DEP heights, drawn 34 times taller than life. The page says so |
| Color of the land without a topic | How far east it is: green in the east, wheat gold, then clay red in the west. Mood, not a map of crops |
| Blue lines | Named rivers from the Light Table's rivers file |
| Gold lights | Towns with a census count, one light for every 100 people (`app/city-lights.ts`). Where one light falls is not a record |
| Blue dots | River gauges that measured a flow in the past day |

The colors of the sky and of the light are mood (`openingSky` in `app/arrive-model.ts`). White words on them pass a contrast of 4.5 to 1 at every hour, which a test checks.

## What moves

The land is lit from the first picture. Light then crosses it from the east, the rivers run in, the town lights come up and the names appear, over in about four seconds (`BEATS` in `app/arrive/scene.ts`). Nothing waits for it. Without a drag the camera moves only for a chosen county. Choosing a county keeps the whole state in sight beside the card, turns it a little and traces the border. From the live view, "See the county" hands its last picture to the county page, which flies down out of it. With reduced motion every one of these is a cut.

## Without 3D

The page draws a flat map with the same colors, borders, rivers, names and choices (`app/arrive/flat-map.tsx`, loaded only then). Without scripts it offers the search and the list of counties.

## Speed

The HTML carries a finished picture for the current light (`public/arrive/`: an AVIF under 25 KB, or a WebP under 60 KB), asked for before any script. The county shapes, the 3D code and the star catalog load after it has been painted. When frames come slowly the scene draws fewer pixels, never fewer records. It draws nothing while nothing changes.

The picture and the 3D land are both fitted to one box on the page, `.frame` in `app/arrive/model.module.css`, whose shape comes from `app/arrive/frame.ts`, so one takes over from the other without a jump at any window size. On a phone the land stands taller and closer to the figures, in the middle of the space between the words and the controls.

## Changing it

- `node scripts/prepare-arrive.mjs` rebuilds the county shapes and the outside edge of the state.
- `node scripts/prepare-arrive-stills.mjs` redraws the pictures from a running build. Run it after changing the land, its light or the camera.
- `tests/model.test.mjs` covers the address, the tables and the card's words. `tests/arrive.test.mjs` covers the sun, the lights, search and routing. `tests/opening-menu.browser.mjs` and the `opening view` tests in `tests/explorer-startup.browser.mjs` use it as a visitor does, at seven screen sizes, with a keyboard, with less motion and without 3D.
