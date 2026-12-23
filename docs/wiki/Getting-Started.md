<!--
KFM_WIKI_SOURCE
page_id: Getting-Started
title: Getting Started
status: public guide, with earlier notes kept below
updated: 2026-12-23
authority: orientation-only; repository evidence and adopted authority outrank this page
source_path: docs/wiki/Getting-Started.md
reviewed_sources: main@4bf2e4e9198281b106e3b55e0bd1a83ee6f0f1fb; hosted@16f178286b2db5adcf21ef7c11b639ce771c60ac
pictures: written between the gallery comments by tools/docs/gallery/build_gallery.py
publication_effect: none until reviewed source is separately synchronized
-->

# Getting Started

Most people only need the first of these. Go further when you want to.

<!-- gallery:start picture paths -->

<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/pictures/paths-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/pictures/paths.svg" width="100%" alt="Five ways to use KFM. Just look: Open the website. It works on a phone and needs no account. Needs: Nothing to install. Time: seconds. Use the data: Download a table, or clone the repository and open the CSV files. Needs: A browser, or Git. Time: about a minute. Run the checks: Install the Python tools and prove the released files are intact. Needs: Python 3.11 or newer. Time: about 5 minutes. Run the site copy: Build the preserved website and open it on your own computer. Needs: Linux and Node.js 22. Time: about 5 minutes. Keep private files: Start the Studio to read and hold photos and PDFs locally. Needs: Linux and Python 3. Time: about 10 minutes."></picture>

<!-- gallery:end -->

| To do this | Go to |
|---|---|
| Look around | [Tour the website](website-tour.md) |
| Use a table | [Data catalog](data-catalog.md) |
| Check the data, run the site copy, or update | [Install and update](install-and-update.md) |
| Keep private photos and PDFs on your own computer | [Connect the Studio to a data store](kfm-suite.md#connect-the-studio-to-a-data-store) |
| Remove any of it | [Uninstall](uninstall.md) |

The rest of this page is for people who want to change KFM.

## Pick the right branch

KFM has two sources, and they do not share an install.

| To work on | Branch | Tools |
|---|---|---|
| Data, pipelines, releases, checks, guides and this wiki | `main` | Python 3.11 or newer |
| The public website | `a0-hosted-ai-web-20261017` | Node.js 22.13 or newer |

`main` also holds an older copy of the website in `apps/site/source`. It is kept as a record, so do not use it as a
starting point for changes to the public site.

## Work on the data and the guides

1. [Install the Python tools](install-and-update.md#quick-start-check-the-data) and check the releases.
2. Find the right folder in the [repository map](Repository-Map.md). The
   [Directory Rules](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/doctrine/directory-rules.md) say where new files go.
3. Run the checks for the part you changed. [Development and validation](Development-and-Validation.md) lists them.

The root `npm test`, `lint` and `build` commands stop on purpose and report `WORKFLOW_HOLD`. Each part has its own.

## Work on the public website

```bash
git clone --single-branch --branch a0-hosted-ai-web-20261017 \
  https://github.com/bartytime4life/Kansas-Frontier-Matrix.git kfm-website
cd kfm-website
npm ci
npm run build
PORT=5187 npm start
```

Then open <http://127.0.0.1:5187>. While it runs, other devices on your network can open it too. The map needs the internet,
and the chat needs a separate service that this copy does not include.
The [hosting guide](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/runbooks/godaddy-node-hosting.md) covers the rest.

## Contribute one useful change

Pick one small thing. Say what you changed, how you checked it, what you could not check, and how to undo it.
[Contributing](Contributing.md) has the steps.

[How KFM works](how-it-works.md) · [Troubleshooting](troubleshooting.md) · [Project status](Project-Status.md)

---

<details>
<summary>Earlier notes · October to December 2026</summary>

These notes describe the versions they name. They are kept as a record.

### Choosing a workspace · December 14, 2026

On a Dev PC, use the [private Studio setup](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/installation.md#start-the-private-studio-on-linux) and check the selected checkout before changing an installation. For browser research, open the Science directory on the hosted application and choose an investigation. Its [report workflow](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/ccdf1e3d112420cf6eb82c16354a44bd289e0e09/docs/kansas-research-report-portability-20261207.md) keeps the working copy in the browser. A local Studio account and its private archive belong to the Dev workspace.

### December workflows · December 14, 2026

Use the [private Studio guide](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/fcc5df777150e40430b7570833297a6c00fb1141/docs/runbooks/local-intake-studio.md) for local originals, Working Data, research and acceptance evidence. For the public-facing application source, start with [the satellite library](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/ccdf1e3d112420cf6eb82c16354a44bd289e0e09/docs/satellite-library.md) or [the applied investigation report guide](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/ccdf1e3d112420cf6eb82c16354a44bd289e0e09/docs/kansas-record-applied-reports-20261207.md). See [Project Status](Project-Status.md) for the source revisions and open verification.

### Repository update · November 11, 2026

Main `d4d84171653a2f2582b48ece511dc010857fde15` includes merged Explorer
recovery, replay-inspection and Flight/Zod corrections. The
[repository review](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/reports/documentation-currentness-review-20261111.md)
separates current source and recorded validation from the historical public
website and media qualification below. Use the
[Explorer guide index](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/apps/site/source/docs/README.md)
for current usage. This source update does not synchronize the native wiki or
establish a new deployed version.

### Exploring in the browser · October 27, 2026

Open [Kansas Frontier Matrix](https://kansasfrontiermatrix.com/). Start with a category
or place, then inspect its source/time/limitation context. The [Visual Tour](visual-tour.md)
shows dated renderer excerpts before you open a workspace.

The public welcome was reachable in Chrome on October 27. Full route, provider,
accessibility and device acceptance are separate from that observation.

### The public application source tested on October 27, 2026

The public Node composition has its own source tree and npm lockfile. Use Node.js
`>=22.13.0`. This is the exact application revision built and tested in this edition:

```bash
git clone --single-branch --branch a0-hosted-ai-web-20261017 https://github.com/bartytime4life/Kansas-Frontier-Matrix.git kfm-public-review
cd kfm-public-review
git checkout --detach bbcec824fe57e6be0409ba1e35d737fa99581560
npm ci
npm run build
PORT=5187 npm start
```

Provider data needs network access. Chat needs separately configured server-side
inference. Never copy private host settings into a public issue or repository.
[Source and hosting runbook](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/17f106d558674ec92a11809bcf3a06c82453777e/docs/runbooks/godaddy-node-hosting.md).
Startup instructions are source-derived; this documentation run verified the build
and tests, not a fresh local interactive server.

</details>
