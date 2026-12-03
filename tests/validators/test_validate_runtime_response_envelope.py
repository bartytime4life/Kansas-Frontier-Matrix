from __future__ import annotations

import copy
import decimal
import importlib.util
import io
import json
import subprocess
import sys
import tempfile
import unittest
from contextlib import ExitStack, redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch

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

    def test_decode_limits_return_finite_errors(self) -> None:
        cases = {
            "large-integer-root": (b"9" * 5000, ("JSON_INVALID",)),
            "large-integer-value": (b'{"unexpected":' + b"9" * 5000 + b"}", ("JSON_INVALID",)),
            # Decoder recursion limits differ across supported Python versions.
            # Successful decoding still reaches the existing root/schema rejection.
            "nested-array": (b"[" * 10000 + b"0" + b"]" * 10000,
                             ("JSON_INVALID", "ROOT_NOT_OBJECT")),
            "nested-object-value": (b'{"unexpected":' + b"[" * 30000 + b"0" + b"]" * 30000 + b"}",
                                    ("JSON_INVALID", "SCHEMA_INVALID")),
        }
        with tempfile.TemporaryDirectory() as directory:
            for name, (payload, expected) in cases.items():
                with self.subTest(case=name):
                    self.assertLess(len(payload), validator_module.MAX_JSON_BYTES)
                    path = Path(directory) / (name + ".json")
                    path.write_bytes(payload)
                    completed = subprocess.run(
                        [sys.executable, "-X", "int_max_str_digits=4300", str(MODULE_PATH), str(path)],
                        cwd=REPO_ROOT, capture_output=True, text=True, check=False,
                    )
                    self.assertEqual(completed.returncode, 1)
                    self.assertIn(completed.stdout, [f"FAIL {path}: {code}\n" for code in expected])
                    self.assertEqual(completed.stderr, "")
                    self.assertEqual(path.read_bytes(), payload)

    def test_decode_failures_do_not_abort_file_batches(self) -> None:
        valid = self.fixture_root / "valid/valid_2.json"
        valid_bytes = valid.read_bytes()
        with tempfile.TemporaryDirectory() as directory:
            integer, nested = Path(directory) / "integer.json", Path(directory) / "nested.json"
            integer.write_bytes(b"9" * 5000)
            nested.write_bytes(b"[" * 10000 + b"0" + b"]" * 10000)
            completed = subprocess.run(
                [sys.executable, "-X", "int_max_str_digits=4300", str(MODULE_PATH),
                 str(integer), str(valid), str(nested), str(valid)],
                cwd=REPO_ROOT, capture_output=True, text=True, check=False,
            )
            self.assertEqual(completed.returncode, 1)
            self.assertIn(completed.stdout.splitlines(), [
                [f"FAIL {integer}: JSON_INVALID", f"OK {valid}",
                 f"FAIL {nested}: {code}", f"OK {valid}"]
                for code in ("JSON_INVALID", "ROOT_NOT_OBJECT")
            ])
            self.assertEqual(completed.stderr, "")
            self.assertEqual(integer.read_bytes(), b"9" * 5000)
            self.assertEqual(nested.read_bytes(), b"[" * 10000 + b"0" + b"]" * 10000)
        self.assertEqual(valid.read_bytes(), valid_bytes)

    def test_decoder_exceptions_are_classified_on_every_interpreter(self) -> None:
        valid = self.fixture_root / "valid/valid_2.json"
        for error in (ValueError("integer limit"), RecursionError("decoder depth")):
            with self.subTest(error=type(error).__name__):
                with patch.object(validator_module.json, "loads", side_effect=error):
                    self.assertEqual(validator_module.validate_path(valid, self.validator), ["JSON_INVALID"])

    def test_json_error_classifications_remain_distinct(self) -> None:
        cases = [
            (b'{"id":"a","id":"b"}', "JSON_DUPLICATE_KEY"),
            (b'{"unexpected":NaN}', "JSON_NONFINITE_NUMBER"),
            (b'{"unexpected":1e999}', "JSON_NONFINITE_NUMBER"),
            (b'{"unexpected":', "JSON_INVALID"),
            (b'\xff', "JSON_INVALID"),
            (b'[]', "ROOT_NOT_OBJECT"),
            (b'{}', "SCHEMA_INVALID"),
            (b' ' * (validator_module.MAX_JSON_BYTES + 1), "FILE_TOO_LARGE"),
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "case.json"
            for payload, expected in cases:
                with self.subTest(expected=expected, prefix=payload[:20]):
                    path.write_bytes(payload)
                    self.assertEqual(validator_module.validate_path(path, self.validator), [expected])
                    self.assertEqual(path.read_bytes(), payload)
            self.assertEqual(validator_module.validate_path(Path(directory) / "missing.json", self.validator), ["FILE_NOT_FOUND"])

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

    def test_fixture_mode_rejects_explicit_files(self) -> None:
        valid = self.fixture_root / "valid/valid_2.json"
        invalid = sorted((self.fixture_root / "invalid").glob("*.json"))[0]
        with tempfile.TemporaryDirectory() as directory:
            missing = Path(directory) / "missing.json"
            for paths in ([valid], [invalid], [missing], [valid, invalid]):
                for args in (["--fixtures", *map(str, paths)], [*map(str, paths), "--fixtures"]):
                    with self.subTest(args=args):
                        completed = subprocess.run(
                            [sys.executable, str(MODULE_PATH), *args], cwd=REPO_ROOT,
                            capture_output=True, text=True, check=False,
                        )
                        self.assertEqual(completed.returncode, 2, completed.stdout + completed.stderr)
                        self.assertEqual(completed.stdout, "")
                        self.assertIn("--fixtures cannot be combined with input files", completed.stderr)
                        self.assertNotIn("Traceback", completed.stderr)

    def test_fixture_conflict_precedes_configuration_and_dispatch(self) -> None:
        for args in (["--fixtures", "one.json", "two.json"], ["one.json", "two.json", "--fixtures"]):
            with self.subTest(args=args), ExitStack() as stack:
                for name in ("_validator", "_run_fixtures", "_run_files"):
                    stack.enter_context(patch.object(validator_module, name, side_effect=AssertionError("unexpected work")))
                stdout, stderr = io.StringIO(), io.StringIO()
                with redirect_stdout(stdout), redirect_stderr(stderr), self.assertRaises(SystemExit) as raised:
                    validator_module.main(args)
                self.assertEqual(raised.exception.code, 2)
                self.assertEqual(stdout.getvalue(), "")

    def test_file_cli_retains_single_and_multiple_input_validation(self) -> None:
        valid = self.fixture_root / "valid/valid_2.json"
        invalid = sorted((self.fixture_root / "invalid").glob("*.json"))[0]
        with tempfile.TemporaryDirectory() as directory:
            cases = [([valid], 0), ([invalid], 1), ([Path(directory) / "missing.json"], 1),
                     ([valid, valid], 0), ([valid, invalid], 1)]
            for paths, expected_code in cases:
                with self.subTest(paths=paths):
                    completed = subprocess.run(
                        [sys.executable, str(MODULE_PATH), *map(str, paths)], cwd=REPO_ROOT,
                        capture_output=True, text=True, check=False,
                    )
                    self.assertEqual(completed.returncode, expected_code, completed.stdout + completed.stderr)
                    self.assertEqual(len(completed.stdout.splitlines()), len(paths))
                    self.assertEqual(completed.stderr, "")


if __name__ == "__main__":
    unittest.main()
