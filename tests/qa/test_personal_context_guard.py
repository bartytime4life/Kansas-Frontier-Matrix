"""Tests for tools/qa/personal_context_guard.py (staged-line personal context guard)."""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

GUARD = Path(__file__).resolve().parents[2] / "tools" / "qa" / "personal_context_guard.py"


def _repo(tmp_path: Path, files: dict[str, str]) -> Path:
    def git(*args: str) -> None:
        subprocess.run(["git", *args], cwd=tmp_path, check=True, capture_output=True)

    git("init", "-q")
    git("config", "user.email", "t@example.invalid")
    git("config", "user.name", "t")
    (tmp_path / "base.txt").write_text("base\n")
    git("add", ".")
    git("commit", "-qm", "base")
    for rel, text in files.items():
        target = tmp_path / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text)
    git("add", ".")
    return tmp_path


def _run(repo: Path, terms: Path | None = None) -> subprocess.CompletedProcess[str]:
    env = {"PATH": "/usr/bin:/bin", "HOME": str(repo), "KFM_PRIVATE_TERMS_FILE": str(terms or repo / "none")}
    return subprocess.run([sys.executable, str(GUARD)], cwd=repo, capture_output=True, text=True, env=env)


def test_blocks_home_details(tmp_path: Path) -> None:
    repo = _repo(tmp_path, {"docs/runbook.md": "\n".join([
        "Copy from alex@tower" + ":/home/alex/data/.",
        "LAN address 192.168" + ".86.22.",
        "Mounted at /run/media/dev/" + "f975f1e2-a926-4040-8bc5-cbea4335d8bf/store.",
        "Author host alex@mac" + ".lan.",
    ]) + "\n"})
    result = _run(repo)
    assert result.returncode == 1
    for rule in ("ssh-style home path", "private LAN address", "removable-disk UUID path", "LAN host name"):
        assert rule in result.stderr


def test_allows_placeholders_urls_tests_and_marker(tmp_path: Path) -> None:
    repo = _repo(tmp_path, {
        "docs/ok.md": "See /home/user/kfm and https://agency.gov/home/showpublisheddocument/1, version 10.1.2.\n"
                      "Kept 10.0.0.1 personal-context: allow\n",
        "tests/relay_test.py": "GATEWAY = 'http://192.168.1.2:8787'\n",
    })
    result = _run(repo)
    assert result.returncode == 0, result.stderr


def test_private_terms_are_never_printed(tmp_path: Path) -> None:
    repo = _repo(tmp_path, {"docs/host.md": "Copy from alex@tower" + ":/home/alex/data/ last week.\n"})
    terms = tmp_path / "terms.txt"
    terms.write_text("# private\ntower\n")
    result = _run(repo, terms)
    assert result.returncode == 1
    assert "private term from your local list" in result.stderr
    assert "tower" not in result.stderr


def test_coordinates_are_not_addresses_and_bare_home_dirs_are_caught(tmp_path: Path) -> None:
    repo = _repo(tmp_path, {"docs/shape.svg": '<path d="M10.8 1.6 L172.20 3.4"/>\n'})
    assert _run(repo).returncode == 0
    repo2 = tmp_path / "second"
    repo2.mkdir()
    _repo(repo2, {"docs/run.md": "cd /home/" + "andrew\nHOME=\"/Users/" + "andrew\"\n"})
    result = _run(repo2)
    assert result.returncode == 1
    assert result.stderr.count("personal home directory") == 2


def test_private_terms_are_not_printed_in_paths(tmp_path: Path) -> None:
    repo = _repo(tmp_path, {"docs/private-tower.md": "notes from private-tower\n"})
    terms = tmp_path / "terms.txt"
    terms.write_text("private-tower\n")
    result = _run(repo, terms)
    assert result.returncode == 1
    assert "private-tower" not in result.stderr
