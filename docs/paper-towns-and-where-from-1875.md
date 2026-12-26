# Paper towns, and where Kansans came from in 1875 and 1880

Two lab pages built from old printed books. Neither is a released dataset. Inputs and source checksums are described in
the README files in `data/lab-sources/paper-towns-1912/`, `where-from-1875/` and `where-born-1880/`.

## Where Kansans came from, 1875 (`/labs/where-from-1875`)

- The census asked for a state or country. **County-to-county moves cannot be made from it.** Do not label it that way.
- The figures were copied by hand from page scans. The preparation script adds up each county and keeps every difference from the
  book's own counts. Correct a figure only after looking at the scan, not to make a sum work.
- Later state censuses have the same question, but only as handwritten pages. FamilySearch's index may not be bulk downloaded
  without written permission.
- Everything is a county total. Do not add names or household rows.

## Where Kansans were born, 1880 (same page, second map)

- **Birthplace is not last residence.** Do not subtract one year from the other or call the difference a flow.
- The book lists ten states and ten foreign places. "Most common" always means most common of those listed.
- `prepare-where-born-1880.mjs` stops unless every column equals the printed state total and every county equals the 1880
  population in `data/county-history-v1/`. Errors that cancel out inside one column would still pass.
- Counties under 200 people are left grey. Arapahoe, Buffalo, Foote, Kansas and Sequoyah no longer exist.

## Paper towns (`/labs/paper-towns`)

- "No later count" means no count in the tables held here: cities and towns, 1900–2020. It does not mean nobody lived there.
- `prepare-paper-towns.mjs` stops if a listed town has a count under the same name in the same county.
- Post offices come from the Blevins and Helbock list, matched by name inside the same county. `post_offices.csv` holds the 118
  matched offices. `unsure` always carries a reason and is never counted as a post office.
- Do not match across a county line. The 1912 list often has a second town of the same name there, such as Conductor in both Grant and
  Haskell counties. Ashland is the one exception, because the list prints both counties.
- "None found" is not proof that there was no office.
