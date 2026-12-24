<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/hazards/kansas-county-earthquakes
title: Kansas county earthquake catalog v1 — dataset card
type: dataset-card
version: v1.0
status: released on 2026-12-22; promoted by the project owner on 2026-12-18; shown on the public county pages
owners: ["project-owner"]
created: 2026-12-18
updated: 2026-12-23
policy_label: public
current_path: docs/domains/hazards/kansas-county-earthquakes.md
owning_root: docs/
responsibility: what the Kansas county earthquake catalog release contains, where it came from, how it was checked, what it cannot tell you, and how to pull it back
truth_posture: confirmed by the pipeline verify command for every number below; promotion recorded by the project owner
related:
  - docs/phase-4-domain-review.md
  - docs/domains/hazards/kansas-county-storms.md
  - docs/domains/settlements-infrastructure/kansas-county-history.md
  - pipelines/domains/hazards/kansas_county_earthquakes.py
  - release/manifests/hazards/kansas-county-earthquakes-v1.json
[/KFM_META_BLOCK_V2] -->

# Kansas county earthquake catalog v1

This is the geology item in the [Phase 4 domain review](../../phase-4-domain-review.md), the "county
earthquake catalog". It answers one question for every Kansas county: **which earthquakes has the U.S.
Geological Survey located here since 1973, and how strong were they**.

The data lives under `hazards/`, not `geology/`, for two reasons:

- The repository's existing earthquake code (`connectors/usgs/`, `pipelines/domains/hazards/earthquake_*.py`)
  is already in the hazards domain.
- `data/processed/hazards/` already holds data, so this release needs no change to the topology baseline.

