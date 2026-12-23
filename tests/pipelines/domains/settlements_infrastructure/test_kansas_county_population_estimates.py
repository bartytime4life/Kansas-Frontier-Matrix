"""The committed Kansas county population estimates release passes its own stdlib-only checks."""
import csv
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MODULE_PATH = ROOT / "pipelines/domains/settlements-infrastructure/kansas_county_population_estimates.py"
MANIFEST = ROOT / "release/manifests/settlements-infrastructure/kansas-county-population-estimates-v1.json"


def load_module():
    spec = importlib.util.spec_from_file_location("kfm_kansas_county_population_estimates", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def read(module, name):
    with (module.OUT_DIR / name).open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def test_committed_dataset_verifies():
    assert load_module().verify() == []


def test_spot_values():
    module = load_module()
    table = {(row["county"], int(row["year"])): row for row in read(module, "county_population_years.csv")}
    state = {int(row["year"]): row for row in read(module, "kansas_population_years.csv")}
    assert state[1980]["population"] == "2364236" and state[1980]["basis"] == "census April 1"
    assert state[2025]["population"] == "2977220"
    assert (table[("Jewell", 1980)]["population"], table[("Jewell", 2025)]["population"]) == ("5241", "2830")
    assert (table[("Johnson", 1980)]["population"], table[("Johnson", 2025)]["population"]) == ("270269", "636906")
    assert table[("Allen", 2010)]["population"] == "13365", "2010 is the July 1 intercensal estimate (YEAR code 2)"
    assert table[("Allen", 2015)]["basis"] == "intercensal estimate July 1"
    assert len({county for (county, _) in table}) == 105


def test_1980s_rows_parse_with_dotted_names(tmp_path):
    path = tmp_path / "e8089co.txt"
    path.write_text("FIPS                   Census    Estimate\nCode  Area Name            1980      1981\n20001 Allen Co.           15654     15616\n", encoding="latin-1")
    assert dict(load_module().read_1980s(path)) == {"20001": {1980: 15654, 1981: 15616}}


def test_release_manifest_is_promoted_and_digests_match():
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    module = load_module()
    assert manifest["release_state"] == "CANDIDATE"
    assert manifest["release_scope"]["rights_status"] == "APPROVED"
    assert manifest["promotion_decision_refs"] == ["release/promotion_decisions/settlements-infrastructure/kansas-county-population-estimates-v1.json"]
    assert all(value is False for value in manifest["governance"].values())
    for artifact in manifest["artifacts"]:
        path = ROOT / artifact["artifact_ref"]
        assert artifact["digest"] == "sha256:" + module.sha256_file(path), artifact["artifact_ref"]
