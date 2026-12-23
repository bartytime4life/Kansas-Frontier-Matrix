# Weather twin

`/labs/weather-twin` finds the past year whose weather was most like a chosen one, for Kansas, one of NOAA's nine
climate regions, or a county (which uses its region). It is part of the Climate Stripes collection. The address keeps
the choices: `?place=finney&year=1951&by=temp&with=1993`.

## What to know before changing it

- **It must not read as a forecast.** The page says so at the top, and while the newest year ends in November it shows
  a check of every past year: the match's December misses by more than a plain average December does. A test holds that
  for all ten areas. If it ever stops being true, change the words and do not just drop the check.
- **The match** compares the same months of two years. Each difference is divided by that month's standard deviation
  over all full years, then combined as a root mean square. Temperature and precipitation count equally.
- **Near ties are named.** The order between two almost equal years means little, so any within 0.05 of the best are
  shown beside it (`NEAR_TIE`).
- **Warming is not removed**, and the page says so. A warm year therefore tends to match a recent one.
- **An unfinished year** is compared over its published months only, and no other year is matched to it.
- **Its data is separate from Climate Stripes.** That snapshot (`public/labs-data/climate-stripes-*.json`) ends in
  October 2026 and saved reports are tied to its fingerprint, so it was left alone. A test checks that the two agree
  wherever NOAA has not revised the figures.

## Refreshing the data

NOAA publishes a new edition early each month. The commands are at the top of `scripts/prepare-weather-twin.py`.
The page takes its years and months from the file, so nothing else needs to change. The December check hides itself
unless the newest year ends in November.
