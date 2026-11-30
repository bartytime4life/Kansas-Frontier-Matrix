#!/usr/bin/env python3
"""Bind one payload-free review image to its SBOM and checked-out source bytes.

This packages unsigned CI diagnostics. It does not authenticate the runner,
clear licenses, verify signatures, or establish application/release readiness.
"""
from __future__ import annotations

import argparse
import base64
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys


TRIVY_VERSION = "0.73.0"
SOURCE_PATHS = (
    ".github/workflows/security.yml",
    "infra/docker/.dockerignore",
    "infra/docker/Dockerfile.governed-api",
    "infra/docker/governed-api-requirements.lock",
    "tools/ci/collect_review_image_evidence.py",
)
SCAN_SCOPE = {
    "scanners": "vuln,secret",
    "vuln-type": "os,library",
    "severity": "HIGH,CRITICAL",
    "ignore-unfixed": True,
    "exit-code": "1",
}
DIGEST = re.compile(r"sha256:[0-9a-f]{64}\Z")


class EvidenceError(ValueError):
    pass


def read_regular(path: Path) -> bytes:
    if path.resolve() != path.absolute() or not path.is_file():
        raise EvidenceError("evidence input must be a regular, unredirected file")
    if path.stat().st_size > 20 * 1024 * 1024:
        raise EvidenceError("review-image input exceeds the 20 MiB diagnostic limit")
    return path.read_bytes()


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise EvidenceError("duplicate JSON key")
        result[key] = value
    return result


def digest(data: bytes) -> str:
    return "sha256:" + hashlib.sha256(data).hexdigest()


def git(root: Path, *args: str) -> bytes:
    return subprocess.run(
        ["git", "-C", str(root), *args], check=True, capture_output=True,
        timeout=30,
    ).stdout


