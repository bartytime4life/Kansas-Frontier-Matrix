# Treaty, oil and gas, and Congress timelines

Three pages that show, over time, what the matching record tables list row by row. The tables at
`/labs/source-records` keep their addresses, and each page and its table link to each other.

| Page | Shows | Source |
|---|---|---|
| `/labs/treaty-lands` | 47 land areas on a map, stepped through 55 dates from 1825 to 1881 | USDA Forest Service digitization of Royce (1899), from this site's archive |
| `/labs/black-gold` | Oil and natural gas by county, 1999–2025, with statewide totals since 1975 | Kansas Geological Survey county totals printed in the KU Kansas Statistical Abstract |
| `/labs/kansas-in-congress` | Every Kansas seat in Congress, one row per seat | unitedstates/congress-legislators, from this site's archive |

## What to know before changing them

- **A treaty date is not always a cession.** The Forest Service field is called `cessdate`, but early dates
  often mark the treaty that set land aside for a nation being moved to Kansas. The page says "named on this
  date" and links to the treaty. Do not relabel dates as land taken or land held.
- **11 of the 58 archived areas are left out** because the source does not list them for Kansas. Areas that cross the
  state line are cut to Kansas for drawing.
- **The newest year in an abstract is often incomplete.** Edition 36 printed 28.2 million barrels for 2001;
  edition 38 printed 34.1 million. Each year is read from the last readable edition that prints it. Edition 45's
  PDF is damaged on the KU server, so its neighbors are used.
- **Every county table is checked against its printed total.** The preparation script stops if they differ
  by more than 0.02%. Edition 44 prints three rows over each other; the script holds those figures, and they
  close the gap to the printed total.
- County ranks include only positive production. The map groups zero and missing figures in dark gray,
  but selecting a county distinguishes them. Gas below 0.1 billion cubic feet uses the table’s original
  unit of thousand cubic feet so a small positive reading stays visible.
- Each member counts once per year, even when two parties appear for that member in the records.
  Both affiliations remain visible in the party totals for 1887 and 1889.
- **Producing wells are not shown.** The abstract's early well counts and its statewide well series do not agree.
- **Congress terms start when Congress first met**, and some end dates are approximate. A member's
  back-to-back terms in one seat are joined when the gap is under 330 days.
- Birth dates, contact details and family fields in the Congress archive are not copied.

## Refreshing the data

`scripts/prepare-history-timelines.mjs` builds the treaty and Congress files from saved archive rows, and
`scripts/prepare-oil-gas-history.py` builds the oil and gas file from saved abstract PDFs. Neither uses the
network; the commands for saving the inputs are at the top of each script. Fingerprints of the inputs are
kept in the data files. `tests/history-timelines.test.mjs` checks the results.

## Not included

- Individual wells appearing decade by decade. The archive has well records, but not a checked statewide extract.
- Lives of notable Kansans. The planned source favors famous and recent people.
- Historical congressional district boundaries, so the Congress page has no map.
