from __future__ import annotations

import copy
import importlib.util
import json
import os
import subprocess
import sys
from decimal import localcontext
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator

REPO_ROOT = Path(__file__).resolve().parents[2]
MODULE_PATH = REPO_ROOT / "tools/validators/evidence/validate_observation_fitness_assessment.py"
SPEC = importlib.util.spec_from_file_location("observation_fitness_validator", MODULE_PATH)
assert SPEC and SPEC.loader
MODULE = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = MODULE
SPEC.loader.exec_module(MODULE)


def test_schema_is_valid_draft_2020_12() -> None:
    schema = json.loads((REPO_ROOT / "schemas/contracts/v1/evidence/observation_fitness_assessment.schema.json").read_text())
    Draft202012Validator.check_schema(schema)


def test_fixture_matrix_has_exact_expected_size_and_polarity() -> None:
    assert len(MODULE.fixture_cases()) == 14
    assert MODULE.fixture_profile() == 0


def test_excluded_observation_is_retained_for_reinterpretation() -> None:
    candidate, result, _, _ = MODULE.fixture_cases()[1]
    assert result.outcome == "HOLD"
    assert candidate["decision"]["state"] == "EXCLUDED"
    assert candidate["decision"]["handling"] == "RETAIN_AND_EXCLUDE"
    assert "RETAIN_EXCLUDED_EVIDENCE" in candidate["decision"]["obligations"]
    assert set(candidate["decision"]["retained_evidence_refs"]) == MODULE._required_evidence(candidate)


def test_missing_qa_abstains_and_single_observation_is_qualified() -> None:
    cases = MODULE.fixture_cases()
    assert cases[4][0]["decision"]["state"] == "UNKNOWN"
    assert cases[4][0]["decision"]["handling"] == "ABSTAIN"
    assert cases[5][0]["decision"]["state"] == "CONDITIONALLY_FIT"
    assert "LABEL_SINGLE_OBSERVATION_LIMIT" in cases[5][0]["decision"]["obligations"]


def test_contradictory_context_and_self_promotion_fail_closed() -> None:
    cases = MODULE.fixture_cases()
    contradictory = {finding.code for finding in cases[7][1].findings}
    promoted = {finding.code for finding in cases[9][1].findings}
    assert "CONFOUNDER_CONTEXT_CONTRADICTORY" in contradictory
    assert "FITNESS_DECISION_MISMATCH" in promoted


def test_correction_is_append_only_and_requires_lineage() -> None:
    corrected, result, _, _ = MODULE.fixture_cases()[6]
    assert result.outcome == "HOLD"
    assert corrected["correction_lineage"]["state"] == "CORRECTED"
    assert corrected["correction_lineage"]["supersedes_assessment_ref"] is not None
    missing = {finding.code for finding in MODULE.fixture_cases()[11][1].findings}
    assert "CORRECTION_PREDECESSOR_REQUIRED" in missing


def test_identity_is_deterministic_and_tamper_evident() -> None:
    first = MODULE.fixture_cases()[0][0]
    second = MODULE.seal(first)
    assert first["spec_hash"] == second["spec_hash"]
    assert first["assessment_id"] == second["assessment_id"]
    tamper = {finding.code for finding in MODULE.fixture_cases()[13][1].findings}
    assert {"SPEC_HASH_MISMATCH", "ASSESSMENT_ID_MISMATCH"} <= tamper


def test_duplicate_keys_and_symlinks_are_denied_without_echoing_values(tmp_path: Path) -> None:
    sentinel = "SENSITIVE_SENTINEL_DO_NOT_ECHO"
    duplicate = tmp_path / "duplicate.json"
    duplicate.write_text('{"profile":"%s","profile":"other"}' % sentinel)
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


FITNESS_CONTROLS = ("FIT", "EXCLUDED", "UNKNOWN", "CONDITIONALLY_FIT", "CORRECTED")
TIME_CASES = (
    "ordered", "observation_after_context", "context_after_evaluation",
    "short_interval", "reversed_interval", "equal_interval",
    "equivalent_offsets", "lowercase", "long_fraction_reversal",
    "long_fraction_order", "minimum_calendar", "maximum_calendar",
)
INVALID_ORDER = {
    "observation_after_context", "context_after_evaluation", "reversed_interval",
    "equal_interval", "long_fraction_reversal",
}


@pytest.fixture(scope="module")
def fitness_controls():
    cases = MODULE.fixture_cases()
    return {name: cases[index][0] for name, index in zip(FITNESS_CONTROLS, (0, 1, 4, 5, 6))}


