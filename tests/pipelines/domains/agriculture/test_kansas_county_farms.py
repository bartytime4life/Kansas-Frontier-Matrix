"""The committed Kansas county farm profile passes its own stdlib-only checks."""
import csv
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MODULE_PATH = ROOT / "pipelines/domains/agriculture/kansas_county_farms.py"
MANIFEST = ROOT / "release/manifests/agriculture/kansas-county-farms-v1.json"


def load_module():
    spec = importlib.util.spec_from_file_location("kfm_kansas_county_farms", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def test_committed_dataset_verifies():
    assert load_module().verify() == []


def test_spot_values():
    module = load_module()
    with (module.OUT_DIR / "county_farms.csv").open(encoding="utf-8", newline="") as handle:
        rows = {row["county"]: row for row in csv.DictReader(handle)}
    assert len(rows) == 105
    shawnee = rows["Shawnee"]
    assert (shawnee["fips"], shawnee["district"], shawnee["farms_2022"]) == ("20177", "East Central", "791")
    assert shawnee["percent_in_farms_2002"] == "61.6"
    assert rows["Lane"]["crop_sales_thousand_usd_2022"] == ""
    report = json.loads((module.OUT_DIR / "validation_report.json").read_text(encoding="utf-8"))
    assert report["state_totals_2022"]["farms_2022"] == 55734
    assert sum(report["districts"].values()) == 105


def test_withheld_cells_become_blank():
    module = load_module()
    assert module._whole("-") == ""
    assert module._whole(468.0) == 468


def test_manifest_lists_the_committed_files():
    module = load_module()
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    refs = {a["artifact_ref"]: a["digest"] for a in manifest["artifacts"]}
    for name in (*module.OUTPUT_FILES, "sha256sums.txt"):
        ref = f"data/processed/agriculture/kansas-county-farms/v1/{name}"
        assert refs[ref] == "sha256:" + module.sha256_file(module.OUT_DIR / name)
