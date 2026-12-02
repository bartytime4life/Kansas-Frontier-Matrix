from __future__ import annotations

import importlib.util
import json
import os
import subprocess
import sys
from copy import deepcopy
from decimal import localcontext
from pathlib import Path
from unittest.mock import patch

import pytest
from jsonschema import Draft202012Validator, FormatChecker

REPO_ROOT = Path(__file__).resolve().parents[2]
MODULE_PATH = REPO_ROOT / "tools/validators/evidence/validate_non_detection_support_assessment.py"
SPEC = importlib.util.spec_from_file_location("non_detection_support_validator", MODULE_PATH)
assert SPEC and SPEC.loader
MODULE = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = MODULE
SPEC.loader.exec_module(MODULE)


def test_schema_is_valid_draft_2020_12() -> None:
    schema = json.loads((REPO_ROOT / "schemas/contracts/v1/evidence/non_detection_support_assessment.schema.json").read_text())
    Draft202012Validator.check_schema(schema)


def test_fixture_matrix_has_exact_expected_size_and_polarity() -> None:
    cases = MODULE.fixture_cases()
    assert len(cases) == 12
    assert MODULE.fixture_profile() == 0


def test_supported_non_detection_is_scoped_and_cannot_mean_absence() -> None:
    candidate, result, _, _ = MODULE.fixture_cases()[0]
    assert result.outcome == "HOLD"
    assert candidate["assertion"]["statement_scope"] == "WITHIN_DECLARED_SAMPLING_EFFORT"
    assert "DO_NOT_INFER_ABSENCE" in candidate["assertion"]["obligations"]


def test_incomplete_effort_abstains_and_mismatch_is_denied() -> None:
    cases = MODULE.fixture_cases()
    incomplete, incomplete_result, _, _ = cases[2]
    assert incomplete["assertion"]["decision"] == "ABSTAIN"
    assert incomplete_result.outcome == "HOLD"
    mismatch_codes = {finding.code for finding in cases[6][1].findings}
    assert {"ASSERTION_STATE_MISMATCH", "ASSERTION_DECISION_MISMATCH"} <= mismatch_codes


def test_restricted_event_without_transform_fails_closed() -> None:
    codes = {finding.code for finding in MODULE.fixture_cases()[8][1].findings}
    assert "PRIVACY_TRANSFORM_REQUIRED" in codes


def test_identity_is_deterministic_and_tamper_evident() -> None:
    first = MODULE.fixture_cases()[0][0]
    second = MODULE.seal(first)
    assert first["spec_hash"] == second["spec_hash"]
    assert first["assessment_id"] == second["assessment_id"]
    tamper_codes = {finding.code for finding in MODULE.fixture_cases()[11][1].findings}
    assert {"SPEC_HASH_MISMATCH", "ASSESSMENT_ID_MISMATCH"} <= tamper_codes


def test_duplicate_keys_and_symlinks_are_denied_without_echoing_values(tmp_path: Path) -> None:
    sentinel = "SENSITIVE_SENTINEL_DO_NOT_ECHO"
    duplicate = tmp_path / "duplicate.json"
    duplicate.write_text('{"subject_ref":"%s","subject_ref":"other"}' % sentinel)
    result = MODULE.validate_file(duplicate)
    assert result.outcome == "DENY"
    assert {finding.code for finding in result.findings} == {"INPUT_JSON_INVALID"}
    assert sentinel not in repr(result)

    target = tmp_path / "target.json"
    target.write_text("{}")
    link = tmp_path / "link.json"
    try:
        os.symlink(target, link)
    except (OSError, NotImplementedError):
        return
    assert {finding.code for finding in MODULE.validate_file(link).findings} == {"INPUT_JSON_INVALID"}


def test_validator_has_no_network_client_imports() -> None:
    source = MODULE_PATH.read_text(encoding="utf-8")
    forbidden = ("import requests", "import urllib", "import socket", "httpx", "aiohttp", "boto3")
    assert not any(token in source for token in forbidden)


