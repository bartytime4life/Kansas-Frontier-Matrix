from __future__ import annotations

import importlib.util
import io
import json
import math
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest import mock

from hypothesis import given, seed, settings, strategies as st
from jsonschema import Draft202012Validator

REPO_ROOT = Path(__file__).resolve().parents[2]
VALIDATOR_PATH = REPO_ROOT / "tools/validators/validate_spatial_geometry.py"
SCHEMA_PATH = REPO_ROOT / "schemas/contracts/v1/common/spatial_geometry.schema.json"
FIXTURE_PATH = REPO_ROOT / "fixtures/contracts/v1/common/spatial_geometry/cases.json"

SPEC = importlib.util.spec_from_file_location("validate_spatial_geometry", VALIDATOR_PATH)
assert SPEC is not None and SPEC.loader is not None
MODULE = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = MODULE
SPEC.loader.exec_module(MODULE)

LONGITUDE = st.floats(
    min_value=-180,
    max_value=180,
    allow_nan=False,
    allow_infinity=False,
    width=32,
)
LATITUDE = st.floats(
    min_value=-90,
    max_value=90,
    allow_nan=False,
    allow_infinity=False,
    width=32,
)
POSITION = st.tuples(LONGITUDE, LATITUDE).map(list)


@st.composite
def rectangles(draw: st.DrawFn) -> list[list[float]]:
    west = draw(st.integers(min_value=-179, max_value=178))
    width = draw(st.integers(min_value=1, max_value=min(20, 180 - west)))
    south = draw(st.integers(min_value=-89, max_value=88))
    height = draw(st.integers(min_value=1, max_value=min(20, 90 - south)))
    east = west + width
    north = south + height
    return [
        [west, south],
        [east, south],
        [east, north],
        [west, north],
        [west, south],
    ]


def candidate(geometry_type: object, coordinates: object) -> dict[str, object]:
    return {
        "geometry": {"type": geometry_type, "coordinates": coordinates},
        "crs": "EPSG:4326",
        "precision_bucket": "region",
    }


