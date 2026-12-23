from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
from copy import deepcopy
from decimal import localcontext
from pathlib import Path
from unittest.mock import patch

import pytest
from jsonschema import Draft202012Validator, FormatChecker

REPO_ROOT = Path(__file__).resolve().parents[2]
MODULE_PATH = REPO_ROOT / "tools/validators/evidence/validate_representation_fitness_assessment.py"
SPEC = importlib.util.spec_from_file_location("representation_fitness_validator", MODULE_PATH)
assert SPEC and SPEC.loader
MODULE = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = MODULE
SPEC.loader.exec_module(MODULE)


def test_schema_is_valid_draft_2020_12() -> None:
    schema = json.loads((REPO_ROOT / "schemas/contracts/v1/evidence/representation_fitness_assessment.schema.json").read_text())
    Draft202012Validator.check_schema(schema)


def test_fixture_matrix_has_expected_polarity() -> None:
    assert MODULE.fixture_profile() == 0


def test_false_precision_is_rejected() -> None:
    path = REPO_ROOT / "fixtures/contracts/v1/evidence/representation_fitness_assessment/invalid/false_precision_marked_fit.json"
    codes = {finding.code for finding in MODULE.validate(path).findings}
    assert "REPRESENTATION_FALSE_PRECISION" in codes


def test_conditional_result_requires_obligation() -> None:
    path = REPO_ROOT / "fixtures/contracts/v1/evidence/representation_fitness_assessment/invalid/conditional_missing_obligation.json"
    codes = {finding.code for finding in MODULE.validate(path).findings}
    assert "FITNESS_OBLIGATION_REQUIRED" in codes


def test_one_representation_has_use_specific_synthetic_assessments() -> None:
    root = REPO_ROOT / "fixtures/contracts/v1/evidence/representation_fitness_assessment/valid"
    navigation_path = root / "huc12_public_navigation_fit.json"
    operational_path = root / "huc12_operational_decision_unknown.json"
    navigation = json.loads(navigation_path.read_text(encoding="utf-8"))
    operational = json.loads(operational_path.read_text(encoding="utf-8"))

    assert MODULE.validate(navigation_path).ok
    assert MODULE.validate(operational_path).ok
    assert navigation["subject"] == operational["subject"]
    assert navigation["intended_use"]["use_class"] == "PUBLIC_NAVIGATION"
    assert navigation["overall_outcome"] == "FIT"
    assert operational["intended_use"]["use_class"] == "OPERATIONAL_DECISION"
    assert operational["intended_use"]["consequence_level"] == "HIGH"
    assert operational["dimensions"]["temporal"]["outcome"] == "UNKNOWN"
    assert operational["overall_outcome"] == "UNKNOWN"

    # Fixture validation checks declarations, not evidence resolution or release.
    for assessment in (navigation, operational):
        assert assessment["review_state"] == "DRAFT"
        assert assessment["policy_decision_refs"] == []
        assert assessment["governance"]["fixture_only"] is True
        assert assessment["governance"]["truth_authority"] is False
        assert assessment["governance"]["policy_authority"] is False
        assert assessment["governance"]["review_authority"] is False
        assert assessment["governance"]["release_authority"] is False
        assert assessment["governance"]["publication_authority"] is False


