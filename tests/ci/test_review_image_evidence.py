"""Exercise image/SBOM/source binding using synthetic files and disposable Git.

No container or scanner runs locally. The workflow shell uses a fake Docker
executable; real image and Trivy behavior must still pass in GitHub CI.
"""
from __future__ import annotations

import base64
import copy
import gzip
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys

import pytest
import yaml


ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location(
    "review_image_evidence", ROOT / "tools/ci/collect_review_image_evidence.py")
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)
IMAGE_ID = "sha256:" + "a" * 64
OTHER_ID = "sha256:" + "b" * 64


def run_git(root, *args):
    return subprocess.run(["git", "-C", str(root), *args], check=True,
                          capture_output=True, text=True).stdout.strip()


@pytest.fixture
def packet(tmp_path):
    root = tmp_path / "source"
    root.mkdir()
    run_git(root, "init", "--quiet")
    for name in MODULE.SOURCE_PATHS:
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes((ROOT / name).read_bytes())
    run_git(root, "add", ".")
    run_git(root, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
            "-c", "commit.gpgsign=false", "commit", "--quiet", "-m", "Synthetic inputs")
    evidence = tmp_path / "evidence"
    evidence.mkdir()
    (evidence / "image-id.txt").write_text(IMAGE_ID + "\n")
    sbom = {
        "bomFormat": "CycloneDX", "specVersion": "1.6",
        "metadata": {
            "component": {"type": "container", "properties": [
                {"name": "aquasecurity:trivy:ImageID", "value": IMAGE_ID}]},
            "tools": {"components": [{"name": "trivy", "version": MODULE.TRIVY_VERSION}]},
        },
        "components": [{"type": "library", "name": "synthetic-package", "version": "1"}],
    }
    (evidence / "sbom.cdx.json").write_text(json.dumps(sbom))
    inspection = tmp_path / "inspection.json"
    inspection.write_text(json.dumps([{"Id": IMAGE_ID, "Os": "linux", "Architecture": "amd64",
                                       "Config": {"Env": ["DO_NOT_COPY=synthetic-private-value"]}}]))
    env = {"GITHUB_REPOSITORY": "bartytime4life/Kansas-Frontier-Matrix",
           "GITHUB_SHA": run_git(root, "rev-parse", "HEAD"),
           "GITHUB_RUN_ID": "1234", "GITHUB_RUN_ATTEMPT": "2",
           "GITHUB_EVENT_NAME": "pull_request"}
    return root, evidence, inspection, env


@pytest.mark.parametrize("outcome", ["success", "failure", "cancelled", "skipped"])
def test_binds_exact_bytes_and_keeps_negative_scan_outcome(packet, outcome):
    root, evidence, inspection, env = packet
    report = MODULE.collect(root, evidence, inspection, outcome, env)
    assert report["scan"]["reported_step_outcome"] == outcome
    assert report["image"]["id"] == IMAGE_ID
    assert report["source"]["commit"] == env["GITHUB_SHA"]
    assert report["source"]["tree"] == run_git(root, "rev-parse", "HEAD^{tree}")
    for name, expected in report["source"]["sha256"].items():
        assert expected == "sha256:" + hashlib.sha256((root / name).read_bytes()).hexdigest()
    assert not any(report["acceptance"].values())
    assert "synthetic-private-value" not in (evidence / "image-evidence.json").read_text()
    for line in (evidence / "SHA256SUMS").read_text().splitlines():
        expected, name = line.split("  ")
        assert hashlib.sha256((evidence / name).read_bytes()).hexdigest() == expected


@pytest.mark.parametrize("present,value", [(False, None), (True, None), (True, [])],
                         ids=["absent", "null", "empty"])
def test_inventory_accepts_empty_optional_vulnerability_field(packet, present, value):
    root, evidence, inspection, env = packet
    path = evidence / "sbom.cdx.json"
    sbom = json.loads(path.read_text())
    if present:
        sbom["vulnerabilities"] = value
    path.write_text(json.dumps(sbom))
    assert MODULE.collect(root, evidence, inspection, "success", env)["sbom"]["components"] == 1


