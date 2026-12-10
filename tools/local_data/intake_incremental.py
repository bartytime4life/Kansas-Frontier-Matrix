"""Unexposed positive-only receipt batch; no scheduling or source admission."""
from __future__ import annotations

import json
import os
import re
import stat
import time
import uuid
from pathlib import Path
from types import SimpleNamespace

from tools.local_data import intake, intake_queue as queue, intake_route, manage
from tools.local_data.acquisition import validate_root
from tools.local_data.file_io import check_directory, hash_regular

MAX_BATCH = 10
MAX_OBJECT_BYTES = 16 * 1024**2
MAX_BATCH_BYTES = 64 * 1024**2
MAX_METADATA_PER_READER = 4 * 1024**2
MAX_BINDING_ENTRIES = 4096
MAX_SECONDS = 30


def _check_time(deadline: float) -> None:
    if time.monotonic() >= deadline:
        raise ValueError("QUEUE_DEADLINE")


def _source_bindings(root: Path, entry: queue.Entry, deadline: float) -> list[dict]:
    """Strict bounded source-only version inventory; never infer absence on partial walk."""
    base = root / "data/quarantine" / entry.source_id / "versions"
    reader = queue.MetadataReader(MAX_METADATA_PER_READER, deadline)
    limits = SimpleNamespace(max_items=1, max_file_bytes=manage.MAX_FILE_BYTES,
                             max_total_bytes=manage.MAX_TOTAL_BYTES)
    stack = [(base, 0)]
    taken = 0
    bindings = []
    while stack:
        _check_time(deadline)
        folder, depth = stack.pop()
        check_directory(folder)
        with os.scandir(folder) as children:
            for child in children:
                _check_time(deadline)
                taken += 1
                if taken > MAX_BINDING_ENTRIES:
                    raise ValueError("QUEUE_BINDING_LIMIT")
                mode = child.stat(follow_symlinks=False).st_mode
                path = Path(child.path)
                if stat.S_ISDIR(mode) and depth < 2:
                    stack.append((path, depth + 1))
                    continue
                if (not stat.S_ISREG(mode) or depth != 2
                        or not re.fullmatch(r"[a-f0-9]{64}\.json", child.name)):
                    raise ValueError("QUEUE_BINDING_UNSAFE")
                document = manage.parse_json(reader(path, 64 * 1024))
                item, = manage.validate_manifest(
                    {"schema_version":"1","items":[document]}, limits)["items"]
                if item["source_id"] != entry.source_id or manage.version_path(root,item) != path:
                    raise ValueError("QUEUE_BINDING_MISMATCH")
                if item["sha256"] == entry.payload_sha256:
                    bindings.append(item)
    return bindings


def _resolve(root: Path, entry: queue.Entry, deadline: float, payload_budget: dict) -> tuple[dict, int]:
    manifest, checked = queue.validate_run(root, entry.run_id, metadata_limit=MAX_METADATA_PER_READER,
                                           deadline=deadline)
    if entry not in checked:
        raise ValueError("QUEUE_EVIDENCE_CHANGED")
    exact = [item for item in manifest["items"] if item["source_id"] == entry.source_id
             and item["sha256"] == entry.payload_sha256]
    bindings = _source_bindings(root,entry,deadline)
    # The full analyzer historically chooses one binding; refuse ambiguity here.
    if len(exact) != 1 or len(bindings) != 1 or bindings[0] != exact[0]:
        raise ValueError("QUEUE_BINDING_AMBIGUOUS")
    item = exact[0]
    size = item["size_bytes"]
    if size > MAX_OBJECT_BYTES:
        raise ValueError("QUEUE_OBJECT_LIMIT")
    if size > payload_budget["remaining"]:
        raise ValueError("QUEUE_BATCH_BYTES")
    _check_time(deadline)
    path = manage.payload_path(root,item)
    check_directory(path.parent)
    before = path.lstat()
    if not stat.S_ISREG(before.st_mode):
        raise ValueError("QUEUE_PAYLOAD_UNSAFE")
    payload_budget["remaining"] -= size
    actual, count = hash_regular(path, MAX_OBJECT_BYTES, expected_size=size)
    info = path.lstat()
    if _identity(before) != _identity(info) or actual != entry.payload_sha256 or count != size:
        raise ValueError("QUEUE_PAYLOAD_INTEGRITY")
    declared = dict(item, binding_count=1)
    relative = f"{entry.source_id}/objects/sha256/{entry.payload_sha256}/payload"
    return {"lane":"quarantine","relative_path":relative,"store_path":f"data/quarantine/{relative}",
            "path":path,"stat":info,"declared":declared,"sha256":entry.payload_sha256}, count


