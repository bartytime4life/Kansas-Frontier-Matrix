# How a chart looks here

Every chart follows these rules. The colors live in `app/chart-colors.mjs`, and nowhere else.

## Colors

| Thing | Color |
|---|---|
| Wheat | gold `#f0bf4c` |
| Corn | green `#2f9e6e` |
| Sorghum | red `#e0604a` |
| Soybeans | lilac `#b9a2ee` |
| Water: rain, rivers, wells, soil moisture | blue `#5bb7e6` |
| Heat | orange `#ff9a4d` |
| Cold | ice `#d9e4ff` |
| Oil | copper `#eba566` |
| Natural gas | teal `#6accbd` |
| People | rose `#e58fb1` |
| Anything else: homes, jobs, farms | slate `#a9bccd` |
| What a place is held against, such as all of Kansas | gray `#8496a8`, always a broken line |

- Two places or two records side by side are cream (`FIRST`) and violet (`SECOND`). The second line is broken.
- A map shaded from little to much uses the thing's own `RAMP`. Storms and earthquakes share a violet one. Dark is little, light is much.
- Drought runs from dry orange to wet blue. The Journey and Kansas Through Time share `GROWTH_RAMP` for population change since 1980. Slate shows losses, gray shows little change and rose shows gains.
- Never tell two things apart by color alone. Put a name on each, and break the lines with `DASHES`.
- Before adding a color, test the whole set for people who are color-blind. Wheat, corn, sorghum and soybeans pass only because they also carry names and different dashes.

## The rules

1. **Bars start at zero and use an ordinary scale.** Twice the height is twice as much. If small counts disappear, print the number, let the color show them, or draw a second picture. Never bend the bars.
2. **Names sit on the lines and bars.** Keep line label strokes outside the plot. When a line ends early, its label title gives the last recorded year. A series without observations has no endpoint label.
3. **Point out the one thing worth seeing,** in words, on the chart, with its date.
4. **Touch or the arrow keys give the exact figure,** with its date. A touch keeps the reading on screen.
5. **A missing year is a gap,** never a zero. In bars it is hatched and says "Not recorded".
6. **Choose the picture by the question.** Change over time is a line, a ranking is bars, a place is a map, a spread is dots.

## The shared parts

- `app/counties/county-charts.tsx` draws the line and bar charts on county pages: names at the ends, the highest figure with its date, gaps, touch and arrow keys. Pass each line a `color` from `THING`. Set `high` to the word that goes before the highest value, or to `null` when it says nothing useful.
- `climate-stripes.tsx` and `flow-stripes.tsx` ring one year and name it.
- `app/labs/rows-over-time.jsx`, `dot-columns.jsx`, `dots-over-time.jsx` and `county-map.tsx` draw the labs. See [lab-frame.md](lab-frame.md).
- In CSS, `--kfm-first` and `--kfm-second` are the two side-by-side colors.

## What is allowed to differ

- The USDA cropland map keeps the USDA's own crop colors, because the map picture is theirs. Its key sits beside it.
- The Drought Monitor keeps its own yellow-to-red levels, in every lab.
- Live weather maps keep the temperature and radar scales people know from forecasts.
- Political parties, and the home states of early settlers, have colors of their own, always with names.
- The Field Lab's tools are painted as real materials: rock, water, brass.
- Earthquake magnitude counts climb ten times a line, and the chart says so. River flow has an optional stretched view, off until somebody picks it by name.
- The printed county poster uses inks made for white paper.