class SpatialGeometryValidatorTests(unittest.TestCase):
    def test_schema_is_valid_draft_2020_12(self) -> None:
        schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
        Draft202012Validator.check_schema(schema)
        self.assertEqual(schema["x-kfm"]["validator"], str(VALIDATOR_PATH.relative_to(REPO_ROOT)))

    def test_reviewed_fixture_profile_replays_exactly(self) -> None:
        completed = subprocess.run(
            [sys.executable, str(VALIDATOR_PATH), "--fixtures"],
            cwd=REPO_ROOT,
            check=False,
            capture_output=True,
            text=True,
        )
        self.assertEqual(completed.returncode, 0, completed.stdout + completed.stderr)
        lines = [json.loads(line) for line in completed.stdout.splitlines()]
        profile = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
        self.assertEqual(len(lines), len(profile["cases"]))
        self.assertNotIn("FIXTURE_POLARITY_ERROR", completed.stdout)

    def test_cli_rejects_mixed_inputs_before_dispatch(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            valid = root / "SYNTHETIC_PRIVATE_VALID.json"
            malformed = root / "SYNTHETIC_PRIVATE_MALFORMED.json"
            missing = root / "SYNTHETIC_PRIVATE_MISSING.json"
            valid.write_text(json.dumps(candidate("Point", [0, 0])), encoding="utf-8")
            malformed.write_text("{SYNTHETIC_PRIVATE_PAYLOAD\n", encoding="utf-8")
            original = {path: path.read_bytes() for path in (valid, malformed)}
            cases = {
                "valid": [str(valid)],
                "malformed": [str(malformed)],
                "missing": [str(missing)],
                "empty": [""],
                "multiple": [str(valid), str(missing)],
            }
            for selection, paths in cases.items():
                for fixture_first in (True, False):
                    with self.subTest(selection=selection, fixture_first=fixture_first):
                        arguments = ["--fixtures", *paths] if fixture_first else [*paths, "--fixtures"]
                        stdout, stderr = io.StringIO(), io.StringIO()
                        with (
                            mock.patch.object(MODULE, "_fixture_lines", return_value=([], True)) as replay,
                            mock.patch.object(MODULE, "validate_spatial_geometry") as validate,
                            redirect_stdout(stdout),
                            redirect_stderr(stderr),
                            self.assertRaises(SystemExit) as caught,
                        ):
                            MODULE.main(arguments)
                        self.assertEqual(caught.exception.code, 2)
                        self.assertEqual(stdout.getvalue(), "")
                        self.assertIn("--fixtures cannot be combined", stderr.getvalue())
                        self.assertNotIn("SYNTHETIC_PRIVATE", stderr.getvalue())
                        replay.assert_not_called()
                        validate.assert_not_called()
                        self.assertEqual({path: path.read_bytes() for path in original}, original)
                        self.assertFalse(missing.exists())

    @seed(20260810)
    @settings(max_examples=80, deadline=None)
    @given(POSITION)
    def test_generated_valid_points_pass(self, position: list[float]) -> None:
        self.assertTrue(MODULE.validate_candidate(candidate("Point", position)).ok)

    @seed(20260811)
    @settings(max_examples=80, deadline=None)
    @given(st.lists(POSITION, min_size=2, max_size=20, unique_by=lambda item: tuple(item)))
    def test_generated_valid_lines_pass(self, line: list[list[float]]) -> None:
        self.assertTrue(MODULE.validate_candidate(candidate("LineString", line)).ok)

    @seed(20260812)
    @settings(max_examples=80, deadline=None)
    @given(rectangles())
    def test_generated_closed_rectangles_pass(self, ring: list[list[float]]) -> None:
        self.assertTrue(MODULE.validate_candidate(candidate("Polygon", [ring])).ok)

    @seed(20260813)
    @settings(max_examples=60, deadline=None)
    @given(rectangles())
    def test_generated_open_rings_fail_closed(self, ring: list[list[float]]) -> None:
        result = MODULE.validate_candidate(candidate("Polygon", [ring[:-1]]))
        self.assertIn("POLYGON_RING_OPEN", {finding.code for finding in result.findings})

    @seed(20260814)
    @settings(max_examples=80, deadline=None)
    @given(
        st.one_of(
            st.floats(min_value=180.0001, max_value=1e9, allow_nan=False, allow_infinity=False),
            st.floats(min_value=-1e9, max_value=-180.0001, allow_nan=False, allow_infinity=False),
        ),
        LATITUDE,
    )
    def test_generated_out_of_bounds_longitudes_fail(self, longitude: float, latitude: float) -> None:
        result = MODULE.validate_candidate(candidate("Point", [longitude, latitude]))
        self.assertIn("COORDINATE_OUT_OF_BOUNDS", {finding.code for finding in result.findings})

    @seed(20260815)
    @settings(max_examples=80, deadline=None)
    @given(POSITION)
    def test_generated_reports_are_deterministic_and_value_safe(self, position: list[float]) -> None:
        spatial = candidate("Point", position)
        first = MODULE._serialize("generated", MODULE.validate_candidate(spatial))
        second = MODULE._serialize("generated", MODULE.validate_candidate(spatial))
        self.assertEqual(first, second)
        self.assertNotIn(str(position[0]), first)
        self.assertNotIn(str(position[1]), first)

    def test_duplicate_keys_fail_closed(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "duplicate.json"
            path.write_text(
                '{"geometry":{"type":"Point","coordinates":[0,0]},'
                '"crs":"EPSG:4326","crs":"EPSG:4326","precision_bucket":"coarse"}',
                encoding="utf-8",
            )
            result = MODULE.validate_spatial_geometry(path)
        self.assertEqual({finding.code for finding in result.findings}, {"JSON_DUPLICATE_KEY"})

    def test_nonfinite_numbers_fail_closed(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "nonfinite.json"
            path.write_text(
                '{"geometry":{"type":"Point","coordinates":[NaN,0]},'
                '"crs":"EPSG:4326","precision_bucket":"coarse"}',
                encoding="utf-8",
            )
            result = MODULE.validate_spatial_geometry(path)
        self.assertEqual({finding.code for finding in result.findings}, {"JSON_NONFINITE_NUMBER"})

    def test_unhashable_geometry_types_have_finite_findings(self) -> None:
        invalid_types = [[], {}, ["SYNTHETIC_PRIVATE_VALUE"], {"SYNTHETIC_PRIVATE_VALUE": "Point"}]
        for index, geometry_type in enumerate(invalid_types):
            with self.subTest(case=index):
                spatial = candidate(geometry_type, [0, 0])
                original = json.dumps(spatial, sort_keys=True)
                result = MODULE.validate_candidate(spatial)
                self.assertEqual(
                    {(finding.code, finding.field) for finding in result.findings},
                    {("SCHEMA_INVALID", "/geometry/type"), ("GEOMETRY_TYPE_UNSUPPORTED", "/geometry/type")},
                )
                self.assertFalse(result.error)
                rendered = MODULE._serialize("synthetic", result)
                self.assertEqual(json.loads(rendered)["outcome"], "FAIL")
                self.assertNotIn("SYNTHETIC_PRIVATE_VALUE", rendered)
                self.assertEqual(json.dumps(spatial, sort_keys=True), original)

    def test_unrepresentable_integer_coordinates_have_finite_findings(self) -> None:
        for sign in (-1, 1):
            value = sign * 10**309
            ring = [[value, 0], [1, 0], [1, 1], [value, 0]]
            cases = [
                ("point-x", "Point", [value, 0]),
                ("point-y", "Point", [0, value]),
                ("point-z", "Point", [0, 0, value]),
                ("multi-point", "MultiPoint", [[value, 0]]),
                ("line", "LineString", [[value, 0], [0, 1]]),
                ("multi-line", "MultiLineString", [[[value, 0], [0, 1]]]),
                ("polygon", "Polygon", [ring]),
                ("multi-polygon", "MultiPolygon", [[ring]]),
            ]
            for crs in ("EPSG:4326", "EPSG:3857"):
                for label, geometry_type, coordinates in cases:
                    with self.subTest(case=label, crs=crs, sign=sign):
                        spatial = candidate(geometry_type, coordinates)
                        spatial["crs"] = crs
                        original = json.dumps(spatial, sort_keys=True)
                        result = MODULE.validate_candidate(spatial)
                        self.assertFalse(result.ok)
                        self.assertFalse(result.error)
                        self.assertEqual({finding.code for finding in result.findings}, {"GEOMETRY_POSITION_INVALID"})
                        self.assertTrue(all(finding.field.startswith("/geometry/coordinates") for finding in result.findings))
                        rendered = MODULE._serialize("synthetic", result)
                        self.assertEqual(json.loads(rendered)["outcome"], "FAIL")
                        self.assertNotIn(str(value), rendered)
                        self.assertEqual(json.dumps(spatial, sort_keys=True), original)

    def test_malformed_candidates_emit_finite_cli_diagnostics(self) -> None:
        projected = candidate("Point", [1e308, -1e308])
        projected["crs"] = "EPSG:3857"
        cases = [
            (candidate(["SYNTHETIC_PRIVATE_VALUE"], [0, 0]), "GEOMETRY_TYPE_UNSUPPORTED"),
            (candidate({"SYNTHETIC_PRIVATE_VALUE": "Point"}, [0, 0]), "GEOMETRY_TYPE_UNSUPPORTED"),
            (candidate("Point", [10**309, 0]), "GEOMETRY_POSITION_INVALID"),
            (candidate("Point", [0, 0, -(10**309)]), "GEOMETRY_POSITION_INVALID"),
            (projected, None),
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "candidate.json"
            for index, (spatial, expected_code) in enumerate(cases):
                with self.subTest(case=index):
                    original = (json.dumps(spatial, sort_keys=True) + "\n").encode("utf-8")
                    path.write_bytes(original)
                    completed = subprocess.run(
                        [sys.executable, str(VALIDATOR_PATH), str(path)],
                        cwd=REPO_ROOT,
                        check=False,
                        capture_output=True,
                        text=True,
                    )
                    self.assertEqual(completed.returncode, 1 if expected_code else 0)
                    self.assertEqual(completed.stderr, "")
                    payload = json.loads(completed.stdout)
                    self.assertEqual(payload["outcome"], "FAIL" if expected_code else "PASS")
                    if expected_code:
                        self.assertIn(expected_code, {finding["code"] for finding in payload["findings"]})
                    else:
                        self.assertEqual(payload["findings"], [])
                    self.assertNotIn("SYNTHETIC_PRIVATE_VALUE", completed.stdout)
                    self.assertEqual(path.read_bytes(), original)

    def test_collinear_projected_rings_fail_after_area_overflow(self) -> None:
        for scale in (1e160, 1e200, 1e300):
            rings = {
                "rising": [[scale, scale], [2 * scale, 2 * scale], [3 * scale, 3 * scale], [scale, scale]],
                "falling": [[scale, -scale], [2 * scale, -2 * scale], [3 * scale, -3 * scale], [scale, -scale]],
                "vertical": [[scale, scale], [scale, 2 * scale], [scale, 3 * scale], [scale, scale]],
                "horizontal": [[scale, scale], [2 * scale, scale], [3 * scale, scale], [scale, scale]],
            }
            for label, ring in rings.items():
                for reverse in (False, True):
                    ordered = list(reversed(ring)) if reverse else ring
                    for geometry_type in ("Polygon", "MultiPolygon"):
                        with self.subTest(scale=scale, ring=label, reverse=reverse, geometry_type=geometry_type):
                            coordinates = [ordered] if geometry_type == "Polygon" else [[ordered]]
                            spatial = candidate(geometry_type, coordinates)
                            spatial["crs"] = "EPSG:3857"
                            original = json.dumps(spatial, sort_keys=True)
                            result = MODULE.validate_candidate(spatial)
                            field = "/geometry/coordinates/0" if geometry_type == "Polygon" else "/geometry/coordinates/0/0"
                            self.assertFalse(result.ok)
                            self.assertFalse(result.error)
                            self.assertEqual(
                                {(finding.code, finding.field) for finding in result.findings},
                                {("GEOMETRY_DEGENERATE", field)},
                            )
                            rendered = MODULE._serialize("synthetic", result)
                            self.assertEqual(json.loads(rendered)["outcome"], "FAIL")
                            self.assertNotIn(str(scale), rendered)
                            self.assertEqual(json.dumps(spatial, sort_keys=True), original)

    def test_valid_projected_triangles_survive_area_overflow(self) -> None:
        for scale in (1e160, 1e200, 1e300):
            ring = [[scale, scale], [2 * scale, scale], [scale, 2 * scale], [scale, scale]]
            for reverse in (False, True):
                ordered = list(reversed(ring)) if reverse else ring
                for geometry_type in ("Polygon", "MultiPolygon"):
                    with self.subTest(scale=scale, reverse=reverse, geometry_type=geometry_type):
                        coordinates = [ordered] if geometry_type == "Polygon" else [[ordered]]
                        spatial = candidate(geometry_type, coordinates)
                        spatial["crs"] = "EPSG:3857"
                        original = json.dumps(spatial, sort_keys=True)
                        result = MODULE.validate_candidate(spatial)
                        self.assertTrue(result.ok)
                        self.assertEqual(result.findings, ())
                        self.assertEqual(json.dumps(spatial, sort_keys=True), original)

    def test_area_overflow_cli_has_bounded_outcomes(self) -> None:
        scale = 1e200
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "candidate.json"
            for degenerate in (True, False):
                ring = (
                    [[scale, scale], [2 * scale, 2 * scale], [3 * scale, 3 * scale], [scale, scale]]
                    if degenerate
                    else [[scale, scale], [2 * scale, scale], [scale, 2 * scale], [scale, scale]]
                )
                for geometry_type in ("Polygon", "MultiPolygon"):
                    with self.subTest(degenerate=degenerate, geometry_type=geometry_type):
                        coordinates = [ring] if geometry_type == "Polygon" else [[ring]]
                        spatial = candidate(geometry_type, coordinates)
                        spatial["crs"] = "EPSG:3857"
                        original = (json.dumps(spatial, sort_keys=True) + "\n").encode("utf-8")
                        path.write_bytes(original)
                        completed = subprocess.run(
                            [sys.executable, str(VALIDATOR_PATH), str(path)],
                            cwd=REPO_ROOT,
                            check=False,
                            capture_output=True,
                            text=True,
                        )
                        self.assertEqual(completed.returncode, 1 if degenerate else 0)
                        self.assertEqual(completed.stderr, "")
                        payload = json.loads(completed.stdout)
                        self.assertEqual(payload["outcome"], "FAIL" if degenerate else "PASS")
                        self.assertEqual(
                            {finding["code"] for finding in payload["findings"]},
                            {"GEOMETRY_DEGENERATE"} if degenerate else set(),
                        )
                        self.assertNotIn(str(scale), completed.stdout)
                        self.assertEqual(path.read_bytes(), original)

    def test_scaled_ring_intersections_keep_their_findings(self) -> None:
        rings = {
            "crossing": ([[1, 1], [5, 5], [2, 4], [4, 2.5], [1, 1]], True),
            "touching": ([[1, 1], [5, 5], [1, 5], [3, 3], [5, 2], [1, 1]], True),
            "overlapping": ([[1, 1], [5, 5], [2, 2], [4, 1], [1, 1]], True),
            "convex": ([[1, 1], [5, 2], [6, 5], [2, 4], [1, 1]], False),
        }
        for scale in (1.0, 1e160, 1e200, 1e300):
            for label, (ring, invalid) in rings.items():
                scaled = [[x * scale, y * scale] for x, y in ring]
                for reverse in (False, True):
                    ordered = list(reversed(scaled)) if reverse else scaled
                    for geometry_type in ("Polygon", "MultiPolygon"):
                        with self.subTest(scale=scale, ring=label, reverse=reverse, geometry_type=geometry_type):
                            coordinates = [ordered] if geometry_type == "Polygon" else [[ordered]]
                            spatial = candidate(geometry_type, coordinates)
                            spatial["crs"] = "EPSG:3857"
                            original = json.dumps(spatial, sort_keys=True)
                            result = MODULE.validate_candidate(spatial)
                            field = "/geometry/coordinates/0" if geometry_type == "Polygon" else "/geometry/coordinates/0/0"
                            expected = {("POLYGON_SELF_INTERSECTION", field)} if invalid else set()
                            self.assertEqual({(finding.code, finding.field) for finding in result.findings}, expected)
                            self.assertFalse(result.error)
                            rendered = MODULE._serialize("synthetic", result)
                            self.assertEqual(json.loads(rendered)["outcome"], "FAIL" if invalid else "PASS")
                            self.assertEqual(json.dumps(spatial, sort_keys=True), original)

    def test_ring_topology_with_finite_rounding_error(self) -> None:
        cases = {
            "simple_near_collinear": (
                [[2, 1.9999999999999996], [8, 7.9999999999999964],
                 [7, 7], [1, 1.0000000000000004]],
                (),
            ),
            "crossing_near_collinear": (
                [[1, 0.9999999999999993], [4, 4.0000000000000036],
                 [3, 3.0000000000000013], [8, 8.000000000000007]],
                ("POLYGON_SELF_INTERSECTION",),
            ),
            "translated_square": (
                [[1e12, 1e12], [1e12 + 2, 1e12], [1e12 + 2, 1e12 + 2], [1e12, 1e12 + 2]],
                (),
            ),
            "tiny_triangle": ([[0, 0], [1e-200, 0], [0, 1e-200]], ()),
            "tiny_simple_quad": (
                [[6.999999999999999e-200, 6.999999999999999e-200],
                 [3e-200, 2.999999999999998e-200], [3e-200, 3.000000000000001e-200],
                 [5e-200, 5.000000000000001e-200]],
                (),
            ),
        }
        for name, (points, expected_codes) in cases.items():
            for vertices in (points, list(reversed(points))):
                ring = [*vertices, vertices[0]]
                for geometry_type, coordinates, field in (
                    ("Polygon", [ring], "/geometry/coordinates/0"),
                    ("MultiPolygon", [[ring]], "/geometry/coordinates/0/0"),
                ):
                    with self.subTest(case=name, vertices=vertices, geometry_type=geometry_type):
                        spatial = candidate(geometry_type, coordinates)
                        spatial["crs"] = "EPSG:3857"
                        original = json.dumps(spatial, sort_keys=True, allow_nan=False)
                        result = MODULE.validate_candidate(spatial)
                        expected = tuple(MODULE.Finding(code, field) for code in expected_codes)
                        self.assertEqual(result.findings, expected)
                        self.assertFalse(result.error)
                        self.assertEqual(json.dumps(spatial, sort_keys=True), original)

    def test_finite_positions_with_overflowing_differences(self) -> None:
        cases = [
            ([[-9, -9], [9, 9], [-5, 7], [8, -4], [-9, -9]], True),
            ([[-9, -9], [9, -8], [8, 9], [-8, 8], [-9, -9]], False),
        ]
        for ring, invalid in cases:
            scaled = [[x * 1e307, y * 1e307] for x, y in ring]
            self.assertTrue(all(math.isfinite(value) for position in scaled for value in position))
            self.assertFalse(math.isfinite(scaled[1][0] - scaled[0][0]))
            for reverse in (False, True):
                ordered = list(reversed(scaled)) if reverse else scaled
                for geometry_type in ("Polygon", "MultiPolygon"):
                    with self.subTest(invalid=invalid, reverse=reverse, geometry_type=geometry_type):
                        coordinates = [ordered] if geometry_type == "Polygon" else [[ordered]]
                        spatial = candidate(geometry_type, coordinates)
                        spatial["crs"] = "EPSG:3857"
                        original = json.dumps(spatial, sort_keys=True)
                        result = MODULE.validate_candidate(spatial)
                        self.assertEqual({finding.code for finding in result.findings}, {"POLYGON_SELF_INTERSECTION"} if invalid else set())
                        self.assertFalse(result.error)
                        self.assertEqual(json.dumps(spatial, sort_keys=True), original)

    def test_position_budget_precedes_any_ring_checks(self) -> None:
        def ring(count: int) -> list[list[float]]:
            return [[float(index), 0.0] for index in range(count - 1)] + [[0.0, 0.0]]

        for excess in (0, 1):
            whole = ring(MODULE.MAX_POSITIONS + excess)
            first = ring(MODULE.MAX_POSITIONS // 2)
            second = ring(MODULE.MAX_POSITIONS - len(first) + excess)
            cases = [
                ("Polygon", [whole], 1),
                ("Polygon", [first, second], 2),
                ("MultiPolygon", [[whole]], 1),
                ("MultiPolygon", [[first], [second]], 2),
            ]
            for geometry_type, coordinates, ring_count in cases:
                with self.subTest(excess=excess, geometry_type=geometry_type, rings=ring_count):
                    spatial = candidate(geometry_type, coordinates)
                    spatial["crs"] = "EPSG:3857"
                    original = json.dumps(spatial, sort_keys=True)
                    with mock.patch.object(MODULE, "_ring_findings", return_value=[]) as check_ring:
                        if excess:
                            check_ring.side_effect = AssertionError("over-budget carrier reached ring checks")
                        result = MODULE.validate_candidate(spatial)
                    if excess:
                        check_ring.assert_not_called()
                        self.assertEqual(result.findings, (MODULE.Finding("GEOMETRY_TOO_COMPLEX", "/geometry/coordinates"),))
                    else:
                        self.assertEqual(check_ring.call_count, ring_count)
                        self.assertTrue(result.ok)
                    self.assertEqual(json.dumps(spatial, sort_keys=True), original)

    def test_ring_boundaries_cli_outcomes(self) -> None:
        crossing = [[1, 1], [5, 5], [2, 4], [4, 2.5], [1, 1]]
        convex = [[1, 1], [5, 2], [6, 5], [2, 4], [1, 1]]
        cases = []
        for scale in (1.0, 1e200):
            for ring, invalid in ((crossing, True), (convex, False)):
                spatial = candidate("Polygon", [[[x * scale, y * scale] for x, y in ring]])
                spatial["crs"] = "EPSG:3857"
                cases.append((spatial, "POLYGON_SELF_INTERSECTION" if invalid else None))
        points = [[math.cos(index * 2 * math.pi / MODULE.MAX_POSITIONS), math.sin(index * 2 * math.pi / MODULE.MAX_POSITIONS)] for index in range(MODULE.MAX_POSITIONS)]
        whole = points + [points[0]]
        first, second = points[:MODULE.MAX_POSITIONS // 2], points[MODULE.MAX_POSITIONS // 2:]
        for geometry_type, coordinates in (("Polygon", [whole]), ("MultiPolygon", [[first + [first[0]]], [second + [second[0]]]])):
            spatial = candidate(geometry_type, coordinates)
            spatial["crs"] = "EPSG:3857"
            cases.append((spatial, "GEOMETRY_TOO_COMPLEX"))
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "candidate.json"
            for index, (spatial, expected_code) in enumerate(cases):
                with self.subTest(case=index):
                    original = (json.dumps(spatial, sort_keys=True, allow_nan=False) + "\n").encode("utf-8")
                    self.assertLess(len(original), MODULE.MAX_FILE_BYTES)
                    path.write_bytes(original)
                    completed = subprocess.run(
                        [sys.executable, str(VALIDATOR_PATH), str(path)],
                        cwd=REPO_ROOT,
                        check=False,
                        capture_output=True,
                        text=True,
                        timeout=10,
                    )
                    self.assertEqual(completed.returncode, 1 if expected_code else 0)
                    self.assertEqual(completed.stderr, "")
                    payload = json.loads(completed.stdout)
                    self.assertEqual(payload["outcome"], "FAIL" if expected_code else "PASS")
                    self.assertEqual({finding["code"] for finding in payload["findings"]}, {expected_code} if expected_code else set())
                    self.assertEqual(path.read_bytes(), original)

    def test_validator_has_no_network_or_geometry_repair_dependency(self) -> None:
        source = VALIDATOR_PATH.read_text(encoding="utf-8")
        for denied in (
            "import requests",
            "import urllib",
            "import httpx",
            "import socket",
            "import shapely",
            "import geopandas",
            "import pyproj",
        ):
            self.assertNotIn(denied, source)


if __name__ == "__main__":
    unittest.main()
