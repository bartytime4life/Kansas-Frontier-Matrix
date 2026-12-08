"""Read-only provenance for an Intake original and its recorded handoffs.

No original/OCR/description bytes are returned, no catalog is initialized, and
a historical send never becomes the current review or an admission decision.
"""
from pathlib import Path
import json
import re
import sqlite3
import stat
from urllib.parse import urlencode

from tools.local_data import intake, manage
from tools.local_data.file_io import check_directory, hash_regular, read_regular
from tools.local_data.intake_studio import acceptance, dataset_evidence, handoff, research

MAX_RECORD_BYTES = 8 << 20
MAX_HANDOFF_ROWS = 20
SCHEMA = "kfm.studio-intake-evidence/v1"
ID = dataset_evidence.ID
DIGEST = dataset_evidence.DIGEST
REVISION = re.compile(r"[1-9][0-9]{0,9}")


def valid(pattern, value):
    return isinstance(value, str) and pattern.fullmatch(value) is not None


def inspection_href(identity, sha=None, revision=None, review=None):
    query = {"intake": identity}
    for key, value in (("intakeSha256", sha), ("intakeRevision", revision), ("intakeReview", review)):
        if value is not None:
            query[key] = value
    return acceptance.PREFIX + "/page?" + urlencode(query) + "#intake-evidence"


def original_record(store, identity):
    """One bounded, committed SQLite record; never call Store.db()/save()."""
    if not valid(ID, identity):
        raise ValueError("INTAKE_EVIDENCE_QUERY_INVALID")
    root = Path(store.root)
    check_directory(root)
    for name in ("intake.sqlite", "intake.sqlite-wal", "intake.sqlite-shm", "intake.sqlite-journal"):
        try:
            mode = (root / name).lstat().st_mode
        except FileNotFoundError:
            if name == "intake.sqlite":
                raise
            continue
        if not stat.S_ISREG(mode):
            raise ValueError("INTAKE_DB_SYMLINK_OR_SPECIAL")
    with research.readonly(root / "intake.sqlite") as db:
        db.execute("PRAGMA trusted_schema=OFF")
        db.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, MAX_RECORD_BYTES)
        row = db.execute("SELECT data FROM files WHERE id=?", (identity,)).fetchone()
    if row is None:
        return None
    def invalid(_):
        raise ValueError("NONFINITE_INTAKE_RECORD")
    record = json.loads(row[0], object_pairs_hook=acceptance._pairs, parse_constant=invalid)
    if (not isinstance(record, dict) or record.get("id") != identity or not valid(DIGEST, record.get("sha256"))
            or type(record.get("version")) is not int or not 1 <= record["version"] <= 9_999_999_999
            or type(record.get("size")) is not int or not 0 <= record["size"] <= handoff.MAX_BYTES
            or not isinstance(record.get("review"), dict) or not isinstance(record.get("analysis"), dict)
            or not isinstance(record.get("history"), list)):
        raise ValueError("INVALID_INTAKE_RECORD")
    # Reuse the native conservative projection in memory; legacy sensitivity
    # flags are retained without editing the saved review or its history.
    from tools.local_data.intake_studio.intake_backend import retain_sensitivity
    return retain_sensitivity(record)


def transfer_folder(identity, review_sha):
    return Path("data/work/intake-studio") / identity / review_sha


def valid_transfer(record, value):
    if not isinstance(value, dict):
        return False
    identity, review_sha = record["id"], value.get("reviewSha256")
    version = value.get("reviewVersion")
    authority = value.get("authority")
    if not (valid(DIGEST, review_sha) and valid(ID, value.get("itemId"))
            and type(version) is int and 0 < version < record["version"]
            and value.get("state") == "CAPTURED_IN_WORKING_DATA" and value.get("indexed") is True
            and value.get("originalSha256") == record["sha256"]
            and isinstance(authority, dict) and authority.keys() == manage.AUTHORITY.keys()
            and all(flag is False for flag in authority.values())
            and value.get("sourceId") == f"studio-{identity}-{review_sha[:16]}"):
        return False
    folder = transfer_folder(identity, review_sha)
    return (value.get("reviewPath") == (folder / "review.json").as_posix()
            and value.get("manifestPath") == (folder / "capture-manifest.json").as_posix())


