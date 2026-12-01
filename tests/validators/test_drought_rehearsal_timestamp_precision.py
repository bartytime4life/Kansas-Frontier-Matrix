"""Keep strict rehearsal clocks distinct at their declared precision."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import localcontext
import json
import os
from pathlib import Path
import subprocess
import sys

import pytest

from tools.validators.evidence import rehearse_drought_multiclock as replay


KINDS = ("observation", "forecast", "correction")
COLLAPSED = {
    "observation": "OBSERVATION_CLOCKS_COLLAPSED",
    "forecast": "FORECAST_CLOCKS_COLLAPSED",
    "correction": "CORRECTION_CLOCKS_INVALID",
}


def packet(root, kind, digits=7, relation="forward", offset=False):
    _, documents = replay.load_inputs(replay.FIXTURES)
    if kind == "observation":
        record = next(s for s in documents["observations.json"]["sources"] if s["source_family"] == "USDM")
        first, second = "publication_time", "retrieval_time"
        whole = record[second][:19]
    elif kind == "forecast":
        record = documents["forecast.json"]["times"]
        first, second = "issued_at", "retrieved_at"
        whole = record[first][:19]
    else:
        record = documents["correction.json"]
        first, second = "publication_time", "retrieval_time"
        whole = record[second][:19]
    fraction = "0" * (digits - 1)
    record[first] = whole + "." + fraction + "1Z"
    tail = "1" if relation == "equal" else "2"
    record[second] = whole + "." + fraction + tail + "Z"
    if relation == "reversed":
        # Whole-second reversals exercise existing validator/error precedence;
        # exact fractional ordering and equality are checked separately below.
        record[second] = (datetime.fromisoformat(whole) - timedelta(seconds=1)).isoformat() + "Z"
    if offset:
        local = datetime.fromisoformat(whole + "+00:00").astimezone(timezone(timedelta(hours=-5)))
        record[second] = local.strftime("%Y-%m-%dT%H:%M:%S") + "." + fraction + tail + "00-05:00"
    documents["forecast.json"] = replay.forecast.assign_identity(documents["forecast.json"])
    for name in replay.FILES[1:]:
        (root / name).write_bytes(replay.canonical(documents[name]))
    documents["bindings.json"]["input_sha256"] = {
        name: replay.digest((root / name).read_bytes()) for name in replay.FILES[1:]
    }
    (root / "bindings.json").write_bytes(replay.canonical(documents["bindings.json"]))
    return documents


def bytes_at(root):
    return {name: (root / name).read_bytes() for name in replay.FILES}


@pytest.mark.parametrize("kind", KINDS)
@pytest.mark.parametrize("digits", [6, 7, 9, 40])
def test_distinct_valid_clocks_replay_all_outcomes_without_mutation(tmp_path, kind, digits):
    documents = packet(tmp_path, kind, digits, offset=True)
    before = bytes_at(tmp_path)
    original = bytes_at(replay.FIXTURES)
    with localcontext() as context:
        context.prec = 2
        report = replay.rehearse(tmp_path)
    assert report["outcome"] == "PASS" and len(report["cases"]) == 27
    assert len(report["family_matrix"]) == 7
    assert report["predecessor_bytes_unchanged"] is True
    assert not any(report["authority"].values())
    assert report["forecast"]["times"] == documents["forecast.json"]["times"]
    assert report["correction"]["source"] == documents["correction.json"]
    assert {row["source_family"]: row["source"] for row in report["family_matrix"]} == {
        source["source_family"]: source for source in documents["observations.json"]["sources"]
    }
    expected = replay.rehearse()["cases"]
    assert {key: (value["outcome"], value["reason_codes"]) for key, value in report["cases"].items()} == {
        key: (value["outcome"], value["reason_codes"]) for key, value in expected.items()
    }
    assert report["report_sha256"] == replay.digest(replay.canonical({k: v for k, v in report.items() if k != "report_sha256"}))
    assert bytes_at(tmp_path) == before and bytes_at(replay.FIXTURES) == original


@pytest.mark.parametrize("kind", KINDS)
@pytest.mark.parametrize("offset", [False, True])
def test_equivalent_instants_still_fail_distinct_clock_requirements(tmp_path, kind, offset):
    packet(tmp_path, kind, relation="equal", offset=offset)
    before = bytes_at(tmp_path)
    with pytest.raises(replay.RehearsalError, match="^" + COLLAPSED[kind] + "$"):
        replay.rehearse(tmp_path)
    assert bytes_at(tmp_path) == before


@pytest.mark.parametrize("kind,code", [
    ("observation", "OBSERVATION_POLARITY_MISMATCH"),
    ("forecast", "FORECAST_POLARITY_MISMATCH"),
    ("correction", "CORRECTION_CLOCKS_INVALID"),
])
def test_reversed_clocks_keep_existing_failure_precedence(tmp_path, kind, code):
    packet(tmp_path, kind, relation="reversed")
    before = bytes_at(tmp_path)
    with pytest.raises(replay.RehearsalError, match="^" + code + "$"):
        replay.rehearse(tmp_path)
    assert bytes_at(tmp_path) == before


@pytest.mark.parametrize("digits", [6, 7, 9, 40])
def test_clock_order_and_hash_equality_preserve_all_digits(digits):
    fraction = "0" * (digits - 1)
    with localcontext() as context:
        context.prec = 2
        first = replay.instant(f"2026-08-20T00:00:00.{fraction}1Z")
        second = replay.instant(f"2026-08-19T19:00:00.{fraction}2-05:00")
        equivalent = replay.instant(f"2026-08-20T14:00:00.{fraction}100+14:00")
        assert first < second and second > first
        assert first == equivalent and len({first, second, equivalent}) == 2


@pytest.mark.parametrize("earlier,later", [
    ("2026-08-20T23:59:59.999999999Z", "2026-08-21T00:00:00Z"),
    ("0001-01-01T00:00:00.0000001+23:59", "0001-01-01T00:00:00.0000002+23:59"),
    ("9999-12-31T23:59:59.99999991-23:59", "9999-12-31T23:59:59.99999992-23:59"),
    ("0001-01-01T00:00:00+23:59", "0001-01-01T00:00:00+23:58"),
])
def test_second_rollover_and_utc_year_spill_remain_ordered(earlier, later):
    assert replay.instant(earlier) < replay.instant(later)


@pytest.mark.parametrize("invalid", [
    None, 17, "2026-08-20T00:00:00", "2026-08-20 00:00:00Z",
    "2026-08-20t00:00:00Z", "2026-08-20T00:00:00z",
    "20260820T000000Z", "2026-08-20T00:00:00,1Z", "2026-02-30T00:00:00Z",
    "2026-08-20T00:00:60Z", "2026-08-20T00:00:00+24:00",
    "2026-08-20T00:00:00+00:60", "2026-08-20T00:00:00+00:00:01",
])
def test_invalid_explicit_time_retains_finite_error(invalid):
    with pytest.raises(replay.RehearsalError, match="^EXPLICIT_TIME_REQUIRED$"):
        replay.instant(invalid)


@pytest.mark.parametrize("kind", KINDS)
def test_guarded_cli_preserves_input_bytes_and_all_three_exit_classes(tmp_path, kind):
    # Route only the fixed fixture root to temp copies; exercise the real CLI
    # parser, rehearsal and result serializer without adding a public input flag.
    command = (
        "from pathlib import Path; import sys; "
        "from tools.validators.evidence import rehearse_drought_multiclock as r; "
        "original=r.rehearse; r.rehearse=lambda: original(Path(sys.argv[1])); "
        "raise SystemExit(r.main(['--fixtures']))"
    )
    for relation, outcome, exit_code in [("forward", "PASS", 0), ("equal", "FAIL", 1), ("bad_json", "ERROR", 2)]:
        packet(tmp_path, kind, relation=relation)
        if relation == "bad_json":
            (tmp_path / "bindings.json").write_text("{", encoding="utf-8")
        before = bytes_at(tmp_path)
        process = subprocess.run(
            [sys.executable, "-c", command, str(tmp_path)], cwd=replay.ROOT,
            env={**os.environ, "KFM_NO_NETWORK": "1"},
            capture_output=True, text=True, check=False,
        )
        assert process.returncode == exit_code, process.stderr
        assert process.stderr == ""
        report = json.loads(process.stdout)
        assert report["outcome"] == outcome
        if outcome == "PASS":
            assert len(report["cases"]) == 27 and not any(report["authority"].values())
        else:
            assert report["reason_code"] == (COLLAPSED[kind] if outcome == "FAIL" else "FIXTURE_REHEARSAL_UNAVAILABLE")
            assert "2026-08" not in process.stdout
        assert bytes_at(tmp_path) == before
