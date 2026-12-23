"""Register new hourly capture receipts without waiting for a full intake scan."""
from __future__ import annotations

from datetime import timedelta
import hashlib
import json
from pathlib import Path
import re

from tools.local_data import intake, intake_review, intake_route, sql_feeds
from tools.local_data.capture_catalog import CAPTURE_SOURCE_IDS

SHA256 = re.compile(r"[0-9a-f]{64}")
RECEIPT_LIMIT = 65536
CAPTURE_LIMIT = 8 * 1024**2


def _recent(scanned: dict[Path, dict], cutoff: float):
    for path, receipt in scanned.items():
        if not SHA256.fullmatch(path.stem) or not isinstance(receipt, dict) or receipt.get("sourceId") not in CAPTURE_SOURCE_IDS:
            continue
        try:
            info = path.lstat()
        except FileNotFoundError:
            continue
        if info.st_mtime >= cutoff and info.st_size <= RECEIPT_LIMIT and path.is_file() and not path.is_symlink():
            yield path, receipt


def _has_declarations(root: Path, source: str) -> bool:
    versions = root / "data/quarantine" / source / "versions"
    try:
        versions.lstat()
    except FileNotFoundError:
        return False
    return True


def register_recent_captures(ctx: sql_feeds.Context, scanned: dict[Path, dict]) -> int:
    """Register recent immutable receipts through the native intake policy and locks."""
    cutoff = (ctx.now() - timedelta(days=2)).timestamp()
    recent = list(_recent(scanned, cutoff))
    if not recent:
        return 0

    missing = {}
    with intake.open_index(ctx.root) as conn:
        for receipt_path, receipt in recent:
            source, digest = receipt["sourceId"], receipt.get("sha256")
            # Declared source bindings belong to the complete intake analysis.
            if _has_declarations(ctx.root, source):
                continue
            if not isinstance(digest, str) or not SHA256.fullmatch(digest):
                raise sql_feeds.FeedError("CAPTURE_RECEIPT_DIGEST_INVALID")
            relative = f"{source}/objects/sha256/{digest}/payload"
            identity = intake.item_id("quarantine", relative)
            if not conn.execute("SELECT 1 FROM items WHERE id=? AND present=1", (identity,)).fetchone():
                missing.setdefault(identity, (receipt_path, receipt, relative, digest))
    if not missing:
        return 0

    registered = 0
    budget = intake_route.load_budget()
    run = ctx.now().strftime("hourly-capture-%Y%m%dT%H%M%S.%fZ")
    with sql_feeds.pipeline_lock(ctx), intake.writer_lock(ctx.root), intake.open_index(ctx.root) as conn:
        binding = conn.execute("SELECT value FROM meta WHERE key='quarantine_binding_version'").fetchone()
        if binding is not None and binding != (intake.QUARANTINE_BINDING_VERSION,):
            raise intake.IntakeError("INTAKE_REANALYSIS_REQUIRED")
        for identity, (receipt_path, receipt, relative, digest) in missing.items():
            if (_has_declarations(ctx.root, receipt["sourceId"])
                    or conn.execute("SELECT 1 FROM items WHERE id=? AND present=1", (identity,)).fetchone()):
                continue
            # Re-read the bounded receipt and match both its content address and planned record.
            raw = intake.read_regular(receipt_path, RECEIPT_LIMIT)
            if hashlib.sha256(raw).hexdigest() != receipt_path.stem or json.loads(raw) != receipt:
                raise sql_feeds.FeedError("CAPTURE_RECEIPT_DIGEST_INVALID")
            payload = ctx.root / "data/quarantine" / relative
            if payload.resolve() != payload.absolute() or not payload.is_file():
                raise sql_feeds.FeedError("CAPTURE_FILE_UNAVAILABLE")
            info = payload.stat(follow_symlinks=False)
            if info.st_size > CAPTURE_LIMIT or info.st_size != receipt.get("byteLength"):
                raise sql_feeds.FeedError("CAPTURE_SIZE_MISMATCH")
            actual, _ = intake.hash_regular(payload, CAPTURE_LIMIT, expected_size=info.st_size)
            if actual != digest:
                raise sql_feeds.FeedError("CAPTURE_DIGEST_MISMATCH")
            profile = intake.profile_file(payload, display_path=relative)
            item = {"id": identity, "lane": "quarantine", "relative_path": relative,
                    "store_path": f"data/quarantine/{relative}", "size_bytes": info.st_size,
                    "sha256": digest, "declared": None}
            decision = intake_review.decision(conn, item, profile, budget)
            intake._upsert(conn, item, info, profile, decision, run)
            registered += 1
        if registered and binding is None:
            # Initialize fresh bindings in the same transaction as the first quarantine rows.
            conn.execute("INSERT INTO meta(key, value) VALUES ('quarantine_binding_version', ?)",
                         (intake.QUARANTINE_BINDING_VERSION,))
    return registered