def transfers(record):
    """Preserve exact historical identities; conflicting or invalid entries hold."""
    candidates = [event["transfer"] for event in record["history"] if "transfer" in event]
    if "transfer" in record:
        candidates.append(record["transfer"])
    grouped, conflicts, invalid = {}, set(), 0
    for value in candidates:
        if not valid_transfer(record, value):
            invalid += 1
            continue
        key = value["reviewSha256"]
        if key in grouped and acceptance.canonical(grouped[key]) != acceptance.canonical(value):
            conflicts.add(key)
        else:
            grouped[key] = value
    return grouped, conflicts, invalid


def relation(record, transfer):
    return ("current-captured-review"
            if record.get("transfer") == transfer and record["version"] == transfer["reviewVersion"] + 1
            and (record.get("integration") or {}).get("state") == "CAPTURED_IN_WORKING_DATA"
            and (record.get("integration") or {}).get("itemId") == transfer["itemId"]
            else "historical-handoff")


def summary(record, transfer):
    return {"reviewSha256": transfer["reviewSha256"], "reviewVersion": transfer["reviewVersion"],
            "itemId": transfer["itemId"], "relation": relation(record, transfer),
            "sourceId": transfer["sourceId"]}


def index_match(item, record, transfer):
    if item is None:
        return "not-indexed"
    if not item.get("present"):
        return "missing"
    declared = item.get("declared") or {}
    review_sha = transfer["reviewSha256"]
    if (item.get("id") == transfer["itemId"] and item.get("lane") == "quarantine"
            and item.get("sha256") == record["sha256"] and item.get("size_bytes") == record["size"]
            and declared.get("dataset_id") == "studio-original"
            and declared.get("source_id") == transfer["sourceId"]
            and declared.get("source_uri") == f"file-ref:intake-studio/{record['id']}/{review_sha}"
            and declared.get("version") == "review-" + review_sha[:32]):
        return "matches-edition"
    return "mismatch"


def inspect_transfer(store, record, transfer, *, indexed_item=None, index_already_read=False):
    result = {**summary(record, transfer), "state": "unresolved",
              "receiptState": "not-checked", "reviewState": "not-checked", "indexState": "not-checked"}
    root = getattr(store, "kfm_root", None)
    if root is None:
        return {**result, "workspaceState": "not-configured"}
    try:
        if not index_already_read:
            store.check_volume()
    except (OSError, RuntimeError, ValueError):
        return {**result, "workspaceState": "unavailable"}
    result["workspaceState"] = "connected"
    folder = transfer_folder(record["id"], transfer["reviewSha256"])
    try:
        raw = read_regular(root / folder / "receipt.json", 16 << 10)
    except (OSError, ValueError):
        result["receiptState"] = "unavailable"
    else:
        try:
            receipt = acceptance.decode(raw)
            result["receiptState"] = ("matches-record" if acceptance.canonical(receipt) == acceptance.canonical(transfer)
                                      else "mismatch")
            if result["receiptState"] == "matches-record":
                result["receiptSha256"] = acceptance.sha(raw)
        except (ValueError, TypeError):
            result["receiptState"] = "invalid"
    if result["receiptState"] == "matches-record":
        try:
            sha, _ = hash_regular(root / folder / "review.json", handoff.MAX_REVIEW_BYTES)
            result["reviewState"] = "matches-digest" if sha == transfer["reviewSha256"] else "mismatch"
        except (OSError, ValueError):
            result["reviewState"] = "unavailable"
    try:
        if not index_already_read:
            with dataset_evidence.index_snapshot(root) as db:
                row = db.execute(f"SELECT {','.join(intake.ITEM_COLUMNS)} FROM items WHERE id=?",
                                 (transfer["itemId"],)).fetchone()
                indexed_item = intake._row_item(row, intake.ITEM_COLUMNS) if row else None
        result["indexState"] = index_match(indexed_item, record, transfer)
    except (OSError, ValueError, KeyError, TypeError, sqlite3.Error):
        result["indexState"] = "unavailable"
    if (result["receiptState"] == "matches-record" and result["reviewState"] == "matches-digest"
            and result["indexState"] == "matches-edition"):
        result["state"] = "matched"
        result["datasetHref"] = research.acceptance_link(transfer["itemId"], record["sha256"])
    return result