CONTROLS = (
    "huc12_public_navigation_fit.json", "huc12_operational_decision_unknown.json",
    "modeled_raster_conditionally_fit.json", "synthetic_scene_not_fit.json",
)
LONG_FIRST = "2026-08-07T23:00:00." + "0" * 40 + "1Z"
LONG_SECOND = "2026-08-07T23:00:00." + "0" * 40 + "2Z"
CLOCK_CASES = (
    ("ordinary", "2026-08-07T23:00:00Z", "2027-08-07T23:00:00Z", True),
    ("submicrosecond", "2026-08-07T23:00:00.0000001Z", "2026-08-07T23:00:00.0000002Z", True),
    ("reversed", "2026-08-07T23:00:00.0000002Z", "2026-08-07T23:00:00.0000001Z", False),
    ("equal", "2026-08-07T23:00:00Z", "2026-08-07T23:00:00.000Z", False),
    ("expired-offset", "2026-08-07T23:00:00Z", "2026-08-06T23:00:00+00:00", False),
    ("equal-offset", "2026-08-07T23:00:00Z", "2026-08-08T00:00:00+01:00", False),
    ("offset-evaluation", "2026-08-07T22:00:00-01:00", "2027-08-07T23:00:00Z", True),
    ("offset-order", "2026-08-08T00:00:00+01:00", "2026-08-07T22:30:00-01:00", True),
    ("lowercase-order", "2026-08-07t23:00:00z", "2026-08-07t23:00:00.0000001z", True),
    ("lowercase-equal", "2026-08-07T23:00:00Z", "2026-08-07t23:00:00z", False),
    ("second-boundary", "2026-08-07T23:00:00.9999999Z", "2026-08-07T23:00:01Z", True),
    ("long-fraction", LONG_FIRST, LONG_SECOND, True),
    ("long-reversed", LONG_SECOND, LONG_FIRST, False),
    ("minimum-calendar", "0001-01-01T00:00:00+23:59", "0001-01-01T00:00:00.0000001+23:59", True),
    ("maximum-calendar", "9999-12-31T23:59:59.9999998-23:59", "9999-12-31T23:59:59.9999999-23:59", True),
    ("negative-zero-equal", "2026-08-07T23:00:00Z", "2026-08-07T23:00:00-00:00", False),
)


def clock_candidate(tmp_path, control, evaluated, expires):
    value = json.loads((MODULE.FIXTURES / "valid" / control).read_text())
    original = deepcopy(value)
    value.update(evaluated_at=evaluated, expires_at=expires)
    value["spec_hash"] = MODULE.canonical_hash(value)
    path = tmp_path / "assessment.json"
    path.write_text(json.dumps(value), encoding="utf-8")
    return path, value, original


@pytest.mark.parametrize("control", CONTROLS)
@pytest.mark.parametrize("name,evaluated,expires,valid", CLOCK_CASES, ids=[c[0] for c in CLOCK_CASES])
def test_expiry_order_preserves_exact_instants(tmp_path, control, name, evaluated, expires, valid):
    path, value, original = clock_candidate(tmp_path, control, evaluated, expires)
    before = path.read_bytes()
    with localcontext() as context:
        context.prec = 2
        result = MODULE.validate(path)
    expected = () if valid else (MODULE.Finding("FITNESS_TIME_INVALID", "/expires_at"),)
    assert result.findings == expected
    assert path.read_bytes() == before
    assert value["overall_outcome"] == original["overall_outcome"]
    assert value["governance"] == original["governance"]
    assert value["review_state"] == original["review_state"]


@pytest.mark.parametrize("control", CONTROLS)
def test_null_expiry_remains_unknown_with_valid_offset_evaluation(tmp_path, control):
    path, _, _ = clock_candidate(tmp_path, control, "2026-08-07T22:00:00-01:00", None)
    before = path.read_bytes()
    assert MODULE.validate(path).ok
    assert path.read_bytes() == before


INVALID_TIMES = (
    "2026-08-07T23:00:00", "2026-08-07 23:00:00Z", "20260807T230000Z",
    "2026-W32-5T23:00:00Z", "2026-08-07T23:00:00,1Z",
    "2026-08-07T23:00:00+00:00:30", "2026-08-07T24:00:00Z",
    "2026-08-07T23:00:00+24:00", "2026-02-30T23:00:00Z",
    "２０２６-08-07T23:00:00Z",
)


