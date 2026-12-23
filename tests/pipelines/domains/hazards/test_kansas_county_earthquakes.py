"""The committed Kansas county earthquake catalog passes its own stdlib-only checks."""
import csv
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MODULE_PATH = ROOT / "pipelines/domains/hazards/kansas_county_earthquakes.py"
MANIFEST = ROOT / "release/manifests/hazards/kansas-county-earthquakes-v1.json"


def load_module():
    spec = importlib.util.spec_from_file_location("kfm_kansas_county_earthquakes", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def test_committed_dataset_verifies():
    assert load_module().verify() == []


def test_spot_values():
    module = load_module()
    with (module.OUT_DIR / "county_earthquake_summary.csv").open(encoding="utf-8", newline="") as handle:
        rows = {row["county"]: row for row in csv.DictReader(handle)}
    assert len(rows) == 105
    sumner = rows["Sumner"]
    assert (sumner["fips"], sumner["largest_magnitude"], sumner["largest_date"]) == ("20191", "4.9", "2014-11-12")
    assert sumner["largest_event_id"] == "usc000swru"
    assert int(rows["Harper"]["earthquakes"]) > int(sumner["earthquakes"])
    assert rows["Shawnee"]["earthquakes"] == "0" and rows["Shawnee"]["largest_magnitude"] == ""
    report = json.loads((module.OUT_DIR / "validation_report.json").read_text(encoding="utf-8"))
    assert report["earthquakes_in_kansas"] + report["earthquakes_outside_kansas"] + report["non_earthquake_rows"] \
        + report["deleted_rows"] + report["duplicate_event_ids"] == report["comcat_rows"]


def test_point_in_county():
    module = load_module()
    shapes = module._county_polygons()
    assert module.county_of(-95.6890, 39.0483, shapes) == "20177"  # Topeka, Shawnee County
    assert module.county_of(-97.3375, 37.6872, shapes) == "20173"  # Wichita, Sedgwick County
    assert module.county_of(-97.5164, 35.4676, shapes) is None     # Oklahoma City


def test_query_url_is_fixed_to_one_year():
    module = load_module()
    url = module.query_url(2015)
    assert url.startswith("https://earthquake.usgs.gov/fdsnws/event/1/query?format=csv")
    assert "starttime=2015-01-01&endtime=2016-01-01" in url


def test_manifest_lists_the_committed_files():
    module = load_module()
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    refs = {a["artifact_ref"]: a["digest"] for a in manifest["artifacts"]}
    for name in (*module.OUTPUT_FILES, "sha256sums.txt"):
        ref = f"data/processed/hazards/kansas-county-earthquakes/v1/{name}"
        assert refs[ref] == "sha256:" + module.sha256_file(module.OUT_DIR / name)
