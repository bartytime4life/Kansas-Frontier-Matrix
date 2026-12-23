# Site check and speed work, 2026-12-23

Every public page was opened at desktop and phone size, on the published site (`a75f57ff`) and on a build of the
hosted branch (`0cbf3946`). Buttons, menus, selects and sliders were used on each page, and all 800 links between
pages were followed. No page raised a script error and no internal link was broken.

## What was slow

| Cause | Fix |
| --- | --- |
| JSON, GeoJSON, CSV, text and SVG files under `public/` were sent uncompressed | `scripts/compress-public-data.mjs` runs after each build and writes a `.br` copy beside each file in `dist/client`. The server already prefers such a copy. Files in `public/` are not touched. |
| Page data for link clicks and prefetches (`text/x-component`) was sent uncompressed | `vendor/vinext-0.0.50-kfm.3.tgz` adds the type to the server's compression list. |
| Data files were checked with the server on every visit | `server/browser-headers.mjs` lets a browser keep files whose name ends in 16 characters of their own SHA-256. A test checks each shipped name against its bytes. |

A file with such a name must never be edited in place. Write a new file under its new digest instead.

Measured locally with a 9 Mbit/s, 170 ms connection. Each cell is the download size and the time until the last
file over 20 KB arrived, for a first visit and then a second one.

| Page | Before, first | Before, second | After, first | After, second |
| --- | --- | --- | --- | --- |
| /labs/observatory | 10,681 KB, 11.9 s | 9,305 KB, 9.2 s | 1,660 KB, 3.5 s | 7 KB |
| /labs/signals | 6,903 KB, 7.6 s | 15 KB | 859 KB, 2.1 s | 11 KB |
| /history/people-events | 3,337 KB, 4.2 s | 7 KB | 404 KB, 1.5 s | 7 KB |
| /science/compare | 2,823 KB, 4.0 s | 123 KB | 543 KB, 2.0 s | 45 KB |
| /labs/river-flow | 2,753 KB, 3.7 s | 36 KB | 425 KB, 1.6 s | 17 KB |
| /labs/earthquakes | 2,378 KB, 3.4 s | 77 KB | 564 KB, 1.8 s | 28 KB |
| /counties | 1,298 KB, 2.2 s | 1,063 KB | 568 KB, 1.6 s | 333 KB |

The map page did not change: 1.4 MB and about 3 s. Most of it is the map library and `app/page.tsx`, which builds to one
2.2 MB script (0.56 MB compressed). Splitting that file is the next step if the map should start faster.

## What else was fixed

- The map's "Find a county or place" box found counties only. It now finds 797 towns from the site's Kansas places
  dataset. The list loads with the first search.
- Five pages moved their lower half when data arrived. They now hold the space.
- Event Observatory: sharing a replay showed its message in the red error box.
- County pages, curated snapshots, civic atlas and data lab had text touching buttons. Map tooltips near the right edge
  were squeezed into a thin column. The Layers tabs had an uneven third row.

## Not covered

Map tiles and some live feeds are blocked from the test machine, so the street basemap, radar pictures and links to
other websites were not checked.
