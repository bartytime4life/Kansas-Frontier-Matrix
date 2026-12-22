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
* every local reference resolves to a file (URLs are left unresolved);
* the owner promotion decision says APPROVE and points at the candidate
  manifest that this release supersedes;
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
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable, Mapping, Sequence

from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parents[3]
SCHEMA = ROOT / "schemas/contracts/v1/release/published_release_manifest.schema.json"
SCOPE = "release-manifest-published-v1"
PROOF_NAME = "sha256sums.txt"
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
}


def _load_candidate_module():
    path = ROOT / "tools/validators/release/validate_release_manifest.py"
    spec = importlib.util.spec_from_file_location("_kfm_validate_release_manifest", path)
    if spec is None or spec.loader is None:
        raise ImportError(path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


_CANDIDATE = _load_candidate_module()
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
    except (OSError, ValueError):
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
    except (OSError, UnicodeError, json.JSONDecodeError, ValueError, RecursionError):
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
    if proof_ref not in (manifest.get("proof_refs") or []) or PROOF_NAME not in released:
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
        promoted = sorted(
            item.get("digest")
            for item in previous.get("artifacts") or []
            if isinstance(item, Mapping) and item.get("role") == "DATASET"
        )
        published = sorted(
            item.get("digest") for item in artifacts if item.get("role") == "DATASET"
        )
        if not promoted or promoted != published:
            findings.add(Finding("RELEASED_BYTES_NOT_PROMOTED_BYTES", "/artifacts"))

    decisions = []
    for ref in manifest.get("promotion_decision_refs") or []:
        path = _local_path(root, ref)
        decision = _read_json(path) if _regular_file(path) else None
        if decision is not None:
            decisions.append(decision)
    approving = [
        decision
        for decision in decisions
        if decision.get("decision") == "APPROVE"
        and decision.get("evidence_ref") == previous_ref
    ]
    if not approving:
        findings.add(Finding("PROMOTION_APPROVAL_MISSING", "/promotion_decision_refs"))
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
