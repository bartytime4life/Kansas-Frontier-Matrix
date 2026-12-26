# Private Kansas crime and justice data

The refresh writes a sealed SQLite snapshot and hashed source receipts to an operator-owned store. Acquisition uses official aggregate publications and endpoints. Keep the store and its contents on private KFM storage. Public release follows the existing KFM lifecycle and release review. The [website summaries](site-products.md) copy selected statewide and county totals from this snapshot; the public site shows them only after its own reviewed release.

| SQL table | Grain and interpretation | Publisher |
| --- | --- | --- |
| `kbi_crime_index` | Calendar-year Kansas and county totals, with reported agency coverage | [Kansas Bureau of Investigation](https://www.kbi.ks.gov/information-center/statistics/crime-statistics-by-year/) |
| `kansas_criminal_dispositions` | Fiscal-year statewide and judicial district felony and misdemeanor dispositions | [Kansas Judicial Branch](https://www.kscourts.gov/Cases-Decisions/Case-Statistics) |
| `bjs_kansas_jails` | Statewide Kansas local-jail census measures. Annual admissions can count repeat bookings. | [Bureau of Justice Statistics](https://bjs.ojp.gov/library/publications/jail-inmates-2024-statistical-tables/web-report) |
| `fbi_kansas_monthly` | Two statewide offense series across 36 completed months. Use the population coverage field when comparing reported offenses. Missing values stay null. | [FBI Crime Data Explorer](https://cde.ucr.cjis.gov/LATEST/webapp/) |
| `kdoc_population` | Statewide prison and parole measures by population date, with a separate report date | [Kansas Department of Corrections](https://www.doc.ks.gov/publications/publications/population-report) |
| `wichita_monthly_features` | Aggregate monthly and category counts from the current rolling city window, including noncrime categories. Partial months and overlapping windows affect comparisons. | [City of Wichita](https://gismaps.wichita.gov/ageweb/rest/services/OpenData/Crime/FeatureServer/0) |

Each data row joins to `source_releases` through `source_release_id`. `feed_status` records the last attempt and success. `refresh_runs` records job outcomes. `annual_release_watch` records the latest KBI, courts, and BJS catalog checks. Confirm a candidate's relevant table, coverage, and layout before updating the reviewed edition configuration. An inconclusive watch is independent of the configured edition's refresh status.

## Run and verify

Use Linux with Python 3.11 or later, SQLite 3.37 or later, time zone data, and Poppler's `pdftotext`. Run the modules from the reviewed repository checkout. Choose a private store and a scratch directory on the same verified data volume. Use paths outside the checkout.

```sh
python3 -B -m tools.local_data.crime_justice.pipeline --store "$KFM_CRIME_JUSTICE_STORE" \
  refresh --scratch "$KFM_CRIME_JUSTICE_SCRATCH"
python3 -B -m tools.local_data.crime_justice.pipeline --store "$KFM_CRIME_JUSTICE_STORE" verify
```

Each feed refresh validates the source before updating rows. A failed feed keeps its previously selected data and receives a `stale` or `unavailable` status. The job returns an error when any data feed fails. Consumers reopening the SQLite database after a successful swap see the new snapshot. Old source editions remain in the store for provenance.

## Schedule and backup

The [systemd templates](../../infra/systemd/README.md#private-crime-and-justice) run the refresh at 10:52 a.m. Central. Review the checkout path and configure the data mount, store, and scratch paths before adopting a template. If a refresh is already installed, update that unit in place to avoid overlapping jobs.

Include the complete private store in the normal files backup. Keep staging outside the copied tree. If that backup uses a shared on-volume writer lock, the verification unit can use the same lock to check the backup on a separate volume. The optional `OnSuccess` drop-in invokes verification after a successful backup job. A valid backup may represent an earlier snapshot. `matches_live_database` indicates an exact match with the current live file.

For a restore drill, copy the database and `sources/` into an isolated directory and run `verify` against that copy. To roll back a template adoption, disable the refresh timer and restore the previous units. Preserve the store and its source receipts.

## Browse and export on the host

The private browser shows reporting periods, last refresh results, and the latest measured FBI participation. Use **Show up to N rows** to expand capped results while keeping the filters. The **Sources and refresh status** page links to publisher releases and annual watch evidence.

```sh
python3 -B -m tools.local_data.crime_justice.access --database "$KFM_CRIME_JUSTICE_STORE/crime-justice.sqlite" serve
python3 -B -m tools.local_data.crime_justice.access --database "$KFM_CRIME_JUSTICE_STORE/crime-justice.sqlite" \
  query courts --year 2026 --district 3 --format csv
```

Open [the overview](http://127.0.0.1:8786/) on the host running the browser. The access service uses the sealed database in read-only mode. Keep this service on loopback and outside public site routing. The systemd access template uses the same environment file as the refresh service. Stop the access unit to disable browser access while preserving the snapshot.
