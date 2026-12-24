<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/help/work-with-kfm
title: Use KFM for a project
type: guide
version: v1.0
status: active
owners: ["project-owner"]
created: 2026-12-23
updated: 2026-12-23
policy_label: public
owning_root: docs/
responsibility: "Tell a client or partner what KFM can show them, what is free, what can be ordered, and what they may reuse."
truth_posture: "CONFIRMED: services as described on the public website and license terms as recorded in each release, read 2026-12-23. A plain summary, not legal advice."
related:
  - docs/help/README.md
  - docs/gallery/README.md
  - docs/gallery/data-catalog.md
  - docs/help/how-it-works.md
[/KFM_META_BLOCK_V2] -->

# Use KFM for a project

KFM turns public records about Kansas into maps, charts and tables that say where every number came from. Use it free in
your own work, or ask for something made to answer your question.

<!-- gallery:start picture numbers -->

<picture><source media="(prefers-color-scheme: dark)" srcset="../gallery/pictures/numbers-dark.svg"><img src="../gallery/pictures/numbers.svg" width="100%" alt="KFM in numbers: 17 released datasets, free to download; 365,769 rows of data, in 37 files, 27 MB in all; 105 Kansas counties, every one covered; 429 source files, each one fingerprinted on arrival; 1854 earliest record, when Kansas became a territory; 88 released files, data, checks and source records."></picture>

<!-- gallery:end -->

[Ask about a project](https://kansasfrontiermatrix.com/science/services) · [See all 19 charts](../gallery/README.md) · [Browse the data](../gallery/data-catalog.md)

## Questions it can answer today

| If you work in… | You can already see | Start with |
|---|---|---|
| Local government and planning | How people, ages, homes and jobs have changed in all 105 counties | [Population](../gallery/README.md#population-change), [ages](../gallery/README.md#age-shift) |
| Farming and agribusiness | Acres, yields and cattle by county, with drought and well levels beside them | [Wheat since 1926](../gallery/README.md#wheat-century), [crop maps](../gallery/README.md#crop-maps) |
| Water and conservation | 597 wells, 2,057 small watersheds and yearly river flow | [Groundwater](../gallery/README.md#groundwater-change), [watersheds](../gallery/README.md#watershed-network) |
| Housing and development | Homes permitted each year since 1990, household income and town sizes | [New homes](../gallery/README.md#homes-permitted), [income](../gallery/README.md#household-income) |
| Health and community groups | Who has no health insurance, by county and age, since 2008 | [Uninsured](../gallery/README.md#uninsured) |
| Emergency planning | Storm records since 1950, earthquakes and disaster declarations | [Tornadoes](../gallery/README.md#tornado-records), [earthquakes](../gallery/README.md#earthquakes) |
| News, schools and museums | Charts ready to print, county pages and 160 years of crops | [The website tour](website.md) |

Here is one of them, drawn from the released data:

<!-- gallery:start chart household-income -->

<picture><source media="(prefers-color-scheme: dark)" srcset="../gallery/charts/household-income-dark.svg"><img src="../gallery/charts/household-income.svg" width="100%" alt="Johnson County’s typical income is twice Chautauqua’s. Map of median household income by Kansas county in 2024, from $54,122 in Chautauqua County to $109,357 in Johnson County."></picture>

In 2024 the median household income was $75,402 statewide, from $54,122 in Chautauqua County to $109,357 in Johnson County. Every figure in the dataset keeps its published margin of error.
[Get the data: household income and poverty](../gallery/data-catalog.md#kansas-county-income).

<!-- gallery:end -->

## Why people can rely on it

- **The source is beside the number.** You can follow any figure back to the agency's own file.
- **Gaps stay gaps.** Where an agency published nothing, KFM shows nothing.
- **Limits are written down.** Every dataset has a section on what it cannot tell you.
- **You can repeat it.** The code and the files are public. In a test on December 23, 2026, rebuilding the household
  income table from the Census Bureau's own files took four seconds and matched the released table exactly.

[How KFM works](how-it-works.md) follows one number the whole way.

## What is free, and what you can order

The website, the released data, the charts and the code are free. They stay free.

If you need something made for you, there are three ways to start:

| | For | You receive |
|---|---|---|
| **Custom evidence brief** | A focused question about Kansas | Source-linked figures, notes on coverage and uncertainty, and a data appendix you can reproduce |
| **Reusable data pack** | A team that needs a documented starting table | A table with consistent fields and units, its sources, missing values and quality flags, and the steps used to make it |
| **Guided team walkthrough** | A team that wants to use the public tools with confidence | A session built around your question, and a short reading guide with next steps |

**How it goes**

1. **Say what you want to know.** Describe the question, who will use the answer and the part of Kansas it covers.
2. **Agree on the scope.** Before any work begins, you know what the sources can support, what you will receive, what it
   costs and when it can be done.
3. **Keep the evidence.** The finished work carries its sources, methods and limits, so others can follow it later.

To see how a finished comparison reads, open the free
[Topeka report](https://kansasfrontiermatrix.com/science/compare), which sets two years side by side from four sources.

[Start a conversation](https://kansasfrontiermatrix.com/science/services). The page helps you write a short message, and
nothing is sent until you send it.

A project does not include scientific certification, an agency's endorsement, or a place among KFM's released datasets.

## What you may reuse

| What | In paid work? | What to do |
|---|---|---|
| Charts and diagrams in [the gallery](../gallery/README.md) | Yes | Keep the source line. County outlines in them come from the U.S. Census Bureau. |
| 35 of the 37 released data files | Yes | Name the source shown in the [catalog](../gallery/data-catalog.md) |
| **`county_boundaries.geojson` and `county_versions.csv`** | **No** | Newberry Library license [CC BY-NC-SA 2.5](https://creativecommons.org/licenses/by-nc-sa/2.5/): credit them, no commercial use, share changes on the same terms |
| **Flat county maps on the website** | **No, for most of them** | Many are drawn from the same Newberry outlines, such as those on county pages, Today in my county, Kansas through time, the county family tree and the "County shape" poster. The charts in the gallery are not. |
| KFM's code | Yes | [Apache License 2.0](../../LICENSE): keep the license and notices, and say what you changed |
| Pictures of the map, including the recorded tours | Ask first | The imagery and map tiles belong to other services, named in each picture |

> [!IMPORTANT]
> **Making something to sell?** Leave out the two Newberry files and the maps made from them. For today's county lines, use
> the U.S. Census Bureau's free outlines, as every chart in the gallery does.

Three datasets (earthquakes, towns and watersheds) used the Newberry outlines once, to look up which county a point is in.
They hold county names and codes, and no boundary lines.

This is a plain summary and not legal advice. Each release record holds the exact terms.

---

[Help](README.md) · [Kansas in charts](../gallery/README.md) · [Data catalog](../gallery/data-catalog.md) · [Contact](https://kansasfrontiermatrix.com/privacy)
