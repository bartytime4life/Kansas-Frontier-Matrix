"""Exercise exclusive input selection across the legacy evidence CLIs.

These process-level checks cover the twelve entrypoints listed below. They do
not establish source, evidence, policy, review or operational acceptance.
"""
from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[3]
PROFILES = (
    "clustering_output_role_assessment",
    "corroboration_role_assessment",
    "distribution_coverage_assessment",
    "drone_capture_authorization_metadata",
    "historic_map_scan_lineage_assessment",
    "hyperparameter_tuning_receipt",
    "measurement_scale_operation_assessment",
    "non_container_provenance_predicate_profile",
    "paleoenvironmental_proxy_provenance",
    "source_conflict_influence_assessment",
    "spatial_transform_receipt",
    "temporal_support_assessment",
)
INPUT_ERROR_TWO = {
    "drone_capture_authorization_metadata",
    "historic_map_scan_lineage_assessment",
}


def run_cli(profile: str, *arguments: str) -> subprocess.CompletedProcess[str]:
    environment = dict(
        os.environ,
        KFM_NO_NETWORK="1",
        PYTHONDONTWRITEBYTECODE="1",
        PYTHONHASHSEED="0",
        PYTHONUNBUFFERED="1",
        TZ="UTC",
    )
    return subprocess.run(
        [sys.executable, str(REPO_ROOT / "tools/validators/evidence" / f"validate_{profile}.py"), *arguments],
        cwd=REPO_ROOT,
        env=environment,
        capture_output=True,
        text=True,
        timeout=30,
    )


def input_path(tmp_path: Path, input_kind: str) -> Path:
    path = tmp_path / "SYNTHETIC_PRIVATE_PATH.json"
    if input_kind == "malformed":
        path.write_text('{"SYNTHETIC_PRIVATE_VALUE":', encoding="utf-8")
    return path


@pytest.mark.parametrize("profile", PROFILES)
@pytest.mark.parametrize("input_kind", ["malformed", "missing"])
@pytest.mark.parametrize("fixture_first", [True, False])
def test_mixed_modes_cannot_substitute_fixture_success(tmp_path, profile, input_kind, fixture_first):
    path = input_path(tmp_path, input_kind)
    before = path.read_bytes() if path.exists() else None
    arguments = ("--fixtures", str(path)) if fixture_first else (str(path), "--fixtures")
    result = run_cli(profile, *arguments)
    assert result.returncode == 2
    assert result.stdout == ""
    assert "--fixtures cannot be combined with input files" in result.stderr
    assert "Traceback" not in result.stderr
    assert str(path) not in result.stderr
    assert "SYNTHETIC_PRIVATE_PATH" not in result.stderr
    assert "SYNTHETIC_PRIVATE_VALUE" not in result.stderr
    assert (path.read_bytes() if path.exists() else None) == before


@pytest.mark.parametrize("profile", PROFILES)
def test_fixture_only_mode_keeps_its_successful_replay(profile):
    result = run_cli(profile, "--fixtures")
    assert result.returncode == 0
    assert result.stdout
    assert result.stderr == ""


@pytest.mark.parametrize("profile", PROFILES)
@pytest.mark.parametrize("input_kind", ["malformed", "missing"])
def test_file_only_mode_reports_its_own_input_failure(tmp_path, profile, input_kind):
    path = input_path(tmp_path, input_kind)
    before = path.read_bytes() if path.exists() else None
    result = run_cli(profile, str(path))
    assert result.returncode == (2 if profile in INPUT_ERROR_TWO else 1)
    assert result.stdout
    assert result.stderr == ""
    assert "SYNTHETIC_PRIVATE_VALUE" not in result.stdout
    assert (path.read_bytes() if path.exists() else None) == before
