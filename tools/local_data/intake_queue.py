"""Opt-in, local metadata-bound intake queue; not admission or collection."""
from __future__ import annotations

import hashlib
import re
import sqlite3
import time
from dataclasses import dataclass
from pathlib import Path
from types import SimpleNamespace

from tools.local_data import manage
from tools.local_data.acquisition import validate_root
from tools.local_data.file_io import read_regular

MAX_METADATA_BYTES = 64 * 1024**2
MAX_BATCH = 50
_RUN = re.compile(r"local-[a-f0-9]{64}")
_HEX = re.compile(r"[a-f0-9]{64}")
SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS intake_receipt_queue (
    seq INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    run_id TEXT NOT NULL,
    source_id TEXT NOT NULL,
    payload_sha256 TEXT NOT NULL,
    manifest_sha256 TEXT NOT NULL,
    receipt_sha256 TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','done','held')),
    reason TEXT,
    UNIQUE(run_id,source_id,payload_sha256)
)
"""


@dataclass(frozen=True)
class Entry:
    id: str
    run_id: str
    source_id: str
    payload_sha256: str
    manifest_sha256: str
    receipt_sha256: str


class MetadataReader:
    """Count actual bytes and reject inconsistent rereads; no payload reads."""
    def __init__(self, limit: int = MAX_METADATA_BYTES, deadline: float | None = None):
        if type(limit) is not int or not 1 <= limit <= MAX_METADATA_BYTES:
            raise ValueError("QUEUE_METADATA_LIMIT")
        self.remaining = limit
        self.deadline = deadline
        self.digests: dict[Path, str] = {}

    def __call__(self, path: Path, limit: int) -> bytes:
        if self.deadline is not None and time.monotonic() >= self.deadline:
            raise ValueError("QUEUE_DEADLINE")
        if self.remaining <= 0:
            raise ValueError("QUEUE_METADATA_LIMIT")
        data = read_regular(path, min(limit, self.remaining))
        self.remaining -= len(data)
        if self.deadline is not None and time.monotonic() >= self.deadline:
            raise ValueError("QUEUE_DEADLINE")
        digest = hashlib.sha256(data).hexdigest()
        if self.digests.setdefault(path, digest) != digest:
            raise ValueError("QUEUE_METADATA_CHANGED")
        return data


def validate_run(root: Path, run: str, *, metadata_limit: int = MAX_METADATA_BYTES, deadline: float | None = None) -> tuple[dict, list[Entry]]:
    """Recheck exact native local-upload manifest/receipts/bindings, not RAW bytes."""
    if not isinstance(run, str) or not _RUN.fullmatch(run):
        raise ValueError("QUEUE_RUN_INVALID")
    validate_root(root)
    read = MetadataReader(metadata_limit, deadline)
    path = manage.full_manifest_path(root, run)
    limits = SimpleNamespace(max_items=manage.MAX_ITEMS, max_file_bytes=manage.MAX_FILE_BYTES,
                             max_total_bytes=manage.MAX_TOTAL_BYTES)
    manifest = manage.validate_manifest(manage.load_json(path, reader=read), limits)
    if manage.run_id(manifest) != run:
        raise ValueError("QUEUE_RUN_MISMATCH")
    manage.check_snapshots(root, manifest, required=True, reader=read)
    manifest_digest = read.digests[path]
    entries = []
    for source, items in sorted(manage.source_items(manifest).items()):
        receipt = read.digests[manage.receipt_path(root, source, run)]
        for digest in sorted({item["sha256"] for item in items}):
            identity = hashlib.sha256(manage.canonical({
                "run": run, "source": source, "payload": digest,
                "manifest": manifest_digest, "receipt": receipt,
            })).hexdigest()
            entries.append(Entry(identity, run, source, digest, manifest_digest, receipt))
    return manifest, entries


def _require_transaction(conn: sqlite3.Connection) -> None:
    if not conn.in_transaction:
        raise ValueError("QUEUE_TRANSACTION_REQUIRED")


def initialize(conn: sqlite3.Connection) -> None:
    """Explicit additive table in the existing index; caller owns transaction."""
    _require_transaction(conn)
    conn.execute(SCHEMA_SQL)


def enqueue_run(conn: sqlite3.Connection, root: Path, run: str) -> int:
    """No implicit commit; whole-run metadata validation precedes persistence."""
    _require_transaction(conn)
    _, entries = validate_run(root, run)
    inserted = 0
    conn.execute("SAVEPOINT intake_enqueue")
    try:
        for e in entries:
            prior = conn.execute(
                "SELECT id,manifest_sha256,receipt_sha256 FROM intake_receipt_queue WHERE run_id=? AND source_id=? AND payload_sha256=?",
                (e.run_id, e.source_id, e.payload_sha256)).fetchone()
            if prior:
                if tuple(prior) != (e.id, e.manifest_sha256, e.receipt_sha256):
                    raise ValueError("QUEUE_EVIDENCE_CONFLICT")
                continue
            conn.execute(
                "INSERT INTO intake_receipt_queue(id,run_id,source_id,payload_sha256,manifest_sha256,receipt_sha256) VALUES(?,?,?,?,?,?)",
                (e.id,e.run_id,e.source_id,e.payload_sha256,e.manifest_sha256,e.receipt_sha256))
            inserted += 1
        conn.execute("RELEASE intake_enqueue")
    except BaseException:
        conn.execute("ROLLBACK TO intake_enqueue")
        conn.execute("RELEASE intake_enqueue")
        raise
    return inserted


def pending(conn: sqlite3.Connection, limit: int = MAX_BATCH) -> list[Entry]:
    if type(limit) is not int or not 1 <= limit <= MAX_BATCH:
        raise ValueError("QUEUE_BATCH_LIMIT")
    return [Entry(*row) for row in conn.execute(
        "SELECT id,run_id,source_id,payload_sha256,manifest_sha256,receipt_sha256 FROM intake_receipt_queue WHERE state='pending' ORDER BY seq LIMIT ?",
        (limit,))]


def finish(conn: sqlite3.Connection, entry: Entry, *, held_reason: str | None = None) -> None:
    """Caller must atomically persist the associated index effect before done."""
    _require_transaction(conn)
    if held_reason is not None and (not isinstance(held_reason,str) or not re.fullmatch(r"[A-Z0-9_]{1,80}", held_reason)):
        raise ValueError("QUEUE_REASON_INVALID")
    if not _HEX.fullmatch(entry.id):
        raise ValueError("QUEUE_ID_INVALID")
    changed = conn.execute(
        "UPDATE intake_receipt_queue SET state=?,reason=? WHERE id=? AND run_id=? AND source_id=? AND payload_sha256=? AND manifest_sha256=? AND receipt_sha256=? AND state='pending'",
        ("held" if held_reason else "done", held_reason, entry.id, entry.run_id, entry.source_id, entry.payload_sha256,
         entry.manifest_sha256,entry.receipt_sha256)).rowcount
    if changed != 1:
        raise ValueError("QUEUE_ENTRY_CHANGED")