def integrity_plan(record, selected, *, sha, revision, review):
    """Metadata estimate only, with no original or manifest payload reads."""
    size = record["size"]
    exact_original = sha == record["sha256"] and revision == record["version"]
    exact_capture = (sha == record["sha256"] and review is not None
                     and review == selected.get("reviewSha256")
                     and selected.get("state") == "matched")
    supported = 1 <= size <= handoff.MAX_BYTES
    return {
        "schema": "kfm.integrity-plan-preview/v1",
        "mode": "metadata-only", "executionEnabled": False,
        "defaultPayloadBudget": 512 << 20, "release": "HOLD",
        "scopes": [
            {"scope": name, "payloadBytes": count,
             "selectionMatched": bool(bound and supported),
             "withinDefaultBudget": count <= 512 << 20}
            for name, count, bound in (
                ("original", size, exact_original),
                ("capture", size, exact_capture),
                ("complete-chain", size * 2, exact_original and exact_capture))
        ],
    }


def record_view(store, identity, sha=None, revision=None, review=None):
    if (not valid(ID, identity) or sha is not None and not valid(DIGEST, sha)
            or review is not None and (sha is None or not valid(DIGEST, review))
            or revision is not None and (sha is None or type(revision) is not int or not 1 <= revision <= 9_999_999_999)):
        raise ValueError("INTAKE_EVIDENCE_QUERY_INVALID")
    response = {"schema": SCHEMA, "id": identity, "requestedSha256": sha, "requestedRevision": revision,
                "requestedReviewSha256": review, "checkedAt": research.checked_at(),
                "authority": dict(acceptance.AUTHORITY)}
    record = original_record(store, identity)
    if record is None:
        return {**response, "state": "not-found"}
    response.update(originalSha256=record["sha256"], currentRevision=record["version"])
    if sha is not None and sha != record["sha256"]:
        return {**response, "state": "original-changed"}
    if revision is not None and revision != record["version"]:
        return {**response, "state": "revision-changed"}
    current, analysis = record["review"], record["analysis"]
    from tools.local_data.intake_studio import intake_backend
    def choice(key, allowed):
        return current.get(key) if current.get(key) in allowed else None
    def supplied(key):
        return isinstance(current.get(key), str) and bool(current[key].strip())
    grouped, conflicts, invalid = transfers(record)
    ordered = sorted(grouped.values(), key=lambda t: (t["reviewVersion"], t["reviewSha256"]), reverse=True)
    selected_key = review or (ordered[0]["reviewSha256"] if ordered else None)
    if selected_key in conflicts:
        selected = {"state": "conflicting-records", "reviewSha256": selected_key}
    elif selected_key in grouped:
        selected = inspect_transfer(store, record, grouped[selected_key])
    else:
        selected = ({"state": "invalid-records" if invalid else "not-recorded"} if review is None
                    else {"state": "review-not-found", "reviewSha256": review})
    return {**response, "state": "exact-record" if sha and revision is not None else
            "original-matches-current-review" if sha else "current-pointer",
            "record": {"name": dataset_evidence.text(record.get("name"), 180),
                       "mime": dataset_evidence.text(record.get("mime"), 80), "bytes": record["size"],
                       "uploadedAt": dataset_evidence.text(record.get("uploadedAt"), 64),
                       "domain": choice("domain", [*intake_backend.DOMAINS, "Unassigned"]),
                       "surface": choice("surface", intake_backend.SURFACES),
                       "decision": choice("decision", intake_backend.DECISIONS),
                       "rights": choice("rights", intake_backend.RIGHTS),
                       "sensitivity": choice("sensitivity", intake_backend.SENSITIVITY),
                       "extractionStatus": analysis.get("status") if analysis.get("status") in ("Complete", "Partial", "Failed") else None,
                       "sensitivityFlagCount": len(analysis["flags"]), "textTruncated": analysis.get("textTruncated") is True,
                       "titleRecorded": supplied("title"), "sourceRecorded": supplied("source"),
                       "reviewerRecorded": supplied("reviewer"), "historyCount": len(record["history"])},
            "handoffs": [{**summary(record, value), "conflicting": value["reviewSha256"] in conflicts}
                         for value in ordered[:MAX_HANDOFF_ROWS]],
            "omittedHandoffs": max(0, len(ordered) - MAX_HANDOFF_ROWS),
            "invalidHandoffRecords": invalid, "selectedHandoff": selected,
             "integrityPlan": integrity_plan(record, selected, sha=sha, revision=revision, review=review)}


