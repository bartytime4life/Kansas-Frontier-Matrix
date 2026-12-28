# Dataset downloads

`/datasets` lists every file of the 17 released datasets in one place: what one row means, the years, the format and
size, what to know before using it, and its source, terms and checksum. The files are the ones county pages already link to.

- `app/dataset-downloads.ts` holds the plain-language notes and the subject groups. Everything else on the page comes from
  `APPROVED_DATASETS` in `app/dataset-search.ts`, so sizes, years and checksums follow the release.
- **Adding a dataset:** add it to `APPROVED_DATASETS`, then add its notes and group here. The tests fail until both are done.
- **The county boundary files are free for any lawful use, paid work included** ([the library's terms](https://publications.newberry.org/ahcb/downloads/states.html)). Keep the credit to
  the Newberry Library on the page. Version 1 carried an old non-commercial license by mistake. Its files stay at
  `/data/county-history/v1/` as they were released.
- `/downloads` is unchanged. It still sends old bookmarks to the map's source list.
- Two lab tables, crops since 1866 and monthly weather, are not dataset releases. Their own pages offer them.

## Check a local download

Open **Check a downloaded file** and select one original file. The browser compares its size and SHA-256
against the listed release metadata, regardless of filename. A match links to the dataset where the source,
terms and release identifier appear. The check does not upload the file, store its contents or request a feed.
It checks agreement with this page only. It cannot establish source authenticity, accuracy, permission to
reuse, or publication approval. If the browser cannot read the file or use Web Crypto, the manual checksums
remain available. The largest listed file bounds the size read into memory per selection.

The county history release README identifies the two files made from the Newberry atlas. Their download rows
credit the library.

Run `node --test tests/dataset-downloads.test.mjs tests/dataset-search.test.mjs`. In a browser, open the
disclosure with Enter, Tab to the picker, select a renamed original and follow the result. Select a same-size
edit and confirm the earlier link disappears. Clear the selection and check the status clears. Repeat at
phone width and inspect network traffic during selection. No request should carry file data.
