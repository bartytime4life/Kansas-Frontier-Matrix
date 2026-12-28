<!--
KFM_WIKI_SOURCE
page_id: The-KFM-Suite
title: The KFM suite
status: public guide
updated: 2026-12-23
authority: orientation-only; repository evidence and adopted authority outrank this page
source_path: docs/wiki/kfm-suite.md
made_from: docs/help/suite.md
made_by: tools/docs/wiki/build_wiki_pages.py. Edit the guide it is made from, not this copy.
publication_effect: none until reviewed source is separately synchronized
-->

# How the parts fit together

KFM is a suite of parts that each work alone and join up through plain files. You can use the website and never
touch the rest.

<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/pictures/suite-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/pictures/suite.svg" width="100%" alt="How the parts of KFM fit together. Diagram of the KFM suite. Public sources feed the pipelines and the website’s live map layers. Pipelines produce the released datasets. Released datasets feed the website, the charts and the guides. On your own computer, optional tools keep a local data store and a private Studio; the governed API answers only from snapshots a person approved."></picture>

## The parts

| Part | What it is for | Where it lives | Where it runs |
|---|---|---|---|
| **Public website** | Maps, county pages, stories, games and labs | Its own branch of this repository | [kansasfrontiermatrix.com](https://kansasfrontiermatrix.com) |
| **Released datasets** | Tables and map files to open in a spreadsheet, a mapping program or code | [`data/published/`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/README.md) | Plain files |
| **Charts, guides and wiki** | What the data says and how everything works | [`docs/`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/README.md) | GitHub |
| **Pipelines** | Download, check and shape each source | [`pipelines/domains/`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/pipelines/domains/README.md) | Your computer, or GitHub's checks |
| **Site copy** | An older copy of the website for testing | [`apps/site/`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/apps/site/README.md) | Your computer, port 4173 |
| **Local data store** | Keeps downloads and private files outside Git | [`tools/local_data/`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/tools/local_data/README.md) | A private folder you choose |
| **Private Studio** | Reads photos and PDFs on your computer and holds them for your review | [`tools/local_data/intake_studio/`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/tools/local_data/intake_studio/README.md) | Your computer, port 8776 |
| **Governed API** | Answers with evidence, or says it cannot | [`apps/governed-api/`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/apps/governed-api/README.md) | Your computer, port 8000 |

## What connects to what

| From | To | What moves | Today |
|---|---|---|---|
| Public agencies | Pipelines | Their published files, saved with fingerprints | Works |
| Pipelines | Released datasets | Checked tables, after the project owner approves them | Works |
| Released datasets | Website | Exact copies, compared by fingerprint | Works. The website is published by hand. |
| Released datasets | Charts and guides | Every number and mark | Works. One command redraws them all. |
| Public agencies | The website's map | Layers, warnings and readings, asked for when you open the page | Works while the agency's service is up |
| Private Studio | Local data store | A saved review and its original file, when you choose **Send to KFM** | Works on your computer. Nothing is published. |
| Local data store | Governed API | Data a person has approved for answers | **Not connected.** No approved data exists yet. |
| Governed API | Website | Answers with evidence | **Not connected.** |

## Connect the parts on your computer

These steps are optional. They need the repository on a Linux computer; see the
[installation guide](install-and-update.md).

### Connect the Studio to a data store

This creates a private folder for your files and points the Studio at it. Run it from the repository folder:

```bash
./tools/local_data/intake_studio/studio-admin.sh workspace init "$HOME/KFM-data"
./tools/local_data/intake_studio/start-local.sh
```

Open <http://127.0.0.1:8776/studio>. The first time, the Studio asks for a setup code to create your account. If you
did not see one, get it with:

```bash
./tools/local_data/intake_studio/studio-admin.sh setup-code
```

Check the connection, or stop the Studio, at any time:

```bash
./tools/local_data/intake_studio/studio-admin.sh status
./tools/local_data/intake_studio/studio-admin.sh stop
```

Already have a data store? Use `workspace setup` in place of `workspace init`, and it asks where your store is.

After that, **Send to KFM** on a saved review copies the original file and the review into your data store. It stays on
your computer. The [Studio guide](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/runbooks/local-intake-studio.md) covers reviewing, reading tools and backups.

### Start the governed API

This needs the [Python tools](install-and-update.md#quick-start-check-the-data).

```bash
make governed-api-dev
curl http://127.0.0.1:8000/healthz
```

The health check answers `LIVE`. Every question gets `ABSTAIN`, which is correct: no data has been approved for it to
answer from.

## Link KFM to your own work

These addresses are meant to be linked to. They work from a web page, a spreadsheet, a report or a program.

| To link to | Use |
|---|---|
| A county | `https://kansasfrontiermatrix.com/counties/ford` |
| One part of a county page | Add a section, such as `#county-jobs`, `#county-climate` or `#county-population` |
| Today's conditions in a county | `https://kansasfrontiermatrix.com/today?county=ford` |
| A county poster | `https://kansasfrontiermatrix.com/county-poster?county=ford&design=climate`, or `design=people` for population |
| One dataset and its files | `https://kansasfrontiermatrix.com/datasets#dataset-income`. The [downloads page](https://kansasfrontiermatrix.com/datasets) lists all 17. |
| A map view you set up | **Share current view** on the map. The link keeps the place, layers and time. |
| A chart | `https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/population-change.svg` |
| A table | `https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/data/published/…` followed by its path in the [data catalog](data-catalog.md) |

County names are one lower-case word, as in `mcpherson`. The [county list](https://kansasfrontiermatrix.com/counties)
links to all 105.

**To make sure a table or chart never changes under you**, replace `main` in its address with a commit ID, the long
code beside each change on GitHub.

### In a spreadsheet

In Excel, choose **Data**, then **From Web**, and paste a table's address. In Google Sheets, use the line below. We
have not tested either one here.

```text
=IMPORTDATA("https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/data/published/settlements-infrastructure/kansas-county-income/v1/county_income_years.csv")
```

### In Python

```python
import csv, io, urllib.request

TABLE = (
    "https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/"
    "data/published/settlements-infrastructure/kansas-county-population-estimates/"
    "v1/county_population_years.csv"
)
with urllib.request.urlopen(TABLE) as page:
    rows = list(csv.DictReader(io.TextIOWrapper(page, encoding="utf-8")))

ford = [row for row in rows if row["county"] == "Ford"]
print(len(rows), "rows;", "Ford County in 2025:", ford[-1]["population"])
```

It prints `4830 rows; Ford County in 2025: 33993`.

### On a web page

A chart can go on your page as a picture. Each one names its source at the bottom, so please keep it whole.

```html
<img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/population-change.svg"
     alt="Map of population change by Kansas county, 1980 to 2025" width="100%">
```

The website itself cannot be shown inside a frame on another site. Link to it instead.

The released data and charts may be used in paid work if you name the source. Pictures of the live map have limits of their
own. Read [what you may reuse](work-with-kfm.md#what-you-may-reuse) first.

## Addresses on your computer

Each part listens only on your own computer, so other people on your network cannot open it.

| Address | Part | To change it |
|---|---|---|
| `127.0.0.1:4173` | Site copy | `SITE_PORT=4180 ../serve-local.sh` |
| `127.0.0.1:8000` | Governed API | Fixed |
| `127.0.0.1:8776` | Private Studio | Fixed in the launcher |

## Keep private files private

- The data store and the Studio keep their files outside the repository folder, so Git cannot pick them up.
- **Send to KFM** moves a file into your own data store. It does not upload or publish it.
- Do not put private files in the repository folder. Files there can be committed by mistake.
- [Uninstalling](uninstall.md) keeps your private files unless you name them and type a confirmation.

---

[Help](Home.md) · [How KFM works](how-it-works.md) · [Installation guide](install-and-update.md) · [Uninstall](uninstall.md)
