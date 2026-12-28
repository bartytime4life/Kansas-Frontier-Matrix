#!/usr/bin/env python3
"""Remove what the KFM installers created on this computer.

    python3 scripts/dev/uninstall.py          show what would be removed
    python3 scripts/dev/uninstall.py --yes    remove it

By default this covers only files the installers put inside this repository
folder, all of which can be rebuilt. Your own files and settings are named, with
the option that removes them, and stay until you ask. Private files also need a
typed confirmation. Nothing tracked by Git is ever removed, links are removed
without following them, and shared download caches are left alone.

Standard library only, so it still runs after the project's own Python tools
are gone. See docs/help/uninstall.md.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SITE = "apps/site/source"

# Everything below is created by an install, build or test step and ignored by Git.
REBUILDABLE = (
    (".venv", "Python tools"),
    ("node_modules", "Node packages"),
    ("packages/*/node_modules", "Node packages"),
    (f"{SITE}/node_modules", "Node packages for the site copy"),
    (f"{SITE}/dist", "built site copy"),
    (f"{SITE}/.next", "site copy build cache"),
    (f"{SITE}/.sites-runtime", "local runtime for the site copy"),
    (f"{SITE}/public/maplibre", "map library copied in by the build"),
    (f"{SITE}/public/vendor/h5wasm", "data reader copied in by the build"),
    (".turbo", "build cache"),
    (".pytest_cache", "test cache"),
    (".ruff_cache", "lint cache"),
    (".mypy_cache", "type-check cache"),
    (".hypothesis", "test cache"),
)
SITE_DATA = f"{SITE}/.wrangler"

STUDIO_PROGRAM = (
    (".local/share/kfm-intake-runtime", "Studio reading tools"),
    (".local/state/kfm-intake-studio", "Studio logs and run state"),
    (".config/kfm-intake-studio", "Studio settings"),
)
STUDIO_FILES = ".local/share/kfm-intake-studio"
KEYS = ".config/kfm"
STORE_MARKER = ".kfm-local-store.json"

# User services that this repository ships or installs. Others named kfm-* are reported, never removed.
SERVICES = (
    "kfm-daily-archive.timer", "kfm-daily-archive.service", "kfm-basemap-cache.service", "kfm-governed-api.service",
    "kfm-water-candidate.timer", "kfm-water-candidate.service", "kfm-crime-justice.timer", "kfm-crime-justice.service",
    "kfm-crime-justice-access.service", "kfm-crime-justice-backup-verify.service",
    "kfm-site-products.timer", "kfm-site-products.service",
    "kfm-feed-monitor.timer", "kfm-feed-monitor.service",
)

STUDIO_PHRASE = "delete my studio files"
STORE_PHRASE = "delete my data store"


class Refused(Exception):
    """A request that would be unsafe to carry out."""


@dataclass(frozen=True)
class Item:
    path: Path
    about: str
    bytes: int


def measure(path: Path) -> int:
    """Size on disk in bytes, without following links."""
    if path.is_symlink() or path.is_file():
        return path.lstat().st_size
    total = 0
    for folder, _, names in os.walk(path):
        for name in names:
            try:
                total += os.lstat(os.path.join(folder, name)).st_size
            except OSError:
                pass
    return total


def readable(size: int) -> str:
    value = float(size)
    for unit in ("bytes", "KB", "MB"):
        if value < 1000:
            return f"{value:.0f} {unit}"
        value /= 1000
    return f"{value:.1f} GB"


def git(root: Path, *arguments: str) -> str | None:
    """Output of one Git command, or None where Git or the history is missing."""
    try:
        done = subprocess.run(["git", "-C", str(root), *arguments], capture_output=True, text=True, check=False)
    except OSError:
        return None
    return done.stdout if done.returncode == 0 else None


def present(path: Path) -> bool:
    return path.is_symlink() or path.exists()


def tracked(root: Path, relative: str) -> bool:
    """Whether Git tracks anything there. Refuses to go on when there is a repository but no answer."""
    answer = git(root, "ls-files", "--", relative)
    if answer is None and any(present(folder / ".git") for folder in (root, *root.parents)):
        raise Refused("Git could not check which files it tracks here, so nothing was removed. Run git status in this folder to see why.")
    return bool(answer)


def item(path: Path, about: str) -> Item:
    return Item(path, about, measure(path))


def checkout_items(root: Path, site_data: bool = False) -> list[Item]:
    """Installer output inside the repository folder, never anything Git tracks."""
    if not (root / "pyproject.toml").is_file() or not (root / "control_plane").is_dir():
        raise Refused(f"{root} does not look like the KFM repository.")
    found: list[Item] = []
    for pattern, about in REBUILDABLE:
        found += [item(path, about) for path in sorted(root.glob(pattern)) if present(path)]
    if site_data and present(root / SITE_DATA):
        found.append(item(root / SITE_DATA, "local data saved by the site copy"))
    taken = {entry.path for entry in found}
    skip = {"node_modules", ".git", ".venv"}
    for folder, names, _ in os.walk(root):
        here = Path(folder)
        names[:] = [name for name in names if name not in skip and here / name not in taken]
        if "__pycache__" in names:
            names.remove("__pycache__")
            found.append(item(here / "__pycache__", "compiled Python"))
    hook = root / ".git" / "hooks" / "pre-commit"
    if hook.is_file() and "generated by pre-commit" in hook.read_text(encoding="utf-8", errors="replace"):
        found.append(item(hook, "commit check added by pre-commit"))
    for entry in found:
        relative = entry.path.relative_to(root).as_posix()
        if tracked(root, relative):
            raise Refused(f"{relative} holds files tracked by Git, so nothing was removed. Move them first.")
    return found


def studio_running(home: Path) -> bool:
    try:
        pid = int((home / ".local/state/kfm-intake-studio/server.pid").read_text().strip())
        command = Path(f"/proc/{pid}/cmdline").read_bytes()
    except (OSError, ValueError):
        return False
    return b"intake_studio/private_server.py" in command


def studio_items(home: Path, private: bool) -> list[Item]:
    if studio_running(home):
        raise Refused("The Studio is running. Stop it first: ./tools/local_data/intake_studio/studio-admin.sh stop")
    found = [item(home / path, about) for path, about in STUDIO_PROGRAM if present(home / path)]
    if private and present(home / STUDIO_FILES):
        found.append(item(home / STUDIO_FILES, "PRIVATE: your Studio files, reviews and accounts"))
    return found


def store_items(path: Path) -> list[Item]:
    """A local data store, recognised only by the marker its own setup command writes."""
    store = path.expanduser().absolute()
    if store.is_symlink() or not store.is_dir():
        raise Refused(f"{store} is not a folder.")
    try:
        marker = json.loads((store / STORE_MARKER).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        marker = None
    if not isinstance(marker, dict):
        raise Refused(f"{store} has no {STORE_MARKER}, so it is not a KFM data store. Nothing was removed.")
    if store in (Path.home(), ROOT) or store in ROOT.parents or store in Path.home().parents:
        raise Refused(f"{store} is too broad to remove.")
    return [item(store, "PRIVATE: your local data store")]


def service_items(home: Path) -> tuple[list[Item], list[str]]:
    folder = home / ".config/systemd/user"
    found = [item(folder / name, "background service") for name in SERVICES if present(folder / name)]
    others = sorted(path.name for path in folder.glob("kfm-*") if path.name not in SERVICES) if folder.is_dir() else []
    return found, others


def kept(root: Path, home: Path, args: argparse.Namespace) -> list[tuple[str, str, str]]:
    """What is still here but was not asked for: where it is, what it is, and the option that removes it."""
    studio = [] if args.studio or args.studio_files else [path for path, _ in STUDIO_PROGRAM if present(home / path)]
    store = Path(os.environ.get("KFM_DATA_ROOT") or home / "KFM-data").expanduser().absolute()
    asked = args.data_store.expanduser().absolute() if args.data_store else None
    rows = [
        (SITE_DATA, "data the site copy saved", "--site-data", not args.site_data and present(root / SITE_DATA)),
        ("~/.config/systemd/user", "KFM background services", "--services", not args.services and bool(service_items(home)[0])),
        (f"~/{studio[0]}" if studio else "", "the Studio's settings, logs and reading tools", "--studio", bool(studio)),
        (f"~/{STUDIO_FILES}", "your private Studio files", "--studio-files", not args.studio_files and present(home / STUDIO_FILES)),
        (str(store), "your private data store", f'--data-store "{store}"', store != asked and (store / STORE_MARKER).is_file()),
    ]
    return [(where, about, option) for where, about, option, here in rows if here]


def show_kept(rows: list[tuple[str, str, str]]) -> None:
    if not rows:
        return
    wide, wider = (max(len(row[column]) for row in rows) for column in (0, 1))
    print("\nKept until you ask. Add the option on the right to remove it:")
    for where, about, option in rows:
        print(f"  {where:<{wide}}  {about:<{wider}}  {option}")


def remove(entry: Item) -> None:
    if entry.path.is_symlink() or entry.path.is_file():
        entry.path.unlink()
    else:
        shutil.rmtree(entry.path)


def stop_service(name: str) -> None:
    if shutil.which("systemctl"):
        subprocess.run(["systemctl", "--user", "disable", "--now", name], check=False, capture_output=True)


def confirmed(phrase: str, given: str | None) -> bool:
    if given is None and sys.stdin.isatty():
        given = input(f'This cannot be undone. Type "{phrase}" to go on: ')
    return given == phrase


def show(entries: list[Item], root: Path) -> None:
    caches = [entry for entry in entries if entry.path.name == "__pycache__"]
    rows = [(readable(entry.bytes), str(entry.path.relative_to(root)) if root in entry.path.parents else str(entry.path), entry.about)
            for entry in entries if entry not in caches]
    if caches:
        rows.append((readable(sum(entry.bytes for entry in caches)), f"{len(caches)} __pycache__ folders", "compiled Python"))
    wide = max((len(name) for _, name, _ in rows), default=0)
    for size, name, about in rows:
        print(f"  {size:>9}  {name:<{wide}}  {about}")
    print(f"  {readable(sum(entry.bytes for entry in entries)):>9}  in all")


def last_step(root: Path, home: Path) -> None:
    """Say how to remove the folder itself, and warn about work that exists nowhere else."""
    if present(home / KEYS):
        print(f"\nYour private keys and service settings are still in ~/{KEYS}. Delete that folder yourself when nothing here needs them.")
    print(f"\nTo remove KFM completely, delete this folder yourself: {root}")
    questions = {
        "changed or new file(s)": ("status", "--porcelain"),
        "commit(s) not pushed anywhere": ("log", "--branches", "--not", "--remotes", "--oneline"),
        "stashed change(s)": ("stash", "list"),
    }
    answers = {about: git(root, *question) for about, question in questions.items()}
    if None in answers.values():
        print("Before you do: Git could not check it for work that exists nowhere else, so look first.")
        return
    unique = [f"{len(answer.splitlines())} {about}" for about, answer in answers.items() if answer]
    if unique:
        print(f"Before you do: it holds {', '.join(unique)} that may exist nowhere else.")


def parser() -> argparse.ArgumentParser:
    options = argparse.ArgumentParser(description="Remove what the KFM installers created. Lists first; deletes only with --yes.")
    options.add_argument("--yes", action="store_true", help="remove the listed items instead of only listing them")
    options.add_argument("--site-data", action="store_true", help="also remove data the local site copy saved (.wrangler)")
    options.add_argument("--services", action="store_true", help="also stop and remove KFM background services for this user")
    options.add_argument("--studio", action="store_true", help="also remove the Studio's reading tools, logs and settings; keeps your files")
    options.add_argument("--studio-files", action="store_true", help="also delete your private Studio files and accounts (asks first)")
    options.add_argument("--data-store", metavar="FOLDER", type=Path, help="also delete a local data store (asks first)")
    options.add_argument("--confirm", metavar="PHRASE", action="append", default=[], help="give a confirmation phrase without a prompt")
    options.add_argument("--root", type=Path, default=ROOT, help=argparse.SUPPRESS)
    options.add_argument("--home", type=Path, default=Path.home(), help=argparse.SUPPRESS)
    return options


def main(arguments: list[str] | None = None) -> int:
    args = parser().parse_args(arguments)
    root, home = args.root.resolve(), args.home.resolve()
    try:
        entries = checkout_items(root, args.site_data)
        others: list[str] = []
        if args.services:
            services, others = service_items(home)
            entries += services
        if args.studio or args.studio_files:
            entries += studio_items(home, args.studio_files)
        if args.data_store:
            entries += store_items(args.data_store)
    except Refused as reason:
        print(f"Stopped: {reason}", file=sys.stderr)
        return 2
    yours = kept(root, home, args)
    if not entries:
        print("Nothing to remove." if yours else "Nothing to remove. The installers have left nothing here.")
        show_kept(yours)
        last_step(root, home)
        return 0
    print("About to remove:" if args.yes else "This would remove:")
    show(entries, root)
    if others:
        print(f"\nLeft alone, because this repository does not install them: {', '.join(others)}")
    if not args.yes:
        print("\nNothing has been removed. Add --yes to remove these.")
        show_kept(yours)
        return 0
    for wanted, phrase in ((args.studio_files, STUDIO_PHRASE), (args.data_store, STORE_PHRASE)):
        if wanted and not confirmed(phrase, phrase if phrase in args.confirm else None):
            print("Stopped: not confirmed. Nothing was removed.", file=sys.stderr)
            return 2
    failed = 0
    for entry in entries:
        try:
            if entry.path.name in SERVICES:
                stop_service(entry.path.name)
            remove(entry)
        except OSError as error:
            failed += 1
            print(f"Could not remove {entry.path}: {error.strerror or error}", file=sys.stderr)
    if args.services and shutil.which("systemctl"):
        subprocess.run(["systemctl", "--user", "daemon-reload"], check=False, capture_output=True)
    print(f"\nRemoved {len(entries) - failed} of {len(entries)} items.")
    show_kept(yours)
    last_step(root, home)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
