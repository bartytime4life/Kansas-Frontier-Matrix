#!/usr/bin/env python3
"""Validate fixture-only graph temporal-diff query profile candidates.

A PASS proves bounded shape, conservative read-only template checks, fixture
polarity, and deterministic identity only. It does not parse Cypher fully,
connect to a graph, execute a query or migration, evaluate policy, approve
review, release, or publish.
"""

from __future__ import annotations

import argparse
import copy
import json
import math
import re
import sys
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from itertools import islice
from pathlib import Path
from typing import Any, Iterable, Mapping, Sequence

from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parents[3]
HASHING_SRC = ROOT / "packages/hashing/src"
if str(HASHING_SRC) not in sys.path:
    sys.path.insert(0, str(HASHING_SRC))
from hashing import CanonicalizationFailure, compute_spec_hash

SCHEMA = ROOT / "schemas/contracts/v1/governance/graph_temporal_diff_query_profile.schema.json"
CASES = ROOT / "fixtures/contracts/v1/governance/graph_temporal_diff_query_profile/cases.json"
IDENTITY_PREFIX = "kfm:graph-temporal-diff-query-profile:"
MAX_BYTES = 2 * 1024 * 1024
MAX_SCHEMA_FINDINGS = 50
RFC3339 = re.compile(
    r"[0-9]{4}-[0-9]{2}-[0-9]{2}[Tt](?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]"
    r"(?:\.([0-9]+))?(?:[Zz]|[+-](?:[01][0-9]|2[0-3]):[0-5][0-9])"
)
Instant = tuple[int, Decimal]
QUERY_SCOPES = {
    "LABEL_SCOPED_NODE_DIFF": "LABEL_SCOPED",
    "MIGRATION_WINDOW_NODE_DIFF": "MIGRATION_WINDOW",
    "RELATIONSHIP_SCOPED_DIFF": "RELATIONSHIP_SCOPED",
}
BASE_PARAMETERS = {"after_snapshot_ref", "before_snapshot_ref", "migration_window_id"}
EXTRA_PARAMETERS = {
    "LABEL_SCOPED_NODE_DIFF": {"label"},
    "MIGRATION_WINDOW_NODE_DIFF": set(),
    "RELATIONSHIP_SCOPED_DIFF": {"relationship_type"},
}
FORBIDDEN_CYPHER = re.compile(
    r"(?:\b(?:CREATE|MERGE|DELETE|DETACH|SET|REMOVE|DROP|CALL|FOREACH|USE)\b|"
    r"\bLOAD\s+CSV\b|\bAPOC\b|\bDBMS\b|https?://|file://|;|`)",
    re.IGNORECASE,
)
PARAMETER = re.compile(r"\$([A-Za-z_][A-Za-z0-9_]*)")


class DuplicateKeyError(ValueError):
    pass


class NonFiniteNumberError(ValueError):
    pass


@dataclass(frozen=True, order=True)
class Finding:
    code: str
    path: str


@dataclass(frozen=True)
class Result:
    outcome: str
    findings: tuple[Finding, ...]

    @property
    def ok(self) -> bool:
        return self.outcome == "PASS" and not self.findings


