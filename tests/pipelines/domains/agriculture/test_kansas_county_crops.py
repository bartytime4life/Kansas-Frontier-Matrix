"""The committed Kansas county crops release passes its own stdlib-only checks."""
import csv
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MODULE_PATH = ROOT / "pipelines/domains/agriculture/kansas_county_crops.py"
MANIFEST = ROOT / "release/manifests/agriculture/kansas-county-crops-v1.json"


def load_module():
    spec = importlib.util.spec_from_file_location("kfm_kansas_county_crops", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def rows(module):
    with (module.OUT_DIR / "county_crop_years.csv").open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def test_committed_dataset_verifies():
    assert load_module().verify() == []


def test_spot_values():
    module = load_module()
    table = {(row["county"], row["crop"], int(row["year"])): row for row in rows(module)}
    sumner = table[("Sumner", "winter_wheat", 1997)]
    assert sumner["production_bu"] == "22077000"
    haskell = table[("Haskell", "corn", 1975)]
    assert (haskell["harvested_acres"], haskell["irrigated_harvested_acres"], haskell["yield_bu_per_acre"]) == ("100510", "98530", "126")
    assert not any(crop == "winter_wheat" and year == 2024 for (_, crop, year) in table), "NASS has no 2024 county wheat"
    assert {crop for (_, crop, _) in table} == set(module.CROPS)


def test_values_parse():
    module = load_module()
    assert module._number("1,234,000") == "1234000"
    assert module._number(" (D) ") == ""
    assert module._number("45.2") == "45.2"


def test_release_manifest_is_promoted_and_digests_match():
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    module = load_module()
    assert manifest["release_state"] == "CANDIDATE"
    assert manifest["release_scope"]["rights_status"] == "APPROVED"
    assert manifest["promotion_decision_refs"] == ["release/promotion_decisions/agriculture/kansas-county-crops-v1.json"]
    assert all(value is False for value in manifest["governance"].values())
    for artifact in manifest["artifacts"]:
        path = ROOT / artifact["artifact_ref"]
        assert artifact["digest"] == "sha256:" + module.sha256_file(path), artifact["artifact_ref"]
