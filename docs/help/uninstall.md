<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/help/uninstall
title: Uninstall KFM
type: guide
version: v1.0
status: active
owners: ["project-owner"]
created: 2026-12-23
updated: 2026-12-28
policy_label: public
owning_root: docs/
responsibility: "Remove everything KFM installed, keep what belongs to the reader, and say how to put it back."
truth_posture: "CONFIRMED: install, uninstall and reinstall were run from a clean copy on Linux on 2026-12-23. Steps not tested are marked."
related:
  - docs/help/README.md
  - docs/installation.md
  - scripts/dev/uninstall.py
  - tests/scripts/test_dev_uninstall.py
[/KFM_META_BLOCK_V2] -->

# Uninstall KFM

**Only used the website?** Nothing was installed. To clear what the site saved in your browser, such as places you kept,
open your browser's settings and delete the site data for `kansasfrontiermatrix.com`.

**Installed it on your computer?** One script removes what the installers added. It lists everything first.

<!-- gallery:start picture uninstall -->

<picture><source media="(prefers-color-scheme: dark)" srcset="../gallery/pictures/uninstall-dark.svg"><img src="../gallery/pictures/uninstall.svg" width="100%" alt="What uninstalling removes and keeps. Removed: Installed files inside the repository folder. All can be rebuilt. Python tools (.venv), Node packages (node_modules), Website builds (dist), Test and build caches, The commit check, if added. Kept until you ask: Your own files and settings. Each has its own option. Private Studio files, accounts, Studio settings and logs, The local data store, Data saved by the site copy, Background services. Never touched: The uninstaller has no option for these. Tracked files and your edits, Git history and branches, Python, Node.js and Git, Shared download caches, Your .env settings files."></picture>

<!-- gallery:end -->

## Uninstall in two steps

Run these from the repository folder. The script needs Python and Git, and none of the project's own tools.

**1. See what would be removed.** This deletes nothing.

```bash
python3 scripts/dev/uninstall.py
```

A full install looks like this:

```text
This would remove:
      33 MB  .venv                                  Python tools
     111 MB  node_modules                           Node packages
       4 KB  packages/maplibre/node_modules         Node packages
     1.2 GB  apps/site/source/node_modules          Node packages for the site copy
      36 MB  apps/site/source/dist                  built site copy
     277 MB  apps/site/source/.sites-runtime        local runtime for the site copy
     532 KB  apps/site/source/public/maplibre       map library copied in by the build
       6 MB  apps/site/source/public/vendor/h5wasm  data reader copied in by the build
       4 KB  .pytest_cache                          test cache
      49 KB  4 __pycache__ folders                  compiled Python
     1.6 GB  in all

Nothing has been removed. Add --yes to remove these.

Kept until you ask. Add the option on the right to remove it:
  apps/site/source/.wrangler  data the site copy saved  --site-data
```

**2. Remove it.**

```bash
python3 scripts/dev/uninstall.py --yes
```

In our test this freed 1.6 GB in five seconds, and every tracked file was still there afterwards.

**3. To remove KFM completely**, delete the repository folder yourself. The script ends by telling you whether that folder
holds changes, commits or stashes that exist nowhere else. Read that line first.

## Remove more

Your own files and settings stay until you ask, and the script names any it finds. Without `--yes`, each of these options
only lists.

| To also remove | Add | Asks you to type |
|---|---|---|
| Data the site copy saved on this computer | `--site-data` | |
| KFM background services set up for your user | `--services` | |
| The Studio's reading tools, logs and settings | `--studio` | |
| **Your private Studio files, reviews and accounts**, with all of the above for the Studio | `--studio-files` | `delete my studio files` |
| **Your local data store** | `--data-store "$HOME/KFM-data"` | `delete my data store` |

> [!CAUTION]
> The last two delete private files for good. They are not in Git and there is no undo. Copy anything you want to keep
> first.

Stop the Studio before you remove any part of it:

```bash
./tools/local_data/intake_studio/studio-admin.sh stop
```

To remove everything at once, including your private files:

```bash
python3 scripts/dev/uninstall.py --yes --site-data --services \
  --studio-files --data-store "$HOME/KFM-data"
```

The script refuses to touch:

- anything that Git tracks;
- a folder that is not a KFM data store, which it recognizes by the `.kfm-local-store.json` file inside;
- background services this repository does not install. It names them and leaves them running.

## What it leaves, and how to remove that too

| Left behind | Why | To remove it |
|---|---|---|
| Download caches for Python and Node | Your other projects share them | `pip cache purge`, `pnpm store prune`, `npm cache clean --force` |
| Python, Node.js, pnpm and Git | Your other projects use them | Use the tool you installed them with |
| Your `.env` files and `configs/local/` | They may hold your settings | Delete them by hand |
| `~/.config/kfm/` | It may hold private keys, such as the one for the energy feed, and settings of background services. The script tells you if the folder is there | Delete it by hand |
| Site data in your browser | It belongs to the browser | Delete the site data for `127.0.0.1` in your browser's settings |
| The security review image, if you built it | Docker keeps its own copies | `docker image rm kfm/governed-api:security-scan` (not tested) |

> [!WARNING]
> Do not use `git clean -fdX` as a shortcut. It deletes everything Git ignores, and that includes your `.env` files and
> private data folders.

## Uninstall by hand

If you cannot run the script, these commands remove the same rebuildable folders. Run them from the repository folder on
Linux or a Mac.

```bash
rm -rf .venv node_modules packages/*/node_modules
rm -rf apps/site/source/node_modules apps/site/source/dist
rm -rf apps/site/source/.next apps/site/source/.sites-runtime
rm -rf apps/site/source/public/maplibre apps/site/source/public/vendor/h5wasm
rm -rf .pytest_cache .ruff_cache .mypy_cache .hypothesis .turbo
find . -name __pycache__ -type d -not -path './.git/*' -prune -exec rm -rf {} +
```

Data the site copy saved is in `apps/site/source/.wrangler`. Delete that folder too if you do not want to keep it.

The Studio, the data store and background services keep their files in your home folder:

| Folder | What it holds |
|---|---|
| `~/.local/share/kfm-intake-studio/` | **Private.** Your files, reviews and accounts |
| `~/.local/share/kfm-intake-runtime/` | Reading tools |
| `~/.local/state/kfm-intake-studio/` | Logs |
| `~/.config/kfm-intake-studio/` | Settings |
| `~/.config/kfm/` | **Private.** Keys, such as the one for the energy feed, and settings of background services |
| `~/KFM-data/`, or the folder in `KFM_DATA_ROOT` | **Private.** Your data store |

If you set `KFM_DATA_ROOT` in your shell's startup file, remove that line too.

## Put it back

Everything the script removes by default can be rebuilt with the [installation guide](../installation.md). In our test,
reinstalling the Python tools took five seconds, and the site copy took about 45.

## If something goes wrong

| It says | Why | What to do |
|---|---|---|
| `does not look like the KFM repository` | You are not in the repository folder | Move to the folder you cloned and run it again |
| `The Studio is running. Stop it first` | It will not delete files in use | Run the stop command above |
| `holds files tracked by Git, so nothing was removed` | A tracked file is inside a folder it would delete | Move the file, or run `git status` to see it |
| `Git could not check which files it tracks here` | Git is missing, or it will not read this folder | Run `git status` in the folder and follow what it says |
| `has no .kfm-local-store.json` | That folder is not a KFM data store | Check the path. Nothing was removed. |
| `not confirmed. Nothing was removed.` | The typed phrase did not match | Run it again and type the phrase exactly |

---

[Help](README.md) · [Installation guide](../installation.md) · [Troubleshooting](troubleshooting.md) · [Questions and answers](faq.md)
