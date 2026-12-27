# The opening view

A direct visit to `/` starts with one screen: Kansas in 3D, drawn with the Light Table's ground of light and lit from where the sun or moon is at that moment, and one question, "Which county is yours?" The full map is one link away and unchanged.

## Who sees it

`server/opening-view.mjs` answers `/` with the page in `app/arrive/` only when a browser loads the bare address directly or from another site. Everything else gets the full map at `/`, as before:

- links inside the site
- any address with a question mark, including saved and shared map views. `/?` is the full map itself, which is what browser tests use
- page data requests, crawlers, scripts and browsers too old to send `Sec-Fetch-Site`

Someone who has opened the full map, dismissed the old welcome screen or saved a map workspace goes straight to the map on the next visit. That is read from their own browser, and nothing is sent anywhere. The page is also listed as `/arrive`.

## What is real

| On screen | Source |
| --- | --- |
| Height of the sun, moon and stars, the moon's phase, light and shadow | Calculated for the current minute (`app/night-sky.ts`, `app/moon.ts`) |
| Ground | USGS 3DEP heights, the Light Table's smaller file, stretched 56 times. The page says so |
| Blue lines | Named rivers from the Light Table's rivers file |
| City names | Ten cities people can place, each standing on its own land. A name that would cover another is left out |
| Gold lights | Towns with a census count, one light for every 100 people (`app/city-lights.ts`). They lie on the land around the town; where one light falls is not a record. Each town is low by day and comes up when the sun has set at that town |
| Temperatures | The latest airport readings, no more than two hours old, with their time |
| Blue dots | River gauges that measured a flow in the past day |

The colors of the sky are mood, and are kept dark so the land is the brightest thing on the screen. When a live source is down the page says that its readings aren't available, and nothing else changes.

The clock is a button. It plays the next 24 hours in 20 seconds, or eight still steps with reduced motion.

## What moves

The land is dark at first. Light crosses the state from the east in under four seconds, and each town flares as it passes. Choosing a county dims the rest of the state, flies the camera down to `CHOSEN_VIEW` (`app/county-rise-3d.ts`) and traces the county's border. The link to the county page then keeps the county's number in `sessionStorage` as `kfm-from-opening`, so that page can start from the same picture. With reduced motion every one of these is a cut.

## Speed

The HTML carries a finished picture for the current light (`public/arrive/`, under 40 KB). The county shapes, the 3D code and the star catalog load after it has been painted. When frames come slowly the scene draws fewer pixels and fewer points of ground, never fewer towns or readings. It draws nothing while nothing changes.

Without 3D graphics the page draws a flat map in the same colors, with the same towns, rivers, temperatures, gauges and choices.

## Changing it

- `node scripts/prepare-arrive.mjs` rebuilds the county shapes.
- `node scripts/prepare-arrive-stills.mjs` redraws the pictures from a running build. Run it after changing the ground, the sky or the camera, so the picture and the 3D view still line up.
- `tests/arrive.test.mjs` covers the sun, lights, readings, search and routing. The `opening view` tests in `tests/explorer-startup.browser.mjs` check that every control is in reach at seven screen sizes and that a county is two actions away.
