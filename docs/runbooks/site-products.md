# Summaries for the public website

`tools/local_data/site_products.py` turns aggregate data already on the pipeline PC into one small SQLite file. The website
reads that file through the local-data relay. The job downloads nothing and changes none of its inputs.

| Input | What it supplies | Refreshed by |
| --- | --- | --- |
| Domain pipeline products | Road work, fire detections, smoke, drought and resilience, flood maps, wells, wetlands, minerals, critical habitat, animal records, rail crossings | The hourly and daily domain pipelines |
| Crime and justice snapshot | Reported crime, court outcomes, prison, parole and jail counts | The daily [crime and justice refresh](crime-justice.md) |

For each product the job keeps the reviewed fields, works out a few findings, and adds dated headline numbers to a history.
The new file replaces the old one in a single rename. If a source is missing or damaged, its last edition stays and is marked
stale. The same mark appears when a source's latest attempt failed and its last good copy is used.

## Run it

```sh
python3 -B -m tools.local_data.site_products --domain-root "$KFM_DOMAIN_STORE" \
  --crime-db "$KFM_CRIME_JUSTICE_STORE/crime-justice.sqlite" --output "$KFM_SITE_PRODUCTS_DB"
```

Exit 0 means every product updated. Exit 2 means the file was written but at least one product is stale or missing; the report
names it. Exit 1 means nothing was written. Use the [service and timer](../../infra/systemd/kfm-site-products.timer) to run it
each hour. To stop it, disable the timer. The website then keeps showing the last file with its dates.

## What stays out

- **Wichita police features.** The counts include suicides, deaths and mental health calls, and nearly every count in the December
  2026 window is an even number, which suggests that the city's layer holds each record twice.
- **Modeled and internal products.** Habitat suitability, dry runs, drift checks and package lists are not public results.
- **Exact places for wildlife.** Critical habitat lists species names only. Smoke shapes also stay on the PC.
- **GBIF occurrence records and FCC tower records.** Each needs its own review of terms and fields.

To add a product, write its reader and entry in `PRODUCTS`, add a test, and review its terms, fields and wording. The public
website also needs its own reviewed release.
