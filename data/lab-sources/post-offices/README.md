# Kansas post offices, input

`kansas_offices.csv` holds the 4,260 Kansas rows of Cameron Blevins and Richard W. Helbock, *US Post Offices*, V1 (2021),
https://doi.org/10.7910/DVN/NUKCNA, CC0 1.0. National file SHA-256
`b860791be2542d9da6224c4fc91801e1fbe2236fbf98cd0f22751e9c7ae83499`. Cut on December 26, 2026.

Ten of its columns are kept, with their values unchanged: `ID`, `OrigName`, `AltName`, `OrigCounty`, `Established`, `Discontinued`,
`Continuous`, `GNIS.FEATURE_ID`, `Latitude` and `Longitude`. County misprints are left as printed here and corrected in
`scripts/prepare-post-offices.mjs`.
