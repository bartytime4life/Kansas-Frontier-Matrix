<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/settlements-infrastructure/kansas-county-history
title: Kansas county history — dataset card
type: dataset-card
version: v2.0
status: v2 released on 2026-12-28 with corrected terms; v1 released on 2026-12-22 and kept as it was; shown on the public county pages
owners: ["project-owner"]
created: 2026-12-17
updated: 2026-12-28
policy_label: public
current_path: docs/domains/settlements-infrastructure/kansas-county-history.md
owning_root: docs/
responsibility: what the first real KFM dataset contains, where it came from, how it was checked, what it cannot tell you, and how to pull it back
truth_posture: confirmed by the pipeline verify command for every number below
related:
  - docs/project-reality-and-delivery-plan.md
  - pipelines/domains/settlements-infrastructure/kansas_county_history.py
  - release/manifests/settlements-infrastructure/kansas-county-history-v1.json
  - release/manifests/settlements-infrastructure/kansas-county-history-v2.json
[/KFM_META_BLOCK_V2] -->

# Kansas county history

This is Phase 1 of the [delivery plan](../../project-reality-and-delivery-plan.md): the first
KFM dataset built from real, pinned sources instead of a placeholder. It answers two questions
for every Kansas county: **when and how did its boundary change**, and **how many people lived
there at each census from 1860 to 2020**.

**Status:** version 2 was released on December 28, 2026, in [`data/published/`](../../../data/published/settlements-infrastructure/kansas-county-history/v2/) with a [release record](../../../release/manifests/settlements-infrastructure/kansas-county-history-v2.published.json).
The county pages on the public site get a History section built from a checksummed copy of these files.

**You may use all of it, paid work included.** Please credit the Newberry Library for the boundaries.

## What changed in version 2

Only the terms of the boundaries. Every line, date and number is the same as in version 1, and `verify` checks that.

