"""The uninstaller must list first, stay inside its own list and protect private files."""
from __future__ import annotations

import importlib.util
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "scripts" / "dev" / "uninstall.py"


def load():
    spec = importlib.util.spec_from_file_location("kfm_uninstall", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


uninstall = load()


def git(folder: Path, *arguments: str) -> None:
    identity = ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false"]
    subprocess.run(["git", *identity, "-C", str(folder), *arguments], check=True, capture_output=True)


@pytest.fixture
def copy(tmp_path: Path) -> tuple[Path, Path]:
    """A small stand-in for a repository folder with installs in it, and an empty home folder."""
    root, home = tmp_path / "kfm", tmp_path / "home"
    home.mkdir()
    for path, text in {
        "pyproject.toml": "[project]\n", "control_plane/README.md": "x", "tools/tool.py": "x = 1\n", "data/published/table.csv": "a,b\n",
        ".gitignore": ".venv/\nnode_modules/\ndist/\n__pycache__/\n.wrangler/\n.env\ndata/work/\n",
    }.items():
        file = root / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(text)
    git(root, "init", "-q")
    git(root, "add", "-A")
    git(root, "commit", "-qm", "start")
    for path in (".venv/bin/python", "node_modules/a/index.js", "node_modules/a/__pycache__/deep.pyc", "packages/maplibre/node_modules/b.js",
                 "apps/site/source/node_modules/c.js", "apps/site/source/dist/page.js", "apps/site/source/.wrangler/local-state/db",
                 "tools/__pycache__/tool.pyc", ".env", "data/work/mine.csv"):
        file = root / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text("installed")
    return root, home


def run(copy: tuple[Path, Path], *arguments: str) -> int:
    root, home = copy
    return uninstall.main([*arguments, "--root", str(root), "--home", str(home)])


def files(folder: Path) -> set[str]:
    return {path.relative_to(folder).as_posix() for path in folder.rglob("*") if path.is_file() and ".git/" not in path.as_posix()}


def test_listing_changes_nothing(copy, capsys) -> None:
    before = files(copy[0])
    assert run(copy) == 0
    assert files(copy[0]) == before
    assert "Nothing has been removed" in capsys.readouterr().out


def test_removal_takes_only_installer_output(copy) -> None:
    assert run(copy, "--yes") == 0
    left = files(copy[0])
    assert {"pyproject.toml", "tools/tool.py", "data/published/table.csv", ".gitignore"} <= left
    assert {".env", "data/work/mine.csv", "apps/site/source/.wrangler/local-state/db"} <= left, "personal files stay"
    assert not any("node_modules" in name or ".venv" in name or "__pycache__" in name or "/dist/" in name for name in left)
    assert run(copy, "--yes") == 0, "a second run has nothing to do"


def test_site_data_needs_its_own_option(copy) -> None:
    assert run(copy, "--yes", "--site-data") == 0
    assert not (copy[0] / "apps/site/source/.wrangler").exists()


def test_what_stays_is_named_with_the_option_that_removes_it(copy, capsys, monkeypatch) -> None:
    root, home = copy
    monkeypatch.delenv("KFM_DATA_ROOT", raising=False)
    store = home / "KFM-data"
    for path in (home / uninstall.STUDIO_FILES, home / ".config/kfm-intake-studio", home / ".config/systemd/user", store):
        path.mkdir(parents=True)
    (home / ".config/systemd/user/kfm-governed-api.service").write_text("[Unit]\n")
    (store / uninstall.STORE_MARKER).write_text("{}")
    options = ("--site-data", "--services", "--studio ", "--studio-files", f'--data-store "{store}"')
    for arguments in ((), ("--yes",), ()):  # listing, removing, and a run with nothing left to remove
        assert run(copy, *arguments) == 0
        said = capsys.readouterr().out.split("Kept until you ask", 1)[1].replace("\n", " \n")
        assert all(option in said for option in options), said
    assert store.exists() and (home / uninstall.STUDIO_FILES).exists()
    assert run(copy, "--yes", "--site-data", "--services", "--studio-files", "--data-store", str(store),
               "--confirm", uninstall.STUDIO_PHRASE, "--confirm", uninstall.STORE_PHRASE) == 0
    assert "Kept until you ask" not in capsys.readouterr().out, "nothing of yours is left to name"


def test_private_keys_stay_and_are_named(copy, capsys) -> None:
    root, home = copy
    assert run(copy, "--yes") == 0
    assert "private keys" not in capsys.readouterr().out
    key = home / ".config/kfm/eia-api-key"
    key.parent.mkdir(parents=True)
    key.write_text("secret")
    for options in ((), ("--yes", "--site-data", "--services", "--studio-files", "--confirm", uninstall.STUDIO_PHRASE)):
        assert run(copy, *options) == 0
        said = capsys.readouterr().out
        assert "private keys and service settings are still in ~/.config/kfm" in said and "secret" not in said
        assert key.read_text() == "secret"


def test_a_clean_folder_says_so(copy, capsys, monkeypatch) -> None:
    monkeypatch.delenv("KFM_DATA_ROOT", raising=False)
    assert run(copy, "--yes", "--site-data") == 0
    capsys.readouterr()
    assert run(copy) == 0
    said = capsys.readouterr().out
    assert "left nothing here" in said and "Kept until you ask" not in said


def test_tracked_files_stop_the_whole_run(copy, capsys) -> None:
    git(copy[0], "add", "-f", "apps/site/source/dist/page.js")
    before = files(copy[0])
    assert run(copy, "--yes") == 2
    assert files(copy[0]) == before
    assert "tracked by Git" in capsys.readouterr().err


@pytest.mark.parametrize("problem", ["Git is missing", "the repository is damaged"])
def test_no_answer_from_git_stops_the_whole_run(copy, capsys, monkeypatch, problem) -> None:
    before = files(copy[0])
    if problem == "Git is missing":
        monkeypatch.setenv("PATH", "")
    else:
        (copy[0] / ".git" / "HEAD").unlink()
    assert run(copy, "--yes") == 2
    assert files(copy[0]) == before
    assert "Git could not check" in capsys.readouterr().err


def test_a_download_with_no_repository_can_be_cleaned(copy, capsys) -> None:
    shutil.rmtree(copy[0] / ".git")
    assert run(copy, "--yes") == 0
    assert not (copy[0] / ".venv").exists() and (copy[0] / ".env").exists()
    assert "Git could not check it for work that exists nowhere else" in capsys.readouterr().out


def test_links_are_removed_without_following_them(copy, tmp_path) -> None:
    root, _ = copy
    outside = tmp_path / "outside"
    outside.mkdir()
    (outside / "keep.txt").write_text("keep")
    (root / ".turbo").symlink_to(outside, target_is_directory=True)
    assert run(copy, "--yes") == 0
    assert not (root / ".turbo").is_symlink()
    assert (outside / "keep.txt").read_text() == "keep"


def test_private_studio_files_need_the_typed_phrase(copy, monkeypatch) -> None:
    root, home = copy
    private = home / uninstall.STUDIO_FILES
    private.mkdir(parents=True)
    (private / "original.pdf").write_text("private")
    settings = home / ".config/kfm-intake-studio"
    settings.mkdir(parents=True)
    monkeypatch.setattr(sys.stdin, "isatty", lambda: False)
    assert run(copy, "--yes", "--studio-files") == 2
    assert (private / "original.pdf").exists() and (root / ".venv").exists(), "nothing goes without the phrase"
    assert run(copy, "--yes", "--studio") == 0
    assert private.exists() and not settings.exists(), "--studio keeps the private files"
    assert run(copy, "--yes", "--studio-files", "--confirm", uninstall.STUDIO_PHRASE) == 0
    assert not private.exists()


def test_a_running_studio_is_not_removed(copy, monkeypatch, capsys) -> None:
    monkeypatch.setattr(uninstall, "studio_running", lambda home: True)
    assert run(copy, "--yes", "--studio") == 2
    assert "Stop it first" in capsys.readouterr().err


def test_data_store_must_carry_its_marker_and_be_confirmed(copy, tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(sys.stdin, "isatty", lambda: False)
    store = tmp_path / "store"
    (store / "data/raw").mkdir(parents=True)
    (store / "data/raw/original.csv").write_text("private")
    assert run(copy, "--yes", "--data-store", str(store), "--confirm", uninstall.STORE_PHRASE) == 2, "no marker"
    (store / uninstall.STORE_MARKER).write_text(json.dumps({"schema": "test"}))
    assert run(copy, "--yes", "--data-store", str(store)) == 2, "not confirmed"
    assert (store / "data/raw/original.csv").exists()
    assert run(copy, "--yes", "--data-store", str(store), "--confirm", uninstall.STORE_PHRASE) == 0
    assert not store.exists()


def test_the_wrong_folder_is_refused(tmp_path) -> None:
    (tmp_path / "node_modules").mkdir()
    assert uninstall.main(["--yes", "--root", str(tmp_path), "--home", str(tmp_path)]) == 2
    assert (tmp_path / "node_modules").exists()


def test_services_cover_every_unit_in_the_repository() -> None:
    shipped = {path.name for path in (ROOT / "infra" / "systemd").iterdir() if path.suffix in (".service", ".timer")}
    assert shipped <= set(uninstall.SERVICES)


def test_unknown_services_are_reported_and_kept(copy, capsys, monkeypatch) -> None:
    monkeypatch.setattr(uninstall.shutil, "which", lambda name: None)
    units = copy[1] / ".config/systemd/user"
    units.mkdir(parents=True)
    for name in ("kfm-governed-api.service", "kfm-something-of-mine.service"):
        (units / name).write_text("[Unit]\n")
    assert run(copy, "--yes", "--services") == 0
    assert sorted(os.listdir(units)) == ["kfm-something-of-mine.service"]
    assert "kfm-something-of-mine.service" in capsys.readouterr().out


def test_the_data_store_marker_matches_the_setup_command() -> None:
    assert uninstall.STORE_MARKER in (ROOT / "tools" / "local_data" / "manage.py").read_text(encoding="utf-8")
