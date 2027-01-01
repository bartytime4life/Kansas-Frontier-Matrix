# Adding a year

When a source publishes a new year, every table, heading, map and answer made from it moves on in one pull request. `tests/years-agree.test.mjs` fails while something is left behind, and says what to run.

**When to look:** `yearly_tables` in `data/registry/source_lifecycle.yaml` on the `main` branch lists each yearly table, its last year, the day to look for the next one and where the publisher gives that day. There is no second list.

**What counts:** a year goes in when its source has published it in full. No forecasts and no part-years. USDA's corn, sorghum and soybean figures look final in its files from November, but are forecasts until the January report.

## A released county table

1. On `main`, build the next version with the table's own pipeline. Version 1 stays as it is, and so does its download folder here (`public/data/<table>/v1`). County history has two versions side by side; do the same.
2. Compare the new file with the old one:
   `node scripts/compare-years.mjs <old.csv> <new.csv>`
   It prints the new years and every older figure the source changed, by year and by how much. Put that in the pull request. Changed figures are normal for NOAA's climate table and for Census estimates.
3. Copy the release into `data/<table>-v2/`, point its `scripts/prepare-*.mjs` at it, and run that script.
4. Run the tables made from it, if it is one of these:

   | Table | Then run |
   | --- | --- |
   | Climate, rivers, storms, homes, crops, people, earthquakes | `node scripts/prepare-county-facts.mjs` (the line each county opens with) |
   | People | `scripts/prepare-labs-county-data.py`, `node scripts/prepare-county-pages.mjs`, `node scripts/prepare-chat-county-facts.mjs` |
   | Income, and any other table the Loom weaves (`scripts/field-lab-bench.mjs`) | `node scripts/prepare-field-lab.mjs` |
   | Earthquakes | `LAST_YEAR` in `app/light-table-years.ts`, `node scripts/prepare-light-table.mjs` |

5. Run `node --test tests/years-agree.test.mjs`, then the whole suite. Tests that quote a figure for the old last year need the new one, checked against the released file and not copied from the page.

Maps, "latest" buttons, questions, search, the county pages, the chat's comparisons and the file list read their years from the tables. They need nothing.

## Statewide crops

Change `LAST` in `scripts/prepare-harvest-since-1866.py` and run it. Its second source, the Kansas Wheat History booklet, comes out later in the year, so the newest wheat year is checked against the January report by hand and against the booklet when that arrives. The harvest ledger (`/labs/harvest-history`) takes the same figures through its own script.

## Kansas through time

The year control ends at the newest year of any whole-year table, and each measure still ends at its own. From 2026 on, the page opens on the newest temperature year and says how it ranks: "2026 was the 5th warmest of 132 years, averaged over the 105 counties." (an example). Before that it opens on the warmest year. Addresses say their year, so a link sent today still opens on the year it was sent with.

After the temperatures move, redraw the page's first picture: `node scripts/prepare-through-time-stills.mjs <address>`.
