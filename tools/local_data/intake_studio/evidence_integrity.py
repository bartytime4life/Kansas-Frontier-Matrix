"""Unexposed selected-capture candidate; requires caller-owned snapshots.

No HTTP route or scheduler. Live admission and interprocess writer exclusion
must be implemented and reviewed before this function is used on Dev.
"""
from types import SimpleNamespace

from tools.local_data import manage
from tools.local_data.intake_studio import handoff, intake_evidence, integrity_contract
from tools.local_data.intake_studio.integrity_reader import Reader


def verify_selected(store, record, transfer, item, budget, scope):
    if scope not in integrity_contract.SCOPES:
        raise ValueError("INTEGRITY_SCOPE_INVALID")
    if (not intake_evidence.valid(intake_evidence.DIGEST, record.get("sha256"))
            or not intake_evidence.valid(intake_evidence.ID, record.get("id"))
            or type(record.get("size")) is not int or not 1 <= record["size"] <= handoff.MAX_BYTES):
        raise ValueError("INTEGRITY_SELECTION_INVALID")
    if record["size"] * (2 if scope == "complete-chain" else 1) > budget.remaining["payload"]:
        raise ValueError("INTEGRITY_BYTE_LIMIT")
    checks = {}
    if scope != "capture":
        with Reader(store.root, budget) as reader:
            digest, _ = reader.hash(store.objects / record["sha256"] / "original",
                                    handoff.MAX_BYTES, expected_size=record["size"])
            if digest != record["sha256"]:
                raise ValueError("ORIGINAL_DIGEST_MISMATCH")
            checks["original"] = "BYTE_MATCHED"
    if scope != "original":
        root = manage.external_root(str(store.kfm_root))
        if not intake_evidence.valid_transfer(record, transfer):
            raise ValueError("CAPTURE_SELECTION_MISMATCH")
        folder = root / intake_evidence.transfer_folder(record["id"], transfer["reviewSha256"])
        with Reader(root, budget) as reader:
            manifest = integrity_contract.bind_capture(
                record, transfer, item, reader.read(folder / "review.json", handoff.MAX_REVIEW_BYTES),
                reader.read(folder / "capture-manifest.json", manage.MAX_MANIFEST_BYTES),
                reader.read(folder / "receipt.json", 16 << 10))
            args = SimpleNamespace(max_items=1, max_file_bytes=handoff.MAX_BYTES,
                                   max_total_bytes=handoff.MAX_BYTES)
            manage.verify_capture(root, manifest, args, reader=reader.read, hasher=reader.hash)
            checks.update(capture="BYTE_MATCHED", native_snapshots="MATCHED")
    budget.check()
    return {"checks": checks, "consumption": dict(budget.used), "scope": scope,
            "outcome": "BYTE_MATCHED", "release": "HOLD",
            "authority": dict(integrity_contract.AUTHORITY)}
