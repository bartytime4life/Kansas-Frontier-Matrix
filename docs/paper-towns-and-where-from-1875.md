# Paper towns, and where Kansans came from in 1875

Two lab pages built from old printed books. Neither is a released dataset. Inputs and source checksums are described in
`data/lab-sources/paper-towns-1912/README.md` and `data/lab-sources/where-from-1875/README.md`.

## Where Kansans came from, 1875 (`/labs/where-from-1875`)

- The census asked for a state or country. **County-to-county moves cannot be made from it.** Do not label it that way.
- The figures were copied by hand from page scans. The preparation script adds up each county and keeps every difference from the
  book's own counts. Correct a figure only after looking at the scan, not to make a sum work.
- Later state censuses have the same question, but only as handwritten pages. FamilySearch's index may not be bulk downloaded
  without written permission.
- Everything is a county total. Do not add names or household rows.

## Paper towns (`/labs/paper-towns`)

- "No later count" means no count in the tables held here: cities and towns, 1900–2020. It does not mean nobody lived there.
- `prepare-paper-towns.mjs` stops if a listed town has a count under the same name in the same county.
- To do: compare with the Blevins and Helbock post office list, so that towns with a post office can be told from ones that never
  had one. Harvard Dataverse, its publisher, was offline on December 23, 2026.
