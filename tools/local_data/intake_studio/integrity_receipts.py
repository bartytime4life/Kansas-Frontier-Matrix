"""Canonical private receipt candidate; no automatic persistence or export."""
import hashlib
from pathlib import Path
import re

from tools.local_data import manage
from tools.local_data.file_io import write_new
from tools.local_data.intake_studio.integrity_contract import AUTHORITY, SCHEMA, SCOPES

MAX_RECEIPT = 32 << 10
OUTCOMES = ("BYTE_MATCHED", "MISMATCH", "MISSING", "UNSAFE_PATH",
            "STALE_SELECTION", "BUSY", "LIMIT_EXCEEDED", "TIMEOUT",
            "CANCELLED", "UNAVAILABLE", "ERROR", "PARTIAL")


def envelope(run_id, scope, selection, outcome, checks, consumption, build, started, finished):
    if not re.fullmatch(r"[a-f0-9]{32}", run_id) or scope not in SCOPES or outcome not in OUTCOMES:
        raise ValueError("INTEGRITY_RECEIPT_INVALID")
    if not re.fullmatch(r"[a-f0-9]{40}", build):
        raise ValueError("INTEGRITY_BUILD_REQUIRED")
    if manage.timestamp(started) > manage.timestamp(finished):
        raise ValueError("INTEGRITY_RECEIPT_TIME")
    payload = {"schema": SCHEMA, "id": run_id, "scope": scope, "selection": selection,
               "outcome": outcome, "checks": checks, "consumption": consumption,
               "build": build, "started": started, "finished": finished,
               "release": "HOLD", "authority": dict(AUTHORITY)}
    raw = manage.canonical(payload)
    result = manage.canonical({"algorithm": "SHA-256", "digest": hashlib.sha256(raw).hexdigest(),
                               "payload": payload})
    if len(result) > MAX_RECEIPT:
        raise ValueError("INTEGRITY_RECEIPT_LIMIT")
    return result


def persist(root, raw):
    """Internal candidate only: caller must supply approved local receipt root."""
    root = manage.external_root(str(root))
    if len(raw) > MAX_RECEIPT:
        raise ValueError("INTEGRITY_RECEIPT_LIMIT")
    value = manage.parse_json(raw)
    payload = value["payload"]
    if (payload.get("schema") != SCHEMA or payload.get("authority") != AUTHORITY
            or payload.get("release") != "HOLD"
            or not re.fullmatch(r"[a-f0-9]{32}", payload["id"])
            or hashlib.sha256(manage.canonical(payload)).hexdigest() != value["digest"]):
        raise ValueError("INTEGRITY_RECEIPT_INVALID")
    # Deliberately no overwrite, deletion, external export or admission.
    path = Path(root) / "integrity-receipts" / (payload["id"] + ".json")
    write_new(path, raw, root=root)
    return value["digest"]
