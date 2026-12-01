from __future__ import annotations

import copy
import importlib.util
import json
import socket
import subprocess
import sys
import tempfile
import unittest
from decimal import localcontext
from pathlib import Path
from unittest import mock

from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parents[2]
MODULE_PATH = ROOT / "tools/validators/validate_period_boundary_predicate_disclosure.py"
SPEC = importlib.util.spec_from_file_location(
    "period_boundary_predicate_disclosure_validator", MODULE_PATH
)
assert SPEC and SPEC.loader
MODULE = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = MODULE
SPEC.loader.exec_module(MODULE)


class PeriodBoundaryPredicateDisclosureTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.manifest = json.loads(MODULE.FIXTURE_PATH.read_text(encoding="utf-8"))

    def _case(self, name: str) -> dict[str, object]:
        return next(entry for entry in self.manifest["cases"] if entry["name"] == name)

    def _candidate(self, name: str) -> dict[str, object]:
        return MODULE.materialize_fixture_case(self.manifest, self._case(name))

    def test_schema_is_valid_closed_draft_2020_12(self) -> None:
        schema = MODULE._load_schema()
        Draft202012Validator.check_schema(schema)
        self.assertFalse(schema["additionalProperties"])
        self.assertEqual(schema["x-kfm"]["status"], "PROPOSED_INACTIVE")

    def test_fixture_manifest_matches_exact_outcomes(self) -> None:
        results = MODULE.validate_fixture_manifest()
        self.assertEqual(len(results), 26)
        self.assertTrue(all(item["ok"] for item in results), results)

    def test_pass_fixtures_cover_all_thirteen_relations(self) -> None:
        relation_cases = [
            entry
            for entry in self.manifest["cases"]
            if entry["name"].startswith("pass_relation_")
        ]
        observed = {
            MODULE.compute_predicate(
                self._candidate(entry["name"])["left_window"],
                self._candidate(entry["name"])["right_window"],
            )
            for entry in relation_cases
        }
        self.assertEqual(observed, MODULE.PREDICATES)
        self.assertTrue(
            all(MODULE.validate_candidate(self._candidate(entry["name"])).outcome == "PASS" for entry in relation_cases)
        )

    def test_meeting_intersection_respects_boundary_inclusion(self) -> None:
        half_open = self._candidate("pass_relation_meets")
        closed = self._candidate("pass_closed_meeting_is_point")
        mixed = self._candidate("pass_mixed_explicit_meeting_is_point")
        self.assertEqual(MODULE.compute_intersection_shape(half_open["left_window"], half_open["right_window"]), "EMPTY")
        self.assertEqual(MODULE.compute_intersection_shape(closed["left_window"], closed["right_window"]), "POINT")
        self.assertEqual(MODULE.compute_intersection_shape(mixed["left_window"], mixed["right_window"]), "POINT")

    def test_unresolved_references_abstain(self) -> None:
        for name in (
            "abstain_claim_scope_unresolved",
            "abstain_window_reference_unresolved",
        ):
            self.assertEqual(MODULE.validate_candidate(self._candidate(name)).outcome, "ABSTAIN")

    def test_semantic_mismatches_fail_closed(self) -> None:
        expected = {
            "deny_predicate_mismatch": ["PREDICATE_MISMATCH"],
            "deny_intersection_shape_mismatch": ["INTERSECTION_SHAPE_MISMATCH"],
            "deny_closed_convention_mismatch": ["INTERVAL_CONVENTION_MISMATCH"],
            "deny_mixed_convention_not_mixed": ["INTERVAL_CONVENTION_MISMATCH"],
            "deny_zero_duration_interval": ["INTERVAL_ORDER_INVALID"],
            "deny_non_utc_endpoint": ["UTC_TIMESTAMP_REQUIRED"],
            "deny_noncanonical_evidence_refs": ["EVIDENCE_REFS_NOT_CANONICAL"],
        }
        for name, codes in expected.items():
            self.assertEqual(MODULE.validate_candidate(self._candidate(name)).codes, codes)

    def test_profile_hash_replays_and_binds_semantics(self) -> None:
        candidate = self._candidate("pass_relation_overlaps")
        self.assertEqual(candidate["profile_spec_hash"], MODULE.compute_profile_hash(candidate))
        changed = copy.deepcopy(candidate)
        changed["explanation"] = "A materially different synthetic boundary explanation for hash replay."
        self.assertNotEqual(candidate["profile_spec_hash"], MODULE.compute_profile_hash(changed))

    def test_fixture_replay_is_deterministic_and_no_network(self) -> None:
        with mock.patch.object(socket, "create_connection", side_effect=AssertionError("network denied")), mock.patch.object(
            socket, "socket", side_effect=AssertionError("network denied")
        ):
            first = MODULE.validate_fixture_manifest()
            second = MODULE.validate_fixture_manifest()
        self.assertEqual(first, second)

    def _assert_result(self, candidate, outcome, codes, fields=None):
        candidate["profile_spec_hash"] = MODULE.compute_profile_hash(candidate)
        original = copy.deepcopy(candidate)
        result = MODULE.validate_candidate(candidate)
        self.assertEqual((outcome, sorted(codes)), (result.outcome, result.codes))
        if fields is not None:
            self.assertEqual(sorted(fields), [(f.code, f.field) for f in result.findings])
        self.assertEqual(original, candidate)
        return result

    def _timestamps(self, candidate):
        return [("/observed_at", candidate, "observed_at")] + [
            (f"/{side}/{key}", candidate[side], key)
            for side in ("left_window", "right_window") for key in ("start", "end")
        ]

    def _conventions(self):
        return {
            "CLOSED": ((True, True), (True, True)),
            "OPEN": ((False, False), (False, False)),
            "LEFT_CLOSED_RIGHT_OPEN": ((True, False), (True, False)),
            "LEFT_OPEN_RIGHT_CLOSED": ((False, True), (False, True)),
            "MIXED_EXPLICIT": ((True, True), (True, False)),
        }

    def _set_convention(self, candidate, convention):
        candidate["interval_convention"] = convention
        for side, flags in zip(("left_window", "right_window"), self._conventions()[convention]):
            candidate[side].update(start_inclusive=flags[0], end_inclusive=flags[1])

    def _stamp(self, digits, rank, second="00"):
        return "2026-08-03T12:00:" + second + "." + "0" * (digits - 1) + str(rank) + "Z"

    def test_all_relations_and_conventions_retain_exact_fractional_order(self):
        endpoints = {
            "BEFORE": (1, 2, 3, 4), "MEETS": (1, 2, 2, 3),
            "OVERLAPS": (1, 3, 2, 4), "STARTS": (1, 2, 1, 3),
            "DURING": (2, 3, 1, 4), "FINISHES": (2, 3, 1, 3),
            "EQUALS": (1, 2, 1, 2), "FINISHED_BY": (1, 3, 2, 3),
            "CONTAINS": (1, 4, 2, 3), "STARTED_BY": (1, 3, 1, 2),
            "OVERLAPPED_BY": (2, 4, 1, 3), "MET_BY": (2, 3, 1, 2),
            "AFTER": (3, 4, 1, 2),
        }
        self.assertEqual(set(endpoints), MODULE.PREDICATES)
        for convention, (left_flags, right_flags) in self._conventions().items():
            for relation, ranks in endpoints.items():
                if relation in ("BEFORE", "AFTER"):
                    shape = "EMPTY"
                elif relation in ("MEETS", "MET_BY"):
                    included = (left_flags[1] and right_flags[0] if relation == "MEETS"
                                else right_flags[1] and left_flags[0])
                    shape = "POINT" if included else "EMPTY"
                else:
                    shape = "INTERVAL"
                for digits in (6, 7, 9, 40):
                    with self.subTest(convention=convention, relation=relation, digits=digits), localcontext() as context:
                        context.prec = 6
                        candidate = self._candidate("pass_relation_" + relation.lower())
                        self._set_convention(candidate, convention)
                        for (_, target, key), rank in zip(self._timestamps(candidate)[1:], ranks):
                            target[key] = self._stamp(digits, rank)
                        candidate["declared_intersection_shape"] = shape
                        self._assert_result(candidate, "PASS", [])
                        self.assertEqual(relation, MODULE.compute_predicate(candidate["left_window"], candidate["right_window"]))
                        self.assertEqual(shape, MODULE.compute_intersection_shape(candidate["left_window"], candidate["right_window"]))

    def test_fractional_gaps_and_overlaps_cannot_claim_to_meet(self):
        for convention, (left_flags, right_flags) in self._conventions().items():
            for reverse in (False, True):
                for overlap in (False, True):
                    for digits in (6, 7, 9, 40):
                        with self.subTest(convention=convention, reverse=reverse, overlap=overlap, digits=digits):
                            candidate = self._candidate("pass_relation_meets")
                            self._set_convention(candidate, convention)
                            low, high = self._stamp(digits, 1, "01"), self._stamp(digits, 2, "01")
                            spans = [("2026-08-03T12:00:00Z", high if overlap else low),
                                     (low if overlap else high, "2026-08-03T12:00:02Z")]
                            if reverse:
                                spans.reverse()
                            for side, (start, end) in zip(("left_window", "right_window"), spans):
                                candidate[side].update(start=start, end=end)
                            included = right_flags[1] and left_flags[0] if reverse else left_flags[1] and right_flags[0]
                            candidate.update(declared_predicate="MET_BY" if reverse else "MEETS",
                                             declared_intersection_shape="POINT" if included else "EMPTY")
                            findings = [("PREDICATE_MISMATCH", "/declared_predicate")]
                            if overlap or included:
                                findings.append(("INTERSECTION_SHAPE_MISMATCH", "/declared_intersection_shape"))
                            self._assert_result(candidate, "DENY", [code for code, _ in findings], findings)

    def test_timestamp_format_is_enforced_without_optional_checkers(self):
        invalid = (
            "2026-01-01T00:00:00", "2026-01-01 00:00:00Z",
            "2026-01-01T24:00:00Z", "9999-12-31T24:00:00Z",
            "2026-01-01T23:59:60Z", "2026-01-01T00:60:00Z",
            "2026-02-29T00:00:00Z", "0000-01-01T00:00:00Z",
            "2026-01-01T00:00:00+24:00", "2026-01-01T00:00:00+00:60",
            "2026-01-01T00:00:00,1Z", "2026-W01-1T00:00:00Z",
            "2026-01-01T00:00Z", "2026-01-01T00:00:00Z\n",
        )
        for optional in (True, False):
            checkers = MODULE.FormatChecker.checkers.copy() if optional else {}
            with mock.patch.dict(MODULE.FormatChecker.checkers, checkers, clear=True):
                for index in range(5):
                    for value in invalid:
                        with self.subTest(optional=optional, index=index, value=value):
                            candidate = self._candidate("pass_relation_meets")
                            field, target, key = self._timestamps(candidate)[index]
                            target[key] = value
                            self._assert_result(candidate, "ERROR", ["SCHEMA_INVALID"], [("SCHEMA_INVALID", field)])

    def test_noncanonical_utc_is_finite_and_other_findings_survive(self):
        for convention in self._conventions():
            for index in range(5):
                for suffix in ("z", "+00:00", "-00:00", "+01:00"):
                    with self.subTest(convention=convention, index=index, suffix=suffix):
                        candidate = self._candidate("pass_relation_overlaps")
                        self._set_convention(candidate, convention)
                        field, target, key = self._timestamps(candidate)[index]
                        target[key] = target[key][:-1] + suffix
                        self._assert_result(candidate, "DENY", ["UTC_TIMESTAMP_REQUIRED"], [("UTC_TIMESTAMP_REQUIRED", field)])
        candidate = self._candidate("pass_relation_meets")
        candidate["left_window"]["start"] = candidate["left_window"]["start"][:-1] + "z"
        candidate["right_window"]["end"] = candidate["right_window"]["start"]
        candidate["claim_scope"]["resolution"] = "UNRESOLVED"
        candidate["interval_convention"] = "CLOSED"
        findings = [("UTC_TIMESTAMP_REQUIRED", "/left_window/start"),
                    ("INTERVAL_ORDER_INVALID", "/right_window"),
                    ("CLAIM_SCOPE_UNRESOLVED", "/claim_scope/resolution"),
                    ("INTERVAL_CONVENTION_MISMATCH", "/interval_convention")]
        self._assert_result(candidate, "DENY", [code for code, _ in findings], findings)

    def test_comparison_normalization_preserves_complete_hash_inputs(self):
        for index in range(5):
            for spelling in ("lowercase_t", "zero_fraction"):
                with self.subTest(index=index, spelling=spelling):
                    candidate = self._candidate("pass_relation_meets")
                    previous = candidate["profile_spec_hash"]
                    _, target, key = self._timestamps(candidate)[index]
                    target[key] = (target[key].replace("T", "t") if spelling == "lowercase_t"
                                   else target[key][:-1] + "." + "0" * 40 + "Z")
                    self.assertNotEqual(previous, MODULE.compute_profile_hash(candidate))
                    self._assert_result(candidate, "PASS", [])

    def test_equal_or_reversed_fractional_intervals_still_deny(self):
        for side in ("left_window", "right_window"):
            for reverse in (False, True):
                with self.subTest(side=side, reverse=reverse):
                    candidate = self._candidate("pass_relation_meets")
                    candidate[side].update(start=self._stamp(40, 2), end=self._stamp(40, 1 if reverse else 2))
                    self._assert_result(candidate, "DENY", ["INTERVAL_ORDER_INVALID"], [("INTERVAL_ORDER_INVALID", "/" + side)])

    def test_cli_returns_structured_utc_denial(self):
        candidate = self._candidate("pass_relation_meets")
        candidate["left_window"]["end"] = candidate["left_window"]["end"][:-1] + "z"
        candidate["profile_spec_hash"] = MODULE.compute_profile_hash(candidate)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "candidate.json"
            original = json.dumps(candidate).encode()
            path.write_bytes(original)
            result = subprocess.run([sys.executable, str(MODULE_PATH), "--input", str(path)], capture_output=True, text=True, timeout=15)
            self.assertEqual(1, result.returncode)
            self.assertEqual("", result.stderr)
            self.assertEqual({"outcome": "DENY", "codes": ["UTC_TIMESTAMP_REQUIRED"]}, json.loads(result.stdout))
            self.assertEqual(original, path.read_bytes())


if __name__ == "__main__":
    unittest.main()