**Status:** released on December 22, 2026, in [`data/published/`](../../../data/published/hazards/kansas-county-earthquakes/v1/) with a [release record](../../../release/manifests/hazards/kansas-county-earthquakes-v1.published.json). The project owner approved the release on 2026-12-18. The county pages on the
public site show each county's earthquakes from a checksummed copy of these files (see
[Promotion](#promotion)).

## What is in it

Files in `data/processed/hazards/kansas-county-earthquakes/v1/`:

| File | What it holds |
|---|---|
| `county_earthquake_summary.csv` | One row per current county (105). It has: the earthquake count; counts at M2.5+, M3+ and M4+; counts before 2014 and from 2014 on; the first and last year; and the largest earthquake (magnitude, type, date, ComCat id and place). |
| `county_earthquakes.csv` | Every Kansas earthquake (4,602), in time order. Each row has: the ComCat event id; UTC time and date; county; epicenter; depth; magnitude and magnitude type; network; review status; place; and a link to the USGS event page. |
| `county_earthquakes_by_year.csv` | Earthquakes per county per year, with the year's largest magnitude. |
| `validation_report.json` | Counts at every step, the source digests, the county-boundary digest and the checks that ran. |
| `sha256sums.txt` | Checksums of the four files above. |

Some headline numbers:

- 42 of 105 counties have at least one located earthquake.
- Harper has 2,723 and Sumner 1,316. Most of them came in 2014–2017, when wastewater injection in
  south-central Kansas and northern Oklahoma induced seismicity.
- The largest earthquake is M4.9 (Mww) near Milan in Sumner County on 2014-11-12 (`usc000swru`).
- Of the 5,545 ComCat rows in the query rectangle:
  - 941 earthquakes fall outside Kansas, mostly in Oklahoma and Nebraska.
  - 2 are not earthquakes (one mine collapse, one mining explosion).
  - None are deleted or duplicated.

## Where it came from

- **Earthquakes.** The USGS ANSS Comprehensive Earthquake Catalog (ComCat), FDSN event web service.
  - The pipeline sends one CSV query per calendar year from 1973 to 2025, over the rectangle
    102.1°W–94.5°W, 36.9°N–40.1°N. That is the same context rectangle as
    `connectors/usgs/src/usgs/earthquake.py`.
  - The 53 answers are pinned by SHA-256 in `data/raw/hazards/kansas-county-earthquakes/capture-manifest.json`.
  - USGS data are U.S. Government works in the public domain.
- **Counties.** Each epicenter is placed in a county by point-in-polygon against the current (post-1893)
  county polygons of the promoted
  [county history v1](../settlements-infrastructure/kansas-county-history.md) release, which come from
  the Newberry Library *Atlas of Historical County Boundaries*. An epicenter that is inside no county, or
  on a shared border, is counted as outside Kansas.

## How to rebuild and check it

```sh
python pipelines/domains/hazards/kansas_county_earthquakes.py capture /tmp/kfmraw-quakes
python pipelines/domains/hazards/kansas_county_earthquakes.py build /tmp/kfmraw-quakes
python pipelines/domains/hazards/kansas_county_earthquakes.py verify
python -m pytest tests/pipelines/domains/hazards/test_kansas_county_earthquakes.py
```

Everything uses the standard library. `build` checks the following:

- every year's answer is below the 20,000-row query limit, so no answer was cut short;
- every event time falls in its query year;
- event ids are unique;
- every kept epicenter is in exactly one county.

`verify` re-checks the committed files against `sha256sums.txt`. It also recomputes every county count,
magnitude band, era split and largest event from the event table. Two builds from the same capture gave
identical checksums.

ComCat revises events after the fact (magnitudes, review status, update times), so a capture on another
day will usually not match the pins. In that case, review the difference and re-pin with
`capture --repin`, then release a `v2`.

## What it cannot tell you

- **Completeness changes over time.** Only 34 of the 4,602 Kansas earthquakes are from before 2014.
  - Before about 2014, regional networks rarely located small central-U.S. earthquakes.
  - From 2014, the Kansas Geological Survey's network (`ismpkansas` in ComCat) recorded thousands of
    small events.
  - So a rise in counts partly reflects better instruments. Compare counts within an era, or use the
    M2.5+ and M3+ columns, which are more consistent.
- **No pre-1973 history.** Historic Kansas earthquakes, such as the 1867 Manhattan earthquake, are not in
  this catalog.
- **Epicenters, not effects.** A county count says where an earthquake started. It does not say where it
  was felt or what it damaged.
- **Magnitude types differ** (ml, mb_lg, mww and others). The table keeps each event's own type. Do not
  treat values of different types as exactly comparable.
- **Times are UTC,** so an evening event in Kansas can carry the next day's date.
- **No cause.** The release does not say whether an earthquake was induced.

## Promotion

The project owner approved promotion on 2026-12-18. The decision is recorded in
`release/promotion_decisions/hazards/kansas-county-earthquakes-v1.json`. All sources are U.S. Government
works in the public domain, and the county polygons come from an already promoted release.

The manifest now has rights `APPROVED` and points to that decision. Like
[county history v1](../settlements-infrastructure/kansas-county-history.md#promotion), it still says
`CANDIDATE` with audience `INTERNAL`, because the release-manifest contract is fixture-only.

That changed on 2026-12-22 under [ADR-0052](../../adr/ADR-0052-verified-byte-release-into-data-published.md). The candidate
record stays as it is. v1 is now released in `data/published/hazards/kansas-county-earthquakes/v1/` and recorded
in `release/manifests/hazards/kansas-county-earthquakes-v1.published.json` with audience `PUBLIC` and state
`RELEASED`. The released files are identical to the promoted ones, and
`tools/validators/release/validate_published_release.py` checks that. Policy evaluation, review authentication and
signing are not set up, and the record says so.

## Rollback

If this dataset has to be pulled from the public site, follow the same four steps as
[county history v1](../settlements-infrastructure/kansas-county-history.md#rollback):

1. File a `RollbackCard`.
2. Stop serving `v1`.
3. Keep the `v1` files as the record.
4. Fix the problem in `v2`.