def _identity(info):
    return (info.st_dev,info.st_ino,info.st_size,info.st_mtime_ns,info.st_ctime_ns)


def process_batch(root: Path, *, limit: int = 5, seconds: int = MAX_SECONDS) -> dict:
    """Internal candidate. Caller must hold established pipeline lock; no CLI/HTTP."""
    if type(limit) is not int or not 1 <= limit <= MAX_BATCH or type(seconds) is not int or not 1 <= seconds <= MAX_SECONDS:
        raise ValueError("QUEUE_BATCH_LIMIT")
    validate_root(root)
    deadline = time.monotonic() + seconds
    run_id = "intake-receipt-" + uuid.uuid4().hex
    budget = intake_route.load_budget()
    payload_budget = {"remaining":MAX_BATCH_BYTES}
    result = {"run_id":run_id,"state":"partial","done":0,"held":0,"verified_payload_bytes":0,
              "source_admitted":False,"released":False,"published":False,"deferred":None}
    # Native local-upload and existing intake writer exclusions; outer pipeline
    # exclusion is required and must be audited before any operational wiring.
    with manage.store_lock(root), intake.writer_lock(root), intake.open_index(root, allow_stale_bindings=True) as conn:
        conn.commit()
        conn.execute("BEGIN IMMEDIATE")
        entries = queue.pending(conn,limit)
        started = manage.utc_now()
        conn.execute("INSERT INTO runs(run_id,started_at,state) VALUES (?,?,'running')",(run_id,started))
        for entry in entries:
            if time.monotonic() >= deadline:
                result["deferred"] = "QUEUE_DEADLINE"
                break
            conn.execute("SAVEPOINT intake_entry")
            try:
                found, size = _resolve(root,entry,deadline,payload_budget)
                result["verified_payload_bytes"] += size
                _check_time(deadline)
                summary = {"discovered":0,"analyzed":0,"reused":0,"failed":0,"by_status":{},"by_family":{},"by_lane":{}}
                intake._analyze_found(conn,found,budget=budget,hash_limit=MAX_OBJECT_BYTES,
                                      current_bindings=False,summary=summary,run_id=run_id,force=True)
                if summary["failed"] or _identity(found["stat"]) != _identity(found["path"].lstat()):
                    raise ValueError("QUEUE_ANALYSIS_UNVERIFIED")
                queue.finish(conn,entry)
                conn.execute("RELEASE intake_entry")
                result["done"] += 1
            except (ValueError,OSError) as error:
                conn.execute("ROLLBACK TO intake_entry")
                conn.execute("RELEASE intake_entry")
                reason = str(error) if isinstance(error,ValueError) and re.fullmatch(r"[A-Z0-9_]{1,80}",str(error)) else "QUEUE_INPUT_UNAVAILABLE"
                if reason in ("QUEUE_DEADLINE","QUEUE_BATCH_BYTES"):
                    result["deferred"] = reason
                    break
                queue.finish(conn,entry,held_reason=reason)
                result["held"] += 1
        result["charged_payload_bytes"] = MAX_BATCH_BYTES - payload_budget["remaining"]
        finished = manage.utc_now()
        result["finished_at"] = finished
        conn.execute("UPDATE runs SET finished_at=?,state='partial',discovered=?,analyzed=?,failed=?,summary_json=? WHERE run_id=?",
                     (finished,result["done"]+result["held"],result["done"],result["held"],json.dumps(result,sort_keys=True),run_id))
        conn.commit()
    return result
