from __future__ import annotations

import contextlib
import importlib.util
import io
import json
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest import mock


# Keep this focused helper suite runnable in the repository's no-network
# development profile. Hosted CI installs the declared jsonschema/referencing
# dependencies before importing the runner.
if importlib.util.find_spec("jsonschema") is None:
    jsonschema_stub = types.ModuleType("jsonschema")
    jsonschema_stub.Draft202012Validator = object
    jsonschema_stub.FormatChecker = object
    sys.modules["jsonschema"] = jsonschema_stub

if importlib.util.find_spec("referencing") is None:
    referencing_stub = types.ModuleType("referencing")
    referencing_stub.Registry = object
    referencing_stub.Resource = object
    sys.modules["referencing"] = referencing_stub

from tools.validators._common import jsonschema_runner


_DEFAULT_FIXTURE_DIRECTORY = object()


class _SyntheticError:
    def __init__(self, message: str):
        self.message = message
        self.path = ()


class _SyntheticValidator:
    def iter_errors(self, instance):
        if instance.get("raise_error"):
            raise RuntimeError("synthetic validator failure")
        if instance.get("valid"):
            return []
        return [_SyntheticError("synthetic schema rejection")]


class JsonSchemaRunnerTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary_directory.name)
        self.fixtures = self.root / "fixtures"
        (self.fixtures / "valid").mkdir(parents=True)
        (self.fixtures / "invalid").mkdir(parents=True)
        self.validator = _SyntheticValidator()

    def tearDown(self) -> None:
        self.temporary_directory.cleanup()

    def _write_json(self, lane: str, filename: str, payload: dict[str, bool]) -> Path:
        path = self.fixtures / lane / filename
        path.write_text(json.dumps(payload) + "\n", encoding="utf-8")
        return path

    def _run(self, argv, *, fixtures_dir=_DEFAULT_FIXTURE_DIRECTORY):
        stdout = io.StringIO()
        stderr = io.StringIO()
        with (
            mock.patch.object(
                jsonschema_runner,
                "load_validator",
                return_value=self.validator,
            ),
            contextlib.redirect_stdout(stdout),
            contextlib.redirect_stderr(stderr),
        ):
            exit_code = jsonschema_runner.run(
                self.root / "synthetic.schema.json",
                self.fixtures
                if fixtures_dir is _DEFAULT_FIXTURE_DIRECTORY
                else fixtures_dir,
                argv,
            )
        return exit_code, stdout.getvalue(), stderr.getvalue()

    def _schema_path(self) -> Path:
        schema_path = self.root / "synthetic.schema.json"
        schema_path.write_text(
            '{"$schema":"https://json-schema.org/draft/2020-12/schema"}\n',
            encoding="utf-8",
        )
        return schema_path

    def test_load_validator_preserves_default_without_format_checker(self) -> None:
        schema_path = self._schema_path()
        registry = object()
        constructed = object()
        with (
            mock.patch.object(
                jsonschema_runner,
                "build_registry",
                return_value=registry,
            ),
            mock.patch.object(
                jsonschema_runner,
                "Draft202012Validator",
                return_value=constructed,
            ) as validator_factory,
            mock.patch.object(jsonschema_runner, "FormatChecker") as format_checker,
        ):
            result = jsonschema_runner.load_validator(schema_path)

        self.assertIs(result, constructed)
        format_checker.assert_not_called()
        validator_factory.assert_called_once_with(
            {"$schema": "https://json-schema.org/draft/2020-12/schema"},
            registry=registry,
        )

    def test_load_validator_can_opt_into_format_checker(self) -> None:
        schema_path = self._schema_path()
        registry = object()
        checker = object()
        constructed = object()
        with (
            mock.patch.object(
                jsonschema_runner,
                "build_registry",
                return_value=registry,
            ),
            mock.patch.object(
                jsonschema_runner,
                "Draft202012Validator",
                return_value=constructed,
            ) as validator_factory,
            mock.patch.object(
                jsonschema_runner,
                "FormatChecker",
                return_value=checker,
            ) as format_checker,
        ):
            result = jsonschema_runner.load_validator(
                schema_path,
                check_formats=True,
            )

        self.assertIs(result, constructed)
        format_checker.assert_called_once_with()
        validator_factory.assert_called_once_with(
            {"$schema": "https://json-schema.org/draft/2020-12/schema"},
            registry=registry,
            format_checker=checker,
        )

    def test_permissive_placeholder_schema_cannot_report_success(self) -> None:
        schema_path = self.root / "placeholder.schema.json"
        schema_path.write_text(
            json.dumps({
                "type": "object",
                "properties": {},
                "additionalProperties": True,
                "x-kfm": {"status": "PROPOSED"},
            }),
            encoding="utf-8",
        )
        with mock.patch.object(jsonschema_runner, "build_registry") as registry:
            with self.assertRaisesRegex(
                jsonschema_runner.PlaceholderSchemaError,
                "permissive placeholder schema",
            ):
                jsonschema_runner.load_validator(schema_path)
        registry.assert_not_called()

        stdout = io.StringIO()
        with contextlib.redirect_stdout(stdout):
            code = jsonschema_runner.run(schema_path, None, ["candidate.json"])
        self.assertEqual(code, 1)
        self.assertIn("FAIL schema:", stdout.getvalue())

    def test_fixture_mode_is_sorted_and_labels_expected_invalids(self) -> None:
        valid_z = self._write_json("valid", "z.json", {"valid": True})
        valid_a = self._write_json("valid", "a.json", {"valid": True})
        invalid_z = self._write_json("invalid", "z.json", {"valid": False})
        invalid_a = self._write_json("invalid", "a.json", {"valid": False})

        exit_code, stdout, stderr = self._run(["--fixtures"])

        self.assertEqual(exit_code, 0)
        self.assertEqual(stderr, "")
        self.assertEqual(
            stdout.splitlines(),
            [
                f"OK {valid_a}",
                f"OK {valid_z}",
                f"EXPECTED_FAIL {invalid_a}: synthetic schema rejection",
                f"EXPECTED_FAIL {invalid_z}: synthetic schema rejection",
            ],
        )

    def test_fixture_mode_rejects_empty_valid_lane(self) -> None:
        self._write_json("invalid", "invalid.json", {"valid": False})

        exit_code, stdout, _ = self._run(["--fixtures"])

        self.assertEqual(exit_code, 1)
        self.assertIn(
            f"FAIL {self.fixtures / 'valid'}: no JSON fixtures found",
            stdout,
        )

    def test_fixture_mode_rejects_empty_invalid_lane(self) -> None:
        self._write_json("valid", "valid.json", {"valid": True})

        exit_code, stdout, _ = self._run(["--fixtures"])

        self.assertEqual(exit_code, 1)
        self.assertIn(
            f"FAIL {self.fixtures / 'invalid'}: no JSON fixtures found",
            stdout,
        )

    def test_fixture_mode_rejects_invalid_data_in_valid_lane(self) -> None:
        fixture = self._write_json("valid", "wrong.json", {"valid": False})
        self._write_json("invalid", "invalid.json", {"valid": False})

        exit_code, stdout, _ = self._run(["--fixtures"])

        self.assertEqual(exit_code, 1)
        self.assertIn(f"FAIL {fixture}: synthetic schema rejection", stdout)

    def test_fixture_mode_rejects_valid_data_in_invalid_lane(self) -> None:
        self._write_json("valid", "valid.json", {"valid": True})
        fixture = self._write_json("invalid", "wrong.json", {"valid": True})

        exit_code, stdout, _ = self._run(["--fixtures"])

        self.assertEqual(exit_code, 1)
        self.assertIn(f"FAIL {fixture}: expected schema rejection", stdout)

    def test_malformed_invalid_fixture_is_a_harness_failure(self) -> None:
        self._write_json("valid", "valid.json", {"valid": True})
        fixture = self.fixtures / "invalid" / "malformed.json"
        fixture.write_text("{not-json}\n", encoding="utf-8")

        exit_code, stdout, _ = self._run(["--fixtures"])

        self.assertEqual(exit_code, 1)
        self.assertIn(f"FAIL {fixture}:", stdout)
        self.assertNotIn(f"EXPECTED_FAIL {fixture}:", stdout)

    def test_validator_exception_is_contained(self) -> None:
        self._write_json("valid", "valid.json", {"valid": True})
        fixture = self._write_json("invalid", "error.json", {"raise_error": True})

        exit_code, stdout, _ = self._run(["--fixtures"])

        self.assertEqual(exit_code, 1)
        self.assertIn(f"FAIL {fixture}: synthetic validator failure", stdout)

    def test_explicit_mode_preserves_valid_and_invalid_exit_codes(self) -> None:
        valid = self.root / "valid.json"
        invalid = self.root / "invalid.json"
        valid.write_text('{"valid": true}\n', encoding="utf-8")
        invalid.write_text('{"valid": false}\n', encoding="utf-8")

        valid_result = self._run([str(valid)])
        invalid_result = self._run([str(invalid)])

        self.assertEqual(valid_result, (0, f"OK {valid}\n", ""))
        self.assertEqual(invalid_result[0], 1)
        self.assertEqual(
            invalid_result[1],
            f"FAIL {invalid}: synthetic schema rejection\n",
        )

    def test_explicit_mode_rejects_duplicate_object_members(self) -> None:
        duplicate = self.root / "duplicate.json"
        duplicate.write_text('{"valid": true, "valid": true}\n', encoding="utf-8")

        exit_code, stdout, stderr = self._run([str(duplicate)])

        self.assertEqual(exit_code, 1)
        self.assertEqual(stderr, "")
        self.assertIn(f"FAIL {duplicate}: duplicate JSON object key", stdout)

    def test_explicit_mode_rejects_nonfinite_numeric_constants(self) -> None:
        for literal in ("NaN", "Infinity", "-Infinity"):
            with self.subTest(literal=literal):
                path = self.root / f"nonfinite-{literal.lstrip('-')}.json"
                path.write_text(
                    f'{{"valid": true, "value": {literal}}}\n',
                    encoding="utf-8",
                )

                exit_code, stdout, stderr = self._run([str(path)])

                self.assertEqual(exit_code, 1)
                self.assertEqual(stderr, "")
                self.assertIn(f"FAIL {path}: non-finite JSON number", stdout)

    def test_explicit_mode_rejects_float_overflow(self) -> None:
        overflow = self.root / "overflow.json"
        overflow.write_text(
            '{"valid": true, "value": 1e400}\n',
            encoding="utf-8",
        )

        exit_code, stdout, stderr = self._run([str(overflow)])

        self.assertEqual(exit_code, 1)
        self.assertEqual(stderr, "")
        self.assertIn(f"FAIL {overflow}: non-finite JSON number", stdout)

    def test_invalid_lane_parse_failures_are_not_expected_rejections(self) -> None:
        self._write_json("valid", "valid.json", {"valid": True})
        duplicate = self.fixtures / "invalid" / "duplicate.json"
        duplicate.write_text('{"valid": false, "valid": false}\n', encoding="utf-8")
        nonfinite = self.fixtures / "invalid" / "nonfinite.json"
        nonfinite.write_text(
            '{"valid": false, "value": NaN}\n',
            encoding="utf-8",
        )

        exit_code, stdout, _ = self._run(["--fixtures"])

        self.assertEqual(exit_code, 1)
        self.assertIn(f"FAIL {duplicate}: duplicate JSON object key", stdout)
        self.assertIn(f"FAIL {nonfinite}: non-finite JSON number", stdout)
        self.assertNotIn(f"EXPECTED_FAIL {duplicate}:", stdout)
        self.assertNotIn(f"EXPECTED_FAIL {nonfinite}:", stdout)

    def test_no_input_returns_two_without_loading_schema(self) -> None:
        stdout = io.StringIO()
        stderr = io.StringIO()
        with (
            mock.patch.object(
                jsonschema_runner,
                "load_validator",
                side_effect=AssertionError("schema load must not run"),
            ),
            contextlib.redirect_stdout(stdout),
            contextlib.redirect_stderr(stderr),
        ):
            exit_code = jsonschema_runner.run(
                self.root / "missing.schema.json",
                self.fixtures,
                [],
            )

        self.assertEqual(exit_code, 2)
        self.assertEqual(stdout.getvalue(), "")
        self.assertEqual(stderr.getvalue(), "No files provided\n")

    def test_mixed_modes_reject_before_loading_or_dispatch(self) -> None:
        valid = self.root / "SYNTHETIC_PRIVATE_VALID.json"
        malformed = self.root / "SYNTHETIC_PRIVATE_MALFORMED.json"
        missing = self.root / "SYNTHETIC_PRIVATE_MISSING.json"
        valid.write_text('{"valid": true}\n', encoding="utf-8")
        malformed.write_text('{"SYNTHETIC_PRIVATE_VALUE":', encoding="utf-8")
        self._write_json("valid", "valid.json", {"valid": True})
        self._write_json("invalid", "invalid.json", {"valid": False})
        before = (valid.read_bytes(), malformed.read_bytes())

        for path in (str(valid), str(malformed), str(missing), ""):
            for fixture_first in (True, False):
                for check_formats in (False, True):
                    with self.subTest(
                        path=path,
                        fixture_first=fixture_first,
                        check_formats=check_formats,
                    ):
                        arguments = (
                            ["--fixtures", path]
                            if fixture_first
                            else [path, "--fixtures"]
                        )
                        stdout = io.StringIO()
                        stderr = io.StringIO()
                        with (
                            mock.patch.object(
                                jsonschema_runner,
                                "load_validator",
                                return_value=self.validator,
                            ) as loader,
                            mock.patch.object(
                                jsonschema_runner,
                                "validate_files",
                                return_value=0,
                            ) as files,
                            mock.patch.object(
                                jsonschema_runner,
                                "_validate_fixture_files",
                                return_value=True,
                            ) as fixtures,
                            contextlib.redirect_stdout(stdout),
                            contextlib.redirect_stderr(stderr),
                            self.assertRaises(SystemExit) as error,
                        ):
                            jsonschema_runner.run(
                                self.root / "synthetic.schema.json",
                                self.fixtures,
                                arguments,
                                check_formats=check_formats,
                            )

                        self.assertEqual(error.exception.code, 2)
                        self.assertEqual(stdout.getvalue(), "")
                        self.assertIn(
                            "--fixtures cannot be combined with input files",
                            stderr.getvalue(),
                        )
                        self.assertNotIn("SYNTHETIC_PRIVATE", stderr.getvalue())
                        self.assertNotIn("Traceback", stderr.getvalue())
                        loader.assert_not_called()
                        files.assert_not_called()
                        fixtures.assert_not_called()
                        self.assertEqual(
                            (valid.read_bytes(), malformed.read_bytes()), before
                        )
                        self.assertFalse(missing.exists())

    def test_fixture_mode_requires_configured_directory(self) -> None:
        exit_code, stdout, _ = self._run(["--fixtures"], fixtures_dir=None)

        self.assertEqual(exit_code, 1)
        self.assertEqual(
            stdout,
            "FAIL fixture configuration: no fixture directory configured\n",
        )


if __name__ == "__main__":
    unittest.main()
