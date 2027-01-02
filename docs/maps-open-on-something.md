# The maps open on something

**The big map** (`/?map=expert`) opens on this week's U.S. Drought Monitor map, with a key below Kansas:
what it is, its week, the share of Kansas in drought, the five colors, the source and **Turn off**.

- This happens only on a plain visit with nothing saved (`opensOnDrought` in `app/explorer-startup.ts`).
  A saved view, a shared link or a turned-off drought map opens exactly as it was left.
- Each starting button shows one map, its key and its date, and no tool panel (`app/map-opening.ts`,
  `app/map-opening-key.tsx`). **More tools** opens the panel. A date that is missing is said, never filled in.
- The opening view sits a little south of the middle so the key never stands on the state.
- A missing background is one line in the status bar. It goes away after 12 seconds and leaves
  "Background map incomplete". Other faults keep their own notice.
- If one outside source is slow, the cover lifts after four seconds and the status bar says
  "Still loading part of the map".
- The 1 km soil moisture picture (Crop-CASMA) is asked for only when someone chooses it or opens its controls.
  A failure is said in its own row, with **Try again**.

**The Event Observatory** (`/observatory`) opens on the Greensburg storm of May 4, 2007, loaded and paused at
8 PM Central (`app/observatory/opening.ts`).

- An address that names anything of its own (a date, a station, a panel) opens as it did before.
- **Today** and **Saved dates** are buttons above the map. On a phone, Saved dates is behind **Dates**.
- If the radar does not load, the page says so and lists the saved dates.
- With less motion asked for, nothing plays; the arrow buttons step through the storm.
- Without WebGL the page says the map can't open and links to the sources.

Maps and buttons use plain names ("Crops in 2024", "Land cover in 2021"). The full source name is in the source line.
