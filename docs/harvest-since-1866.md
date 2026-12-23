# Kansas crops since 1866

`/labs/harvest-since-1866` shows statewide wheat, corn, sorghum and soybeans for every year from 1866 to 2025. It is
part of the Harvest collection. The harvest ledger at `/labs/harvest-history` (2000–2025) is a separate page with its
own retained source receipts and saved-report links, so its data file is not changed or extended by this one.

## What to know before changing it

- **The long record comes from one file:** the NASS Quick Stats bulk crops file. The ledger comes from yearly
  State Agriculture Overviews. They agree exactly for 2000–2025, and a test keeps it that way.
- **Wheat is all wheat.** NASS lists Kansas winter wheat separately only from 1909. Spring wheat was at most 1.4%
  of the crop after that and ends after 1946.
- **Wheat is checked twice.** The preparation script compares all 160 years with NASS's *Kansas Wheat History* and stops at
  any difference. That booklet also supplies wheat planted in 1909–1918, which the bulk file leaves out.
- **2026 is left out on purpose.** Until January, NASS stores its November corn, sorghum and soybean forecasts under
  the same label as final figures.
- **Every figure and "record" in the year cards is tested** against the data. A revision that breaks one fails
  `tests/harvest-since-1866.test.mjs`. Causes such as blowing soil come from *Kansas Wheat History*, not from the numbers.
- **The gray band under the chart is national history** (Bosecker, NASS, 1988): local judgment from 1866, farm
  questionnaires carried by the mail from 1922, random land samples in all 48 states by 1965.

## Refreshing the data

The commands are at the top of `scripts/prepare-harvest-since-1866.py`. The source file's address, SHA-256 and capture
date are kept in `crops.json`. To add a year, change `LAST` after the January crop report, then update the page's
labels, the tool detail in `record-catalog.mjs`, and the last year card if a record fell.

## Not included

County figures before the existing county crops dataset, prices, silage, and the crops outside these four.
