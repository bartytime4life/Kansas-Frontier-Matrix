#!/usr/bin/env python3
"""Validate a published ReleaseManifest (ADR-0052).

A published manifest records that a promoted dataset's bytes were copied into
``data/published/`` and released. Unlike the fixture-only candidate profile,
this validator does real checks against the repository:

* the manifest matches the closed published schema, and its id and spec_hash
  are the RFC 8785 JCS + SHA-256 identity used by candidate manifests;
* every artifact exists as a regular file inside the repository and its bytes
  match the recorded digest; released artifacts live under ``published_root``;
* the ``sha256sums.txt`` proof lists exactly the released files, with matching
  digests;
* local references resolve to files, including the named rollback section
  and the shared procedure for archived decisions (URLs are left unresolved);
* all candidate decisions satisfy the promotion schema, declare owner approval
  for this run and bind the candidate by hash or exact archived pins;
* the candidate manifest has the same release id and version, approved rights,
  a public-safe sensitivity, and its DATASET digests are exactly the released
  DATASET digests, so the released bytes are the bytes that were promoted.

It does not evaluate policy, authenticate review or verify signatures; the
schema keeps those governance flags false.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import posixpath
import re
import sys
from pathlib import Path
from typing import Any, Iterable, Mapping, Sequence

from jsonschema import Draft202012Validator, FormatChecker, SchemaError

ROOT = Path(__file__).resolve().parents[3]
SCHEMA = ROOT / "schemas/contracts/v1/release/published_release_manifest.schema.json"
DECISION_SCHEMA = SCHEMA.with_name("promotion_decision.schema.json")
SCOPE = "release-manifest-published-v1"
PROOF_NAME = "sha256sums.txt"
RELEASE_ID = re.compile(r"release:([a-z0-9-]+):([a-z0-9][a-z0-9-]*):([A-Za-z0-9._-]+)")
RELEASED_ROLES = {"DATASET", "PROOF", "REPORT", "CATALOG", "API_PAYLOAD", "LAYER_MANIFEST", "TILE_ARCHIVE"}
REFERENCE_ARRAYS = (
    "source_descriptor_refs", "evidence_bundle_refs", "policy_decision_refs",
    "promotion_decision_refs", "review_record_refs", "catalog_refs", "proof_refs",
    "receipt_refs", "attestation_refs",
)
ERROR_CODES = {
    "FILE_NOT_FOUND", "FILE_READ_ERROR", "FILE_TOO_LARGE", "INPUT_SYMLINK_DENIED",
    "JSON_INVALID", "JSON_DUPLICATE_KEY", "JSON_NONFINITE_NUMBER", "ROOT_NOT_OBJECT",
    "SCHEMA_UNAVAILABLE", "HASHING_UNAVAILABLE",
    "CANDIDATE_SCHEMA_UNAVAILABLE", "CANDIDATE_HASHING_UNAVAILABLE", "ROLLBACK_SECTION_UNREADABLE",
}


def _load_module(name: str, relative: str):
    path = ROOT / "tools/validators" / relative
    spec = importlib.util.spec_from_file_location(name, path)
    if spec is None or spec.loader is None:
        raise ImportError(path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


_CANDIDATE = _load_module("_kfm_validate_release_manifest", "release/validate_release_manifest.py")
_LINKS = _load_module("_kfm_release_links", "docs/link-check/check_links.py")
SHARED_ROLLBACK = "docs/domains/settlements-infrastructure/kansas-county-history.md"
Finding = _CANDIDATE.Finding
ValidationResult = _CANDIDATE.ValidationResult


def _is_url(ref: str) -> bool:
    return ref.startswith(("https://", "http://"))


def _local_path(root: Path, ref: str) -> Path | None:
    """Return the repository file a local ref names, or None if it escapes the root."""
    relative = ref.split("#", 1)[0]
    if not relative or relative.startswith("/") or "\\" in relative:
        return None
    candidate = root / relative
    try:
        resolved_root = root.resolve()
        resolved = candidate.resolve()
        resolved.relative_to(resolved_root)
    except (OSError, RuntimeError, ValueError):
        return None
    return candidate


def _regular_file(path: Path | None) -> bool:
    if path is None:
        return False
    try:
        return path.is_file() and not path.is_symlink() and not any(
            parent.is_symlink() for parent in path.parents
        )
    except OSError:
        return False


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return "sha256:" + digest.hexdigest()


def _schema_findings(candidate: Mapping[str, Any]) -> list[Finding]:
    try:
        schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
        Draft202012Validator.check_schema(schema)
        validator = Draft202012Validator(schema, format_checker=FormatChecker())
        errors = list(validator.iter_errors(candidate))[:100]
    except (OSError, ValueError, SchemaError, RecursionError):
        return [Finding("SCHEMA_UNAVAILABLE", "/")]
    return [
        Finding("SCHEMA_INVALID", _CANDIDATE._pointer(error.absolute_path))
        for error in errors
    ]


def _iter_local_refs(manifest: Mapping[str, Any]) -> Iterable[tuple[str, str]]:
    for name in REFERENCE_ARRAYS:
        for index, item in enumerate(manifest.get(name) or []):
            yield f"/{name}/{index}", item
    scope = manifest.get("release_scope") or {}
    for index, item in enumerate(scope.get("transform_receipt_refs") or []):
        yield f"/release_scope/transform_receipt_refs/{index}", item
    lineage = manifest.get("lineage") or {}
    for key in ("previous_release_manifest_ref", "rollback_ref", "withdrawal_ref"):
        if isinstance(lineage.get(key), str):
            yield f"/lineage/{key}", lineage[key]
    for index, item in enumerate(lineage.get("correction_refs") or []):
        yield f"/lineage/correction_refs/{index}", item
    provenance = manifest.get("provenance") or {}
    for key in ("run_receipt_ref", "release_tool_ref", "validator_implementation_ref"):
        if isinstance(provenance.get(key), str):
            yield f"/provenance/{key}", provenance[key]


def _read_json(path: Path) -> Mapping[str, Any] | None:
    value, findings = _CANDIDATE._read(path)
    return None if findings else value


def _parse_sums(path: Path) -> dict[str, str] | None:
    entries: dict[str, str] = {}
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except (OSError, UnicodeError):
        return None
    for line in lines:
        if not line.strip():
            continue
        parts = line.split(None, 1)
        if len(parts) != 2 or len(parts[0]) != 64:
            return None
        name = parts[1].lstrip("*").strip()
        if name in entries:
            return None
        entries[name] = "sha256:" + parts[0].lower()
    return entries


def _record_path(root: Path, ref: str, lane: str) -> Path | None:
    """Require the exact repo-relative name used in the candidate and pin table."""
    if not ref.startswith(lane + "/") or not ref.endswith(".json") or "#" in ref:
        return None
    if any(part in {"", ".", ".."} for part in ref.split("/")):
        return None
    path = _local_path(root, ref)
    return path if _regular_file(path) else None


def _rollback_section(path: Path, fragment: str) -> list[str]:
    """Select one visible Markdown heading and its body, excluding examples."""
    if not _regular_file(path) or path.stat().st_size > _LINKS.MAX_MARKDOWN_BYTES:
        return []
    found = False
    level = 0
    body = []
    previous = ""
    for _, line in _LINKS._visible_markdown_lines(path.read_text(encoding="utf-8")):
        # A setext heading or HTML id can take the fragment from the ATX heading.
        if any(m[2] == fragment for m in _LINKS.HTML_ANCHOR_RE.finditer(_LINKS._mask_code_spans(line))):
            return []
        if previous and _LINKS.SETEXT_RE.match(line):
            if _LINKS._github_slug(previous) == fragment:
                return []
            if level and level >= (1 if line.lstrip().startswith("=") else 2):
                level = 0
                body.pop()  # The preceding line belongs to the new heading.
            previous = ""
            continue
        heading = _LINKS.ATX_HEADING_RE.match(line)
        previous = ""
        if heading:
            depth = len(heading.group(1))
            if _LINKS._github_slug(heading.group(2)) == fragment:
                if found:
                    return []  # A duplicate can divert the original link.
                found, level = True, depth
            elif depth <= level:
                level = 0
        elif line.strip() and not line.startswith(("    ", "\t")):
            previous = line
            if level:
                body.append(line)
    return body


def _rollback_problem(root: Path, ref: str, archived: bool) -> str | None:
    """Check the approved reference before copying bytes and on every replay."""
    if _is_url(ref):
        return None  # No network or assertion of remote availability.
    path = _local_path(root, ref)
    if path is None or not _regular_file(path):
        return "REFERENCE_UNRESOLVED"
    name, separator, fragment = ref.partition("#")
    if not separator or path.suffix.lower() not in _LINKS.MARKDOWN_SUFFIXES:
        return None
    try:
        body = _rollback_section(path, fragment) if fragment else []
        if not body:
            return "ROLLBACK_SECTION_UNRESOLVED"
        if archived:
            # The first 17 releases share one four-step procedure. Require its
            # link in the affected section, not in the page's navigation.
            if name != SHARED_ROLLBACK:
                target = posixpath.relpath(SHARED_ROLLBACK, posixpath.dirname(name)) + "#rollback"
                # Match the complete inline link, excluding images and escaped examples.
                link = re.compile(r"(?<![!\\])\[[^\[\]]+\]\(" + re.escape(target) + r"\)")
                if not any(link.search(_LINKS._mask_code_spans(line)) for line in body):
                    return "ROLLBACK_PROCEDURE_UNRESOLVED"
                body = _rollback_section(root / SHARED_ROLLBACK, "rollback")
            steps = [m[1] for line in body if (m := re.match(r"^([0-9]+)\.\s+\S", line))]
            if steps != ["1", "2", "3", "4"]:
                return "ROLLBACK_PROCEDURE_UNRESOLVED"
    except (OSError, UnicodeError):
        return "ROLLBACK_SECTION_UNREADABLE"
    return None


def approval_findings(
    candidate: Mapping[str, Any], candidate_ref: str, released_at: str, root: Path
) -> list[Finding]:
    """Same non-authorizing preflight for the byte writer and the independent reader."""
    pointer = "/lineage/previous_release_manifest_ref"
    if candidate.get("object_type") != "ReleaseManifest":
        return [Finding("CANDIDATE_PROFILE_REQUIRED", pointer)]
    check = _CANDIDATE.validate_candidate(candidate)
    if not check.ok:
        # Preserve the candidate validator's strict profile, identity and canonical ordering.
        return [
            Finding("CANDIDATE_" + item.code, pointer + item.path)
            for item in check.findings
        ]
    if candidate["release_state"] != "CANDIDATE":
        return [Finding("CANDIDATE_ON_HOLD", pointer)]
    identity = RELEASE_ID.fullmatch(candidate["release_id"])
    if not identity or identity.group(3) != candidate["release_version"]:
        return [Finding("CANDIDATE_IDENTITY_MISMATCH", "/release_id")]
    domain = identity.group(1)
    if _record_path(root, candidate_ref, f"release/manifests/{domain}") is None:
        return [Finding("CANDIDATE_MANIFEST_UNREADABLE", pointer)]
    refs = candidate["promotion_decision_refs"]
    if not refs:
        return [Finding("PROMOTION_APPROVAL_MISSING", "/promotion_decision_refs")]

    try:
        schema = json.loads(DECISION_SCHEMA.read_text(encoding="utf-8"))
        Draft202012Validator.check_schema(schema)
        archived_ids = set(schema["$defs"]["archivedDecisionId"]["enum"])
        checker = FormatChecker()
        if "date-time" not in checker.checkers:
            return [Finding("SCHEMA_UNAVAILABLE", "/promotion_decision_refs")]
        validator = Draft202012Validator(schema, format_checker=checker)
    except (OSError, ValueError, TypeError, KeyError, SchemaError, RecursionError):
        return [Finding("SCHEMA_UNAVAILABLE", "/promotion_decision_refs")]

    assembled = _CANDIDATE._dt(candidate["temporal"]["assembled_at"].upper())
    released = _CANDIDATE._dt(released_at.upper()) if isinstance(released_at, str) else None
    if not released or not released.tzinfo or not checker.conforms(released_at, "date-time"):
        return [Finding("RELEASE_TIME_INVALID", "/temporal/released_at")]

    findings = []
    problem = _rollback_problem(
        root, candidate["lineage"]["rollback_ref"], any(ref in LEGACY_DECISION_BINDINGS for ref in refs)
    )
    if problem:
        findings.append(Finding(problem, "/lineage/rollback_ref"))
    seen_ids = set()
    for index, ref in enumerate(refs):
        loc = f"/promotion_decision_refs/{index}"
        path = _record_path(root, ref, f"release/promotion_decisions/{domain}")
        decision = _read_json(path) if path else None
        if path is None or decision is None:
            findings.append(Finding("PROMOTION_DECISION_UNREADABLE", loc))
            continue
        if not validator.is_valid(decision):
            findings.append(Finding("PROMOTION_DECISION_INVALID", loc))
            continue
        if decision["decision"] != "APPROVE":
            findings.append(Finding("PROMOTION_APPROVAL_MISSING", loc))
            continue
        if decision["id"] in seen_ids:
            findings.append(Finding("PROMOTION_DECISION_DUPLICATE", loc))
        seen_ids.add(decision["id"])
        if (
            decision["domain"] != domain
            or decision["evidence_ref"] != candidate_ref
            or decision["run_id"] != candidate["provenance"]["run_receipt_ref"]
            or decision["run_id"] not in candidate["receipt_refs"]
            or decision["evidence_bundle_uri"] not in candidate["evidence_bundle_refs"]
            or decision["rollback_card_uri"] != candidate["lineage"]["rollback_ref"]
            or decision["review"]["reviewer"] != "project-owner"
        ):
            findings.append(Finding("PROMOTION_CONTEXT_MISMATCH", loc))
        decided = _CANDIDATE._dt(decision["decided_at"].upper())
        if not (assembled and assembled.tzinfo and decided and decided.tzinfo
                and assembled <= decided <= released):
            findings.append(Finding("PROMOTION_TIME_INVALID", loc))

        # A binding added to a historical file cannot convert it to a new approval.
        legacy = LEGACY_DECISION_BINDINGS.get(ref)
        if legacy is not None:
            try:
                matches = (
                    decision["id"] in archived_ids
                    and "candidate_spec_hash" not in decision
                    and legacy == (sha256_file(path), candidate["spec_hash"])
                )
            except OSError:
                matches = False
        else:
            matches = (
                decision["id"] not in archived_ids
                and decision.get("candidate_spec_hash") == candidate["spec_hash"]
            )
        if not matches:
            findings.append(Finding("PROMOTION_NOT_BOUND_TO_CANDIDATE", loc))
    return findings


def _semantic(manifest: Mapping[str, Any], root: Path) -> list[Finding]:
    findings: set[Finding] = set()
    try:
        if manifest.get("spec_hash") != _CANDIDATE.compute_manifest_spec_hash(manifest):
            findings.add(Finding("SPEC_HASH_MISMATCH", "/spec_hash"))
        if manifest.get("id") != _CANDIDATE.compute_manifest_id(manifest):
            findings.add(Finding("MANIFEST_ID_MISMATCH", "/id"))
    except (TypeError, ValueError, RuntimeError, RecursionError):
        findings.add(Finding("HASHING_UNAVAILABLE", "/spec_hash"))

    for name in REFERENCE_ARRAYS:
        if not _CANDIDATE._canonical_ref_array(manifest.get(name)):
            findings.add(Finding("REFERENCE_ARRAY_NOT_CANONICAL", f"/{name}"))

    scope = manifest.get("release_scope") or {}
    published_root = str(scope.get("published_root", "")).rstrip("/") + "/"

    artifacts = manifest.get("artifacts") or []
    refs = [item.get("artifact_ref") for item in artifacts]
    if refs != sorted(refs) or len(refs) != len(set(refs)):
        findings.add(Finding("ARTIFACT_ARRAY_NOT_CANONICAL", "/artifacts"))
    if manifest.get("artifact_count") != len(artifacts):
        findings.add(Finding("ARTIFACT_COUNT_MISMATCH", "/artifact_count"))

    released: dict[str, str] = {}
    for index, item in enumerate(artifacts):
        ref, role = item.get("artifact_ref", ""), item.get("role")
        path = _local_path(root, ref)
        if not _regular_file(path):
            findings.add(Finding("ARTIFACT_MISSING", f"/artifacts/{index}"))
            continue
        if sha256_file(path) != item.get("digest"):
            findings.add(Finding("ARTIFACT_DIGEST_MISMATCH", f"/artifacts/{index}"))
        if role in RELEASED_ROLES:
            if not ref.startswith(published_root):
                findings.add(Finding("ARTIFACT_OUTSIDE_PUBLISHED_ROOT", f"/artifacts/{index}"))
            else:
                released[ref[len(published_root):]] = item.get("digest")
        elif role == "EVIDENCE_BUNDLE" and ref.startswith("data/published/"):
            findings.add(Finding("EVIDENCE_INSIDE_PUBLISHED_ROOT", f"/artifacts/{index}"))

    proof_ref = published_root + PROOF_NAME
    if manifest.get("proof_refs") != [proof_ref] or PROOF_NAME not in released:
        findings.add(Finding("PUBLISHED_PROOF_REQUIRED", "/proof_refs"))
    else:
        sums = _parse_sums(root / proof_ref)
        expected = {name: digest for name, digest in released.items() if name != PROOF_NAME}
        if sums is None or sums != expected:
            findings.add(Finding("PUBLISHED_PROOF_MISMATCH", "/proof_refs"))

    for pointer, ref in _iter_local_refs(manifest):
        if _is_url(ref):
            continue
        if not _regular_file(_local_path(root, ref)):
            findings.add(Finding("REFERENCE_UNRESOLVED", pointer))

    lineage = manifest.get("lineage") or {}
    previous_ref = lineage.get("previous_release_manifest_ref")
    previous = None
    if isinstance(previous_ref, str) and not _is_url(previous_ref):
        path = _local_path(root, previous_ref)
        previous = _read_json(path) if _regular_file(path) else None
    if previous is None:
        findings.add(Finding("CANDIDATE_MANIFEST_UNREADABLE", "/lineage/previous_release_manifest_ref"))
    else:
        if lineage["previous_release_manifest_spec_hash"] != previous.get("spec_hash"):
            findings.add(Finding("CANDIDATE_REPLACED", "/lineage/previous_release_manifest_spec_hash"))
        errors = approval_findings(previous, previous_ref, manifest["temporal"]["released_at"], root)
        findings.update(errors)
        if errors:
            return sorted(findings)
        if previous.get("release_id") != manifest.get("release_id") or previous.get(
            "release_version"
        ) != manifest.get("release_version"):
            findings.add(Finding("CANDIDATE_IDENTITY_MISMATCH", "/release_id"))
        if previous.get("lifecycle_state") != "CANDIDATE":
            findings.add(Finding("CANDIDATE_NOT_CANDIDATE", "/lineage/previous_release_manifest_ref"))
        previous_scope = previous.get("release_scope") or {}
        if previous_scope.get("rights_status") != "APPROVED":
            findings.add(Finding("CANDIDATE_RIGHTS_NOT_APPROVED", "/release_scope/rights_status"))
        if previous_scope.get("sensitivity_status") != "PUBLIC_SAFE":
            findings.add(Finding("CANDIDATE_NOT_PUBLIC_SAFE", "/release_scope/sensitivity_status"))
        # Match the projection made by publish_release, including the approved
        # evidence bytes. The checksum list is regenerated and checked separately.
        expected_root = "data/published/" + previous["release_id"].split(":", 1)[1].replace(":", "/")
        if scope["published_root"] != expected_root:
            findings.add(Finding("PUBLISHED_ROOT_MISMATCH", "/release_scope/published_root"))
        expected_artifacts = []
        for item in previous["artifacts"]:
            if item["role"] in {"DATASET", "REPORT"}:
                expected_artifacts.append(dict(item, artifact_ref=published_root + Path(item["artifact_ref"]).name))
            elif item["role"] == "EVIDENCE_BUNDLE":
                expected_artifacts.append(item)
        expected_artifacts.sort(key=lambda item: item["artifact_ref"])
        actual = [item for item in artifacts if item["role"] != "PROOF"]
        if not any(item["role"] == "DATASET" for item in actual) or actual != expected_artifacts:
            findings.add(Finding("RELEASED_BYTES_NOT_PROMOTED_BYTES", "/artifacts"))
        if [item["artifact_ref"] for item in artifacts if item["role"] == "PROOF"] != [proof_ref]:
            findings.add(Finding("PUBLISHED_PROOF_REQUIRED", "/proof_refs"))

        if manifest["promotion_decision_refs"] != previous["promotion_decision_refs"]:
            findings.add(Finding("PROMOTION_REFS_MISMATCH", "/promotion_decision_refs"))
        for name in ("title", "source_descriptor_refs", "evidence_bundle_refs", "receipt_refs",
                     "policy_decision_refs", "review_record_refs", "catalog_refs", "attestation_refs"):
            if manifest[name] != previous[name]:
                findings.add(Finding("PROMOTION_CONTEXT_MISMATCH", f"/{name}"))
        for name in ("generalized", "transform_receipt_refs"):
            if scope[name] != previous_scope[name]:
                findings.add(Finding("PROMOTION_CONTEXT_MISMATCH", f"/release_scope/{name}"))
        for name in ("assembled_at", "effective_from", "effective_to"):
            if manifest["temporal"][name] != previous["temporal"][name]:
                findings.add(Finding("PROMOTION_CONTEXT_MISMATCH", f"/temporal/{name}"))
        if manifest["provenance"]["run_receipt_ref"] != previous["provenance"]["run_receipt_ref"]:
            findings.add(Finding("PROMOTION_CONTEXT_MISMATCH", "/provenance/run_receipt_ref"))
        if lineage["rollback_ref"] != previous["lineage"]["rollback_ref"]:
            findings.add(Finding("PROMOTION_CONTEXT_MISMATCH", "/lineage/rollback_ref"))
    return sorted(findings)


def validate_manifest(manifest: Mapping[str, Any], root: Path = ROOT) -> ValidationResult:
    findings = _schema_findings(manifest)
    if not findings:
        findings.extend(_semantic(manifest, root))
    ordered = tuple(sorted(set(findings)))
    outcome = (
        "ERROR"
        if any(item.code in ERROR_CODES for item in ordered)
        else ("FAIL" if ordered else "PASS")
    )
    return ValidationResult(outcome, ordered)


def validate_record(path: Path, root: Path = ROOT) -> ValidationResult:
    manifest, findings = _CANDIDATE._read(path)
    if manifest is None:
        return ValidationResult("ERROR", tuple(findings))
    return validate_manifest(manifest, root)


def serialize(label: str, result: ValidationResult) -> str:
    return json.dumps(
        {
            "file": label,
            "findings": [{"code": item.code, "path": item.path} for item in result.findings],
            "outcome": result.outcome,
            "scope": SCOPE,
        },
        sort_keys=True,
        separators=(",", ":"),
    )


def published_manifests(root: Path = ROOT) -> list[Path]:
    """Every published manifest kept in release/manifests (``*.published.json``)."""
    return sorted((root / "release/manifests").glob("*/*.published.json"))


# Owner promotion decisions recorded before ADR-0052 name their candidate only by
# path. Each is pinned here by the decision file's digest and the spec_hash of the
# candidate manifest it pointed at on 2026-12-22, when these bindings were added
# (they were not part of the original approvals). Any later decision must carry
# ``candidate_spec_hash`` itself.
LEGACY_DECISION_BINDINGS = {
    "release/promotion_decisions/agriculture/kansas-county-cattle-v1.json": (
        "sha256:11435a644c5cfd12c10b5dd577bb29eed02ce4da65fd094b22ab0470cd53cb5b",
        "sha256:cdfce6ce765b2ed370a034ac6bd559acb27e89390dcab444c887e01d37622cad",
    ),
    "release/promotion_decisions/agriculture/kansas-county-crops-v1.json": (
        "sha256:eb87c8f5c2ef59985dcf8e87a84dfc1da73d04801633833a5c465a3a822981d8",
        "sha256:0aa405f63969108667da5e98e40e5142a43522647948ac0b5e0401ced5d96b6b",
    ),
    "release/promotion_decisions/agriculture/kansas-county-farms-v1.json": (
        "sha256:e6890376a50e1a8da6f4641a874e3748294dc77e7f3732ff73a3de59c6dc0459",
        "sha256:a5b9438973351ab78decb17c9085f0ce52db0243c4abc068790dd570a624b5e8",
    ),
    "release/promotion_decisions/atmosphere/kansas-county-climate-v1.json": (
        "sha256:d560f1d3813a3350cd05648899f271565ec5ff5fc8626b70053f06cde6f814dc",
        "sha256:16e651cd7fa88e1d73c2deb66bb08742ee392f08da62f2f852c49accf8497b8a",
    ),
    "release/promotion_decisions/hazards/kansas-county-earthquakes-v1.json": (
        "sha256:abe49545919bed10eaeb083e06d378e8647eb90059ce418b42e5d05f9110298f",
        "sha256:13cc7bdfe34229cd8f73a6a52309a93dc1e3ae664f6207f9a066a8c7920a90db",
    ),
    "release/promotion_decisions/hazards/kansas-county-storms-v1.json": (
        "sha256:2f933f2a9ccc6a58eb1bee36138f9b87a0f58d3c9231f48a3c11acad3097c3ee",
        "sha256:2570df1f7b8379611d5e714f882f911baeb7e9a20461eb62a3415c5a9a30fd6a",
    ),
    "release/promotion_decisions/hydrology/kansas-groundwater-levels-v1.json": (
        "sha256:a209b1059ce51441d14145102ec1d460045f75f2dd71410740931850c024a977",
        "sha256:bcb573da181702f15b6b307646b6fc9e686ac09c5a3423890730bd7610d3916d",
    ),
    "release/promotion_decisions/hydrology/kansas-river-flow-v1.json": (
        "sha256:40a1f057f2fc2fdde5c6d42325595c1fb640837776650b638a91fa7d7ae991ce",
        "sha256:3d72bd34a064a968f6838bfb98e4b4716bf663a08913ece1c392ba2e154de6aa",
    ),
    "release/promotion_decisions/hydrology/kansas-watersheds-v1.json": (
        "sha256:8150d69e7febc85fcf5eadfaa4ebc6dc4a8887f5de989baafd1aa2eaa1a9dda2",
        "sha256:997a4e53ec1a468e953dcf99119f78d8b0ad95177765fa5c38ace099551a2dc3",
    ),
    "release/promotion_decisions/settlements-infrastructure/kansas-county-age-v1.json": (
        "sha256:c284d30113f07cf15f2c0c3c2ffe67284cf86b13893815803490676246fed2b7",
        "sha256:d106cb6e4d18bb98071ff05013ec0b8923b644c1b4526db8d7ed9213ca55fda5",
    ),
    "release/promotion_decisions/settlements-infrastructure/kansas-county-health-insurance-v1.json": (
        "sha256:62ef0a7c7d38b1f5221bd050a5c6aa4cd41dc2b8d7e75fefa276c1a8720e031b",
        "sha256:51b56efeb832df64619d342b77dd73f5445a8b2474439847614f8150be491f32",
    ),
    "release/promotion_decisions/settlements-infrastructure/kansas-county-history-v1.json": (
        "sha256:af20f31e935cd5727bdbeaa1e46f9df35dc2a6211db9a57a49f0881beb33e812",
        "sha256:376ccb3998de4348333a1b55bab0e434a2929bd1465225462b716e4ccdd8d237",
    ),
    "release/promotion_decisions/settlements-infrastructure/kansas-county-housing-permits-v1.json": (
        "sha256:2d27a2298750e97c5be6b453b700d3121cc8bc0119d25ad95a57d9a85db103d0",
        "sha256:b8820ab19888df38000565b28d7950f530e2d8ff21ff58166dba8a27fbee6a47",
    ),
    "release/promotion_decisions/settlements-infrastructure/kansas-county-income-v1.json": (
        "sha256:1f6c091f4128f378f1b919a70d4d2f05012ff1a9c12d18f3843b3346dd0aa291",
        "sha256:6682049a433c9dc620d47371d0737a5d08239c5466a1e349bac85984a4434465",
    ),
    "release/promotion_decisions/settlements-infrastructure/kansas-county-jobs-v1.json": (
        "sha256:a48ce9dc66c43f98fcf57a97fc51876ffc2888d2a023d0697eef7a33735c287c",
        "sha256:6b3ae223f391ac3cf768c4cf16894bc738660f0eaaebca80790d12f8d62f601a",
    ),
    "release/promotion_decisions/settlements-infrastructure/kansas-county-population-estimates-v1.json": (
        "sha256:532f2e242cd2d935769e4db4d9df6a3dc1b8e94d81fc1f344827a2b57286fff8",
        "sha256:dae71523ff4013789aff6542e769c39ce2be77cb4138cfef84a41371f75dcf78",
    ),
    "release/promotion_decisions/settlements-infrastructure/kansas-places-v1.json": (
        "sha256:a3358e475c5a65e5eb85e9eb6b2fce4ff3e5b9b8352ecaccbdcf3066d6f12bec",
        "sha256:51621ca8ec450d92116dd5ec3427d48be0aa39c1dafd19226964630bb7d8825b",
    ),
}


# Inventory placeholders kept by owner decision (docs/registers/removed-placeholders.md).
# Pinned by digest, so any change to their bytes makes them undeclared files again.
KNOWN_PLACEHOLDERS = {
    "data/published/layers/settlements-infrastructure/mission_sites.layer.yaml": "sha256:cb6fbcaebf1591e76ba181b26b1e4de278f816ee56ee1989cf4f39ea48eade98",
}


def unreleased_published_files(root: Path = ROOT) -> list[str]:
    """Files under data/published/ that no published manifest declares.

    README.md and .gitkeep files are lane guidance, not released bytes. Every
    other file must be an artifact of some ``*.published.json`` manifest, so
    nothing can sit in data/published/ without checksums, rights, lineage and
    an owner approval.
    """
    declared: set[str] = set()
    for path in published_manifests(root):
        manifest = _read_json(path) or {}
        for item in manifest.get("artifacts") or []:
            if isinstance(item, Mapping) and isinstance(item.get("artifact_ref"), str):
                declared.add(item["artifact_ref"])
    published = root / "data/published"
    if not published.is_dir():
        return []
    found = []
    for path in sorted(published.rglob("*")):
        if path.is_dir() or path.name in {"README.md", ".gitkeep"}:
            continue
        ref = path.relative_to(root).as_posix()
        if KNOWN_PLACEHOLDERS.get(ref) == sha256_file(path):
            continue
        if ref not in declared:
            found.append(ref)
    return found


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("files", nargs="*", type=Path)
    parser.add_argument(
        "--all", action="store_true", help="validate every release/manifests/*/*.published.json"
    )
    args = parser.parse_args(argv)
    files = list(args.files) + (published_manifests() if args.all else [])
    if not files:
        parser.error("provide manifest files or --all")
    ok = True
    for path in files:
        result = validate_record(path)
        try:
            label = path.resolve().relative_to(ROOT.resolve()).as_posix()
        except ValueError:
            label = path.name
        print(serialize(label, result))
        ok = ok and result.ok
    if args.all:
        orphans = unreleased_published_files()
        findings = tuple(Finding("UNDECLARED_PUBLISHED_FILE", "/" + ref) for ref in orphans)
        result = ValidationResult("FAIL" if findings else "PASS", findings)
        print(serialize("data/published", result))
        ok = ok and result.ok
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
