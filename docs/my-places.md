# My places

`/my-places` shows the counties and river gauges a visitor keeps, with their latest readings. The rules are in `app/my-places.ts`.

- A county card shows weather alerts, the nearest airport's weather and drought. A river card shows the gauge's latest flow. They use the same routes and matching as [Today in my county](today-in-my-county.md).
- County pages have Keep buttons, for the county and for its river gauges. `/counties` lists the kept counties first, as quick links.
- Up to 12 counties and 12 gauges, in the visitor's own order. A removal can be undone until the next change.
- The list is kept in the visitor's browser under `kfm-my-places-v1`, as FIPS codes and USGS gauge numbers. If storage is blocked or full, the list still works until the page is closed or reloaded, and the page says so.
- Only gauges listed as reporting in the watersheds release can be added. A kept gauge that later leaves that list says so and can be removed.
- The Explorer's saved map views (`kfm-map-workspaces-v1`) are separate. This page reads their names and links to the map's Places panel. It never writes them.