STATES = (
    "SUPPORTED_NON_DETECTION", "OBSERVED_DETECTION", "INCOMPLETE_EFFORT",
    "UNKNOWN_EFFORT", "SUPPRESSED_RESULT", "STALE_COVERAGE", "NOT_SAMPLED",
)
LONG_FIRST = "2026-08-01T12:00:00." + "0" * 40 + "1Z"
LONG_SECOND = "2026-08-01T12:00:00." + "0" * 40 + "2Z"
LONG_THIRD = "2026-08-01T12:00:00." + "0" * 40 + "3Z"
CLOCKS = (
    ("ordinary", "2026-08-01T12:00:00Z", "2026-08-01T12:30:00Z", "2026-08-01T13:00:00Z", None),
    ("short-event", "2026-08-01T12:00:00.0000001Z", "2026-08-01T12:00:00.0000002Z", "2026-08-01T12:00:00.0000003Z", None),
    ("future-end", "2026-08-01T12:00:00Z", "2026-08-01T12:30:00.0000002Z", "2026-08-01T12:30:00.0000001Z", "EVENT_AFTER_EVALUATION"),
    ("equal-interval", "2026-08-01T12:00:00Z", "2026-08-01T12:00:00.000Z", "2026-08-01T13:00:00Z", "EVENT_INTERVAL_INVALID"),
    ("reversed-interval", "2026-08-01T12:00:00.0000002Z", "2026-08-01T12:00:00.0000001Z", "2026-08-01T13:00:00Z", "EVENT_INTERVAL_INVALID"),
    ("evaluation-at-end", "2026-08-01T12:00:00Z", "2026-08-01T12:30:00.0000001Z", "2026-08-01T12:30:00.000000100Z", None),
    ("equivalent-offsets", "2026-08-01T12:00:00Z", "2026-08-01T13:30:00+01:00", "2026-08-01T11:30:00-01:00", None),
    ("lowercase", "2026-08-01t12:00:00z", "2026-08-01t12:30:00z", "2026-08-01t13:00:00z", None),
    ("long-fraction", LONG_FIRST, LONG_SECOND, LONG_THIRD, None),
    ("long-future-end", "2026-08-01T11:59:59Z", LONG_THIRD, LONG_SECOND, "EVENT_AFTER_EVALUATION"),
    ("minimum-calendar", "0001-01-01T00:00:00.0000001+23:59", "0001-01-01T00:00:00.0000002+23:59", "0001-01-01T00:00:00.0000003+23:59", None),
    ("maximum-calendar", "9999-12-31T23:59:59.9999991-23:59", "9999-12-31T23:59:59.9999992-23:59", "9999-12-31T23:59:59.9999993-23:59", None),
)


@pytest.fixture(scope="module")
def sampling_controls():
    cases = MODULE.fixture_cases()
    controls = {state: cases[index][0] for index, state in enumerate(STATES[:6])}
    unsampled = deepcopy(cases[0][0])
    unsampled["sampling_event"]["effort_duration_minutes"] = 0
    unsampled["assertion"].update(
        state="NOT_SAMPLED", decision="ABSTAIN", reason_codes=["SAMPLING_NOT_DOCUMENTED"],
        obligations=["DOCUMENT_SAMPLING_EFFORT"],
    )
    controls["NOT_SAMPLED"] = MODULE.seal(unsampled)
    assert all(MODULE.validate_document(value).coherent for value in controls.values())
    return controls


def clock_candidate(control, case):
    _, started, ended, evaluated, _ = case
    value = deepcopy(control)
    value["sampling_event"].update(started_at=started, ended_at=ended)
    value["evaluated_at"] = evaluated
    return MODULE.seal(value)


def expected_clock_findings(code):
    if code is None:
        return ()
    path = "/evaluated_at" if code == "EVENT_AFTER_EVALUATION" else "/sampling_event"
    return (MODULE.Finding(code, path),)


