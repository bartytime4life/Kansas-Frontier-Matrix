from __future__ import annotations

import copy
import importlib.util
import json
import subprocess
import sys
from decimal import localcontext
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
MODULE_PATH = REPO_ROOT / "tools/joins/join_candidates.py"
SPEC = importlib.util.spec_from_file_location("join_candidates_time_precision", MODULE_PATH)
assert SPEC and SPEC.loader
MODULE = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = MODULE
SPEC.loader.exec_module(MODULE)


def candidate() -> dict:
    value = json.loads(MODULE.CASES_PATH.read_text(encoding="utf-8"))["base"]
    value["request"]["predicate"] = "SPATIAL_TEMPORAL"
    return value


def assess(value: dict):
    before = copy.deepcopy(value)
    derived = MODULE.seal(MODULE.derive_outputs(value))
    result = MODULE.validate_document(derived)
    assert value == before
    assert derived["endpoints"] == before["endpoints"]
    assert derived["evaluated_at"] == before["evaluated_at"]
    assert all(effect is False for effect in derived["decision"]["effects"].values())
    return derived, result


def boundary_candidate(left_end: str, right_start: str, tolerance: int, reverse=False):
    value = candidate()
    value["request"]["temporal_tolerance_seconds"] = tolerance
    intervals = [("2026-07-01T00:00:00Z", left_end),
                 (right_start, "2026-07-01T02:00:00Z")]
    if reverse:
        intervals.reverse()
    for side, (start, end) in zip(("left", "right"), intervals):
        value["endpoints"][side].update(valid_from=start, valid_to=end)
    return value


@pytest.mark.parametrize("reverse", [False, True])
@pytest.mark.parametrize("left_end,right_start,tolerance,reason", [
    ("2026-07-01T01:00:00.0000002Z", "2026-07-01T01:00:00.0000001Z", 0,
     "JOIN_PREDICATE_SATISFIED"),
    ("2026-07-01T01:00:00.0000001Z", "2026-07-01T01:00:00.0000002Z", 0,
     "JOIN_PREDICATE_NOT_SATISFIED"),
    ("2026-07-01T01:00:00.000000100Z", "2026-07-01T01:00:00.0000001Z", 0,
     "TEMPORAL_BOUNDARY_AMBIGUOUS"),
    ("2026-07-01T01:00:00.0000001Z", "2026-07-01T01:00:01.0000002Z", 1,
     "JOIN_PREDICATE_NOT_SATISFIED"),
    ("2026-07-01T01:00:00.0000002Z", "2026-07-01T01:00:01.0000001Z", 1,
     "JOIN_PREDICATE_SATISFIED"),
    ("2026-07-01T01:00:00.000000100Z", "2026-07-01T01:00:01.0000001Z", 1,
     "JOIN_PREDICATE_SATISFIED"),
    ("2026-07-01T01:00:00.000000100+01:00", "2026-07-01T00:00:00.0000001Z", 0,
     "TEMPORAL_BOUNDARY_AMBIGUOUS"),
    ("2026-07-01t01:00:00.0000002z", "2026-07-01t01:00:00.0000001z", 0,
     "JOIN_PREDICATE_SATISFIED"),
    ("2026-07-01T01:00:00." + "0" * 39 + "1Z",
     "2026-07-01T01:00:01." + "0" * 39 + "2Z", 1,
     "JOIN_PREDICATE_NOT_SATISFIED"),
])
def test_exact_overlap_touch_and_tolerance(left_end, right_start, tolerance, reason, reverse):
    value = boundary_candidate(left_end, right_start, tolerance, reverse)
    with localcontext() as context:
        context.prec = 2
        derived, result = assess(value)
    assert result.coherent, result.findings
    decision = derived["decision"]
    matched = reason == "JOIN_PREDICATE_SATISFIED"
    assert decision["reason_codes"] == [reason]
    assert decision["matched"] is matched
    assert decision["validator_outcome"] == ("ALLOW" if matched else "ABSTAIN")
    assert decision["status"] == ("JOIN_CANDIDATE" if matched else "NO_JOIN_CANDIDATE")
    failures = {row["rule_code"]: row["failure_count"] for row in decision["rule_results"]}
    assert failures["JOIN_PREDICATE_MATCHED"] == int(not matched)


@pytest.mark.parametrize("predicate", ["EXACT_KEY", "SPATIAL_TEMPORAL"])
@pytest.mark.parametrize("end,expected", [("2", True), ("1", False), ("0", False)])
def test_submicrosecond_interval_validity(predicate, end, expected):
    value = candidate()
    value["request"]["predicate"] = predicate
    value["endpoints"]["left"].update(
        valid_from="2026-07-16T00:00:00.0000001Z",
        valid_to=f"2026-07-16T00:00:00.000000{end}Z",
    )
    _, result = assess(value)
    assert result.coherent is expected
    assert ("ENDPOINT_INTERVAL_INVALID", "/endpoints/left") in {
        (f.code, f.path) for f in result.findings
    } if not expected else not result.findings


