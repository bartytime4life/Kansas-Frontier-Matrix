# The opening view

A direct visit to `/` starts with one screen: Kansas as one solid block of land, lit from the side the sun or moon is on at that moment, under the sky of that hour, and one question, "Which county is yours?" The full map is one link away and unchanged.

## Who sees it

`server/opening-view.mjs` answers `/` with the page in `app/arrive/` only when a browser loads the bare address directly or from another site. Everything else gets the full map at `/`, as before:

- links inside the site
- any address with a question mark, including saved and shared map views. `/?` is the full map itself, which is what browser tests use
- page data requests, crawlers, scripts and browsers too old to send `Sec-Fetch-Site`

A direct visit shows the opening for returning visitors too. Opening the full map, dismissing an older welcome or keeping a saved workspace does not skip it. Existing saved places, workspaces and the last chosen county stay in the browser; no storage is cleared or migrated. The last county can still appear as a return link. The page is also listed as `/arrive`.

## What is real

| On screen | Source |
| --- | --- |
| Height of the sun, moon and stars, the moon's phase, light and shadow | Calculated for the current minute (`app/night-sky.ts`, `app/moon.ts`) |
| Ground | USGS 3DEP heights, the Light Table's smaller file. Drawn 34 times taller than life, and 56 times, as on the county pages, once a county is chosen. The page says so |
| Color of the land | How far east it is: green in the east, wheat gold, then clay red in the west, lighter on ridges than in valleys. Mood, not a map of crops |
| Blue lines | Named rivers from the Light Table's rivers file |
| City names | Ten cities people can place, each standing on its own land. A name that would cover another is left out |
| Gold lights | Towns with a census count, one light for every 100 people (`app/city-lights.ts`). They lie on the land around the town; where one light falls is not a record. Each town is low by day and comes up when the sun has set at that town |
| Temperatures | The latest airport readings, no more than two hours old, with their time |
| Blue dots | River gauges that measured a flow in the past day |

The colors of the sky and of the light are mood (`openingSky` in `app/arrive-model.ts`): a morning and an evening of their own, one noon and one night. White words on them pass a contrast of 4.5 to 1 at every hour, which a test checks. The sun is drawn only while it is low. When a live source is down the page says that its readings aren't available, and nothing else changes.

The clock is a button. It plays the next 24 hours in 20 seconds, or eight still steps with reduced motion.

## What moves

The land is lit from the first picture. Light then crosses it from the east, the rivers run in, the town lights come up and the names and readings appear, in that order, over in about four seconds (`BEATS` in `app/arrive/scene.ts`). Nothing waits for it: typing and tapping work from the start. Choosing a county dims the rest of the state, flies the camera down to `CHOSEN_VIEW` (`app/county-rise-3d.ts`) and traces the county's border. The link to the county page then keeps the county's number in `sessionStorage` as `kfm-from-opening`, so that page can start from the same picture. With reduced motion every one of these is a cut.

## Speed

The HTML carries a finished picture for the current light (`public/arrive/`: an AVIF under 25 KB, or a WebP under 60 KB for older browsers). The county shapes, the 3D code and the star catalog load after it has been painted. When frames come slowly the scene draws fewer pixels, never fewer towns or readings. It draws nothing while nothing changes.

Without 3D graphics the page draws a flat map in the same colors, with the same towns, rivers, temperatures, gauges and choices.

## How the picture becomes the map

The finished picture holds only the land, clear around it, because the page paints the sky. The picture and the 3D land are both fitted to one box on the page, `.frame` in `app/arrive/arrive.module.css`, whose shape comes from `app/arrive/frame.ts`. Both are drawn from the same camera place, so one takes over from the other without a jump at any window size. `app/arrive/prairie.ts` draws the land and `app/arrive/sky.ts` the sun, moon and stars.

The opening no longer shares its light with `app/ground-of-light.ts`, which the Light Table, the county pages and Kansas through time still use.

## Changing it

- `node scripts/prepare-arrive.mjs` rebuilds the county shapes and the outside edge of the state.
- `node scripts/prepare-arrive-stills.mjs` redraws the pictures from a running build. Run it after changing the land, its light or the camera, so the picture and the 3D view still line up.
- `tests/arrive.test.mjs` covers the sun, lights, readings, search and routing. The `opening view` tests in `tests/explorer-startup.browser.mjs` check that every control is in reach at seven screen sizes and that a county is two actions away.
