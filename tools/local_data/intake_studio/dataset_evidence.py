"""Read-only, edition-bound evidence for the existing private Working Data index.

This is a display projection. The index and each native receipt retain their
own authority; querying this view does not rehash source payloads, run Qwen,
review a file, initialize a store or authorize publication.
"""
from contextlib import contextmanager
from pathlib import Path
import re
import sqlite3
import stat
from urllib.parse import parse_qs

from tools.local_data import ai_acceptance, intake, intake_review
from tools.local_data.file_io import check_directory, read_regular
from tools.local_data.intake_studio import acceptance, research


PREFIX = acceptance.PREFIX
ID = re.compile(r"[a-f0-9]{32}")
DIGEST = re.compile(r"[a-f0-9]{64}")
PAGE_SIZE = 40
STATES = ("reviewed", "ready", "review", "blocked", "missing")
RECORD_SCHEMA = "kfm.studio-dataset-evidence/v1"


def fields(query, allowed):
    params = parse_qs(query, max_num_fields=len(allowed), strict_parsing=True, keep_blank_values=True)
    if set(params) - allowed or any(len(values) != 1 for values in params.values()):
        raise ValueError("DATASET_QUERY_INVALID")
    return {key: values[0] for key, values in params.items()}


@contextmanager
def index_snapshot(root):
    """Use the live index's read-only SQLite semantics, including WAL pages."""
    base = intake.intake_dir(root)
    check_directory(base)
    for filename in ("index.sqlite", "index.sqlite-wal", "index.sqlite-shm", "index.sqlite-journal"):
        path = base / filename
        try:
            mode = path.lstat().st_mode
        except FileNotFoundError:
            if filename == "index.sqlite":
                raise
            continue
        if not stat.S_ISREG(mode):
            raise ValueError("INDEX_SYMLINK_OR_SPECIAL")
    with research.readonly(base / "index.sqlite") as db:
        db.execute("PRAGMA trusted_schema=OFF")
        db.execute("BEGIN")
        db.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, 4 << 20)
        if db.execute("SELECT value FROM meta WHERE key='schema_version'").fetchone() != (intake.INDEX_SCHEMA_VERSION,):
            raise ValueError("INDEX_SCHEMA_UNSUPPORTED")
        binding = db.execute("SELECT value FROM meta WHERE key='quarantine_binding_version'").fetchone()
        if (binding != (intake.QUARANTINE_BINDING_VERSION,)
                and db.execute("SELECT 1 FROM items WHERE lane='quarantine' LIMIT 1").fetchone()):
            raise ValueError("INTAKE_REANALYSIS_REQUIRED")
        yield db


def text(value, limit=512):
    return value[:limit] if isinstance(value, str) else None


def digest(value):
    return value if isinstance(value, str) and DIGEST.fullmatch(value) else None


def codes(value):
    if not isinstance(value, list):
        return None
    values = [text(entry, 120) for entry in value[:40] if isinstance(entry, str)]
    if len(value) > 40:
        values.append(f"{len(value) - 40} more in the native record")
    return values


def dataset_page(root, *, after="", status="", search="", domain=""):
    """Page by stable item ID, including missing records, without counting the archive."""
    if ((after and not ID.fullmatch(after)) or status not in ("", *STATES)
            or len(search) > 100 or len(domain) > 100):
        raise ValueError("DATASET_QUERY_INVALID")
    where, args = ["id>?"], [after]
    if status == "missing":
        where.append("present=0")
    elif status:
        where.append("present=1 AND status=?")
        args.append(status)
    if search:
        where.append("instr(lower(relative_path),lower(?))>0")
        args.append(search)
    if domain:
        where.append("domain=?")
        args.append(domain)
    columns = ("id", "relative_path", "sha256", "lane", "domain", "status", "present", "kind")
    with index_snapshot(root) as db:
        rows = db.execute(f"SELECT {','.join(columns)} FROM items WHERE {' AND '.join(where)} ORDER BY id LIMIT ?",
                          [*args, PAGE_SIZE + 1]).fetchall()
        # The observed index may include a native domain outside the manual
        # review choices. Keep those discoverable in the free-text filter.
        domains = {value for (value,) in db.execute(
            "SELECT DISTINCT domain FROM items WHERE domain IS NOT NULL ORDER BY domain LIMIT 100")
            if isinstance(value, str) and 0 < len(value) <= 100}
    items = []
    for identity, path, sha, lane, subject, state, present, kind in rows[:PAGE_SIZE]:
        if not isinstance(identity, str) or not ID.fullmatch(identity):
            raise ValueError("INVALID_INDEX_ITEM_ID")
        items.append({"id": identity, "name": text(Path(path).name), "sha256": digest(sha),
                      "lane": text(lane), "domain": text(subject), "status": text(state),
                      "present": present == 1, "kind": text(kind)})
    return {"schema": "kfm.studio-dataset-page/v1", "checkedAt": research.checked_at(),
            "items": items, "domains": sorted(domains | set(intake_review.DOMAINS)),
            "nextAfter": items[-1]["id"] if len(rows) > PAGE_SIZE else None}


