# Wind turbines by start year — December 22, 2026

**Wind turbines · by start year** (`uswtdb-wind-turbines`) draws every Kansas
turbine in the U.S. Wind Turbine Database (USGS, Lawrence Berkeley National
Laboratory and the American Clean Power Association) as its own dot. It is off by
default, under Engineering and Science in Map layers.

It is `EXTERNAL_CONTEXT_ONLY`, like the KDOT bridge layers: the site reads the
provider's public API when the layer is shown and keeps one answer for a day. No
data file is stored in this repository, and no KFM source admission, promotion or
release is created.

| Part | Where |
|---|---|
| Fixed Kansas query, record parsing, year counts, filters and colours | `app/wind-turbines.ts` |
| Slider and yearly bars | `app/wind-turbine-year-control.tsx` |
| Feed `/api/live-context?feed=uswtdb-wind-turbines` | `app/api/live-context/route.ts` |
| Map layers and the chosen year | `setWindTurbineYear` in `app/live-context.ts` |

## What the slider says

- A year shows turbines whose recorded start year (`p_year`) is that year or
  earlier. Nothing is interpolated; a year with no new turbines keeps an empty bar.
- A turbine without a recorded start year is a hollow ring. It shows only with
  **Show all**, because it cannot be placed in a past year.
- The database covers utility-scale turbines and removes the ones it finds were
  taken down. Those are missing from every year, and the control says so. A few
  that are gone may still be listed.
- Checked against the provider on December 22, 2026 (edition 9.1, September 28,
  2026): 4,415 Kansas turbines, start years 2001 to 2025, one without a start year,
  none outside the state bounds. No turbine is recorded as starting in 2002, 2003,
  2004, 2007, 2014, 2022 or 2024.
- The slider is separate from the map calendar, which holds this layer at Present.

**Rollback.** Revert the commit. No database, setting or stored data is involved.
