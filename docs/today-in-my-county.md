# Today in my county

Today is the first part of every county page (`/counties/sedgwick#county-today`), above the six topics. It asks its sources for
nothing until a visitor opens it, or a link leads to it. `app/today/today-board.tsx` draws it. The line on the page's first screen has the
nearest airport's temperature, and leads here. An alert that names the county shows in a button beside the menu (`app/counties/county-now.tsx`):
the most severe one, how many more there are, and when it ends. It is red for severe and extreme alerts and amber for the rest. It shows while
the opening plays, ends above the county's name on a phone, and leaves no empty box when there is no alert. It loads after the page does.

It was a page of its own, `/today`, until 2026-12-30. `/today?county=sedgwick` opens the county's page at Today, and `/today` alone
opens the list of counties (`server/friendly-addresses.mjs`). The map of counties named in an alert is the Weather topic of the Kansas map.

| Card | Route it reads | How the county is matched |
| --- | --- | --- |
| Weather alerts | `/api/live-context?feed=nws-alerts`, field `countyAlerts` | SAME county codes in the alert |
| Weather now | `/api/aviation/metar` | Nearest airport station reporting a temperature, up to 120 km |
| Rivers | `/api/live-context?feed=usgs-streamflow` | Gauges listed as reporting in the watersheds release |
| Drought | `/api/drought-monitor` | Share of the 2020 Census outline, on a 0.02° grid |
| Smoke | `/api/live-context?feed=noaa-hms-smoke` | Same grid; the past 24 hours |
| Frost | `/api/farming/frost-dates` | Nearest airport station to the county's center |
| Season rain | `/api/farming/degree-days`, then `/api/farming/rain-normal` on request | Same station |

- `countyAlerts` was added because the feed's map shapes stop at 36 forecast zones. On a stormy day that drops counties. The list keeps every alert.
- The rain comparison reads ten earlier seasons and can take a minute, so it runs only when a visitor asks.
- Some airports miss many days (Independence missed 158 of 214 in 2026). A total with missing days is shown as "At least".
- From January to March, frost and rain show the previous year's season.
- A source that fails says so on its own card. No card reads a missing answer as good news.
- Alerts refresh every 2 minutes, weather every 5 and rivers every 15 while the page is in view.

The river feed used to drop every reading, because USGS sends flow values as text and the route accepted only numbers. It now reads the text. This also corrects the river layer on the Explorer map.
