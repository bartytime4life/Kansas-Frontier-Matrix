#!/usr/bin/env python3
"""Block personal-machine and home-network details from new commits.

The repository is public. Secret scanners catch keys and tokens; this guard
catches the context around them: SSH-style home paths (account, host and home folder),
private LAN addresses, removable-disk UUID mount paths, personal home
directories and ``.lan`` host names.

Only *added* lines are checked, so existing history and reviewed text do not
block unrelated work.

  personal_context_guard.py                 # staged changes (pre-commit)
  personal_context_guard.py --base REF      # changes since REF (CI)

Private words (host names, account names) can be listed one per line in a
file that stays outside Git: ``$KFM_PRIVATE_TERMS_FILE`` or
``~/.config/kfm/private-terms.txt``. They are matched case-insensitively as
whole words and are never printed.

A line that must keep a match can carry ``personal-context: allow``.
Standard library only.
"""
from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
from pathlib import Path

ALLOW_MARKER = "personal-context: allow"
# Paths where synthetic private addresses are expected test inputs or templates.
SYNTHETIC_PATH = re.compile(r"(^|/)(tests?|fixtures?|__tests__)/|\.example(\.|$)|\.test\.")
PLACEHOLDER_USERS = {
    "user", "users", "runner", "alice", "bob", "example", "you", "yourname",
    "username", "me", "ubuntu", "vscode", "node", "app", "kfm", "dev", "name",
    "someone", "operator", "owner", "jdoe", "shared", "public", "linuxbrew",
}
_PATH_START = r"(?:(?<=^)|(?<=[\s\"'`(=:,\[]))"
RULES: dict[str, re.Pattern[str]] = {
    "ssh-style home path": re.compile(
        r"\b[a-z_][a-z0-9_-]{1,31}@[A-Za-z0-9-]{2,63}:(?:/home/|/Users/|~/)"),
    "private LAN address": re.compile(
        r"(?<![\w.])(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}(?!\w|\.\d)"),
    "removable-disk UUID path": re.compile(
        r"/(?:run/)?media/[a-z_][a-z0-9_-]*/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-"),
    "personal home directory": re.compile(
        _PATH_START + r"(?:~?/home/|/Users/|[A-Za-z]:\\+Users\\+)([A-Za-z][A-Za-z0-9._-]{1,31})(?=[/\\]|$|[\s\"'`),;:\]])"),
    "LAN host name": re.compile(r"\b[A-Za-z0-9-]+\.(?:lan|home\.arpa)\b"),
}


def private_terms() -> list[re.Pattern[str]]:
    candidate = os.environ.get("KFM_PRIVATE_TERMS_FILE") or str(
        Path.home() / ".config" / "kfm" / "private-terms.txt")
    path = Path(candidate)
    if not path.is_file():
        return []
    terms = []
    for raw in path.read_text(encoding="utf-8").splitlines():
        term = raw.strip()
        if term and not term.startswith("#"):
            terms.append(re.compile(r"(?<![\w-])" + re.escape(term) + r"(?![\w-])", re.IGNORECASE))
    return terms


def added_lines(diff_args: list[str]):
    """Yield (path, line_number, text) for every added line in the diff."""
    out = subprocess.run(
        ["git", "diff", "--no-color", "--no-ext-diff", "-U0", "--diff-filter=ACMR", *diff_args],
        check=True, capture_output=True, text=True, encoding="utf-8", errors="replace").stdout
    path, line_no = None, 0
    for line in out.splitlines():
        if line.startswith("+++ "):
            path = None if line[4:] == "/dev/null" else line[6:]
        elif line.startswith("@@"):
            match = re.search(r"\+(\d+)", line)
            line_no = int(match.group(1)) if match else 0
        elif line.startswith("+") and path is not None:
            yield path, line_no, line[1:]
            line_no += 1


def findings_for(path: str, text: str, terms: list[re.Pattern[str]]) -> list[str]:
    if ALLOW_MARKER in text:
        return []
    found = []
    synthetic = bool(SYNTHETIC_PATH.search(path))
    for name, rule in RULES.items():
        for match in rule.finditer(text):
            if name == "private LAN address" and synthetic:
                continue
            if name == "personal home directory" and (synthetic or match.group(1).lower() in PLACEHOLDER_USERS):
                continue
            found.append(f"{name}: {match.group(0)}")
            break
    if any(term.search(text) for term in terms):
        # Never echo text from a line that holds a private word: report rule names only.
        found = [item.split(":", 1)[0] for item in found]
        found.append("private term from your local list")
    return found


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--base", help="check lines added since this ref instead of staged changes")
    args = parser.parse_args(argv)
    diff_args = [f"{args.base}...HEAD"] if args.base else ["--cached"]
    terms = private_terms()
    problems = []
    for path, line_no, text in added_lines(diff_args):
        for finding in findings_for(path, text, terms):
            shown = "<path holding a private word>" if any(term.search(path) for term in terms) else path
            problems.append(f"{shown}:{line_no}: {finding}")
    if problems:
        print("Personal-machine or home-network detail in added lines:", file=sys.stderr)
        for problem in problems:
            print("  " + problem, file=sys.stderr)
        print(f"Replace it with a placeholder, or add '{ALLOW_MARKER}' to a line that must keep it.",
              file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
