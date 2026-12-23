"""Exact forecast chronology through the public validator and guarded CLI."""
from __future__ import annotations

import copy
from decimal import localcontext
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

import pytest

from tools.validators import validate_forecast_product as validator


REQUIRED_CLOCKS = (
    "source_data_cutoff_at", "issued_at", "valid_from", "valid_to", "retrieved_at",
)
ALL_CLOCKS = REQUIRED_CLOCKS + ("corrected_at", "superseded_at")
EDGES = (
    ("source_data_cutoff_at", "DATA_CUTOFF_AFTER_ISSUANCE", "source_data_cutoff_at", "valid_model_current"),
    ("valid_from", "VALIDITY_BEFORE_ISSUANCE", "valid_from", "valid_model_current"),
    ("valid_to", "VALIDITY_INTERVAL_INVALID", "valid_to", "valid_model_current"),
    ("retrieved_at", "ISSUANCE_AFTER_RETRIEVAL", "issued_at", "valid_model_current"),
    ("corrected_at", "CORRECTION_BEFORE_ISSUANCE", "corrected_at", "valid_hybrid_corrected"),
    ("superseded_at", "SUPERSESSION_BEFORE_ISSUANCE", "superseded_at", "valid_superseded"),
)


def candidate(instant="2026-07-28T00:00:00.0000001Z", name="valid_model_current"):
    value = copy.deepcopy(next(
        value for raw, value in validator.load_fixture_cases() if raw["name"] == name
    ))
    for field in ALL_CLOCKS:
        if value["times"][field] is not None:
            value["times"][field] = instant
    return validator.assign_identity(value)


def assert_result(value, outcome, findings=()):
    before = copy.deepcopy(value)
    result = validator.validate_payload(value)
    assert result.outcome == outcome
    assert [(item.code, item.path) for item in result.findings] == list(findings)
    assert value == before


@pytest.mark.parametrize("digits", [6, 7, 9, 40])
@pytest.mark.parametrize("field,code,path,name", EDGES)
def test_each_reversed_edge_is_denied_at_declared_precision(digits, field, code, path, name):
    fraction = "0" * (digits - 1)
    value = candidate(f"2026-07-28T00:00:00.{fraction}1Z", name)
    changed = "2" if field == "source_data_cutoff_at" else "0"
    value["times"][field] = f"2026-07-28T00:00:00.{fraction}{changed}Z"
    value = validator.assign_identity(value)
    with localcontext() as context:
        context.prec = 2
        assert_result(value, "DENY", [(code, f"/times/{path}")])


@pytest.mark.parametrize("name", ["valid_model_current", "valid_hybrid_corrected", "valid_superseded"])
@pytest.mark.parametrize("instant", [
    "2026-07-28T00:00:00Z",
    "2026-07-28t00:00:00.1234567890123456789012345678901234567890Z",
    "0001-01-01T00:00:00.0000001+23:59",
    "9999-12-31T23:59:59.9999999999999999999999999999999999999999-23:59",
])
def test_equal_clocks_and_extreme_offset_dates_remain_valid(name, instant):
    with localcontext() as context:
        context.prec = 2
        assert_result(candidate(instant, name), "PASS")


@pytest.mark.parametrize("issued,retrieved", [
    ("2026-07-28T00:00:00.0000001Z", "2026-07-27T19:00:00.000000100-05:00"),
    ("2026-07-28T00:00:00.0000001Z", "2026-07-28T14:00:00.0000002+14:00"),
    ("2026-07-28T23:59:59.999999999Z", "2026-07-29T00:00:00Z"),
    ("2026-07-28T00:00:00-00:00", "2026-07-28T00:00:00.000Z"),
    ("0001-01-01T00:00:00+23:59", "0001-01-01T00:00:00+23:58"),
    ("9999-12-31T23:59:59-23:58", "9999-12-31T23:59:59-23:59"),
])
def test_order_uses_offset_and_exact_fraction(issued, retrieved):
    value = candidate(issued)
    value["times"]["retrieved_at"] = retrieved
    assert_result(validator.assign_identity(value), "PASS")


