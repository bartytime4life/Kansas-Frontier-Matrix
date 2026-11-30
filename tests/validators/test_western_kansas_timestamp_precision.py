"""Preserve exact declared clocks without authenticating source compatibility."""
from __future__ import annotations

import copy
from datetime import date, timedelta
from decimal import localcontext
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

import pytest

from tools.validators.evidence import validate_western_kansas_observation_assessment as validator


def candidate(fraction="0000001"):
    matrix = json.loads(validator.CASES_PATH.read_text(encoding="utf-8"))
    case = next(item for item in matrix["cases"] if item["case_id"] == "observed_streamflow")
    value = validator.candidate_from_case(matrix["base_candidate"], case)
    instant = f"2026-07-28T00:00:00.{fraction}Z"
    for field in ("observation_start", "observation_end", "publication_time", "retrieval_time"):
        value["sources"][0][field] = instant
    value["sources"][0].update(valid_start=None, valid_end=None)
    value.update(analysis_time=instant, max_age_days=1)
    return value


@pytest.mark.parametrize("digits", [7, 9, 40])
@pytest.mark.parametrize("field", ["observation_start", "observation_end", "publication_time", "retrieval_time", "valid_start"])
def test_reversed_clocks_remain_distinct_beyond_microseconds(digits, field):
    lower = "0" * (digits - 1) + "1"
    upper = "0" * (digits - 1) + "2"
    value = candidate(lower)
    source = value["sources"][0]
    source[field] = f"2026-07-28T00:00:00.{upper}Z"
    if field == "valid_start":
        source["valid_end"] = f"2026-07-28T00:00:00.{lower}Z"
    value["outcome"] = "ERROR"
    original = copy.deepcopy(value)
    with localcontext() as context:
        context.prec = 6
        assert validator.assess(value) == validator.Assessment("ERROR", ("TEMPORAL_ORDER_INVALID",))
    assert value == original


@pytest.mark.parametrize("digits", [6, 7, 9, 40])
@pytest.mark.parametrize("days,direction,outcome", [(0, "equal", "OBSERVED"), (0, "after", "STALE"), (1, "before", "OBSERVED"), (1, "equal", "OBSERVED"), (1, "after", "STALE")])
def test_freshness_boundary_keeps_every_fractional_digit(digits, direction, outcome, days):
    fraction = {"before": "4" + "9" * (digits - 1), "equal": "5" + "0" * (digits - 1), "after": "5" + "0" * (digits - 2) + "1"}[direction]
    value = candidate("5")
    source = value["sources"][0]
    value["max_age_days"] = days
    if days == 0:
        source.update(observation_start="2026-07-28T00:00:00Z", observation_end="2026-07-28T00:00:00Z", publication_time="2026-07-28T00:00:00Z", retrieval_time="2026-07-28T00:00:00Z")
        if direction == "equal":
            fraction = "0" * digits
        elif direction == "after":
            fraction = "0" * (digits - 1) + "1"
    value.update(analysis_time=f"2026-07-{28 + days}T00:00:00.{fraction}Z", outcome=outcome)
    original = copy.deepcopy(value)
    reasons = ("OBSERVATION_STALE",) if outcome == "STALE" else ()
    with localcontext() as context:
        context.prec = 6
        assert validator.assess(value) == validator.Assessment(outcome, reasons)
    assert value == original


def test_maximum_allowed_whole_day_age_keeps_a_nanosecond():
    value = candidate("000000001")
    for field in ("observation_start", "observation_end", "publication_time", "retrieval_time"):
        value["sources"][0][field] = "2000-01-01T00:00:00.000000001Z"
    analysis_day = date(2000, 1, 1) + timedelta(days=3650)
    value.update(analysis_time=f"{analysis_day}T00:00:00.000000002Z", max_age_days=3650, outcome="STALE")
    assert validator.assess(value) == validator.Assessment("STALE", ("OBSERVATION_STALE",))