@pytest.mark.parametrize("mutation", [
    "other_inspected_image", "multiple_images", "other_sbom_subject", "duplicate_subject",
    "missing_subject", "wrong_tool", "empty_inventory", "vulnerability_report",
    "duplicate_json", "changed_source", "wrong_commit", "wrong_repository",
    "symlink_input", "extra_output", "invalid_image_id",
])
def test_rejects_mismatched_or_incomplete_packet_before_writing(packet, mutation):
    root, evidence, inspection, env = packet
    sbom_path = evidence / "sbom.cdx.json"
    sbom = json.loads(sbom_path.read_text())
    properties = sbom["metadata"]["component"]["properties"]
    if mutation == "other_inspected_image":
        inspection.write_text(json.dumps([{"Id": OTHER_ID}]))
    elif mutation == "multiple_images":
        inspection.write_text(json.dumps([{"Id": IMAGE_ID}, {"Id": IMAGE_ID}]))
    elif mutation == "other_sbom_subject":
        properties[0]["value"] = OTHER_ID
    elif mutation == "duplicate_subject":
        properties.append(copy.deepcopy(properties[0]))
    elif mutation == "missing_subject":
        properties.clear()
    elif mutation == "wrong_tool":
        sbom["metadata"]["tools"]["components"][0]["version"] = "0.72.0"
    elif mutation == "empty_inventory":
        sbom["components"] = []
    elif mutation == "vulnerability_report":
        sbom["vulnerabilities"] = [{"id": "CVE-SYNTHETIC"}]
    elif mutation == "changed_source":
        (root / "infra/docker/Dockerfile.governed-api").write_text("changed after checkout\n")
    elif mutation == "wrong_commit":
        env["GITHUB_SHA"] = "f" * 40
    elif mutation == "wrong_repository":
        env["GITHUB_REPOSITORY"] = "someone/else"
    elif mutation == "extra_output":
        (evidence / "unexpected.txt").write_text("must not be uploaded")
    elif mutation == "invalid_image_id":
        (evidence / "image-id.txt").write_text("mutable:tag")
    sbom_path.write_text(json.dumps(sbom))
    if mutation == "duplicate_json":
        sbom_path.write_text('{"bomFormat":"other",' + sbom_path.read_text()[1:])
    if mutation == "symlink_input":
        target = evidence.parent / "redirected.json"
        sbom_path.rename(target)
        sbom_path.symlink_to(target)
    with pytest.raises(MODULE.EvidenceError):
        MODULE.collect(root, evidence, inspection, "success", env)
    assert not (evidence / "image-evidence.json").exists()
    assert not (evidence / "SHA256SUMS").exists()


def test_log_transport_replays_all_four_files(packet, monkeypatch, capsys):
    root, evidence, inspection, env = packet
    for key, value in env.items():
        monkeypatch.setenv(key, value)
    assert MODULE.main(["--repo-root", str(root), "--evidence-dir", str(evidence),
                        "--image-inspect", str(inspection), "--scan-outcome", "failure",
                        "--emit-log-bundle"]) == 0
    log = capsys.readouterr().out
    encoded = log.split("KFM_REVIEW_IMAGE_EVIDENCE_BEGIN\n")[1].split(
        "KFM_REVIEW_IMAGE_EVIDENCE_END")[0]
    retained = json.loads(gzip.decompress(base64.b64decode(encoded)))
    assert set(retained) == {"image-id.txt", "sbom.cdx.json", "image-evidence.json", "SHA256SUMS"}
    assert all(content.encode() == (evidence / name).read_bytes()
               for name, content in retained.items())
    assert "synthetic-private-value" not in log
    assert MODULE.main(["--repo-root", str(root), "--evidence-dir", str(evidence),
                        "--image-inspect", str(inspection), "--scan-outcome", "success"]) == 1


def workflow():
    return yaml.safe_load((ROOT / ".github/workflows/security.yml").read_text())