def receipt_evidence(root, identity, relative, pattern, expected):
    """Compare a bounded native receipt with the indexed record, not the source."""
    if not isinstance(relative, str) or not re.fullmatch(
            r"data/receipts/intake/" + identity + "/" + pattern + r"\.json", relative):
        return {"state": "not-linked"}
    try:
        raw = read_regular(root / relative, 128 << 10)
    except (OSError, ValueError):
        return {"state": "unavailable"}
    try:
        if acceptance.canonical(acceptance.decode(raw)) != acceptance.canonical(expected):
            return {"state": "mismatch"}
    except (TypeError, ValueError):
        return {"state": "mismatch"}
    return {"state": "matches-index", "reference": relative, "sha256": acceptance.sha(raw)}


def operator_evidence(root, db, item):
    history = intake_review.history(db, item["id"])
    item["review_history"] = history
    if not history:
        return {"state": "not-recorded"}, None
    review = intake_review.current(db, item, item["profile"])
    if review is None:
        return {"state": "historical-or-reopened"}, None
    expected = {key: value for key, value in review.items() if key != "revision"}
    expected["basis"] = intake_review.basis(item, item["profile"])
    result = {"state": "indexed", "decision": text(review.get("decision")), "revision": review["revision"],
              "reviewedAt": text(review.get("reviewed_at")), "rights": text(review.get("rights")),
              "sensitivity": text(review.get("sensitivity")),
              "receipt": receipt_evidence(root, item["id"], review.get("receipt"),
                                          r"review-[a-f0-9]{32}", expected)}
    return result, review


def qwen_evidence(root, db, item, review, store):
    result = ai_acceptance.current_result(db, item)
    if not result or result.get("ai_reviewed") is not True or result.get("sha256") != item["sha256"]:
        return {"state": "no-current-record"}
    attribution = result.get("attribution") or {}
    outcome = result.get("outcome")
    if outcome == "accepted" and (not review or review.get("decision") != "local"
            or result.get("review_receipt") != review.get("receipt")
            or attribution != review.get("ai_attribution")):
        return {"state": "historical-or-unbound"}
    if outcome != "accepted" and result.get("context") != intake_review.context(item):
        return {"state": "historical-or-unbound"}
    model, model_digest = text(attribution.get("model")), digest(attribution.get("model_digest"))
    pinned = (getattr(store, "qwen_model", None), getattr(store, "qwen_digest", None))
    pin_state = ("not-configured" if not all(pinned) else "matches-recorded"
                 if pinned == (model, model_digest) else "differs-from-recorded")
    # The smart worker adds these index-only fields after writing the native
    # review receipt. They are not part of the saved model decision.
    expected = {key: value for key, value in result.items()
                if key not in {"receipt", "resolution_policy", "metadata_record"}}
    return {"state": "indexed", "outcome": text(outcome), "reviewedAt": text(result.get("reviewed_at")),
            "model": model, "modelDigest": model_digest,
            "promptVersion": text(attribution.get("prompt_version")), "coverage": text(attribution.get("coverage"), 1200),
            "inputSha256": digest(attribution.get("input_sha256")), "responseSha256": digest(attribution.get("response_sha256")),
            "holdReasons": codes(result.get("source_hold_reasons", result.get("holds"))),
            "acceptanceBasis": text(attribution.get("acceptance_basis")),
            "pinState": pin_state, "receipt": receipt_evidence(root, item["id"], result.get("receipt"),
                                                               r"(?:ai|owner)-qwen-[a-f0-9]{32}-[0-9]{1,10}", expected)}