@pytest.mark.parametrize("issued,retrieved", [
    ("2026-07-28t00:00:00.0000001Z", "2026-07-27T19:00:00.0000000-05:00"),
    ("0001-01-01T00:00:00+23:58", "0001-01-01T00:00:00+23:59"),
    ("9999-12-31T23:59:59-23:59", "9999-12-31T23:59:59-23:58"),
])
def test_reversed_offsets_including_utc_year_spill_are_denied(issued, retrieved):
    value = candidate(issued)
    value["times"]["retrieved_at"] = retrieved
    assert_result(validator.assign_identity(value), "DENY", [
        ("ISSUANCE_AFTER_RETRIEVAL", "/times/issued_at"),
    ])


@pytest.mark.parametrize("invalid", [
    "2026-07-28T00:00:00.0000001z",  # Current schema requires uppercase Z.
    "2026-07-28 00:00:00Z", "20260728T000000Z", "2026-W31-2T00:00:00Z",
    "2026-07-28T00:00:00,1Z", "2026-07-28T00:00:00+00:00:01",
    "2026-07-28T00:00:00+24:00", "2026-07-28T00:00:60Z",
    "0000-01-01T00:00:00Z", "2026-02-30T00:00:00Z", "2026-07-28T00:00:00", None,
])
def test_schema_invalid_clocks_keep_finite_denial(invalid):
    value = candidate()
    value["times"]["retrieved_at"] = invalid
    assert_result(validator.assign_identity(value), "DENY", [
        ("SCHEMA_INVALID", "/times/retrieved_at"),
    ])


@pytest.mark.parametrize("field", ALL_CLOCKS)
def test_unparseable_nonnull_clock_never_bypasses_ordering(monkeypatch, field):
    # Exercise the parser's fail-closed boundary independently of the optional
    # JSON Schema date-time format implementation.
    value = candidate()
    value["times"][field] = "2026-02-30T00:00:00Z"
    value = validator.assign_identity(value)
    monkeypatch.setattr(validator, "_schema_findings", lambda _: [])
    assert_result(value, "DENY", [("SCHEMA_INVALID", f"/times/{field}")])


@pytest.mark.parametrize("name,field,code", [
    ("valid_hybrid_corrected", "corrected_at", "CORRECTION_LINEAGE_INCOMPLETE"),
    ("valid_superseded", "superseded_at", "SUPERSESSION_LINEAGE_INCOMPLETE"),
])
def test_nullable_lineage_clocks_keep_existing_obligations(name, field, code):
    value = candidate(name=name)
    value["times"][field] = None
    assert_result(validator.assign_identity(value), "DENY", [(code, "/lineage")])
    assert_result(candidate(), "PASS")


def test_exact_timestamp_spelling_remains_part_of_identity():
    original = candidate()
    equivalent = copy.deepcopy(original)
    equivalent["times"]["retrieved_at"] = "2026-07-27T19:00:00.000000100-05:00"
    assert_result(equivalent, "ERROR", [
        ("FORECAST_PRODUCT_ID_MISMATCH", "/forecast_product_id"),
        ("SPEC_HASH_MISMATCH", "/spec_hash"),
    ])
    equivalent = validator.assign_identity(equivalent)
    assert equivalent["spec_hash"] != original["spec_hash"]
    assert_result(equivalent, "PASS")


def test_cli_preserves_input_bytes_finite_exits_and_value_free_diagnostics(tmp_path):
    valid = candidate()
    reversed_clock = copy.deepcopy(valid)
    reversed_clock["times"]["retrieved_at"] = "2026-07-28T00:00:00.0000000Z"
    denied = validator.assign_identity(reversed_clock)
    cases = [(valid, 0, "PASS"), (denied, 1, "DENY"), (reversed_clock, 2, "ERROR")]
    for index, (value, exit_code, outcome) in enumerate(cases):
        path = tmp_path / f"case-{index}.json"
        path.write_text(json.dumps(value), encoding="utf-8")
        before = hashlib.sha256(path.read_bytes()).hexdigest()
        process = subprocess.run(
            [sys.executable, str(Path(validator.__file__)), str(path)],
            cwd=validator.ROOT, env={**os.environ, "KFM_NO_NETWORK": "1"},
            text=True, capture_output=True, check=False,
        )
        assert process.returncode == exit_code, process.stderr
        assert process.stderr == ""
        result = json.loads(process.stdout)
        assert result["outcome"] == outcome
        assert set(result["authority"].values()) == {False}
        assert "2026-07-28" not in process.stdout
        assert "synthetic-weather-service" not in process.stdout
        assert hashlib.sha256(path.read_bytes()).hexdigest() == before
