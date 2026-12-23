# Dataset downloads

`/datasets` lists every file of the 17 released datasets in one place: what one row means, the years, the format and
size, what to know before using it, and its source, terms and checksum. The files are the ones county pages already link to.

- `app/dataset-downloads.ts` holds the plain-language notes and the subject groups. Everything else on the page comes from
  `APPROVED_DATASETS` in `app/dataset-search.ts`, so sizes, years and checksums follow the release.
- **Adding a dataset:** add it to `APPROVED_DATASETS`, then add its notes and group here. The tests fail until both are done.
- **The county boundary files are CC BY-NC-SA 2.5**, not public domain. Keep that on the page.
- `/downloads` is unchanged. It still sends old bookmarks to the map's source list.
- Two lab tables, crops since 1866 and monthly weather, are not dataset releases. Their own pages offer them.
