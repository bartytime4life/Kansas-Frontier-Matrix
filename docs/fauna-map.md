# Fauna: animal records and managed wildlife areas

For a visual overview, use the layers below. For annual counts, open the [Species research collection](biodiversity-record-figures.md). The map bins and the research query have different geographic filters. The map can include border cells, while the research endpoint selects the provider's Kansas state field. Keep those scopes in the caption when using either in a report.

The Fauna map answers two different questions: where animal occurrence records
have been published, and where KDWP maps public wildlife-management areas.
These layers support choosing areas for further investigation and checking
the underlying agency records. They do not identify how many animals live
there or establish that a particular species is present.

Previously the category opened NLCD land cover, the same raster used by Flora,
and left animal observations off. Fauna now starts annual GBIF Animalia record
density and KDWP wildlife-area polygons on a labelled map. Vegetation remains
optional context; Flora keeps its separate NLCD 2021 starting view.

| Data | Identity and clock | Meaning |
| --- | --- | --- |
| GBIF animal-record density | Animalia taxon 1; selected event year 1995–2025, default 2025 | Coarse hexagons of indexed observations and specimens; collecting effort, mobilization and source coverage affect the pattern. |
| KDWP public wildlife areas | Existing KDWP public feature service; retrieval time shown separately from an unknown update time | Named management polygons with public agency links and recorded access notes. Boundaries are simplified display geometry. |
| Optional USGS NLCD | Legacy 2021 classification, 30 m | Vegetation/land-cover classes, separate from occurrence records or habitat suitability. |

## Metadata determines interpretation

Animal records reuse `/api/event-atlas/tile` with fixed `kind=fauna`, country US,
taxon 1, one event year, `bin=hex`, `hexPerTile=20` and GBIF's `purpleYellow.poly`
style. Source zoom remains capped at 6 and tile bounds limit the display to
Kansas and a small margin. Border cells can include neighboring US records.
Zooming in overzooms the coarse raster; no individual occurrence coordinates,
collector identities, species-site drilldown or movement trajectories are
introduced. The provider color scale is record-density shading, not a numeric
animal-count legend or an effort-adjusted population trend.

The selected record year is independent of the Explorer calendar. An event
year does not freeze the provider's index: later mobilization and corrections
can change its records. A blank source-confirmed image and a failed request
have different states; neither establishes animal absence. A genuine loaded
tile intersecting the view plus source completion settles the display; this does
not certify that every visible pixel was rendered. Outside the Kansas source
envelope, the selected year remains enabled and no failure deadline runs. When
a tile has not started, the status is waiting, not failed or settled. The
20-second deadline starts only on an outstanding renderer tile request in an
applicable view and is canceled when the view leaves coverage, the request
settles/aborts or the source is replaced. Returning to coverage resumes actual
tile observation without manual retry. A genuine stalled or failed generation
is hidden until explicit retry. Changing years or leaving its owner removes
the dated source, listeners and deadline; obsolete callbacks cannot settle a
replacement year. Vegetation stays below animal records, with labels and KDWP
boundaries above them.

KDWP controls use the existing source catalogue's title, source URL, legend,
freshness and boundary notes. Displayed polygon counts come from loaded data.
Partial coverage, truncation and provider limitations remain visible. Retrieval
time is not a survey or boundary-update date. A KDWP area is a management
boundary, not observed animal habitat, presence, legal access or hunting
permission; follow its agency record for agency restrictions and updates.

The welcome animal preview continues to use actual GBIF 2025 tiles. No stock
or generated wildlife image is added. Display context is separate from the
governed wildlife intake/review/release pipeline and admits no new source,
occurrence dataset or EvidenceBundle.

## Verification

The dated [source check](fauna-source-verification.json) records real provider
responses and metadata rather than fabricated fixtures: a 2025 Animalia image,
and 273 KDWP polygons with a partial-state explanation that one feature was
withheld by the existing geometry/identity/scope validator. Those counts are
a retrieval snapshot, not a fixed inventory or current deployment claim.

Model and UI tests cover defaults, supported years, source identity/coarse
limits, ordering, visibility, failures, deadlines, style replacement, cleanup
and stale callbacks, including off-coverage years and mobile viewport resize. Production-browser and exact-head build/regression
results are recorded separately in the PR. Reverting the source change is
the rollback; there are no persistent data or hosting writes.

Sources: [GBIF Maps API](https://techdocs.gbif.org/en/openapi/v2/maps),
[GBIF sensitive-data guidance](https://docs.gbif.org/sensitive-species-best-practices/en/),
[KDWP public hunting atlas](https://ksoutdoors.gov/Hunting/Where-to-Hunt-in-Kansas),
[KDWP public feature layer](https://services1.arcgis.com/q2CglofYX6ACNEeu/arcgis/rest/services/KDWPT_Wildlife_Areas_view/FeatureServer/0).
