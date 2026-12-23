"""The committed Kansas county income and poverty release passes its own stdlib-only checks."""
import csv
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MODULE_PATH = ROOT / "pipelines/domains/settlements-infrastructure/kansas_county_income.py"
MANIFEST = ROOT / "release/manifests/settlements-infrastructure/kansas-county-income-v1.json"


def load_module():
    spec = importlib.util.spec_from_file_location("kfm_kansas_county_income", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def test_committed_dataset_verifies():
    assert load_module().verify() == []


def test_spot_values():
    module = load_module()
    with (module.OUT_DIR / "county_income_years.csv").open(encoding="utf-8", newline="") as handle:
        table = {(row["county"], int(row["year"])): row for row in csv.DictReader(handle)}
    with (module.OUT_DIR / "kansas_income_years.csv").open(encoding="utf-8", newline="") as handle:
        state = {int(row["year"]): row for row in csv.DictReader(handle)}
    assert (state[2024]["median_household_income"], state[2024]["poverty_all_ages_pct"]) == ("75402", "10.9")
    assert (state[1993]["median_household_income"], state[1993]["poverty_all_ages_pct"]) == ("29544", "12.2")
    assert table[("Johnson", 2024)]["median_household_income"] == "109357"
    assert table[("Allen", 1993)]["poverty_all_ages"] == "2429"
    assert 1994 not in state and 1996 not in state, "SAIPE made no county estimates for 1994 or 1996"
    assert len({county for (county, _) in table}) == 105


def test_parse_line():
    fips, values = load_module().parse_line("20   1     2429     1932     2926 16.7 13.3 20.1      918      723     1113 22.4 17.6 27.1      603      464      742 19.7 15.1 24.2  25210  22918  27491   Allen County  KS")
    assert fips == "20001" and values[0] == "2429" and values[-3:] == ["25210", "22918", "27491"]


def test_release_manifest_is_promoted_and_digests_match():
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    module = load_module()
    assert manifest["release_state"] == "CANDIDATE"
    assert manifest["release_scope"]["rights_status"] == "APPROVED"
    assert manifest["promotion_decision_refs"] == ["release/promotion_decisions/settlements-infrastructure/kansas-county-income-v1.json"]
    assert all(value is False for value in manifest["governance"].values())
    for artifact in manifest["artifacts"]:
        path = ROOT / artifact["artifact_ref"]
        assert artifact["digest"] == "sha256:" + module.sha256_file(path), artifact["artifact_ref"]
