# Today in my county

`/today` shows current conditions for one Kansas county. `/today?county=sedgwick` opens a county directly, and each county page links to its own.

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