@pytest.mark.parametrize("stamp", [
    "2026-07-28T00:00:00.5Z", "2026-07-28T00:00:00.5000000000000000000000000000000000000000Z",
    "2026-07-28t00:00:00.5z", "2026-07-27T18:30:00.5-05:30", "2026-07-28T05:45:00.5+05:45",
])
def test_equivalent_offsets_precision_and_lowercase_are_equal(stamp):
    value = candidate("5")
    value.update(analysis_time=stamp, max_age_days=0)
    value["sources"][0].update(valid_start=stamp, valid_end="2026-07-28T00:00:00.5Z")
    original = copy.deepcopy(value)
    assert validator.assess(value) == validator.Assessment("OBSERVED", ())
    assert value == original


@pytest.mark.parametrize("stamp", [
    "20260728T00:00:00Z", "2026-W31-2T00:00:00Z", "2026-07-28 00:00:00Z",
    "2026-07-28T00:00Z", "2026-07-28T00:00:00,5Z", "2026-07-28T00:00:00+00:00:30",
    "2026-07-28T00:00:00+00:60", "2026-07-28T00:00:00+24:00", "2026-07-28T00:00:00",
    "2026-02-30T00:00:00Z", "0001-01-01T00:00:00+00:01", "9999-12-31T23:59:59-00:01",
])
def test_invalid_or_non_rfc3339_instants_keep_a_finite_temporal_error(stamp):
    value = candidate()
    value.update(analysis_time=stamp, outcome="ERROR")
    assert validator.assess(value) == validator.Assessment("ERROR", ("TEMPORAL_ORDER_INVALID",))


@pytest.mark.parametrize("state,reason", [("missing", "MISSING_OBSERVATION"), ("superseded", "SOURCE_SUPERSEDED"), ("conflict", None)])
def test_submicrosecond_order_error_precedes_other_dispositions(state, reason):
    value = candidate()
    source = value["sources"][0]
    source["retrieval_time"] = "2026-07-28T00:00:00.0000002Z"
    if state == "missing":
        source["observation_status"] = "MISSING"
    elif state == "superseded":
        source.update(revision_status="SUPERSEDED", supersedes_ref="source:synthetic:previous")
    else:
        value["claim"]["source_conflict"] = True
    value["outcome"] = "ERROR"
    reasons = ["TEMPORAL_ORDER_INVALID"] + ([reason] if reason else [])
    assert validator.assess(value) == validator.Assessment("ERROR", tuple(sorted(reasons)))


def test_cli_preserves_bytes_and_rejects_claims_that_hide_precision(tmp_path):
    valid = candidate()
    future = copy.deepcopy(valid)
    future["sources"][0]["retrieval_time"] = "2026-07-28T00:00:00.0000002Z"
    stale = copy.deepcopy(valid)
    stale.update(analysis_time="2026-07-29T00:00:00.0000002Z", outcome="STALE")
    false_fresh = copy.deepcopy(stale)
    false_fresh["outcome"] = "OBSERVED"
    paths = [tmp_path / (name + ".json") for name in ["01-valid", "02-future", "03-stale", "04-false-fresh"]]
    for path, value in zip(paths, [valid, future, stale, false_fresh]):
        path.write_text(json.dumps(value), encoding="utf-8")
    before = [hashlib.sha256(path.read_bytes()).hexdigest() for path in paths]
    command = [sys.executable, str(Path(validator.__file__))]
    env = {**os.environ, "PYTHONDONTWRITEBYTECODE": "1", "KFM_NO_NETWORK": "1"}
    accepted = subprocess.run(command + [str(paths[0]), str(paths[2])], cwd=validator.REPO_ROOT, env=env, capture_output=True, text=True, timeout=30)
    assert accepted.returncode == 0 and not accepted.stderr
    assert [json.loads(line)["outcome"] for line in accepted.stdout.splitlines()] == ["OBSERVED", "STALE"]
    rejected = subprocess.run(command + [str(paths[1]), str(paths[3])], cwd=validator.REPO_ROOT, env=env, capture_output=True, text=True, timeout=30)
    assert rejected.returncode == 1 and not rejected.stderr
    findings = [json.loads(line) for line in rejected.stdout.splitlines()]
    assert all(item["outcome"] == "ERROR" for item in findings)
    assert "TEMPORAL_ORDER_INVALID" in findings[0]["reason_codes"]
    assert findings[1]["reason_codes"] == ["DECLARED_OUTCOME_MISMATCH", "OBSERVATION_STALE"]
    assert before == [hashlib.sha256(path.read_bytes()).hexdigest() for path in paths]
