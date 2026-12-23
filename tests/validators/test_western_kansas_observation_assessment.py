from __future__ import annotations

import contextlib
import copy
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from tools.validators.evidence import validate_western_kansas_observation_assessment as validator

from tools.validators.evidence.validate_western_kansas_observation_assessment import (
    CASES_PATH,
    assess,
    candidate_from_case,
    validate_cases,
)


class WesternKansasObservationAssessmentTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        value = json.loads(Path(CASES_PATH).read_text(encoding="utf-8"))
        cls.cases = {
            case["case_id"]: candidate_from_case(value["base_candidate"], case)
            for case in value["cases"]
        }

    def test_exact_case_matrix_passes(self) -> None:
        self.assertEqual(validate_cases(), 0)

    def test_observed_direct_support(self) -> None:
        result = assess(copy.deepcopy(self.cases["observed_streamflow"]))
        self.assertEqual(result.outcome, "OBSERVED")
        self.assertEqual(result.reason_codes, ())

    def test_direct_support_must_match_claim_support(self) -> None:
        for field, mismatch in (("support_id", "station-999"), ("support_kind", "GRID_CELL")):
            with self.subTest(field=field):
                candidate = copy.deepcopy(self.cases["observed_streamflow"])
                candidate["claim"][field] = mismatch
                candidate["outcome"] = "ERROR"

                result = assess(candidate)

                self.assertEqual(result.outcome, "ERROR")
                self.assertEqual(result.reason_codes, ("SOURCE_SUPPORT_MISMATCH",))

    def test_cross_source_derivation(self) -> None:
        result = assess(copy.deepcopy(self.cases["derived_cross_source_stress"]))
        self.assertEqual(result.outcome, "DERIVED")
        self.assertEqual(result.reason_codes, ())

    def test_recent_publication_does_not_refresh_old_observation(self) -> None:
        result = assess(copy.deepcopy(self.cases["stale_observation"]))
        self.assertEqual(result.outcome, "STALE")
        self.assertEqual(result.reason_codes, ("OBSERVATION_STALE",))

    def test_timezone_less_analysis_timestamp_is_finite_error(self) -> None:
        result = assess(copy.deepcopy(self.cases["timezone_less_analysis_timestamp"]))
        self.assertEqual(result.outcome, "ERROR")
        self.assertEqual(result.reason_codes, ("TEMPORAL_ORDER_INVALID",))

    def test_timezone_less_source_timestamp_is_finite_error(self) -> None:
        candidate = copy.deepcopy(self.cases["observed_streamflow"])
        candidate["sources"][0]["observation_end"] = "2026-07-28T23:59:59"
        candidate["outcome"] = "ERROR"
        result = assess(candidate)
        self.assertEqual(result.outcome, "ERROR")
        self.assertEqual(result.reason_codes, ("TEMPORAL_ORDER_INVALID",))

    def test_groundwater_shortcuts_abstain(self) -> None:
        usdm = assess(copy.deepcopy(self.cases["deny_usdm_groundwater_inference"]))
        flow = assess(copy.deepcopy(self.cases["deny_streamflow_groundwater_inference"]))
        self.assertEqual(usdm.outcome, "ABSTAIN")
        self.assertEqual(flow.outcome, "ABSTAIN")

    def test_support_erasure_is_error(self) -> None:
        result = assess(copy.deepcopy(self.cases["deny_resampling_support_erasure"]))
        self.assertEqual(result.outcome, "ERROR")
        self.assertIn("SOURCE_SUPPORT_ERASURE_DENIED", result.reason_codes)

    def test_correction_and_supersession_differ(self) -> None:
        corrected = assess(copy.deepcopy(self.cases["corrected_observation"]))
        superseded = assess(copy.deepcopy(self.cases["superseded_observation"]))
        self.assertEqual(corrected.outcome, "OBSERVED")
        self.assertEqual(superseded.outcome, "ABSTAIN")

    def test_governance_claim_is_error(self) -> None:
        result = assess(copy.deepcopy(self.cases["deny_governance_claim"]))
        self.assertEqual(result.outcome, "ERROR")
        self.assertIn("GOVERNANCE_BOUNDARY_VIOLATION", result.reason_codes)


class ObservationInputFailureTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        matrix = json.loads(CASES_PATH.read_text(encoding="utf-8"))
        case = next(item for item in matrix["cases"] if item["case_id"] == "observed_streamflow")
        cls.valid_bytes = json.dumps(candidate_from_case(matrix["base_candidate"], case)).encode()

    def run_cli(self, paths, *, digit_limit=4300, cases=False):
        root = validator.REPO_ROOT
        env = {
            **os.environ,
            "KFM_NO_NETWORK": "1",
            "PYTHONDONTWRITEBYTECODE": "1",
            "PYTHONINTMAXSTRDIGITS": str(digit_limit),
            "PYTHONPATH": os.pathsep.join([str(root / "tools/ci/kfm_no_network"), str(root)]),
        }
        if cases:
            command = [sys.executable, "-c", (
                "import sys; from pathlib import Path; "
                "from tools.validators.evidence import "
                "validate_western_kansas_observation_assessment as validator; "
                "validator.CASES_PATH = Path(sys.argv[1]); "
                "sys.exit(validator.main(['--cases']))"
            )]
        else:
            command = [sys.executable, str(Path(validator.__file__))]
        return subprocess.run(
            [*command, *map(str, paths)], cwd=root, env=env,
            capture_output=True, text=True, timeout=30,
        )

    def test_cli_numeric_limits_preserve_batch_and_valid_output(self) -> None:
        for limit in (640, 4300):
            token = b"9" * (limit + 1)
            candidates = {
                "positive": token,
                "negative": b"-" + token,
                "nested": b'{"private-payload-marker":[' + token + b"]}",
            }
            for name, raw in candidates.items():
                with self.subTest(limit=limit, shape=name), tempfile.TemporaryDirectory() as tmp:
                    root = Path(tmp)
                    before, bad, after = [root / name for name in (
                        "a-valid.json", "m-invalid.json", "z-valid.json",
                    )]
                    before.write_bytes(self.valid_bytes)
                    bad.write_bytes(raw)
                    after.write_bytes(self.valid_bytes)
                    originals = {path: path.read_bytes() for path in (before, bad, after)}
                    control = self.run_cli([after], digit_limit=limit)
                    self.assertEqual(control.returncode, 0)
                    self.assertEqual(control.stderr, "")
                    control_report = json.loads(control.stdout)
                    # Deliberately pass reverse order: the existing sorted batch contract remains.
                    result = self.run_cli([after, bad, before], digit_limit=limit)
                    self.assertEqual(result.returncode, 1)
                    self.assertEqual(result.stderr, "")
                    reports = [json.loads(line) for line in result.stdout.splitlines()]
                    self.assertEqual(reports, [
                        {**control_report, "file": before.name},
                        {"file": bad.name, "outcome": "ERROR",
                         "reason_codes": ["INPUT_UNAVAILABLE"], "scope": validator.SCOPE},
                        control_report,
                    ])
                    self.assertNotIn(str(root), result.stdout)
                    self.assertNotIn("private-payload-marker", result.stdout)
                    self.assertNotIn(token.decode(), result.stdout)
                    self.assertEqual(originals, {path: path.read_bytes() for path in originals})

    def test_cli_existing_read_failures_keep_finite_diagnostics(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            syntax, encoding, missing, directory, valid = [root / name for name in (
                "a-syntax.json", "b-encoding.json", "c-missing.json", "d-directory", "z-valid.json",
            )]
            syntax.write_bytes(b'{"private-payload-marker":')
            encoding.write_bytes(b"\xff\xfe")
            directory.mkdir()
            valid.write_bytes(self.valid_bytes)
            originals = {path: path.read_bytes() for path in (syntax, encoding, valid)}
            result = self.run_cli([valid, directory, missing, encoding, syntax])
            self.assertEqual((result.returncode, result.stderr), (1, ""))
            reports = [json.loads(line) for line in result.stdout.splitlines()]
            self.assertEqual([report["file"] for report in reports], [
                path.name for path in (syntax, encoding, missing, directory, valid)
            ])
            self.assertTrue(all(report["reason_codes"] == ["INPUT_UNAVAILABLE"] for report in reports[:4]))
            self.assertEqual(reports[-1]["outcome"], "OBSERVED")
            self.assertNotIn(str(root), result.stdout)
            self.assertNotIn("private-payload-marker", result.stdout)
            self.assertFalse(missing.exists())
            self.assertTrue(directory.is_dir())
            self.assertEqual(originals, {path: path.read_bytes() for path in originals})

    def test_case_matrix_numeric_limit_is_a_finite_unavailable_result(self) -> None:
        for raw in (b"9" * 641, b'{"base_candidate":{"value":' + b"9" * 641 + b'},"cases":[]}'):
            with self.subTest(shape=raw[:1]), tempfile.TemporaryDirectory() as tmp:
                path = Path(tmp) / "cases.json"
                path.write_bytes(raw)
                result = self.run_cli([path], digit_limit=640, cases=True)
                self.assertEqual((result.returncode, result.stderr), (1, ""))
                self.assertEqual(json.loads(result.stdout), {
                    "outcome": "ERROR", "reason_codes": ["CASES_UNAVAILABLE"],
                })
                self.assertEqual(path.read_bytes(), raw)

    def test_decoder_recursion_failure_is_finite_at_each_reader(self) -> None:
        # Decoder recursion limits differ by interpreter. Exercise the raised
        # failure at the read boundary without relying on an unsafe input depth.
        for entrypoint in ("files", "cases"):
            with self.subTest(entrypoint=entrypoint), tempfile.TemporaryDirectory() as tmp:
                good = Path(tmp) / "z-valid.json"
                good.write_bytes(self.valid_bytes)
                bad = Path(tmp) / "a-unreadable.json"
                original_load = validator._load_json

                def load(path):
                    if path == bad or (entrypoint == "cases" and path == validator.CASES_PATH):
                        raise RecursionError("private-payload-marker")
                    return original_load(path)

                stdout = io.StringIO()
                with mock.patch.object(validator, "_load_json", side_effect=load), contextlib.redirect_stdout(stdout):
                    code = validator.main([str(good), str(bad)] if entrypoint == "files" else ["--cases"])
                self.assertEqual(code, 1)
                reports = [json.loads(line) for line in stdout.getvalue().splitlines()]
                self.assertEqual(reports[0]["reason_codes"], [
                    "INPUT_UNAVAILABLE" if entrypoint == "files" else "CASES_UNAVAILABLE",
                ])
                self.assertEqual(reports[0]["outcome"], "ERROR")
                if entrypoint == "files":
                    self.assertEqual(reports[-1]["outcome"], "OBSERVED")
                self.assertNotIn("private-payload-marker", stdout.getvalue())
                self.assertEqual(good.read_bytes(), self.valid_bytes)

    def test_assessment_defects_are_not_relabelled_as_input_failures(self) -> None:
        for error_type in (OSError, UnicodeError, ValueError, RecursionError, RuntimeError,
                           MemoryError, KeyboardInterrupt, SystemExit):
            with self.subTest(error=error_type.__name__), tempfile.TemporaryDirectory() as tmp:
                path = Path(tmp) / "valid.json"
                path.write_bytes(self.valid_bytes)
                error = error_type("internal-defect-marker")
                stdout = io.StringIO()
                with mock.patch.object(validator, "assess", side_effect=error), contextlib.redirect_stdout(stdout):
                    with self.assertRaises(error_type) as raised:
                        validator.main([str(path)])
                self.assertIs(raised.exception, error)
                self.assertEqual(stdout.getvalue(), "")

    def test_unexpected_loader_failures_remain_visible(self) -> None:
        for entrypoint in ("files", "cases"):
            for error_type in (RuntimeError, MemoryError, KeyboardInterrupt, SystemExit):
                with self.subTest(entrypoint=entrypoint, error=error_type.__name__):
                    error = error_type("internal-defect-marker")
                    stdout = io.StringIO()
                    with mock.patch.object(validator, "_load_json", side_effect=error), contextlib.redirect_stdout(stdout):
                        with self.assertRaises(error_type) as raised:
                            validator.main(["synthetic.json"] if entrypoint == "files" else ["--cases"])
                    self.assertIs(raised.exception, error)
                    self.assertEqual(stdout.getvalue(), "")


if __name__ == "__main__":
    unittest.main()
