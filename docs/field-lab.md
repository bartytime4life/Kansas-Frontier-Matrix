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

## What a visitor can keep

- **Fact card:** one sentence under 20 words with its source. It can be saved as a picture, copied, or kept in the notebook on the device.
- **Take the data:** a CSV of exactly the rows used, with the source and method in each row.
- **A link** reopens the same place or months with the answer hidden until someone guesses: `?tool=drill&at=-100.9413,38.453` or `?tool=rain&crop=wheat&months=2-10`. Month 0 is the July before harvest.

## Without 3D, with less motion, with a keyboard

Without 3D graphics the Drill runs the same steps on a flat drawing (`drill-flat.ts`). With less motion, each press goes down one layer and nothing slides. Every control is a button, a menu or a slider that arrow keys move, and every result is also text.

## Files

- `app/field-lab/`: `front.tsx` is the first screen, `drill.tsx` and `rain.tsx` the instruments, `drill-model.ts` and `rain-model.ts` their arithmetic, `lab-facts.ts` the facts and tables, `lab-state.mjs` the links.
- `node scripts/prepare-field-lab.mjs` packs the records. `node scripts/prepare-field-lab-stills.mjs <address>` redraws the front pictures from a running site.
- `tests/field-lab.test.mjs` checks the packed files and shown numbers against their sources, and all 171 windows against a second calculation.
