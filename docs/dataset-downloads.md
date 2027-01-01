# The Data page

`/datasets` is the one Data page: choose a topic, see the table, download it. It shows the 17 released datasets, which are
the files county pages already link to. The original record collections are one step behind it, in the Data library.

- **The address holds the choice:** `?topic=farms`, `?set=crops`, `?set=crops&file=county_crop_years`, `&county=sumner`,
  `&page=2`. A set is stronger than a topic, and a county stays when the topic changes.
- `app/data-tables.ts` names each table and the columns worth reading first. `app/table-rows.ts` reads the released file on
  the server, newest first where it has dates, 25 rows at a time. The page shows the figures as published; a blank is "–",
  never zero.
- **One county to take home:** `/api/county-table?set=…&file=…&county=…` gives that county's lines of the released file,
  unchanged. The whole file keeps its own address under `/data/`.
- **Older links:** `/datasets#dataset-crops` and `#people` open the same dataset or topic (`app/datasets/datasets-address.mjs`).
- **The Data library** (`/data-library`) has three parts: Collections, One collection up close (`?show=close`, once
  `/data-lab`) and Other archives (`?show=outside`, once `/labs/source-records`). The old addresses redirect with everything
  they carry. Saved reports and lab files keep the older address inside them, so `recordRoute()` and `labUrl()` still write
  it, and `libraryAddress()` turns it into a link.

- `app/dataset-downloads.ts` holds the plain-language notes and the subject groups. Everything else on the page comes from
  `APPROVED_DATASETS` in `app/dataset-search.ts`, so sizes, years and checksums follow the release.
- **Adding a dataset:** add it to `APPROVED_DATASETS`, then add its notes and topic here and its tables to `app/data-tables.ts`. The tests fail until all are done.
- **The county boundary files are free for any lawful use, paid work included** ([the library's terms](https://publications.newberry.org/ahcb/downloads/states.html)). Keep the credit to
  the Newberry Library on the page. Version 1 carried an old non-commercial license by mistake. Its files stay at
  `/data/county-history/v1/` as they were released. County income is at version 2 too, with 2025 added, and its first files stay at
  `/data/kansas-county-income/v1/`.
- `/downloads` is unchanged. It still sends old bookmarks to the map's source list.
- Two lab tables, crops since 1866 and monthly weather, are not dataset releases. Their own pages offer them.

## Check a local download

Open **Check a downloaded file** and select one original file. The browser compares its size and SHA-256
against the listed release metadata, regardless of filename. A match opens the dataset, where the source,
terms and release identifier appear. The check does not upload the file, store its contents or request a feed.
It checks agreement with this page only. It cannot establish source authenticity, accuracy, permission to
reuse, or publication approval. If the browser cannot read the file or use Web Crypto, the manual checksums
remain available. The largest listed file bounds the size read into memory per selection.

The county history release README identifies the two files made from the Newberry atlas. Their download rows
credit the library.

Run `node --test tests/data-tables.test.mjs tests/dataset-downloads.test.mjs tests/dataset-search.test.mjs`. In a browser, open the
disclosure with Enter, Tab to the picker, select a renamed original and follow the result. Select a same-size
edit and confirm the earlier link disappears. Clear the selection and check the status clears. Repeat at
phone width and inspect network traffic during selection. No request should carry file data.
