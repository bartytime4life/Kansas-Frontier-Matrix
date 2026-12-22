#!/usr/bin/env python3
"""Release a promoted dataset into data/published/ (ADR-0052).

Owner-run. Given a CANDIDATE ReleaseManifest whose promotion the project owner
approved, this copies the candidate's DATASET and REPORT files, byte for byte,
into ``data/published/<domain>/<dataset>/<version>/``, writes a
``sha256sums.txt`` beside them, and writes a published manifest
``release/manifests/<domain>/<dataset>-<version>.published.json`` that
supersedes the candidate. The published manifest is then checked with
``tools/validators/release/validate_published_release.py``; if that check
fails, nothing is left behind.

The tool refuses to run if any candidate file no longer matches its digest, if
the candidate is not approved for rights and public-safe, or if no APPROVE
promotion decision points at the candidate. Files already published are never
rewritten: a second run must produce identical bytes, otherwise it stops.
Nothing here fetches data, evaluates policy, signs anything, or activates a
serving store.

Example::

    python tools/release/publish_release.py \\
        release/manifests/settlements-infrastructure/kansas-county-history-v1.json \\
        --released-at 2026-12-22T00:00:00Z \\
        --license "CC-BY-NC-SA-2.5 (county boundaries); census figures carry no added terms"
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import re
import shutil
import sys
import tempfile
from pathlib import Path
from typing import Any, Mapping, Sequence

ROOT = Path(__file__).resolve().parents[2]
COPIED_ROLES = ("DATASET", "REPORT")
PROOF_NAME = "sha256sums.txt"
RELEASE_ID = re.compile(r"^release:([a-z0-9-]+):([a-z0-9][a-z0-9-]*):([A-Za-z0-9._-]+)$")
GOVERNANCE = {
    "references_resolved": True,
    "artifacts_verified": True,
    "policy_evaluated": False,
    "review_authenticated": False,
    "signatures_verified": False,
    "promotion_authorized": True,
    "release_authorized": True,
    "publication_authorized": True,
    "public_use_allowed": True,
}


def _load_validator():
    path = ROOT / "tools/validators/release/validate_published_release.py"
    spec = importlib.util.spec_from_file_location("_kfm_validate_published_release", path)
    if spec is None or spec.loader is None:
        raise ImportError(path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


class ReleaseError(RuntimeError):
    pass


def _rel(root: Path, path: Path) -> str:
    return path.resolve().relative_to(root.resolve()).as_posix()


def build_release(
    candidate_path: Path,
    *,
    released_at: str,
    license_text: str,
    root: Path = ROOT,
) -> dict[str, Any]:
    """Copy the promoted bytes and write the published manifest. Returns the manifest."""
    validator = _load_validator()
    candidate_path = candidate_path if candidate_path.is_absolute() else root / candidate_path
    candidate_ref = _rel(root, candidate_path)
    candidate = json.loads(candidate_path.read_text(encoding="utf-8"))

    match = RELEASE_ID.match(str(candidate.get("release_id", "")))
    if not match:
        raise ReleaseError(f"unexpected release_id {candidate.get('release_id')!r}")
    domain, dataset, version = match.groups()
    if candidate.get("lifecycle_state") != "CANDIDATE":
        raise ReleaseError("the input manifest is not a CANDIDATE")
    scope = candidate.get("release_scope") or {}
    if scope.get("rights_status") != "APPROVED":
        raise ReleaseError("rights are not APPROVED in the candidate manifest")
    if scope.get("sensitivity_status") != "PUBLIC_SAFE":
        raise ReleaseError("the candidate is not PUBLIC_SAFE")

    approvals = []
    for ref in candidate.get("promotion_decision_refs") or []:
        decision_path = root / ref
        if decision_path.is_file():
            decision = json.loads(decision_path.read_text(encoding="utf-8"))
            if decision.get("decision") == "APPROVE" and decision.get("evidence_ref") == candidate_ref:
                approvals.append(ref)
    if not approvals:
        raise ReleaseError("no APPROVE promotion decision points at this candidate")

    published_root = f"data/published/{domain}/{dataset}/{version}"
    out_dir = root / published_root
    manifest_path = root / "release/manifests" / domain / f"{dataset}-{version}.published.json"

    copies: list[tuple[Path, Path, Mapping[str, Any]]] = []
    evidence: list[Mapping[str, Any]] = []
    for item in candidate.get("artifacts") or []:
        source = root / item["artifact_ref"]
        if not source.is_file() or validator.sha256_file(source) != item["digest"]:
            raise ReleaseError(f"{item['artifact_ref']} does not match its candidate digest")
        if item["role"] in COPIED_ROLES:
            copies.append((source, out_dir / source.name, item))
        elif item["role"] == "EVIDENCE_BUNDLE":
            evidence.append(item)
    if not any(item["role"] == "DATASET" for _, _, item in copies):
        raise ReleaseError("the candidate lists no DATASET artifact")
    names = [target.name for _, target, _ in copies]
    if len(names) != len(set(names)) or PROOF_NAME in names:
        raise ReleaseError("released file names collide")

    sums = "".join(
        f"{item['digest'].removeprefix('sha256:')}  {target.name}\n"
        for _, target, item in sorted(copies, key=lambda entry: entry[1].name)
    ).encode("utf-8")

    artifacts = [
        {
            "artifact_ref": f"{published_root}/{target.name}",
            "digest": item["digest"],
            "media_type": item["media_type"],
            "role": item["role"],
        }
        for _, target, item in copies
    ]
    proof_digest = "sha256:" + hashlib.sha256(sums).hexdigest()
    artifacts.append(
        {
            "artifact_ref": f"{published_root}/{PROOF_NAME}",
            "digest": proof_digest,
            "media_type": "text/plain",
            "role": "PROOF",
        }
    )
    artifacts.extend(dict(item) for item in evidence)
    artifacts.sort(key=lambda item: item["artifact_ref"])

    lineage = candidate.get("lineage") or {}
    provenance = candidate.get("provenance") or {}
    manifest: dict[str, Any] = {
        "object_type": "ReleaseManifest",
        "schema_version": "1.0.0",
        "profile_status": "ACTIVE",
        "execution_mode": "VERIFIED_BYTES",
        "id": "",
        "spec_hash": "",
        "release_id": candidate["release_id"],
        "release_version": candidate["release_version"],
        "title": candidate["title"],
        "lifecycle_state": "PUBLISHED",
        "release_state": "RELEASED",
        "artifact_count": len(artifacts),
        "artifacts": artifacts,
        "source_descriptor_refs": sorted(set(candidate.get("source_descriptor_refs") or [])),
        "evidence_bundle_refs": sorted(set(candidate.get("evidence_bundle_refs") or [])),
        "policy_decision_refs": sorted(set(candidate.get("policy_decision_refs") or [])),
        "promotion_decision_refs": sorted(set(approvals)),
        "review_record_refs": sorted(set(candidate.get("review_record_refs") or [])),
        "catalog_refs": sorted(set(candidate.get("catalog_refs") or [])),
        "proof_refs": [f"{published_root}/{PROOF_NAME}"],
        "receipt_refs": sorted(set(candidate.get("receipt_refs") or [])),
        "attestation_refs": sorted(set(candidate.get("attestation_refs") or [])),
        "release_scope": {
            "audience": "PUBLIC",
            "rights_status": "APPROVED",
            "sensitivity_status": "PUBLIC_SAFE",
            "generalized": bool(scope.get("generalized", False)),
            "transform_receipt_refs": sorted(set(scope.get("transform_receipt_refs") or [])),
            "license": license_text,
            "published_root": published_root,
        },
        "temporal": {
            "assembled_at": (candidate.get("temporal") or {}).get("assembled_at"),
            "released_at": released_at,
            "effective_from": (candidate.get("temporal") or {}).get("effective_from"),
            "effective_to": (candidate.get("temporal") or {}).get("effective_to"),
        },
        "lineage": {
            "previous_release_manifest_ref": candidate_ref,
            "previous_release_manifest_spec_hash": candidate.get("spec_hash"),
            "correction_refs": [],
            "withdrawal_ref": None,
            "rollback_ref": lineage.get("rollback_ref"),
        },
        "provenance": {
            "run_receipt_ref": provenance.get("run_receipt_ref"),
            "release_tool_ref": "tools/release/publish_release.py",
            "validator_implementation_ref": "tools/validators/release/validate_published_release.py",
        },
        "governance": dict(GOVERNANCE),
    }
    candidate_module = validator._CANDIDATE
    manifest["spec_hash"] = candidate_module.compute_manifest_spec_hash(manifest)
    manifest["id"] = candidate_module.compute_manifest_id(manifest)
    manifest_bytes = (json.dumps(manifest, indent=2, ensure_ascii=False) + "\n").encode("utf-8")

    planned: list[tuple[Path, bytes | Path]] = [(target, source) for source, target, _ in copies]
    planned.append((out_dir / PROOF_NAME, sums))
    planned.append((manifest_path, manifest_bytes))
    for target, content in planned:
        if target.exists():
            existing = target.read_bytes()
            wanted = content.read_bytes() if isinstance(content, Path) else content
            if existing != wanted:
                raise ReleaseError(f"{_rel(root, target)} already exists with different bytes")

    written: list[Path] = []
    try:
        for target, content in planned:
            if target.exists():
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as handle:
                temp = Path(handle.name)
            if isinstance(content, Path):
                shutil.copyfile(content, temp)
            else:
                temp.write_bytes(content)
            temp.replace(target)
            written.append(target)
        result = validator.validate_manifest(manifest, root)
        if not result.ok:
            codes = ", ".join(f"{item.code} {item.path}" for item in result.findings)
            raise ReleaseError(f"published manifest failed validation: {codes}")
    except BaseException:
        for path in written:
            path.unlink(missing_ok=True)
        raise
    return manifest


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("candidate", type=Path, help="CANDIDATE manifest under release/manifests/")
    parser.add_argument("--released-at", required=True, help="release time, ISO 8601 UTC (…Z)")
    parser.add_argument("--license", required=True, dest="license_text", help="license terms as published")
    args = parser.parse_args(argv)
    try:
        manifest = build_release(
            args.candidate, released_at=args.released_at, license_text=args.license_text
        )
    except (ReleaseError, OSError, KeyError, json.JSONDecodeError) as exc:
        print(f"release refused: {exc}", file=sys.stderr)
        return 1
    print(json.dumps({"id": manifest["id"], "published_root": manifest["release_scope"]["published_root"], "outcome": "RELEASED"}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
