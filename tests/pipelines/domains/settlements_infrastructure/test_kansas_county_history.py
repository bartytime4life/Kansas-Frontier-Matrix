"""The committed Kansas county history dataset passes its own stdlib-only checks."""
import importlib.util
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[4]
MODULE_PATH = ROOT / "pipelines/domains/settlements-infrastructure/kansas_county_history.py"
MANIFESTS = ROOT / "release/manifests/settlements-infrastructure"


def load_module():
    spec = importlib.util.spec_from_file_location("kfm_kansas_county_history", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def test_committed_datasets_verify():
    module = load_module()
    assert module.verify() == []
    assert module.verify(module.FIRST_DIR) == []


def test_version_2_changes_the_terms_and_nothing_else():
    module = load_module()
    assert module.verify_same_as_first() == []
    first, second = (json.loads((folder / "county_boundaries.geojson").read_text(encoding="utf-8"))
                     for folder in (module.FIRST_DIR, module.OUT_DIR))
    assert first["license"] == "CC BY-NC-SA 2.5"
    assert "commercial or non-commercial" in second["license"] and "Newberry Library" in second["license"]
    assert "Newberry Library" in second["attribution"]


def test_a_moved_line_or_a_changed_number_is_caught(tmp_path):
    module = load_module()
    for name in ("county_population.csv", "county_versions.csv", "county_boundaries.geojson"):
        (tmp_path / name).write_bytes((module.OUT_DIR / name).read_bytes())
    population = tmp_path / "county_population.csv"
    population.write_text(population.read_text(encoding="utf-8").replace("523824", "523825"), encoding="utf-8")
    shapes = json.loads((tmp_path / "county_boundaries.geojson").read_text(encoding="utf-8"))
    shapes["features"][0]["geometry"]["coordinates"][0][0][0] += 0.000001
    (tmp_path / "county_boundaries.geojson").write_text(json.dumps(shapes), encoding="utf-8")
    assert module.verify_same_as_first(out_dir=tmp_path) == [
        "county_population.csv: differs from version 1",
        "county_boundaries.geojson: features differs from version 1",
    ]


def test_spot_values():
    module = load_module()
    rows = (module.OUT_DIR / "county_population.csv").read_text(encoding="utf-8").splitlines()
    assert "20173,Sedgwick,2020,523824,ksah_2pop12" in rows
    assert "20001,Allen,1900,19507,ksah_2pop16" in rows


@pytest.mark.parametrize("version", ["v1", "v2"])
def test_release_manifest_digests_match_files(version):
    manifest = json.loads((MANIFESTS / f"kansas-county-history-{version}.json").read_text(encoding="utf-8"))
    module = load_module()
    assert manifest["release_state"] == "CANDIDATE"
    assert manifest["release_scope"]["rights_status"] == "APPROVED"
    assert all(value is False for value in manifest["governance"].values())
    for artifact in manifest["artifacts"]:
        path = ROOT / artifact["artifact_ref"]
        assert artifact["digest"] == "sha256:" + module.sha256_file(path), artifact["artifact_ref"]