def _clock_candidate(control, case):
    value = copy.deepcopy(control)
    observation, context, use = value["observation"], value["context_snapshot"], value["declared_use"]
    observation["observed_at"] = "2026-07-15T00:00:00.0000001Z"
    context["captured_at"] = "2026-07-15T00:00:00.0000002Z"
    value["evaluated_at"] = "2026-07-15T00:00:00.0000003Z"
    if case == "observation_after_context":
        observation["observed_at"] = "2026-07-15T00:00:00.0000003Z"
    elif case == "context_after_evaluation":
        context["captured_at"] = "2026-07-15T00:00:00.0000004Z"
    elif case in {"short_interval", "reversed_interval", "equal_interval"}:
        start, end = {"short_interval": ("1", "2"), "reversed_interval": ("2", "1"),
                      "equal_interval": ("1", "1")}[case]
        use["interval_start"] = f"2026-07-15T00:00:00.000000{start}Z"
        use["interval_end"] = f"2026-07-15T00:00:00.000000{end}Z"
    elif case == "equivalent_offsets":
        observation["observed_at"] = "2026-07-15T01:00:00.0000001+01:00"
        context["captured_at"] = "2026-07-15T00:00:00.00000010Z"
        value["evaluated_at"] = "2026-07-14T18:00:00.000000100-06:00"
    elif case == "lowercase":
        observation["observed_at"] = observation["observed_at"].lower()
        context["captured_at"] = context["captured_at"].lower()
        value["evaluated_at"] = value["evaluated_at"].lower()
        for field in ("interval_start", "interval_end"):
            use[field] = use[field].lower()
    elif case.startswith("long_fraction"):
        prefix = "2026-07-15T00:00:00." + "0" * 39
        observation["observed_at"] = prefix + ("2Z" if case.endswith("reversal") else "1Z")
        context["captured_at"] = prefix + ("1Z" if case.endswith("reversal") else "2Z")
        value["evaluated_at"] = prefix + "3Z"
    elif case in {"minimum_calendar", "maximum_calendar"}:
        prefix, zone, end = (
            ("0001-01-01T00:00:00", "+23:59", "0001-01-01T00:00:01+23:59")
            if case == "minimum_calendar" else
            ("9999-12-31T23:59:58", "-23:59", "9999-12-31T23:59:59-23:59")
        )
        observation["observed_at"] = prefix + ".0000001" + zone
        context["captured_at"] = prefix + ".0000002" + zone
        value["evaluated_at"] = prefix + ".0000003" + zone
        use.update(interval_start=prefix + zone, interval_end=end)
    return MODULE.seal(value)


@pytest.mark.parametrize("state", FITNESS_CONTROLS)
@pytest.mark.parametrize("case", TIME_CASES)
def test_exact_clock_order_preserves_fitness_and_evidence(fitness_controls, state, case):
    control = fitness_controls[state]
    candidate = _clock_candidate(control, case)
    before = copy.deepcopy(candidate)
    with localcontext() as context:
        context.prec = 2
        result = MODULE.validate_document(candidate)
    assert candidate == before
    expected = "DENY" if case in INVALID_ORDER else "HOLD"
    assert result.outcome == expected
    assert [(f.code, f.path) for f in result.findings] == (
        [("FITNESS_TIME_ORDER_INVALID", "/context_snapshot/captured_at")]
        if expected == "DENY" else []
    )
    assert candidate["decision"] == control["decision"]
    assert candidate["correction_lineage"] == control["correction_lineage"]
    assert candidate["governance"] == control["governance"]
    assert set(candidate["decision"]["retained_evidence_refs"]) == MODULE._required_evidence(candidate)
    assert MODULE.seal(candidate) == candidate


@pytest.mark.parametrize("state", FITNESS_CONTROLS)
@pytest.mark.parametrize("case", ["observation_after_context", "context_after_evaluation", "short_interval"])
def test_cli_exact_clocks_preserve_files_and_continue_to_valid_control(tmp_path, fitness_controls, state, case):
    control = fitness_controls[state]
    invalid_or_short = _clock_candidate(control, case)
    paths = [tmp_path / "00-assessment.json", tmp_path / "01-valid-control.json"]
    for path, value in zip(paths, (invalid_or_short, control)):
        path.write_text(json.dumps(value), encoding="utf-8")
    originals = {path: path.read_bytes() for path in paths}
    run = subprocess.run([sys.executable, str(MODULE_PATH), *(str(path) for path in paths)],
                         cwd=REPO_ROOT, capture_output=True, text=True, timeout=30)
    assert all(path.read_bytes() == raw for path, raw in originals.items())
    assert run.stderr == ""
    assert str(tmp_path) not in run.stdout
    assert invalid_or_short["observation"]["observed_at"] not in run.stdout
    payloads = [json.loads(line) for line in run.stdout.splitlines()]
    assert len(payloads) == 2
    assert [payload["file"] for payload in payloads] == [path.name for path in paths]
    expected = "DENY" if case in INVALID_ORDER else "HOLD"
    assert run.returncode == (1 if expected == "DENY" else 0)
    assert payloads[0]["outcome"] == expected
    assert payloads[0]["findings"] == (
        [{"code": "FITNESS_TIME_ORDER_INVALID", "path": "/context_snapshot/captured_at"}]
        if expected == "DENY" else []
    )
    assert payloads[1]["outcome"] == "HOLD"
    assert payloads[1]["findings"] == []
    assert all(set(payload) == {"file", "findings", "outcome", "scope"} for payload in payloads)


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
    assert path.read_text() == "not valid json\n"


@pytest.mark.parametrize("fixture_first", [True, False])
def test_cli_cannot_report_fixture_success_for_an_ignored_file(tmp_path, fixture_first):
    path = tmp_path / "assessment.json"
    path.write_text("not valid json\n", encoding="utf-8")
    arguments = ["--fixtures", str(path)] if fixture_first else [str(path), "--fixtures"]
    run = subprocess.run([sys.executable, str(MODULE_PATH), *arguments], cwd=REPO_ROOT,
                         capture_output=True, text=True, timeout=30)
    assert run.returncode == 2
    assert run.stdout == ""
    assert "--fixtures cannot be combined with assessment files" in run.stderr
    assert "Traceback" not in run.stderr
    assert str(path) not in run.stderr
    assert path.read_text() == "not valid json\n"