def collect(root: Path, evidence: Path, inspect_path: Path, scan_outcome: str,
            environ: dict[str, str]) -> dict:
    root = root.resolve()
    evidence = evidence.absolute()
    if evidence.resolve() != evidence or not evidence.is_dir():
        raise EvidenceError("evidence directory must be an existing unredirected directory")
    if evidence == root or root in evidence.parents:
        raise EvidenceError("generated diagnostics must stay outside the source checkout")
    if set(p.name for p in evidence.iterdir()) != {"image-id.txt", "sbom.cdx.json"}:
        raise EvidenceError("evidence directory must contain only the two expected inputs")
    if scan_outcome not in {"success", "failure", "cancelled", "skipped"}:
        raise EvidenceError("unknown scan outcome")

    image_bytes = read_regular(evidence / "image-id.txt")
    image_id = image_bytes.decode("ascii").strip()
    if not DIGEST.fullmatch(image_id):
        raise EvidenceError("invalid built-image ID")
    inspection = json.loads(read_regular(inspect_path), object_pairs_hook=unique_object)
    if not isinstance(inspection, list) or len(inspection) != 1:
        raise EvidenceError("expected exactly one inspected image")
    image = inspection[0]
    if image.get("Id") != image_id:
        raise EvidenceError("inspected image does not match the built-image ID")
    if not all(isinstance(image.get(k), str) and image[k] for k in ("Os", "Architecture")):
        raise EvidenceError("image platform is missing")

    sbom_bytes = read_regular(evidence / "sbom.cdx.json")
    sbom = json.loads(sbom_bytes, object_pairs_hook=unique_object)
    if sbom.get("bomFormat") != "CycloneDX":
        raise EvidenceError("expected a CycloneDX inventory")
    component = sbom.get("metadata", {}).get("component", {})
    image_ids = [p.get("value") for p in component.get("properties", [])
                 if p.get("name") == "aquasecurity:trivy:ImageID"]
    if component.get("type") != "container" or image_ids != [image_id]:
        raise EvidenceError("SBOM subject does not uniquely match the built image")
    tool_components = sbom.get("metadata", {}).get("tools", {}).get("components", [])
    versions = [t.get("version") for t in tool_components if t.get("name") == "trivy"]
    if versions != [TRIVY_VERSION]:
        raise EvidenceError("SBOM generator does not match the pinned Trivy version")
    components = sbom.get("components")
    if not isinstance(components, list) or not components:
        raise EvidenceError("SBOM package inventory is empty")
    # This lane retains inventory only. Scanner findings stay in their owning job.
    # CycloneDX writers may serialize an unused optional field as null or [].
    if sbom.get("vulnerabilities") not in (None, []):
        raise EvidenceError("expected inventory-only SBOM, not a vulnerability report")

    if Path(git(root, "rev-parse", "--show-toplevel").decode().strip()) != root:
        raise EvidenceError("source root is not the repository root")
    commit = git(root, "rev-parse", "HEAD").decode().strip()
    tree = git(root, "rev-parse", "HEAD^{tree}").decode().strip()
    if environ.get("GITHUB_SHA") != commit:
        raise EvidenceError("checked-out commit differs from the triggering GitHub SHA")
    for key in ("GITHUB_RUN_ID", "GITHUB_RUN_ATTEMPT"):
        if not re.fullmatch(r"[1-9][0-9]*", environ.get(key, "")):
            raise EvidenceError("missing or invalid GitHub run identity")
    if environ.get("GITHUB_REPOSITORY") != "bartytime4life/Kansas-Frontier-Matrix":
        raise EvidenceError("unexpected repository identity")
    source_hashes = {}
    for name in SOURCE_PATHS:
        content = read_regular(root / name)
        if content != git(root, "show", f"HEAD:{name}"):
            raise EvidenceError("source input differs from its committed bytes")
        source_hashes[name] = digest(content)

    report = {
        "purpose": "unsigned payload-free review-image diagnostics",
        "source": {"repository": environ["GITHUB_REPOSITORY"],
                   "commit": commit, "tree": tree, "sha256": source_hashes},
        "execution": {"run_id": environ["GITHUB_RUN_ID"],
                      "run_attempt": environ["GITHUB_RUN_ATTEMPT"],
                      "event": environ.get("GITHUB_EVENT_NAME", "unknown")},
        "image": {"id": image_id, "os": image["Os"],
                  "architecture": image["Architecture"]},
        "sbom": {"path": "sbom.cdx.json", "sha256": digest(sbom_bytes),
                 "bytes": len(sbom_bytes), "components": len(components),
                 "generator": "Trivy", "version": TRIVY_VERSION},
        "scan": {"reported_step_outcome": scan_outcome,
                 "declared_scope": SCAN_SCOPE,
                 "verification": "cross-check the native job and step result"},
        "acceptance": {"application_runtime_verified": False, "license_clearance": False,
                       "signature_verified": False, "runner_authenticated": False,
                       "release_authorized": False, "deployment_authorized": False},
    }
    report_bytes = (json.dumps(report, indent=2, sort_keys=True) + "\n").encode()
    outputs = {"image-id.txt": image_bytes, "sbom.cdx.json": sbom_bytes,
               "image-evidence.json": report_bytes}
    sums = "".join(f"{hashlib.sha256(data).hexdigest()}  {name}\n"
                   for name, data in sorted(outputs.items()))
    with (evidence / "image-evidence.json").open("xb") as stream:
        stream.write(report_bytes)
    with (evidence / "SHA256SUMS").open("x", encoding="ascii") as stream:
        stream.write(sums)
    return report


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo-root", type=Path, default=Path.cwd())
    parser.add_argument("--evidence-dir", type=Path, required=True)
    parser.add_argument("--image-inspect", type=Path, required=True)
    parser.add_argument("--scan-outcome", required=True)
    parser.add_argument("--emit-log-bundle", action="store_true")
    args = parser.parse_args(argv)
    try:
        report = collect(args.repo_root, args.evidence_dir, args.image_inspect,
                         args.scan_outcome, dict(os.environ))
        print(json.dumps(report, sort_keys=True))
        if args.emit_log_bundle:
            packet = {p.name: read_regular(p).decode("utf-8")
                      for p in sorted(args.evidence_dir.iterdir())}
            encoded = base64.b64encode(gzip.compress(
                json.dumps(packet, sort_keys=True).encode(), mtime=0)).decode("ascii")
            print("KFM_REVIEW_IMAGE_EVIDENCE_BEGIN")
            for start in range(0, len(encoded), 120):
                print(encoded[start:start + 120])
            print("KFM_REVIEW_IMAGE_EVIDENCE_END")
    except (EvidenceError, OSError, UnicodeError, ValueError, TypeError, KeyError, RecursionError,
            AttributeError, subprocess.SubprocessError) as error:
        detail = str(error) if isinstance(error, EvidenceError) else type(error).__name__
        print(f"REVIEW_IMAGE_EVIDENCE_INVALID: {detail}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