Version 1 said the boundaries were CC BY-NC-SA 2.5, which does not allow commercial use. That came from a license file inside
the library's archive. The library's [download page](https://publications.newberry.org/ahcb/downloads/states.html) says the
atlas may be "reused for any lawful purpose, commercial or non-commercial", and that the out-of-date license inside some of
the files can be ignored. The Library of Congress [lists the same atlas as CC0](https://www.loc.gov/item/2018487899/), which
means no rights reserved. Both pages were read on 2026-12-28.

A release is never edited, so [version 1](../../../data/published/settlements-infrastructure/kansas-county-history/v1/) stays
as it was, old terms included. The library's terms cover its lines there too. Use version 2, so the terms and the files agree.

## What is in it

All files live in `data/processed/settlements-infrastructure/kansas-county-history/v2/`.

| File | What it holds | Size |
|---|---|---|
| `county_versions.csv` | 326 boundary versions: county name, FIPS code, start and end date, the atlas's description of the change and its citation | 65 KB |
| `county_boundaries.geojson` | The same 326 versions as polygons (NAD83, coordinates rounded to 6 decimals) | 2.6 MB |
| `county_population.csv` | Census population for the 105 current counties, every decade 1860–2020 | 64 KB |
| `validation_report.json` | Sources, the checks below, state totals, creation date per county, spot checks, known limits | 5 KB |
| `sha256sums.txt` | Checksums of the four files above | — |

Example: Sedgwick County (FIPS 20173) was created on 1867-02-26. Its census population was
1,095 in 1870 and 523,824 in 2020.

## Where it came from

| Source | Publisher | Terms |
|---|---|---|
| [Atlas of Historical County Boundaries, Kansas](https://publications.newberry.org/ahcb/downloads/gis/KS_AtlasHCB.zip) | Newberry Library, Scholl Center | [Free for any lawful use](https://publications.newberry.org/ahcb/downloads/states.html), commercial or not; [CC0](https://www.loc.gov/item/2018487899/) in the Library of Congress catalog |
| [Population by county, 1860–1970](https://ksdata.ku.edu/ksdata/ksah/population/2pop16.xls) | KU Institute for Policy & Social Research (Kansas Statistical Abstract), from U.S. Census | Census counts are public domain; table compiled by IPSR |
| [Population by county, 1980–2020](https://ksdata.ku.edu/ksdata/ksah/population/2pop12.xls) | Same | Same |

Each source is pinned by sha256 in the pipeline and in
`data/raw/settlements-infrastructure/kansas-county-history/capture-manifest-v2.json`, and the build is
recorded in `data/receipts/settlements-infrastructure/kansas-county-history/build-receipt-v2.json`. Version 1 has the
same two records without `-v2` in the name. The raw files
are not stored in git; the capture command downloads them again and refuses any file whose
checksum differs.

## How to rebuild and check it

```bash
python pipelines/domains/settlements-infrastructure/kansas_county_history.py capture /tmp/kfm-raw
pip install pyshp xlrd        # build-only dependencies
python pipelines/domains/settlements-infrastructure/kansas_county_history.py build /tmp/kfm-raw
python pipelines/domains/settlements-infrastructure/kansas_county_history.py verify   # stdlib only
```

The build is deterministic: two clean builds produced identical checksums. `verify` runs in CI
through `tests/pipelines/domains/settlements_infrastructure/test_kansas_county_history.py` and
checks that:

- the files match `sha256sums.txt`;
- every census decade has exactly 105 counties;
- for every decade, the county numbers add up to the state total printed in the source;
- the population table and the boundary table use the same 105 FIPS codes;
- every boundary version starts on or before the day it ends;
- every polygon matches a row in `county_versions.csv`;
- every line, date and number equals version 1.

Two numbers were also checked by hand against the 1900 Census Bulletin 24: Allen County in 1900
(19,507) and Anderson County in 1890 (14,203). Both match.

## What it cannot tell you

- The census counted each county **as it existed that year**. Boundaries moved a lot before
  about 1890, so early trends for one county compare different areas.
- A blank population means the source marks the county as not available, usually because it
  was not yet organized.
- The atlas stops at 2000-12-31. Kansas county lines have not changed since, but this dataset takes that
  from the atlas, not from a new measurement.
- Missouri and Texas districts that covered parts of Kansas before 1854 are left out.

## Promotion

**Version 2.** On 2026-12-28 the project owner asked for this release and replaced the terms approved for version 1: anyone
may use the county outlines, paid work included, with credit to the Newberry Library. The decision is recorded in
`release/promotion_decisions/settlements-infrastructure/kansas-county-history-v2.json`. The request came before the files were
built. The owner reviews the exact files by merging the pull request named in that record.

**Version 1.** The rest of this section is the record of version 1 as it was written then.

The project owner approved promotion on 2026-12-17, with the boundaries published under their
CC BY-NC-SA 2.5 terms (attribution, non-commercial use, derivatives under the same license). The
population numbers carry no such limit. The decision is recorded in
`release/promotion_decisions/settlements-infrastructure/kansas-county-history-v1.json`.

The manifest now has rights `APPROVED` and points to that decision. It still says
`lifecycle_state: CANDIDATE` and audience `INTERNAL`, because the repository's release-manifest
contract cannot yet record a public release:

- the contract is marked `PROPOSED_INACTIVE` and `FIXTURE_ONLY`, so every governance flag must be
  `false`;
- audience `PUBLIC` requires a policy decision, and no policy engine evaluates releases yet.

That gap was closed on 2026-12-22 by [ADR-0052](../../adr/ADR-0052-verified-byte-release-into-data-published.md).
The candidate manifest above stays as it is. v1 is now released into
`data/published/settlements-infrastructure/kansas-county-history/v1/` (the three data files, the
validation report and `sha256sums.txt`), recorded in
`release/manifests/settlements-infrastructure/kansas-county-history-v1.published.json` with
audience `PUBLIC` and state `RELEASED`. The released bytes are identical to the promoted ones;
`tools/validators/release/validate_published_release.py` checks that. Policy evaluation, review
authentication and signing are not set up, so the manifest records those as not done.

## Rollback

v1 was released on 2026-12-22. A `RollbackCard` is only written when a real trigger happens
(the schema requires the trigger and the time it was detected), so none is filed in advance. If
v1 has to be pulled, use these steps for the affected dataset.

1. File a `RollbackCard` under `release/rollback_cards/<domain>/` using the domain from the
   affected dataset’s release manifest. County history uses `settlements-infrastructure`.
   A groundwater withdrawal uses `hydrology`. Record the trigger, detection time, reason
   (for example `RIGHTS_CHANGE`) and disposition `WITHDRAWAL_CANDIDATE`.
2. Stop serving `v1` from any API or map layer and clear their caches.
3. Keep the `v1` files and this card in git as the record of what was published.
4. Fix the problem in a `v2` directory; never rewrite `v1` in place.

## Rollback of version 2

If version 2 has to be pulled, file a `RollbackCard` the same way, stop serving `v2`, and clear the caches. Version 1 holds
the same lines and numbers under narrower terms, so pages can point back to it while the problem is checked. Keep the `v2`
files as the record of what was published, and fix the problem in a `v3` directory.
