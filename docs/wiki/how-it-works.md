<!--
KFM_WIKI_SOURCE
page_id: How-It-Works
title: How KFM works
status: public guide
updated: 2026-12-23
authority: orientation-only; repository evidence and adopted authority outrank this page
source_path: docs/wiki/how-it-works.md
made_from: docs/help/how-it-works.md
made_by: tools/docs/wiki/build_wiki_pages.py. Edit the guide it is made from, not this copy.
publication_effect: none until reviewed source is separately synchronized
-->

# How KFM works

KFM collects public records about Kansas, checks them, and shows them on maps, charts and pages with the source
beside every number.

This page follows one number all the way through, then shows you how to check it yourself.

<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/pictures/one-number-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/pictures/one-number.svg" width="100%" alt="How one number gets here. Five steps for one number, 2,977,220 people in Kansas in 2025. 1. An agency publishes: The U.S. Census Bureau posts its yearly county estimates. 2. KFM records it: The file’s fingerprint is saved, so a changed file is caught. 3. KFM checks it: 105 counties, 1980 to 2025: 4,830 rows, none missing. 4. KFM releases it: Released December 22, 2026, with a record of the exact bytes. 5. A page shows it: 2,977,220 people in 2025, with the source beside the number."></picture>

## The five steps

| Step | What happens | See it for this number |
|---|---|---|
| **1. An agency publishes** | The Census Bureau posts its yearly county estimates. KFM takes no measurements of its own. | [Census Bureau files](https://www2.census.gov/programs-surveys/popest/) |
| **2. KFM records it** | A pipeline downloads each file and saves its web address, size and fingerprint. If the agency changes the file later, the next download stops and says so. | [Pipeline](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/pipelines/domains/settlements-infrastructure/kansas_county_population_estimates.py), [capture record](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/raw/settlements-infrastructure/kansas-county-population-estimates/capture-manifest.json) |
| **3. KFM checks it** | The build stops if a county is missing, a total does not add up, or a line looks wrong. | [Check report](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-population-estimates/v1/validation_report.json), [tests](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/tests/pipelines/domains/settlements_infrastructure/test_kansas_county_population_estimates.py) |
| **4. KFM releases it** | The project owner approves the release. A tool then copies the exact files into the public folder and writes a release record with their fingerprints. | [Approval](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/release/promotion_decisions/settlements-infrastructure/kansas-county-population-estimates-v1.json), [released files](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/main/data/published/settlements-infrastructure/kansas-county-population-estimates/v1), [release record](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/release/manifests/settlements-infrastructure/kansas-county-population-estimates-v1.published.json) |
| **5. A page shows it** | Charts and county pages read a copy of the same files, with the source beside the number. | [Chart](kansas-in-charts.md#population-change), [county page](https://kansasfrontiermatrix.com/counties/ford#county-population) |

A fingerprint is a SHA-256 checksum: 64 characters worked out from the contents of a file. Change one digit in
the file and the fingerprint no longer matches.

All 17 released datasets go through these steps. On December 23, 2026 the website's copies of all 37 data files
had the same fingerprints as the released ones.

## Four kinds of information on the website

Not everything on the website is a KFM release, and the difference matters when you quote a number.

| What you see | Where it comes from | A KFM release? |
|---|---|---|
| County pages, county charts and Kansas records | The 17 released datasets | Yes. Each has a version, a date and a release record. |
| Map layers, warnings, river levels and today's weather | The agency's own service, asked when you open the page | No. KFM passes on what the agency says at that moment, with its time. |
| Labs, stories, games and old maps | Fixed copies of public records, each with its own source note | No. Read the source note on the page. |
| Chat with KFM | A project-managed inference service that explains things and helps you find them | No. Check its answers against the source it names. |

## What a release record proves

It proves:

- which files were released, by name and fingerprint;
- when they were released, on what terms, and who approved them;
- which source files they were built from.

It does not prove:

- **That the agency was right.** KFM keeps the agency's figure, gaps and corrections included. Each dataset's own
  page has a section called "What it cannot tell you".
- **That someone outside the project has reviewed it.** No one has yet. The record says so: `review_authenticated`
  is `false`.
- **That it is digitally signed.** It is not. `signatures_verified` is `false`.

## Check it yourself

### Check one dataset in a few seconds

This needs nothing but the files. From the repository folder:

```bash
cd data/published/settlements-infrastructure/kansas-county-population-estimates/v1
sha256sum -c sha256sums.txt
```

Each file should be followed by `OK`. On a Mac, use `shasum -a 256 -c sha256sums.txt`.

### Check every release

This needs the [Python tools](install-and-update.md#quick-start-check-the-data):

```bash
python tools/validators/release/validate_published_release.py --all
```

Every line should say `"outcome":"PASS"`. The command compares each file with its release record, follows every link
to the approval and the source record, and refuses any file in the public folder that no release record names.

### Build a dataset again from the agency's own files

This is the strongest check, because it starts from the agency's website and not from anything KFM stored. Household
income is a good one to try. Its 30 source files are small.

```bash
python pipelines/domains/settlements-infrastructure/kansas_county_income.py capture /tmp/kfm-income
python pipelines/domains/settlements-infrastructure/kansas_county_income.py build /tmp/kfm-income
python pipelines/domains/settlements-infrastructure/kansas_county_income.py verify
git status --short data/
```

It took four seconds on December 23, 2026. The last command prints nothing, which means the rebuilt table is the
same as the one in the repository, byte for byte.

Every dataset has the same three commands. Some sources are large: crops needs a 1.1 GB download. Each dataset's
page lists its own commands, and the [data catalog](data-catalog.md) links to every page.

## When something is wrong

Released files are never edited. A correction becomes a new version with its own record, and the old one stays where
it was, so anyone who quoted it can still find it.

If you see a number that looks wrong, please use the
[correction form](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/new?template=evidence_correction.md).

## What is not built yet

- **Answers from the governed API.** This is the service meant to answer questions with evidence attached. It runs on
  your computer, but no data has been approved for it to answer from, so today it says it cannot answer.
- **Signed releases and outside review.** See above.
- **Automatic yearly updates.** New years are added by hand, one dataset at a time.

[Project status](Project-Status.md) has the longer list.

## Words used on these pages

| Word | What it means here |
|---|---|
| Dataset | One or more tables about one subject, such as household income by county |
| Pipeline | The program that downloads, checks and shapes one dataset |
| Capture record | The list of source files, with their addresses, sizes and fingerprints. In the repository it is `capture-manifest.json`. |
| Fingerprint | A SHA-256 checksum. It changes if the file changes. |
| Release record | The file that says exactly what was released, when, and on what terms. It ends in `.published.json`. |
| Explorer | The map on the website |

The wiki has a [longer glossary](Glossary.md).

---

[Help](Home.md) · [How the parts fit together](kfm-suite.md) · [Data catalog](data-catalog.md) · [Questions and answers](faq.md)
