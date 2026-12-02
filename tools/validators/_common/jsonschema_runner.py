import argparse
import json
import math
import sys
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

from tools.validators._common.local_resolver import build_registry


class DuplicateKeyError(ValueError):
    """Raised when an input object repeats a member name."""


class PlaceholderSchemaError(ValueError):
    """Raised when a schema cannot check any object content."""


_OBJECT_ASSERTION_KEYWORDS = frozenset(
    {
        "$ref", "$dynamicRef", "allOf", "anyOf", "oneOf", "not", "if",
        "then", "else", "const", "enum", "required", "patternProperties",
        "propertyNames", "minProperties", "maxProperties", "dependentRequired",
        "dependentSchemas", "unevaluatedProperties",
    }
)


def _is_placeholder_object_schema(schema):
    return (
        isinstance(schema, dict)
        and schema.get("type") == "object"
        and schema.get("additionalProperties") is True
        and not schema.get("properties")
        and not (_OBJECT_ASSERTION_KEYWORDS & schema.keys())
    )


def _unique_object(pairs):
    candidate = {}
    for key, value in pairs:
        if key in candidate:
            raise DuplicateKeyError("duplicate JSON object key")
        candidate[key] = value
    return candidate


def _reject_nonfinite_constant(raw_value):
    raise ValueError(f"non-finite JSON number: {raw_value}")


def _finite_float(raw_value):
    value = float(raw_value)
    if not math.isfinite(value):
        raise ValueError("non-finite JSON number")
    return value


def _load_instance(path):
    return json.loads(
        Path(path).read_text(encoding="utf-8"),
        object_pairs_hook=_unique_object,
        parse_constant=_reject_nonfinite_constant,
        parse_float=_finite_float,
    )


def load_validator(schema_path: Path, *, check_formats: bool = False):
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    if _is_placeholder_object_schema(schema):
        raise PlaceholderSchemaError(
            f"{schema_path}: permissive placeholder schema cannot validate object content"
        )
    repo_root = Path(__file__).resolve().parents[3]
    registry = build_registry(repo_root)
    kwargs = {"registry": registry}
    if check_formats:
        kwargs["format_checker"] = FormatChecker()
    return Draft202012Validator(schema, **kwargs)


def validate_files(validator, files):
    ok = True
    for fp in files:
        try:
            data = _load_instance(fp)
            errs = sorted(validator.iter_errors(data), key=lambda e: e.path)
            if errs:
                print(f"FAIL {fp}: {errs[0].message}")
                ok = False
            else:
                print(f"OK {fp}")
        except Exception as e:
            print(f"FAIL {fp}: {e}")
            ok = False
    return 0 if ok else 1


def _validate_fixture_files(validator, files, *, expect_valid: bool):
    ok = True
    for fp in files:
        try:
            data = _load_instance(fp)
            errs = sorted(validator.iter_errors(data), key=lambda e: e.path)
        except Exception as e:
            print(f"FAIL {fp}: {e}")
            ok = False
            continue

        if expect_valid:
            if errs:
                print(f"FAIL {fp}: {errs[0].message}")
                ok = False
            else:
                print(f"OK {fp}")
        elif errs:
            print(f"EXPECTED_FAIL {fp}: {errs[0].message}")
        else:
            print(f"FAIL {fp}: expected schema rejection")
            ok = False

    return ok


def run(
    schema_path: Path,
    fixtures_dir: Path | None,
    argv,
    *,
    check_formats: bool = False,
):
    parser = argparse.ArgumentParser()
    parser.add_argument("files", nargs="*")
    parser.add_argument("--fixtures", action="store_true")
    ns = parser.parse_args(argv)
    if ns.fixtures and ns.files:
        parser.error("--fixtures cannot be combined with input files")
    if not ns.fixtures and not ns.files:
        print("No files provided", file=sys.stderr)
        return 2

    try:
        v = load_validator(schema_path, check_formats=check_formats)
    except PlaceholderSchemaError as exc:
        print(f"FAIL schema: {exc}")
        return 1
    if ns.fixtures:
        if fixtures_dir is None:
            print("FAIL fixture configuration: no fixture directory configured")
            return 1

        valid_dir = fixtures_dir / "valid"
        invalid_dir = fixtures_dir / "invalid"
        valid_files = sorted(valid_dir.glob("*.json"))
        invalid_files = sorted(invalid_dir.glob("*.json"))

        ok = True
        if not valid_files:
            print(f"FAIL {valid_dir}: no JSON fixtures found")
            ok = False
        else:
            ok = _validate_fixture_files(v, valid_files, expect_valid=True) and ok

        if not invalid_files:
            print(f"FAIL {invalid_dir}: no JSON fixtures found")
            ok = False
        else:
            ok = _validate_fixture_files(v, invalid_files, expect_valid=False) and ok

        return 0 if ok else 1

    return validate_files(v, ns.files)