@pytest.mark.parametrize("field", ("evaluated_at", "expires_at"))
@pytest.mark.parametrize("invalid", INVALID_TIMES)
def test_invalid_clock_is_not_unknown_when_optional_format_checks_are_absent(tmp_path, field, invalid):
    clocks = {"evaluated_at": "2026-08-07T23:00:00Z", "expires_at": "2027-08-07T23:00:00Z"}
    clocks[field] = invalid
    path, _, _ = clock_candidate(tmp_path, CONTROLS[0], clocks["evaluated_at"], clocks["expires_at"])
    before = path.read_bytes()
    with patch.object(MODULE, "FormatChecker", lambda: FormatChecker(formats=[])):
        result = MODULE.validate(path)
    assert result.findings == (MODULE.Finding("FITNESS_TIME_INVALID", "/expires_at"),)
    assert path.read_bytes() == before


@pytest.mark.parametrize("case", [CLOCK_CASES[i] for i in (1, 4, 6, 9)], ids=lambda c: c[0])
def test_cli_clock_failures_and_valid_recovery(tmp_path, case):
    _, evaluated, expires, valid = case
    path, _, _ = clock_candidate(tmp_path, CONTROLS[0], evaluated, expires)
    before = path.read_bytes()
    completed = subprocess.run([sys.executable, str(MODULE_PATH), str(path)], capture_output=True, text=True, check=False)
    assert completed.returncode == (0 if valid else 1)
    assert completed.stderr == ""
    result = json.loads(completed.stdout)
    assert result["outcome"] == ("PASS" if valid else "FAIL")
    assert result["findings"] == ([] if valid else [{"code": "FITNESS_TIME_INVALID", "path": "/expires_at"}])
    assert path.read_bytes() == before
    path, _, _ = clock_candidate(tmp_path, CONTROLS[0], "2026-08-07T23:00:00Z", "2027-08-07T23:00:00Z")
    assert MODULE.validate(path).ok


@pytest.mark.parametrize("fixture_first", [True, False])
def test_mixed_fixture_and_file_modes_fail_before_dispatch(tmp_path, monkeypatch, capsys, fixture_first):
    path = tmp_path / "assessment.json"
    path.write_text("not valid json\n", encoding="utf-8")
    arguments = ["--fixtures", str(path)] if fixture_first else [str(path), "--fixtures"]

    def unexpected_dispatch(*args, **kwargs):
        pytest.fail("conflicting input modes reached validation")

    monkeypatch.setattr(MODULE, "fixture_profile", unexpected_dispatch)
    monkeypatch.setattr(MODULE, "validate", unexpected_dispatch)
    with pytest.raises(SystemExit) as error:
        MODULE.run(arguments)
    assert error.value.code == 2
    captured = capsys.readouterr()
    assert captured.out == ""
    assert "--fixtures cannot be combined with assessment files" in captured.err
    assert str(path) not in captured.err
    assert path.read_text() == "not valid json\n"


@pytest.mark.parametrize("fixture_first", [True, False])
@pytest.mark.parametrize("input_kind", ["valid", "malformed", "missing"])
def test_cli_cannot_replace_supplied_input_with_fixture_success(tmp_path, fixture_first, input_kind):
    path = tmp_path / "SYNTHETIC_PRIVATE_PATH.json"
    if input_kind == "valid":
        value = json.loads((MODULE.FIXTURES / "valid/huc12_public_navigation_fit.json").read_text(encoding="utf-8"))
        path.write_text(json.dumps(value), encoding="utf-8")
    elif input_kind == "malformed":
        path.write_text('{"SYNTHETIC_PRIVATE_VALUE":', encoding="utf-8")
    before = path.read_bytes() if path.exists() else None
    arguments = ["--fixtures", str(path)] if fixture_first else [str(path), "--fixtures"]

    completed = subprocess.run(
        [sys.executable, str(MODULE_PATH), *arguments],
        cwd=REPO_ROOT, capture_output=True, text=True, timeout=30,
    )
    assert completed.returncode == 2
    assert completed.stdout == ""
    assert "--fixtures cannot be combined with assessment files" in completed.stderr
    assert "Traceback" not in completed.stderr
    assert str(path) not in completed.stderr
    assert "SYNTHETIC_PRIVATE_PATH" not in completed.stderr
    assert "SYNTHETIC_PRIVATE_VALUE" not in completed.stderr
    assert (path.read_bytes() if path.exists() else None) == before
