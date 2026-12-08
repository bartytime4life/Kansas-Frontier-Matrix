"""Exact historical integrity binding. No file I/O or authority grants."""
import hashlib
from pathlib import Path
from types import SimpleNamespace

from tools.local_data import intake, manage
from tools.local_data.intake_studio import handoff, intake_evidence

SCHEMA = "kfm.evidence-integrity/v1"
SCOPES = ("original", "capture", "complete-chain")
AUTHORITY = {**manage.AUTHORITY, "sensitivity_clearance": False,
             "scientific_acceptance": False, "deployment": False}


def bind_capture(record, transfer, item, review_raw, manifest_raw, receipt_raw):
    """Bind bytes already read under explicit bounded authorization.

    Reconstruct the declaration from the historical review, not the current
    editable review. Never use a browser path or a manifest as an authority.
    """
    grouped, conflicts, _ = intake_evidence.transfers(record)
    key = transfer.get("reviewSha256")
    if key in conflicts or grouped.get(key) != transfer:
        raise ValueError("CAPTURE_SELECTION_MISMATCH")
    if intake_evidence.index_match(item, record, transfer) != "matches-edition":
        raise ValueError("CAPTURE_INDEX_MISMATCH")
    if not 0 < len(receipt_raw) <= 16 << 10:
        raise ValueError("RECEIPT_LIMIT")
    if manage.parse_json(receipt_raw) != transfer:
        raise ValueError("CAPTURE_RECEIPT_MISMATCH")
    if not 0 < len(review_raw) <= handoff.MAX_REVIEW_BYTES:
        raise ValueError("REVIEW_LIMIT")
    if hashlib.sha256(review_raw).hexdigest() != key:
        raise ValueError("CAPTURE_REVIEW_MISMATCH")
    review = manage.parse_json(review_raw)
    if (not isinstance(review, dict) or review.get("kind") != "KFM_STUDIO_CAPTURE_REVIEW"
            or type(review.get("schemaVersion")) is not int or review["schemaVersion"] != 1
            or review.get("id") != record["id"] or review.get("version") != transfer["reviewVersion"]
            or review.get("sha256") != record["sha256"] or review.get("size") != record["size"]):
        raise ValueError("CAPTURE_REVIEW_IDENTITY_MISMATCH")
    if not 0 < len(manifest_raw) <= manage.MAX_MANIFEST_BYTES:
        raise ValueError("MANIFEST_LIMIT")
    limits = SimpleNamespace(max_items=1, max_file_bytes=handoff.MAX_BYTES,
                             max_total_bytes=handoff.MAX_BYTES)
    manifest = manage.validate_manifest(manage.parse_json(manifest_raw), limits)
    expected = handoff.capture_declaration(review, key)
    if (manifest["items"] != [expected] or manage.canonical(manifest) != manifest_raw
            or manage.run_id(manifest) != transfer.get("captureRunId")):
        raise ValueError("CAPTURE_MANIFEST_MISMATCH")
    relative = manage.payload_path(Path("."), expected).relative_to("data/quarantine").as_posix()
    if (item.get("id") != intake.item_id("quarantine", relative)
            or item.get("relative_path") != relative
            or item.get("store_path") != "data/quarantine/" + relative
            or item.get("declared") != expected):
        raise ValueError("CAPTURE_INDEX_DECLARATION_MISMATCH")
    return manifest
