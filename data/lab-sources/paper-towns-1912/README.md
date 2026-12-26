# Kansas town sites with no later count, inputs

`town_list_1912.csv` holds the 224 entries that give evidence of a planned or legally vacated town, picked from "Extinct
Geographical Locations", *Collections of the Kansas State Historical Society*, vol. XII (Topeka, 1912), pp. 471–490.
Every entry was checked against the page scan, because the machine-read text misreads some names and years.

- Source: https://archive.org/details/collectionsofkan12inkans (marked not in copyright). PDF read December 23, 2026,
  SHA-256 `1d50c91edf2ac02d518d65bb0d0f468d1d8ac52ace329cff6bd1c5f67bcd41e0`.
- `evidence`: `called-paper-town` (the list says "paper town" or "projected town"), `vacated` (the list gives a year the
  town was vacated) or `planned` (incorporated, chartered, platted or laid out, with no vacating year).
- Left out: places the list says were renamed, moved or absorbed into a living town, partly vacated towns, forts,
  stations, missions, trading posts, and the many entries that give only a name.
- `county_as_listed` is the county printed by the list, using today's name for Davis (Geary). Empty means the list gives
  no county, or one that has since been divided.

`gnis_matches.csv` lists same-name, same-county populated places in the USGS Geographic Names Information System
(Kansas file, December 23, 2026, zip SHA-256 `93b5de6c0a49541bc910b2446136d4f101ace40966be70ab30d897a0668ad43e`). A match is
by name only. It may be a later place.

`post_offices.csv` lists the post offices matched to these towns. Source: Cameron Blevins and Richard W. Helbock, *US Post Offices*,
V1 (2021), https://doi.org/10.7910/DVN/NUKCNA, CC0 1.0, national file SHA-256
`b860791be2542d9da6224c4fc91801e1fbe2236fbf98cd0f22751e9c7ae83499`. The matching used its 4,260 Kansas rows on December 26, 2026.

- `found`: an office with the town's name, or a close spelling of it (Fillmore and Filmore, St. Bernard and Saint Bernard), in the same
  county and at a time that fits. `unsure`: the reason is in `match_note`.
- Counties in that source are today's, so towns the list puts in Garfield County were looked for in Finney.
- The opening year of Petersburgh is incomplete in the source (`185`) and is kept as `1850s`.
- Two towns, America City and Charleston, have two offices each, under slightly different names.
- Not matched: Westola. The list prints Norton County, but the only office of that name was in Morton County. It may be a misprint.
- The source treats a major change of name as a closing, and joins up gaps of less than ten years.
