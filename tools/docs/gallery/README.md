<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/tools/docs/gallery
title: tools/docs/gallery — draw the data gallery
type: readme
version: v1.1
status: active
owners: ["project-owner"]
created: 2026-12-23
updated: 2026-12-24
policy_label: public
owning_root: tools/
responsibility: "Draw the charts and pictures in docs/gallery/ from the released datasets and fill in the pages that show them."
truth_posture: "CONFIRMED: checked by tests/docs/test_data_gallery.py"
related:
  - docs/gallery/README.md
  - docs/gallery/data-catalog.md
  - docs/brand/visual-language.md
  - tools/docs/README.md
[/KFM_META_BLOCK_V2] -->

# Data gallery tool

Draws every picture in [`docs/gallery/`](../../../docs/gallery/README.md) from the files in `data/published/`, and writes the
charts, captions and tables into the pages that ask for them.

```bash
python3 tools/docs/gallery/build_gallery.py           # draw everything again
python3 tools/docs/gallery/build_gallery.py --check   # only report what is out of date
```

It takes about two seconds, needs no packages and no network, and gives the same bytes every time.

| File | What it holds |
|---|---|
| `build_gallery.py` | The command. Writes the pictures and fills in the pages. |
| `gallery_charts.py` | The 19 charts, one function each, with their captions. |
| `gallery_pictures.py` | The banner, the number tiles, the wall of datasets and the diagrams on the help pages. |
| `gallery_diagrams.py` | The wiki's diagrams: numbered steps, what happens when a map opens, and the thirteen subjects. |
| `gallery_catalog.py` | Plain-language notes for each released dataset and file. |
| `gallery_svg.py` | Colors, text fitting, legends and the map of Kansas. |
| `make_outline.py` | Makes `kansas_county_outline.json` from the Census boundary file. Needed only for a newer file. |

## Put a picture on a page

Add a pair of comments where it should go, then run the command:

```html
<!-- gallery:start chart population-change -->
<!-- gallery:end -->
```

| Block | What it writes |
|---|---|
| `chart <name>` | One chart, its caption and a link to its data |
| `picture <name>` | One picture without a caption |
| `gallery` | Every chart, by subject |
| `dataset-table` | One line for each released dataset |
| `catalog` | The full entry for each released dataset |

Blocks work in the root README, `docs/README.md`, `docs/installation.md`, `docs/gallery/`, `docs/help/` and `docs/wiki/`.
Wiki pages get full web addresses, because the GitHub Wiki is a separate repository. Do not edit between the comments,
because the next run replaces it.

Then run [`tools/docs/wiki/build_wiki_pages.py`](../wiki/README.md), which copies the help pages and the gallery to the wiki
source.

## Draw the card for shared links

Other sites show a small card beside a link to the repository. This draws it from the same data:

```bash
python3 tools/docs/gallery/build_gallery.py --social-card card.svg
```

Open `card.svg` in a browser and save it as a PNG, 1280 by 640. The current one is
[`docs/brand/readme/kfm-social-preview.png`](../../../docs/brand/readme/kfm-social-preview.png). A repository admin uploads
it under **Settings**, **General**, **Social preview**.

## Rules it keeps

- **No typed numbers.** Titles, labels and captions are computed. When wording depends on the data, `claim()` stops the
  build if the data no longer supports it.
- **Gaps stay gaps.** Nothing is smoothed or filled in.
- **Every released dataset is shown.** A new release stops the build until it has a note in `gallery_catalog.py` and a tile on the
  wall.
- **Census outlines only.** The county shapes are public domain and show today's lines. The Newberry boundary files in the
  county history release may be used too, but they show past lines, so no chart draws them.
- **Colors follow the [visual language](../../../docs/brand/visual-language.md).** Yellow stays reserved for stale data.

## Add a dataset

1. Release it, so it has a `*.published.json` record in `release/manifests/`.
2. Add a `Note` in `gallery_catalog.py`, with a line for each file.
3. Add a tile in `_tiles()` in `gallery_pictures.py`, and a chart with an `Entry` in `gallery_charts.py`.
4. Run the command, look at the new pictures in light and dark, and run
   `python3 -m pytest tests/docs/test_data_gallery.py`.
