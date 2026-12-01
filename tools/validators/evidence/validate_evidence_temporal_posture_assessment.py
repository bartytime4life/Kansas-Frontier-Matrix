#!/usr/bin/env python3
"""Validate EvidenceTemporalPostureAssessment records without network access.

The validator preserves the legacy evidence-side record shape and diagnostics
while assigning a distinct evidence responsibility. It creates no common-envelope,
SourceDescriptor, evidence, policy, review, lifecycle, release, or publication
authority.
"""
from __future__ import annotations

import argparse
import json
import os
import re
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Mapping, Sequence

from jsonschema import Draft202012Validator, FormatChecker

REPO_ROOT = Path(__file__).resolve().parents[3]
CANONICAL_SCHEMA = REPO_ROOT / "schemas/contracts/v1/evidence/evidence_temporal_posture_assessment.schema.json"
FIXTURE_ROOT = REPO_ROOT / "fixtures/contracts/v1/evidence/evidence_temporal_posture_assessment"


TIME_FIELDS = ("valid_from", "valid_to", "source_updated_at", "retrieved_at", "released_at", "corrected_at")
Instant = tuple[int, Decimal]


def _dt(value: object) -> Instant | None:
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValueError("must be a date-time string or null")
    # RFC 3339 allows lowercase "t" and "z", which the schema's format check accepts; Python 3.11+ parses "Z".
    try:
        parsed = datetime.fromisoformat(value.upper())
    except ValueError:
        raise ValueError(f"is not a parseable date-time: {value!r}") from None
    if parsed.tzinfo is None:
        raise ValueError(f"has no UTC offset: {value!r}")
    match = re.fullmatch(
        r"[0-9]{4}-[0-9]{2}-[0-9]{2}[Tt](?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]"
        r"(?:\.([0-9]+))?(?:[Zz]|[+-](?:[01][0-9]|2[0-3]):[0-5][0-9])", value)
    if match is None:
        raise ValueError(f"is not a parseable date-time: {value!r}")
    offset = parsed.utcoffset()
    assert offset is not None
    seconds = (parsed.toordinal() * 86400 + parsed.hour * 3600
               + parsed.minute * 60 + parsed.second - offset.days * 86400 - offset.seconds)
    # Separate integer seconds and an exact fraction avoid float conversion,
    # datetime's six-digit truncation, Decimal context rounding and UTC overflow.
    return seconds, Decimal("0." + (match.group(1) or "0"))


def _format_checker() -> FormatChecker:
    checker = FormatChecker()

    @checker.checks("date-time")
    def valid_timestamp(value: object) -> bool:
        if not isinstance(value, str):
            return True  # The schema owns type and nullability constraints.
        try:
            _dt(value)
        except ValueError:
            return False
        return True

    return checker


def _datetime_instant(value: datetime) -> Instant:
    offset = value.utcoffset()
    if offset is None:
        raise ValueError("now must be a timezone-aware datetime or RFC 3339 string")
    # Preserve the existing datetime API, including offsets with microseconds.
    micros = ((value.toordinal() * 86400 + value.hour * 3600 + value.minute * 60
               + value.second - offset.days * 86400 - offset.seconds) * 1000000
              + value.microsecond - offset.microseconds)
    seconds, fraction = divmod(micros, 1000000)
    return seconds, Decimal(f"0.{fraction:06d}")


def _validation_now(explicit: datetime | str | None = None) -> Instant:
    if explicit is not None:
        if isinstance(explicit, datetime):
            return _datetime_instant(explicit)
        if not isinstance(explicit, str):
            raise ValueError("now must be a timezone-aware datetime or RFC 3339 string")
        try:
            parsed = _dt(explicit)
        except ValueError as exc:
            raise ValueError(f"now {exc}") from None
        assert parsed is not None
        return parsed
    configured = os.environ.get("KFM_VALIDATION_NOW")
    if configured:
        try:
            parsed = _dt(configured)
        except ValueError as exc:
            raise ValueError(f"KFM_VALIDATION_NOW {exc}") from None
        assert parsed is not None
        return parsed
    return _datetime_instant(datetime.now(timezone.utc))


def validate_doc(
    doc: Mapping[str, object],
    *,
    schema_path: Path = CANONICAL_SCHEMA,
    now: datetime | str | None = None,
) -> list[str]:
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    errors = [
        error.message
        for error in Draft202012Validator(
            schema,
            format_checker=_format_checker(),
        ).iter_errors(doc)
    ]
    if errors:
        return errors

    times = doc["times"]
    assert isinstance(times, Mapping)
    parsed: dict[str, Instant | None] = {}
    for field, value in (*((key, times[key]) for key in TIME_FIELDS), ("freshness_deadline", doc["freshness_deadline"])):
        try:
            parsed[field] = _dt(value)
        except ValueError as exc:
            errors.append(f"{field} {exc}")
    if errors:
        return errors
    valid_from, valid_to = parsed["valid_from"], parsed["valid_to"]
    source_updated, retrieved = parsed["source_updated_at"], parsed["retrieved_at"]
    released, corrected = parsed["released_at"], parsed["corrected_at"]

    if valid_from and valid_to and valid_from > valid_to:
        errors.append("valid_from must not exceed valid_to")
    if source_updated and retrieved and source_updated > retrieved:
        errors.append("source_updated_at must not exceed retrieved_at")
    if released and retrieved and released < retrieved:
        errors.append("released_at must not precede retrieved_at")
    if corrected and (not released or corrected < released):
        errors.append("corrected_at requires and must not precede released_at")
    if doc["temporal_posture"] == "SUPERSEDED" and not doc.get("supersedes_ref"):
        errors.append("SUPERSEDED requires supersedes_ref")
    if doc["temporal_posture"] == "WITHDRAWN" and not doc.get("withdrawal_ref"):
        errors.append("WITHDRAWN requires withdrawal_ref")
    freshness_deadline = parsed["freshness_deadline"]
    if (
        doc["temporal_posture"] == "CURRENT"
        and freshness_deadline
        and freshness_deadline < _validation_now(now)
    ):
        errors.append("CURRENT envelope freshness_deadline is elapsed")
    return errors


def validate_file(path: Path, *, now: datetime | str | None = None) -> list[str]:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, ValueError):
        return ["input is not readable JSON"]
    if not isinstance(value, dict):
        return ["input root must be an object"]
    return validate_doc(value, now=now)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    args = parser.parse_args(argv)
    try:
        errors = validate_file(args.file)
    except ValueError as exc:  # a misconfigured KFM_VALIDATION_NOW, not a finding about the input
        print(exc, file=os.sys.stderr)
        return 2
    if errors:
        for error in errors:
            print(error, file=os.sys.stderr)
        return 1
    print("valid")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