@pytest.mark.parametrize("predicate", ["EXACT_KEY", "SPATIAL_TEMPORAL"])
@pytest.mark.parametrize("evaluated,expected", [("1", False), ("200", True), ("3", True)])
def test_evaluation_must_not_precede_endpoint_end(predicate, evaluated, expected):
    value = candidate()
    value["request"]["predicate"] = predicate
    value["endpoints"]["right"]["valid_to"] = "2026-08-15T23:59:59.0000002Z"
    value["evaluated_at"] = f"2026-08-15T23:59:59.000000{evaluated}Z"
    _, result = assess(value)
    assert result.coherent is expected
    assert ("JOIN_EVALUATION_TIME_INVALID", "/evaluated_at") in {
        (f.code, f.path) for f in result.findings
    } if not expected else not result.findings


@pytest.mark.parametrize("year,zone", [("0001", "+23:59"), ("9999", "-23:59")])
def test_tolerance_and_offsets_do_not_overflow_calendar_bounds(year, zone):
    value = candidate()
    value["request"]["temporal_tolerance_seconds"] = 1
    value["endpoints"]["left"].update(
        valid_from=f"{year}-12-31T23:59:57{zone}",
        valid_to=f"{year}-12-31T23:59:58.0000001{zone}",
    )
    value["endpoints"]["right"].update(
        valid_from=f"{year}-12-31T23:59:59.0000002{zone}",
        valid_to=f"{year}-12-31T23:59:59.9999999{zone}",
    )
    value["evaluated_at"] = value["endpoints"]["right"]["valid_to"]
    derived, result = assess(value)
    assert result.coherent, result.findings
    assert derived["decision"]["reason_codes"] == ["JOIN_PREDICATE_NOT_SATISFIED"]


@pytest.mark.parametrize("change,reason", [
    ("dependency", "VALIDATOR_DEPENDENCY_ERROR"),
    ("living", "LIVING_PERSON_JOIN_DENIED"),
    ("sensitivity", "GEOMETRY_PRECISION_BLOCKED"),
    ("evidence", "EVIDENCE_REF_MISSING"),
    ("same_domain", "CROSS_DOMAIN_PAIR_REQUIRED"),
])
def test_exact_tolerance_preserves_mandatory_routes(change, reason):
    value = boundary_candidate("2026-07-01T01:00:00.0000001Z",
                               "2026-07-01T01:00:01.0000002Z", 1)
    left = value["endpoints"]["left"]
    if change == "dependency":
        value["request"]["dependency_state"] = "ERROR"
    elif change == "living":
        left["living_person"] = True
    elif change == "sensitivity":
        left.update(sensitivity="RESTRICTED", geometry_precision="EXACT")
    elif change == "evidence":
        left["evidence_ref"] = None
    else:
        left["domain"] = value["endpoints"]["right"]["domain"]
    derived, result = assess(value)
    assert result.coherent, result.findings
    assert derived["decision"]["reason_codes"] == [reason]
    assert derived["decision"]["matched"] is False


@pytest.mark.parametrize("case", ["gap", "overlap", "early_evaluation"])
def test_cli_precision_results_preserve_input_and_recover(tmp_path, case):
    if case == "overlap":
        value = boundary_candidate("2026-07-01T01:00:00.0000002Z",
                                   "2026-07-01T01:00:00.0000001Z", 0)
    else:
        value = boundary_candidate("2026-07-01T01:00:00.0000001Z",
                                   "2026-07-01T01:00:01.0000002Z", 1)
    if case == "early_evaluation":
        value["endpoints"]["right"]["valid_to"] = "2026-07-01T02:00:00.0000002Z"
        value["evaluated_at"] = "2026-07-01T02:00:00.0000001Z"
    path = tmp_path / "private_fixture_marker.json"
    original = json.dumps(value).encode()
    path.write_bytes(original)
    run = subprocess.run([sys.executable, str(MODULE_PATH), "--derive", str(path)],
                         capture_output=True, text=True, timeout=30, cwd=REPO_ROOT)
    assert path.read_bytes() == original
    assert run.stderr == ""
    payload = json.loads(run.stdout)
    if case == "early_evaluation":
        assert run.returncode == 1
        assert payload["reason"] == "DERIVED_ASSESSMENT_INVALID"
        assert payload["findings"] == [{"code": "JOIN_EVALUATION_TIME_INVALID", "path": "/evaluated_at"}]
        assert "private_fixture_marker" not in run.stdout
        assert str(tmp_path) not in run.stdout
    else:
        assert run.returncode == 0
        assert payload["decision"]["validator_outcome"] == ("ALLOW" if case == "overlap" else "ABSTAIN")
        assert payload["decision"]["reason_codes"] == [
            "JOIN_PREDICATE_SATISFIED" if case == "overlap" else "JOIN_PREDICATE_NOT_SATISFIED"
        ]
        assert MODULE.validate_document(payload).coherent
        assert payload["endpoints"] == value["endpoints"]
    control, result = assess(candidate())
    assert result.coherent
    assert control["decision"]["validator_outcome"] == "ALLOW"