def test_workflow_binds_both_scans_and_preserves_failure_gates():
    document = workflow()
    assert document["permissions"] == {"contents": "read"}
    job = document["jobs"]["container-scan"]
    by_id = {s["id"]: s for s in job["steps"] if "id" in s}
    scan, sbom, collect = (by_id[n] for n in ("scan-image", "image-sbom", "image-evidence"))
    for step in (scan, sbom):
        assert step["with"]["image-ref"] == "${{ steps.build-image.outputs.image_id }}"
        assert step["with"]["version"] == "v" + MODULE.TRIVY_VERSION
        assert step["env"]["TRIVY_IMAGE_SRC"] == "docker"
    for key, value in MODULE.SCAN_SCOPE.items():
        assert scan["with"][key] == value
    assert "scanners" not in sbom["with"]
    assert sbom["with"]["format"] == "cyclonedx"
    assert sbom["if"] == "${{ !cancelled() && steps.build-image.outcome == 'success' }}"
    assert collect["if"] == "${{ !cancelled() && steps.image-sbom.outcome == 'success' }}"
    assert collect["env"]["SCAN_OUTCOME"] == "${{ steps.scan-image.outcome }}"
    assert "continue-on-error" not in job
    assert all("continue-on-error" not in step for step in job["steps"])
    upload = next(s for s in job["steps"] if s["name"] == "Retain bounded image diagnostics")
    assert upload["if"] == "${{ !cancelled() && steps.image-evidence.outcome == 'success' }}"
    assert len(upload["with"]["path"].splitlines()) == 4
    assert "inspect.json" not in upload["with"]["path"]
    assert upload["with"]["if-no-files-found"] == "error"
    assert document["jobs"]["security-result"]["if"] == "always()"
    assert "container-scan" in document["jobs"]["security-result"]["needs"]


@pytest.mark.parametrize("outcome", ["success", "failure", "cancelled", "skipped"])
def test_actual_security_summary_does_not_clear_a_negative_container_result(tmp_path, outcome):
    step = workflow()["jobs"]["security-result"]["steps"][0]
    summary = tmp_path / "summary.md"
    env = dict(os.environ, GITHUB_STEP_SUMMARY=str(summary), EVENT_NAME="pull_request",
               DEPENDENCY_REVIEW_RESULT="success", REPOSITORY_SCAN_RESULT="success",
               CONTAINER_SCAN_RESULT=outcome, SCORECARD_RESULT="skipped")
    result = subprocess.run(["bash", "-e", "-o", "pipefail", "-c", step["run"]],
                            env=env, capture_output=True, text=True, timeout=5)
    assert (result.returncode == 0) is (outcome == "success")
    assert f"Container scan: {outcome}" in summary.read_text()


@pytest.mark.parametrize("status, image_id, expected", [(0, IMAGE_ID, True),
                                                       (7, IMAGE_ID, False),
                                                       (0, "mutable:tag", False)])
def test_build_shell_rejects_failed_build_or_non_digest_output(tmp_path, status, image_id, expected):
    step = next(s for s in workflow()["jobs"]["container-scan"]["steps"]
                if s.get("id") == "build-image")
    binary = tmp_path / "bin"
    binary.mkdir()
    fake = binary / "docker"
    fake.write_text(f"#!{sys.executable}\n" +
                    "import os, pathlib, sys\n"
                    "args=sys.argv[1:]\n"
                    "assert args[0] == 'build'\n"
                    "if int(os.environ['FAKE_EXIT']): sys.exit(int(os.environ['FAKE_EXIT']))\n"
                    "pathlib.Path(args[args.index('--iidfile')+1]).write_text(os.environ['FAKE_ID'])\n")
    fake.chmod(0o700)
    output = tmp_path / "outputs"
    env = dict(os.environ, PATH=str(binary) + os.pathsep + os.environ["PATH"],
               RUNNER_TEMP=str(tmp_path), GITHUB_OUTPUT=str(output),
               DOCKERFILE="unused-fixture", IMAGE="fixture:tag",
               FAKE_EXIT=str(status), FAKE_ID=image_id)
    result = subprocess.run(["bash", "-e", "-o", "pipefail", "-c", step["run"]],
                            cwd=tmp_path, env=env, capture_output=True, text=True, timeout=10)
    assert (result.returncode == 0) is expected
    assert output.exists() is expected
    if expected:
        assert output.read_text() == f"image_id={IMAGE_ID}\n"
