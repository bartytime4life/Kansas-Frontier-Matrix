"""The committed Kansas groundwater levels release passes its own stdlib-only checks."""
import csv
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MODULE_PATH = ROOT / "pipelines/domains/hydrology/kansas_groundwater_levels.py"
MANIFEST = ROOT / "release/manifests/hydrology/kansas-groundwater-levels-v1.json"


def load_module():
    spec = importlib.util.spec_from_file_location("kfm_kansas_groundwater_levels", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def rows(module, name):
    with (module.OUT_DIR / name).open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def test_committed_dataset_verifies():
    assert load_module().verify() == []


def test_spot_values():
    module = load_module()
    wells = {row["site_id"]: row for row in rows(module, "wells.csv")}
    stanton = wells["USGS-373031101350901"]
    assert (stanton["county_fips"], stanton["county"], stanton["reference_depth_ft_1961_1970"]) == ("20187", "Stanton", "84.85")
    assert (stanton["last_winter"], stanton["change_ft"]) == ("2015", "207.17")
    report = json.loads((module.OUT_DIR / "validation_report.json").read_text(encoding="utf-8"))
    assert report["full_coverage_winters"] == [1961, 2015]
    assert report["wells"] == len(wells) == 9577


def test_winters_run_december_through_march():
    module = load_module()
    assert module.winter_of("1964-12-15T12:00:00+00:00") == 1965
    assert module.winter_of("1965-01-10T12:00:00+00:00") == 1965
    assert module.winter_of("1965-03-31T12:00:00+00:00") == 1965
    assert module.winter_of("1965-04-01T12:00:00+00:00") is None
    assert module.winter_of("1965-11-30T12:00:00+00:00") is None


def test_release_manifest_is_promoted_and_digests_match():
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    module = load_module()
    assert manifest["release_state"] == "CANDIDATE"
    assert manifest["release_scope"]["rights_status"] == "APPROVED"
    assert manifest["promotion_decision_refs"] == ["release/promotion_decisions/hydrology/kansas-groundwater-levels-v1.json"]
    assert all(value is False for value in manifest["governance"].values())
    for artifact in manifest["artifacts"]:
        path = ROOT / artifact["artifact_ref"]
        assert artifact["digest"] == "sha256:" + module.sha256_file(path), artifact["artifact_ref"]


def test_new_captures_use_ogc_api_v1_while_release_keeps_v0_pins():
    MODULE = load_module()
    assert MODULE.API == "https://api.waterdata.usgs.gov/ogcapi/v1/collections/"
    manifest = json.loads(MODULE.CAPTURE_MANIFEST.read_text(encoding="utf-8"))
    assert all("/ogcapi/v0/" in pin["url"] for pin in manifest["sources"])
