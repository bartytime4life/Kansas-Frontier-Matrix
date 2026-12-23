# Sanborn map comparison

`/sanborn` lays a 1920 Sanborn fire insurance map of downtown Garden City over aerial photos from 1939 and 2023. The visitor slides between any two of them.

- `scripts/sanborn/prepare.py` traces the buildings by map color, lines the sheet up with today's streets, cuts the three pictures into `public/sanborn/` and writes `app/sanborn-garden-city.json`. Its inputs are in `data/lab-sources/sanborn-garden-city/`.
- What stands inside each outline was read from the photos by Claude, an AI model, and is kept in `readings.csv`. Correct a reading there and run the script again.
- The page says a building is gone, never that it burned. The photos can't show why, and a roof on the same spot may belong to a newer building.
- The 1930s photo is dated 1939 because the Kansas Geological Survey's catalog names this mosaic `Garden_City_1939`. Its map service states no terms of use.
- The Library of Congress lists the Sanborn maps as free to use. The 2023 photo is federal imagery (tile `m_3710001_ne_14_030_20230717`).

## Places that must be left out

A "vanished" mark near a burial ground could point someone to graves. The script needs a list of cemeteries and a list of boarding-school sites, and it writes nothing if any traced building is within 1,000 m of one, or if either list is empty. This is the same distance as the do-not-dig rule in `policy/rego/heritage/` on main.

For Garden City the nearest mapped cemetery (Overture Maps, December 16, 2026) is about 2.8 km away. No listed boarding school is in Finney County. Dodge City and Greensburg were tried first and dropped because of this rule. A map of cemeteries does not show unmarked graves, so check locally before adding a town.

The boarding-school list is internal. Do not add it to this repository.