def origin_for_dataset(store, item):
    """Look up a declared Studio origin without attributing a newer review."""
    declared = item.get("declared") or {}
    if declared.get("dataset_id") != "studio-original":
        return None
    uri = declared.get("source_uri")
    match = re.fullmatch(r"file-ref:intake-studio/([a-f0-9]{32})/([a-f0-9]{64})", uri) if isinstance(uri, str) else None
    if not match or not valid(DIGEST, item.get("sha256")):
        return {"state": "unresolved"}
    identity, review = match.groups()
    link = inspection_href(identity, item["sha256"], review=review)
    response = {"state": "unresolved", "inspectionHref": link}
    try:
        record = original_record(store, identity)
        if record is None or record["sha256"] != item["sha256"]:
            return response
        grouped, conflicts, _ = transfers(record)
        if review not in grouped or review in conflicts:
            return response
        result = inspect_transfer(store, record, grouped[review], indexed_item=item, index_already_read=True)
        return {**result, "inspectionHref": link}
    except (OSError, ValueError, KeyError, TypeError, AttributeError, RuntimeError, RecursionError, sqlite3.Error):
        return response


def dispatch(request, method, store, parsed):
    if method != "GET":
        return request.respond(405, {"error": "INTAKE_EVIDENCE_READ_ONLY"})
    if (getattr(request, "principal", None) or {}).get("role") != "admin":
        return request.respond(403, {"error": "ADMIN_REQUIRED"})
    try:
        params = dataset_evidence.fields(parsed.query, {"file", "sha256", "revision", "review"})
        identity, sha, review = params.get("file"), params.get("sha256"), params.get("review")
        version = params.get("revision")
        if (not valid(ID, identity) or sha is not None and not valid(DIGEST, sha)
                or review is not None and (sha is None or not valid(DIGEST, review))
                or version is not None and (sha is None or not valid(REVISION, version))):
            raise ValueError("INTAKE_EVIDENCE_QUERY_INVALID")
    except ValueError:
        return request.respond(400, {"error": "INTAKE_EVIDENCE_QUERY_INVALID"})
    try:
        value = record_view(store, identity, sha, int(version) if version else None, review)
        return request.respond(200, value)
    except (OSError, ValueError, KeyError, TypeError, AttributeError, RuntimeError, RecursionError, sqlite3.Error):
        return request.respond(503, {"error": "INTAKE_EVIDENCE_UNAVAILABLE"})