def _unique(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    value: dict[str, Any] = {}
    for key, item in pairs:
        if key in value:
            raise DuplicateKeyError
        value[key] = item
    return value


def _reject_constant(_value: str) -> None:
    raise NonFiniteNumberError


def _finite_float(value: str) -> float:
    parsed = float(value)
    if not math.isfinite(parsed):
        raise NonFiniteNumberError
    return parsed


def _pointer(parts: Iterable[Any]) -> str:
    encoded = [str(part).replace("~", "~0").replace("/", "~1") for part in parts]
    return "/" + "/".join(encoded) if encoded else "/"


def _read(path: Path) -> tuple[dict[str, Any] | None, tuple[Finding, ...]]:
    try:
        if path.is_symlink():
            return None, (Finding("INPUT_SYMLINK_DENIED", "/"),)
        if not path.is_file():
            return None, (Finding("INPUT_NOT_FILE", "/"),)
        if path.stat().st_size > MAX_BYTES:
            return None, (Finding("INPUT_TOO_LARGE", "/"),)
        value = json.loads(
            path.read_text(encoding="utf-8"),
            object_pairs_hook=_unique,
            parse_constant=_reject_constant,
            parse_float=_finite_float,
        )
    except DuplicateKeyError:
        return None, (Finding("JSON_DUPLICATE_KEY", "/"),)
    except NonFiniteNumberError:
        return None, (Finding("JSON_NONFINITE_NUMBER", "/"),)
    except (UnicodeError, json.JSONDecodeError):
        return None, (Finding("JSON_INVALID", "/"),)
    except OSError:
        return None, (Finding("INPUT_READ_ERROR", "/"),)
    except (RecursionError, ValueError):
        return None, (Finding("JSON_COMPLEXITY_LIMIT", "/"),)
    if not isinstance(value, dict):
        return None, (Finding("ROOT_NOT_OBJECT", "/"),)
    return value, ()


def identity_subject(value: Mapping[str, Any]) -> dict[str, Any]:
    subject = copy.deepcopy(dict(value))
    subject.pop("profile_id", None)
    subject.pop("spec_hash", None)
    return subject


def canonical_identity(value: Mapping[str, Any]) -> tuple[str, str]:
    spec_hash = compute_spec_hash(identity_subject(value))
    return spec_hash, IDENTITY_PREFIX + spec_hash.split(":", 1)[1][:24]


def _merge(target: dict[str, Any], patch: Mapping[str, Any]) -> None:
    for key, value in patch.items():
        if isinstance(value, dict) and isinstance(target.get(key), dict):
            _merge(target[key], value)
        else:
            target[key] = copy.deepcopy(value)


def materialize_case(corpus: Mapping[str, Any], case: Mapping[str, Any]) -> dict[str, Any]:
    candidate = copy.deepcopy(corpus["base"])
    spec_hash, profile_id = canonical_identity(candidate)
    candidate["spec_hash"] = spec_hash
    candidate["profile_id"] = profile_id
    _merge(candidate, case.get("patch", {}))
    if case.get("recompute_identity", True):
        spec_hash, profile_id = canonical_identity(candidate)
        candidate["spec_hash"] = spec_hash
        candidate["profile_id"] = profile_id
    return candidate


def _schema_findings(candidate: Mapping[str, Any]) -> list[Finding]:
    checker = FormatChecker()

    @checker.checks("date-time", raises=ValueError)
    def aware_datetime(value: object) -> bool:
        if isinstance(value, str):
            _parse_time(value)
        return True

    try:
        schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
        Draft202012Validator.check_schema(schema)
        validator = Draft202012Validator(schema, format_checker=checker)
        errors = list(islice(validator.iter_errors(candidate), MAX_SCHEMA_FINDINGS + 1))
    except (OSError, UnicodeError, json.JSONDecodeError, ValueError, RecursionError):
        return [Finding("SCHEMA_UNAVAILABLE", "/")]
    findings = [
        Finding("SCHEMA_INVALID", _pointer(error.absolute_path))
        for error in sorted(
            errors[:MAX_SCHEMA_FINDINGS],
            key=lambda item: (_pointer(item.absolute_path), str(item.validator)),
        )
    ]
    if len(errors) > MAX_SCHEMA_FINDINGS:
        findings.append(Finding("SCHEMA_FINDINGS_TRUNCATED", "/"))
    return findings


def _canonical_strings(value: object) -> bool:
    return isinstance(value, list) and value == sorted(set(value))


def _parse_time(value: str) -> Instant:
    match = RFC3339.fullmatch(value)
    if match is None:
        raise ValueError("Expected a timezone-aware RFC 3339 date-time")
    normalized = value[:-1] + "+00:00" if value.endswith(("Z", "z")) else value
    parsed = datetime.fromisoformat(normalized)
    offset = parsed.utcoffset()
    assert offset is not None
    seconds = (parsed.toordinal() * 86400 + parsed.hour * 3600
               + parsed.minute * 60 + parsed.second - int(offset.total_seconds()))
    # Exact fraction comparison does not round or rewrite identity inputs.
    return seconds, Decimal("0." + (match[1] or "0"))


def _semantic_findings(candidate: Mapping[str, Any]) -> list[Finding]:
    findings: list[Finding] = []
    governance = candidate["governance"]
    reference_paths = (
        governance["authority_refs"],
        governance["evidence_refs"],
        governance["policy_refs"],
        candidate["non_effects"],
    )
    if any(not _canonical_strings(value) for value in reference_paths):
        findings.append(Finding("REFERENCES_NOT_CANONICAL", "/"))

    window = candidate["snapshot_window"]
    try:
        ordered = _parse_time(window["valid_time_start"]) < _parse_time(window["valid_time_end"])
    except (TypeError, ValueError):
        ordered = False
    if not ordered or window["before_snapshot_ref"] == window["after_snapshot_ref"]:
        findings.append(Finding("SNAPSHOT_WINDOW_INVALID", "/snapshot_window"))

    queries = candidate["queries"]
    query_ids = [query["query_id"] for query in queries]
    if query_ids != sorted(QUERY_SCOPES) or len(set(query_ids)) != len(query_ids):
        findings.append(Finding("QUERY_SET_INVALID", "/queries"))

    for index, query in enumerate(queries):
        query_id = query["query_id"]
        template = query["cypher_template"]
        if QUERY_SCOPES.get(query_id) != query["scope_kind"]:
            findings.append(Finding("QUERY_SCOPE_INVALID", f"/queries/{index}/scope_kind"))

        parameter_names = [item["name"] for item in query["parameters"]]
        expected_parameters = BASE_PARAMETERS | EXTRA_PARAMETERS.get(query_id, set())
        template_parameters = set(PARAMETER.findall(template))
        if (
            parameter_names != sorted(set(parameter_names))
            or set(parameter_names) != expected_parameters
            or template_parameters != expected_parameters
        ):
            findings.append(Finding("QUERY_PARAMETER_CLOSURE_INVALID", f"/queries/{index}/parameters"))

        normalized = template.strip()
        if (
            FORBIDDEN_CYPHER.search(normalized)
            or not normalized.upper().startswith("MATCH ")
            or " RETURN " not in normalized.upper()
            or " ORDER BY " not in normalized.upper()
        ):
            findings.append(Finding("QUERY_NOT_READ_ONLY", f"/queries/{index}/cypher_template"))
        if not _canonical_strings(query["result_columns"]):
            findings.append(Finding("RESULT_COLUMNS_NOT_CANONICAL", f"/queries/{index}/result_columns"))

    try:
        expected_hash, expected_id = canonical_identity(candidate)
    except CanonicalizationFailure:
        findings.append(Finding("IDENTITY_CANONICALIZATION_ERROR", "/"))
    else:
        if candidate.get("spec_hash") != expected_hash:
            findings.append(Finding("SPEC_HASH_MISMATCH", "/spec_hash"))
        if candidate.get("profile_id") != expected_id:
            findings.append(Finding("PROFILE_ID_MISMATCH", "/profile_id"))
    return findings


def validate_candidate(candidate: Mapping[str, Any]) -> Result:
    findings = _schema_findings(candidate)
    if not findings:
        findings = _semantic_findings(candidate)
    unique = tuple(sorted(set(findings)))
    return Result("PASS" if not unique else "FAIL", unique)


def validate_record(path: Path) -> Result:
    value, findings = _read(path)
    if findings or value is None:
        return Result("FAIL", findings)
    return validate_candidate(value)


def _fixture_results() -> int:
    corpus, findings = _read(CASES)
    if findings or corpus is None:
        print(json.dumps({"outcome": "FAIL", "findings": [item.code for item in findings]}, sort_keys=True))
        return 1
    exit_code = 0
    for case in corpus["cases"]:
        result = validate_candidate(materialize_case(corpus, case))
        actual = sorted({item.code for item in result.findings})
        expected = case["expected"]
        matched = result.outcome == expected["outcome"] and actual == expected["findings"]
        print(json.dumps({"id": case["id"], "outcome": result.outcome, "findings": actual, "matched": matched}, sort_keys=True))
        exit_code |= 0 if matched else 1
    return exit_code


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("record", nargs="?", type=Path)
    parser.add_argument("--fixtures", action="store_true")
    args = parser.parse_args(argv)
    if args.fixtures:
        return _fixture_results()
    if args.record is None:
        parser.error("record is required unless --fixtures is used")
    result = validate_record(args.record)
    print(json.dumps({"outcome": result.outcome, "findings": [item.code for item in result.findings]}, sort_keys=True))
    return 0 if result.ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
