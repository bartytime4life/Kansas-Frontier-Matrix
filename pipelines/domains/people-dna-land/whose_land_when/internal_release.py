"""Keep heritage outputs internal until the consult-first gate opens.

These builders read real treaty and land records, and the repository is public.
So they write only outside the repository or into Git-ignored lifecycle folders,
and they refuse any release state except ``internal``. Moving a layer to public
is a separate decision (``policy/rego/heritage/consult_first.rego``); no flag
here can make it.
"""
from __future__ import annotations

import gzip
import hashlib
import json
import subprocess
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[4]
RELEASE_STATE = "internal"
NOT_LEGAL_BOUNDARY = "not_legal_boundary"
BANNER = {
    "release_state": RELEASE_STATE,
    "gate": "consult-first",
    "gate_status": "not met: no tribal review is recorded for this layer",
    "chips": [NOT_LEGAL_BOUNDARY],
    "caution": (
        "Federal records compiled after the fact. They do not settle title, legal boundaries or the "
        "sovereignty of any Nation, and no Nation named here has reviewed this layer."
    ),
}


class InternalOnlyError(ValueError):
    """The output would leave the internal area."""


def safe_output(path: Path) -> Path:
    """Return ``path`` if writing there cannot add it to the public repository."""
    path = path.resolve()
    if not path.is_relative_to(REPO_ROOT):
        return path
    relative = path.relative_to(REPO_ROOT)
    if relative.parts[:2] == ("data", "published"):
        raise InternalOnlyError(f"{relative} is a published path; heritage layers stay internal")
    ignored = subprocess.run(
        ["git", "-C", str(REPO_ROOT), "check-ignore", "-q", str(relative)], check=False
    ).returncode == 0
    if not ignored:
        raise InternalOnlyError(f"{relative} is not ignored by Git and this repository is public")
    return path


def require_internal(document: dict, name: str) -> dict:
    if document.get("release_state") != RELEASE_STATE:
        raise InternalOnlyError(f"{name} must say release_state: internal")
    return document


def canonical(value: object) -> bytes:
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n").encode("utf-8")


def write_bytes(path: Path, payload: bytes) -> str:
    """Write through ``safe_output`` and return the digest. ``.gz`` files are byte-stable."""
    path = safe_output(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    data = gzip.compress(payload, compresslevel=6, mtime=0) if path.suffix == ".gz" else payload
    path.write_bytes(data)
    return "sha256:" + hashlib.sha256(data).hexdigest()


def read_lines(path: Path) -> list[dict]:
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rt", encoding="utf-8") as handle:
        return [json.loads(line) for line in handle if line.strip()]
