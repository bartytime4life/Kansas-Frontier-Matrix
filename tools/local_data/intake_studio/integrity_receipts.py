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
FIELDS = {"schema", "id", "scope", "selection", "outcome", "checks",
          "consumption", "build", "started", "finished", "release", "authority"}
MATCH_CHECKS = {
    "original": {"original": "BYTE_MATCHED"},
    "capture": {"capture": "BYTE_MATCHED", "native_snapshots": "MATCHED"},
    "complete-chain": {"original": "BYTE_MATCHED", "capture": "BYTE_MATCHED",
                       "native_snapshots": "MATCHED"},
}


def validate_payload(payload):
    """Check candidate envelope semantics; not a complete admission contract."""
    if not isinstance(payload, dict) or set(payload) != FIELDS:
        raise ValueError("INTEGRITY_RECEIPT_INVALID")
    if (payload["schema"] != SCHEMA or payload["release"] != "HOLD"
            or manage.canonical(payload["authority"]) != manage.canonical(AUTHORITY)
            or not isinstance(payload["id"], str)
            or not re.fullmatch(r"[a-f0-9]{32}", payload["id"])
            or payload["scope"] not in SCOPES or payload["outcome"] not in OUTCOMES
            or not isinstance(payload["selection"], dict)
            or not isinstance(payload["checks"], dict)):
        raise ValueError("INTEGRITY_RECEIPT_INVALID")
    if (not isinstance(payload["build"], str)
            or not re.fullmatch(r"[a-f0-9]{40}", payload["build"])):
        raise ValueError("INTEGRITY_BUILD_REQUIRED")
    if manage.timestamp(payload["started"]) > manage.timestamp(payload["finished"]):
        raise ValueError("INTEGRITY_RECEIPT_TIME")
    consumption = payload["consumption"]
    if (not isinstance(consumption, dict) or set(consumption) != {"payload", "metadata"}
            or any(type(count) is not int or count < 0 for count in consumption.values())):
        raise ValueError("INTEGRITY_RECEIPT_CONSUMPTION")
    if payload["outcome"] == "BYTE_MATCHED":
        if (not payload["selection"] or payload["checks"] != MATCH_CHECKS[payload["scope"]]
                or not 0 < consumption["payload"] <= 4 << 30
                or consumption["metadata"] > 64 << 20
                or (payload["scope"] != "original" and consumption["metadata"] == 0)):
            raise ValueError("INTEGRITY_RECEIPT_INCOMPLETE")


def validate(raw):
    """Require the same canonical, bounded candidate on creation and write."""
    if not isinstance(raw, bytes) or not 0 < len(raw) <= MAX_RECEIPT:
        raise ValueError("INTEGRITY_RECEIPT_LIMIT")
    value = manage.parse_json(raw)
    if (not isinstance(value, dict) or set(value) != {"algorithm", "digest", "payload"}
            or value["algorithm"] != "SHA-256"
            or not isinstance(value["digest"], str)
            or not re.fullmatch(r"[a-f0-9]{64}", value["digest"])):
        raise ValueError("INTEGRITY_RECEIPT_INVALID")
    validate_payload(value["payload"])
    if (hashlib.sha256(manage.canonical(value["payload"])).hexdigest() != value["digest"]
            or manage.canonical(value) != raw):
        raise ValueError("INTEGRITY_RECEIPT_INVALID")
    return value


def envelope(run_id, scope, selection, outcome, checks, consumption, build, started, finished):
    payload = {"schema": SCHEMA, "id": run_id, "scope": scope, "selection": selection,
               "outcome": outcome, "checks": checks, "consumption": consumption,
               "build": build, "started": started, "finished": finished,
               "release": "HOLD", "authority": dict(AUTHORITY)}
    validate_payload(payload)
    raw = manage.canonical(payload)
    result = manage.canonical({"algorithm": "SHA-256", "digest": hashlib.sha256(raw).hexdigest(),
                               "payload": payload})
    validate(result)
    return result


def persist(root, raw):
    """Internal candidate only: caller must supply approved local receipt root."""
    value = validate(raw)
    root = manage.external_root(str(root))
    # Deliberately no overwrite, deletion, external export or admission.
    path = Path(root) / "integrity-receipts" / (value["payload"]["id"] + ".json")
    write_new(path, raw, root=root)
    return value["digest"]
