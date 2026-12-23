<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/help/troubleshooting
title: KFM troubleshooting
type: guide
version: v1.0
status: active
owners: ["project-owner"]
created: 2026-12-23
updated: 2026-12-23
policy_label: public
owning_root: docs/
responsibility: "Match the message a reader sees to its cause and its fix."
truth_posture: "CONFIRMED: quoted messages were produced or read in code on 2026-12-23. Advice about browsers and other systems is general and marked where not tested."
related:
  - docs/help/README.md
  - docs/installation.md
  - docs/help/uninstall.md
  - docs/runbooks/local-intake-studio.md
[/KFM_META_BLOCK_V2] -->

# Troubleshooting

Find the message or problem you see, then try the fix beside it.

[The website](#the-website) · [Data files](#data-files) · [Installing and checks](#installing-and-checks) · [The site copy](#the-site-copy) · [The Studio and data store](#the-studio-and-data-store) · [The governed API](#the-governed-api)

## The website

| What you see | Why | What to do |
|---|---|---|
| The map is blank or stays gray | Map pictures come from outside services. A content blocker, a strict network or an old graphics driver can stop them. | Reload the page. Try it without your content blocker, then in another browser. |
| A layer says it is unavailable or out of date | The agency that runs it is not answering, or has not updated it. KFM shows that and does not fill the gap. | Try again later. The layer's source link goes to the agency. |
| A page named in these guides is not found | The page moved, or it belongs to a version of the website that is not out yet | Look for it in the [list of all pages](https://kansasfrontiermatrix.com/all-pages) |
| Counties or rivers you kept have gone | They are saved in your browser only. Clearing site data, a private window or another device starts fresh. | Add them again on [My places](https://kansasfrontiermatrix.com/my-places) |
| A shared map link opens in a different place | Links leave out your position if it came from your device's location, to protect you | Move the map by hand, then use **Share current view** again |

## Data files

| What you see | Why | What to do |
|---|---|---|
| River gauge numbers lost their first zero in Excel | Excel read `06814000` as a number | Open the file with **Data**, then **From Text/CSV**, and set `site_no` to Text |
| Watershed codes look like `1.024E+11` | Excel shortens long numbers | Set `huc12`, `huc10` and `to_huc12` to Text in the same way |
| A CSV opens as plain text in the browser | That is how browsers show raw files | Save the page, or use the download button on the file's GitHub page |
| A cell is empty | The agency gave no figure, often to protect privacy. It does not mean zero. | Read "What it cannot tell you" on the dataset's page |
| A check prints `FAILED` beside a file | The file on your computer has changed. Saving it from Excel is enough to do that. | `git restore <file>` brings the released file back. Copy your edits somewhere else first. |
| `sha256sum: command not found` | Macs do not include that command | `shasum -a 256 -c sha256sums.txt` |
| A KFM number differs from another website | Different year, a revised estimate or a different definition | Compare the year and source under each number. The dataset's page says which release it uses. |

## Installing and checks

| What you see | Why | What to do |
|---|---|---|
| `ensurepip is not available` when you create `.venv` | Ubuntu and Debian package that part separately | `sudo apt install python3-venv`, delete the half-made `.venv` folder and try again |
| `python: command not found` | The project's environment is not active | `. .venv/bin/activate` from the repository folder |
| `ModuleNotFoundError: No module named 'rfc8785'`, or another name | The Python tools are not installed in the Python you are using | Activate `.venv`, then run `python tools/ci/install_python_ci.py project-test` |
| `HASHING_UNAVAILABLE` from the release check | The same cause. The data is fine; the tool could not check it. | The same fix, then run the check again |
| `make: *** [Makefile:134: validate] Error 2` right after cloning | You made a shallow copy with `--depth 1`. Two checks need the full history. | `git fetch --unshallow`, then `make validate` |
| `pnpm: command not found` | pnpm is a separate tool | `npm install -g pnpm@11.17.0` |
| `No space left on device` | A full install needs about 1.6 GB, plus 540 MB for the Git history | Free some space, or install only the part you need |

## The site copy

| What you see | Why | What to do |
|---|---|---|
| `Install and build the Site first` | The website has not been built yet | `npm run install:ci`, then `npm run build`, from `apps/site/source` |
| Nothing for half a minute after `serve-local.sh` | The first start sets up a local database. It took 25 to 40 seconds in our tests. | Wait for the address to appear |
| `Address already in use` and `STARTUP_FAILED` | Another program is using port 4173 | `SITE_PORT=4180 ../serve-local.sh` |
| `LOCAL_SECRET_CONFIGURATION_REQUIRES_REVIEW` | There is a `.env` or `.dev.vars` file in `apps/site/source/`. The launcher will not start beside possible secrets. | Move that file out of the folder |
| `SITE_HOST must be 127.0.0.1` | The site copy only runs for your own computer | Remove `SITE_HOST` from your command |
| `INVALID_ARGUMENT` | The port is outside 1024 to 65535 | Pick another `SITE_PORT` |
| It looks older than the public website | It is an older, preserved copy | Use [the website](https://kansasfrontiermatrix.com) for the newest pages |

## The Studio and data store

The Studio runs on Linux only. Its helper is `./tools/local_data/intake_studio/studio-admin.sh`, shortened here to
`studio-admin.sh`.

| What you see | Why | What to do |
|---|---|---|
| `A different, older, or unauthenticated KFM Studio is already running` | An earlier copy is still open. It was left alone. | `studio-admin.sh stop`, then start again |
| No setup code on the first start | The code shows only in an interactive terminal | `studio-admin.sh setup-code` |
| Forgotten password | Passwords are never stored in a readable form | `studio-admin.sh password NAME` |
| Locked out after several tries | Sign-in pauses after repeated failures | `studio-admin.sh unlock` |
| `Working Data is not connected` | The Studio does not know where your data store is | [Connect the Studio to a data store](suite.md#connect-the-studio-to-a-data-store) |
| No text is read from a photo or PDF | The reading tools are not installed | See [Dependencies and limits](../runbooks/local-intake-studio.md#dependencies-and-limits). The file itself is kept. |
| `Could not start private Studio` | The message names a log file | Read the last lines of that log |
| `ROOT_REQUIRED` from `manage.py` | It does not know which folder to use | `export KFM_DATA_ROOT="$HOME/KFM-data"` |

## The governed API

| What you see | Why | What to do |
|---|---|---|
| Every answer is `ABSTAIN` | This is correct today. No data has been approved for it to answer from. | Nothing. Use the [released datasets](../gallery/data-catalog.md) for numbers. |
| `Address already in use` | Another program is using port 8000 | Close that program. This port cannot be changed. |

## Still stuck?

Open a [bug report](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/new?template=bug.md) with the command
you ran and the message you saw. Leave out passwords, private files and exact sensitive locations, because reports are
public.

---

[Help](README.md) · [Installation guide](../installation.md) · [Uninstall](uninstall.md) · [Questions and answers](faq.md)
