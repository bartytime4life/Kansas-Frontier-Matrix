# The opening view

A direct visit to `/` starts with one screen: Kansas in 3D, lit as it is at that moment, and one question, "Which county is yours?" The full map is one link away and unchanged.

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
| Ground | USGS 3DEP heights, the same file as `/journey`, stretched 40 times. The page says so |
| Gold lights | Towns with a census count, larger with more people. Each comes on when the sun has set at that town |
| Temperatures | The latest airport readings, no more than two hours old, with their time |
| Blue dots | River gauges that measured a flow in the past day |

The colors of the sky are mood. When a live source is down the page says that its readings aren't available, and nothing else changes.

The clock is a button. It plays the next 24 hours in 20 seconds, or eight still steps with reduced motion.

## Speed

The HTML carries a finished picture for the current light (`public/arrive/`, 5 to 25 KB). The county shapes, the 3D code and the star catalog load after it has been painted. When frames come slowly the scene draws fewer pixels, then stops animating the camera. It draws nothing while nothing changes.

Without 3D graphics the page draws a flat map with the same towns, temperatures, gauges and choices.

## Changing it

- `node scripts/prepare-arrive.mjs` rebuilds the county shapes.
- `node scripts/prepare-arrive-stills.mjs` redraws the pictures from a running build. Run it after changing the ground, the sky or the camera, so the picture and the 3D view still line up.
- `tests/arrive.test.mjs` covers the sun, lights, readings, search and routing. The `opening view` tests in `tests/explorer-startup.browser.mjs` check that every control is in reach at seven screen sizes and that a county is two actions away.