@pytest.mark.parametrize("state", STATES)
@pytest.mark.parametrize("case", CLOCKS, ids=lambda case: case[0])
def test_exact_sampling_clocks_preserve_assertion_and_privacy_boundaries(sampling_controls, state, case):
    candidate = clock_candidate(sampling_controls[state], case)
    before = deepcopy(candidate)
    with localcontext() as context:
        context.prec = 2
        result = MODULE.validate_document(candidate)
    assert result.findings == expected_clock_findings(case[4])
    assert result.outcome == ("HOLD" if case[4] is None else "DENY")
    assert candidate == before
    assert candidate["assertion"] == sampling_controls[state]["assertion"]
    assert candidate["governance"] == sampling_controls[state]["governance"]
    assert candidate["sampling_event"]["privacy_transform_ref"] == sampling_controls[state]["sampling_event"]["privacy_transform_ref"]


INVALID_TIMES = (
    "2026-08-01 12:00:00Z", "20260801T120000Z", "2026-W31-6T12:00:00Z",
    "2026-08-01T12:00:00,1Z", "2026-08-01T12:00:00+00:00:30",
    "2026-08-01T24:00:00Z",
)


@pytest.mark.parametrize("field", ("started_at", "ended_at", "evaluated_at"))
@pytest.mark.parametrize("invalid", INVALID_TIMES)
def test_clock_grammar_remains_enforced_without_optional_format_checks(sampling_controls, field, invalid):
    candidate = deepcopy(sampling_controls[STATES[0]])
    owner = candidate if field == "evaluated_at" else candidate["sampling_event"]
    owner[field] = invalid
    candidate = MODULE.seal(candidate)
    before = deepcopy(candidate)
    with patch.object(MODULE, "FormatChecker", lambda: FormatChecker(formats=[])):
        result = MODULE.validate_document(candidate)
    assert result.outcome == "DENY"
    assert result.findings == (MODULE.Finding("EVENT_TIME_INVALID", "/sampling_event"),)
    assert candidate == before


@pytest.mark.parametrize("case", [CLOCKS[i] for i in (0, 1, 2, 7)], ids=lambda case: case[0])
def test_cli_clock_results_remain_finite_and_inputs_unchanged(tmp_path, sampling_controls, case):
    candidate = clock_candidate(sampling_controls[STATES[0]], case)
    path = tmp_path / "assessment.json"
    path.write_text(json.dumps(candidate), encoding="utf-8")
    before = path.read_bytes()
    completed = subprocess.run([sys.executable, str(MODULE_PATH), str(path)], capture_output=True, text=True, check=False)
    assert completed.returncode == (0 if case[4] is None else 1)
    assert completed.stderr == ""
    payload = json.loads(completed.stdout)
    assert payload["outcome"] == ("HOLD" if case[4] is None else "DENY")
    assert payload["findings"] == [{"code": f.code, "path": f.path} for f in expected_clock_findings(case[4])]
    assert path.read_bytes() == before
    assert MODULE.validate_document(sampling_controls[STATES[0]]).coherent


@pytest.mark.parametrize("fixture_first", [True, False])
def test_mixed_fixture_and_file_modes_fail_before_dispatch(tmp_path, monkeypatch, capsys, fixture_first):
    path = tmp_path / "assessment.json"
    path.write_text("not valid json\n", encoding="utf-8")
    arguments = ["--fixtures", str(path)] if fixture_first else [str(path), "--fixtures"]

    def unexpected_dispatch(*args, **kwargs):
        pytest.fail("conflicting input modes reached validation")

    monkeypatch.setattr(MODULE, "fixture_profile", unexpected_dispatch)
    monkeypatch.setattr(MODULE, "validate_file", unexpected_dispatch)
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
        value = MODULE.fixture_cases()[0][0]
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
