<!--
KFM_WIKI_SOURCE
page_id: Install-and-Update
title: Install and update KFM
status: public guide
updated: 2026-12-24
authority: orientation-only; repository evidence and adopted authority outrank this page
source_path: docs/wiki/install-and-update.md
made_from: docs/installation.md
made_by: tools/docs/wiki/build_wiki_pages.py. Edit the guide it is made from, not this copy.
publication_effect: none until reviewed source is separately synchronized
-->

# Install and update KFM

**You do not need to install anything to use KFM.** Open [kansasfrontiermatrix.com](https://kansasfrontiermatrix.com), or
download a table from the [data catalog](data-catalog.md). This page is for people who want to check the data with
its own tools, run the site copy, keep private files, or change the code.

<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/pictures/paths-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/pictures/paths.svg" width="100%" alt="Five ways to use KFM. Just look: Open the website. It works on a phone and needs no account. Needs: Nothing to install. Time: seconds. Use the data: Download a table, or clone the repository and open the CSV files. Needs: A browser, or Git. Time: about a minute. Run the checks: Install the Python tools and prove the released files are intact. Needs: Python 3.11 or newer. Time: about 5 minutes. Run the site copy: Build the preserved website and open it on your own computer. Needs: Linux and Node.js 22. Time: about 5 minutes. Keep private files: Start the Studio to read and hold photos and PDFs locally. Needs: Linux and Python 3. Time: about 10 minutes."></picture>

[Check the data](#quick-start-check-the-data) · [Run the site copy](#quick-start-run-the-site-copy) · [Start the Studio](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/installation.md#start-the-private-studio-on-linux) · [Update](#update) · [Uninstall](#uninstall) · [Full details](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/installation.md#evaluate-one-component-before-installing-everything) · [Troubleshooting](troubleshooting.md)

## Quick start: check the data

You need Git and Python 3.11 or newer. Copy the whole block into a terminal:

```bash
git clone https://github.com/bartytime4life/Kansas-Frontier-Matrix.git
cd Kansas-Frontier-Matrix
python3 -m venv .venv
. .venv/bin/activate
python tools/ci/install_python_ci.py project-test
python tools/validators/release/validate_published_release.py --all
```

Every line at the end should say `"outcome":"PASS"`. That means the 17 released datasets on your computer are exact
copies of what was released.

| Step | Time in our test | Space |
|---|---|---|
| Copy the repository | 31 seconds | 940 MB, more than half of it history |
| Install the Python tools | 5 seconds | 33 MB |
| Check every release | about a second | |

**Short on space?** Add `--depth 1` to the first command. The copy is then about 490 MB and everything above still works.
Only `make validate`, the full check of the project's rules, needs the history.

The next time you open a terminal, go back to the folder and run `. .venv/bin/activate` before anything else.

## Quick start: run the site copy

This runs an older, preserved copy of the website on your own computer. It is for testing. The newest pages are on the
[public website](https://kansasfrontiermatrix.com). You need Linux and Node.js 22.13 or newer in the 22 series.

```bash
cd apps/site/source
npm run install:ci
npm run build
../serve-local.sh
```

Open <http://127.0.0.1:4173>. The first start takes up to 40 seconds. Press Ctrl+C to stop it.

In our test the install took 27 seconds, the build 18, and both together used 1.5 GB. Map layers still come from outside
services, so the map needs the internet. [More about the site copy](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/installation.md#explorer-site-mirror).

## Update

Save or commit your own changes first. Then, from the repository folder:

```bash
git pull --ff-only
. .venv/bin/activate
python tools/ci/install_python_ci.py project-test
```

If you use the site copy, build it again from `apps/site/source` with `npm run install:ci` and `npm run build`.

If `git pull` stops, you have changes of your own that it will not overwrite. `git status` lists them. To go back to how
things were before an update, run `git switch --detach` with the ID of the earlier change, and `git switch main` to return.

## Uninstall

```bash
python3 scripts/dev/uninstall.py
```

This lists what the installers added and removes nothing. Add `--yes` to remove it. Your private files stay unless you ask
for them to go. [Uninstall KFM](uninstall.md) covers every option.

## The full guide

The [installation guide in the repository](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/installation.md) has the rest: the test setup, the shared
JavaScript workspace, the Studio and every setting.