def dataset_record(root, identity, expected, store):
    if not ID.fullmatch(identity) or (expected is not None and not DIGEST.fullmatch(expected)):
        raise ValueError("DATASET_QUERY_INVALID")
    response = {"schema": RECORD_SCHEMA, "checkedAt": research.checked_at(), "id": identity,
                "requestedSha256": expected, "authority": dict(acceptance.AUTHORITY)}
    with index_snapshot(root) as db:
        row = db.execute(f"SELECT {','.join(intake.ITEM_COLUMNS)} FROM items WHERE id=?", (identity,)).fetchone()
        if row is None:
            return {**response, "state": "not-indexed"}
        item = intake._row_item(row, intake.ITEM_COLUMNS)
        actual = digest(item["sha256"])
        response["indexedSha256"] = actual
        if not item["present"]:
            return {**response, "state": "missing"}
        if expected is not None and actual != expected:
            return {**response, "state": "edition-changed"}
        if actual is None:
            return {**response, "state": "digest-unavailable"}
        profile, decision, declared = item["profile"], item["decision"], item.get("declared") or {}
        # Reuse the existing exact SQL-feed receipt matcher; no provider URLs,
        # raw file bytes or arbitrary paths are requested here.
        from tools.local_data.intake_studio.workspace import matched_source_receipt
        source = matched_source_receipt(root, item)
        from tools.local_data.intake_studio.intake_evidence import origin_for_dataset
        origin = origin_for_dataset(store, item)
        operator, review = operator_evidence(root, db, item)
        qwen = qwen_evidence(root, db, item, review, store)
        return {**response, "state": "matched" if expected else "current-index",
                "item": {"name": text(Path(item["relative_path"]).name), "lane": text(item["lane"]),
                         "domain": text(item["domain"]), "status": text(item["status"]),
                         "kind": text(item["kind"]), "bytes": item["size_bytes"], "analyzedAt": text(item["analyzed_at"]),
                         "sourceId": text(declared.get("source_id")), "datasetId": text(declared.get("dataset_id")),
                         "version": text(declared.get("version")), "capturedAt": text(declared.get("captured_at")),
                         "license": text((declared.get("rights") or {}).get("license_id")),
                         "redistribution": text((declared.get("rights") or {}).get("redistribution")),
                         "sensitivity": text(declared.get("sensitivity")), "timeStart": text(item["time_start"]),
                         "timeEnd": text(item["time_end"]), "kansas": text(item["kansas"]),
                         "holds": codes(decision.get("holds")), "blockingIssues": codes(decision.get("blocking_issues")),
                         "profileIssues": codes(profile.get("issues"))},
                "sourceReceipt": ({"state": "matches-index", "feed": source["feed"],
                                   "providerHost": source["providerHost"], "retrievedAt": source["retrievedAt"],
                                   "reference": source["path"], "sha256": source["sha256"]} if source else {"state": "not-matched"}),
                "studioHandoff": origin, "operator": operator, "qwen": qwen}


def dispatch(request, method, store, parsed):
    """The Acceptance dispatcher has already checked the workspace session."""
    if method != "GET":
        return request.respond(405, {"error": "DATASET_EVIDENCE_READ_ONLY"})
    if (getattr(request, "principal", None) or {}).get("role") != "admin":
        return request.respond(403, {"error": "ADMIN_REQUIRED"})
    try:
        if parsed.path == PREFIX + "/datasets":
            params = fields(parsed.query, {"after", "status", "search", "domain"})
        else:
            params = fields(parsed.query, {"item", "sha256"})
            if "item" not in params or not ID.fullmatch(params["item"]) or (
                    "sha256" in params and not DIGEST.fullmatch(params["sha256"])):
                raise ValueError("DATASET_QUERY_INVALID")
        if parsed.path.endswith("/datasets") and (
                (params.get("after") and not ID.fullmatch(params["after"]))
                or params.get("status", "") not in ("", *STATES)
                or any(len(params.get(key, "")) > 100 for key in ("search", "domain"))):
            raise ValueError("DATASET_QUERY_INVALID")
    except ValueError:
        return request.respond(400, {"error": "DATASET_QUERY_INVALID"})
    if not getattr(store, "kfm_root", None):
        return request.respond(503, {"error": "WORKING_DATA_NOT_CONFIGURED"})
    try:
        store.check_volume()
        if parsed.path == PREFIX + "/datasets":
            value = dataset_page(store.kfm_root, **params)
        else:
            value = dataset_record(store.kfm_root, params["item"], params.get("sha256"), store)
        return request.respond(200, value)
    except (OSError, ValueError, KeyError, TypeError, AttributeError, RuntimeError, sqlite3.Error):
        return request.respond(503, {"error": "DATASET_EVIDENCE_UNAVAILABLE"})
