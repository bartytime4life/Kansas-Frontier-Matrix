from __future__ import annotations

import copy
import decimal
import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
MODULE_PATH = REPO_ROOT / "tools/validators/validate_runtime_response_envelope.py"
SPEC = importlib.util.spec_from_file_location("runtime_response_validator", MODULE_PATH)
assert SPEC is not None and SPEC.loader is not None
validator_module = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = validator_module
SPEC.loader.exec_module(validator_module)


class RuntimeResponsePrecisionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.validator = validator_module._validator()
        cls.fixture_root = REPO_ROOT / "fixtures/contracts/v1/runtime/runtime_response_envelope"
        cls.answer = json.loads((cls.fixture_root / "valid/valid_2.json").read_text(encoding="utf-8"))

    def _temporary_findings(self, value: dict[str, object]) -> list[str]:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "case.json"
            path.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")
            return validator_module.validate_path(path, self.validator)

    def test_answer_discloses_requested_and_actual_precision(self) -> None:
        self.assertEqual(
            validator_module.validate_path(self.fixture_root / "valid/valid_2.json", self.validator),
            [],
        )
        actual = self.answer["precision_actually_used"]
        self.assertEqual(actual["spatial"]["resolution"], "250 m modeled grid")
        self.assertEqual(actual["requested_precision"]["spatial"], "30 m")

    def test_answer_without_precision_fails_schema(self) -> None:
        value = copy.deepcopy(self.answer)
        value.pop("precision_actually_used")
        self.assertEqual(self._temporary_findings(value), ["SCHEMA_INVALID"])

    def test_negative_outcome_cannot_leak_precision(self) -> None:
        value = copy.deepcopy(self.answer)
        value["outcome"] = "ABSTAIN"
        value["reason_code"] = "INSUFFICIENT_EVIDENCE"
        value["evidence_refs"] = []
        self.assertEqual(self._temporary_findings(value), ["SCHEMA_INVALID"])

    def test_precision_evidence_must_be_top_level(self) -> None:
        value = copy.deepcopy(self.answer)
        value["precision_actually_used"]["evidence_refs"][0]["ref"] = "obs:2"
        self.assertEqual(
            self._temporary_findings(value),
            ["PRECISION_EVIDENCE_NOT_TOP_LEVEL"],
        )

    def test_generalization_requires_transform_receipt(self) -> None:
        value = copy.deepcopy(self.answer)
        value["precision_actually_used"]["spatial"]["generalization_applied"] = True
        self.assertEqual(
            self._temporary_findings(value),
            ["GENERALIZATION_RECEIPT_REQUIRED"],
        )
        value["precision_actually_used"]["transform_receipt_refs"] = [
            "urn:kfm:transform-receipt:synthetic-generalization-v1"
        ]
        self.assertEqual(self._temporary_findings(value), [])

    def test_precision_interval_must_not_be_inverted(self) -> None:
        value = copy.deepcopy(self.answer)
        interval = value["precision_actually_used"]["temporal"]["observation_interval"]
        interval["start"], interval["end"] = interval["end"], interval["start"]
        self.assertEqual(
            self._temporary_findings(value),
            ["PRECISION_INTERVAL_INVERTED"],
        )

    def test_precision_clock_order_preserves_declared_fraction(self) -> None:
        tail = "0" * 40
        cases = [
            ("2026-12-03T00:00:02Z", "2026-12-03T00:00:01Z", True),
            ("2026-12-03T00:00:00.0000002Z", "2026-12-03T00:00:00.0000001Z", True),
            ("2026-12-03T00:00:00.0000001Z", "2026-12-03T00:00:00.0000002Z", False),
            (f"2026-12-03T00:00:00.{tail}2Z", f"2026-12-03T00:00:00.{tail}1Z", True),
            ("2026-12-02T18:00:00.0000002-06:00", "2026-12-03T00:00:00.0000001Z", True),
            ("2026-12-02T18:00:00.1000000000-06:00", "2026-12-03T00:00:00.1Z", False),
            ("2026-12-03t00:00:02z", "2026-12-03t00:00:01z", True),
            ("2026-12-03t00:00:00z", "2026-12-03T00:00:00-00:00", False),
            ("0001-01-01T00:00:00+23:59", "0001-01-01T00:00:00Z", False),
            ("9999-12-31T23:59:59-23:59", "9999-12-31T23:59:59Z", True),
        ]
        for precision in (2, 28):
            with decimal.localcontext() as context:
                context.prec = precision
                for start, end, inverted in cases:
                    with self.subTest(start=start, end=end, precision=precision):
                        value = copy.deepcopy(self.answer)
                        value["precision_actually_used"]["temporal"]["observation_interval"] = {
                            "start": start, "end": end,
                        }
                        self.assertEqual(
                            self._temporary_findings(value),
                            ["PRECISION_INTERVAL_INVERTED"] if inverted else [],
                        )

    def test_precision_clock_grammar_remains_schema_owned(self) -> None:
        invalid = [
            "2026-12-03 00:00:00Z", "2026-12-03T00:00:00,1Z",
            "2026-W49-4T00:00:00Z", "2026-12-03T00:00:00+00:00:30",
            "2026-12-03T00:00:60Z", "2026-02-30T00:00:00Z",
            "2026-12-03T00:00:00", "2026-12-03T00:00:00Z\n",
        ]
        for timestamp in invalid:
            for field in ("issued_at", "observation_interval"):
                with self.subTest(timestamp=timestamp, field=field):
                    value = copy.deepcopy(self.answer)
                    if field == "issued_at":
                        value[field] = timestamp
                    else:
                        value["precision_actually_used"]["temporal"][field] = {
                            "start": timestamp, "end": timestamp,
                        }
                    self.assertEqual(self._temporary_findings(value), ["SCHEMA_INVALID"])

    def test_precision_clock_cli_preserves_payloads_and_finite_outcomes(self) -> None:
        cases = [
            ("2026-12-03T00:00:00.0000002Z", "2026-12-03T00:00:00.0000001Z", True),
            ("2026-12-03t00:00:02z", "2026-12-03t00:00:01z", True),
            ("2026-12-02T18:00:00.1000000000-06:00", "2026-12-03T00:00:00.1Z", False),
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "clock.json"
            for start, end, inverted in cases:
                with self.subTest(start=start, end=end):
                    value = copy.deepcopy(self.answer)
                    value["precision_actually_used"]["temporal"]["observation_interval"] = {
                        "start": start, "end": end,
                    }
                    payload = (json.dumps(value) + "\n").encode("utf-8")
                    path.write_bytes(payload)
                    completed = subprocess.run(
                        [sys.executable, str(MODULE_PATH), str(path)],
                        cwd=REPO_ROOT, capture_output=True, text=True, check=False,
                    )
                    self.assertEqual(completed.returncode, 1 if inverted else 0)
                    expected = f"FAIL {path}: PRECISION_INTERVAL_INVERTED\n" if inverted else f"OK {path}\n"
                    self.assertEqual(completed.stdout, expected)
                    self.assertEqual(completed.stderr, "")
                    self.assertEqual(path.read_bytes(), payload)

    def test_duplicate_keys_fail_closed(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "duplicate.json"
            path.write_text('{"id":"a","id":"b"}\n', encoding="utf-8")
            self.assertEqual(validator_module.validate_path(path, self.validator), ["JSON_DUPLICATE_KEY"])

    def test_fixture_cli_passes_existing_fixture_lanes(self) -> None:
        completed = subprocess.run(
            [sys.executable, str(MODULE_PATH), "--fixtures"],
            cwd=REPO_ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(completed.returncode, 0, completed.stdout + completed.stderr)
        self.assertIn("EXPECTED_FAIL", completed.stdout)


if __name__ == "__main__":
    unittest.main()
