"""The committed Kansas county income and poverty releases pass their own stdlib-only checks."""
import csv
import importlib.util
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[4]
MODULE_PATH = ROOT / "pipelines/domains/settlements-infrastructure/kansas_county_income.py"
MANIFESTS = ROOT / "release/manifests/settlements-infrastructure"


def load_module():
    spec = importlib.util.spec_from_file_location("kfm_kansas_county_income", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def test_committed_datasets_verify():
    module = load_module()
    assert module.verify() == []
    assert module.verify(module.FIRST_DIR) == []


def test_version_2_adds_2025_and_changes_nothing_else():
    module = load_module()
    assert module.verify_against_first() == []
    first, second = (json.loads((folder / "validation_report.json").read_text(encoding="utf-8"))
                     for folder in (module.FIRST_DIR, module.OUT_DIR))
    assert second["years"] == [*first["years"], 2025]
    first_pins, second_pins = (json.loads((module.CAPTURE_MANIFEST.with_name(name)).read_text(encoding="utf-8"))["sources"]
                               for name in ("capture-manifest.json", "capture-manifest-v2.json"))
    assert second_pins[:-1] == first_pins and second_pins[-1]["year"] == 2025


def test_an_older_figure_that_changes_is_named(tmp_path):
    module = load_module()
    for name in ("county_income_years.csv", "kansas_income_years.csv"):
        (tmp_path / name).write_bytes((module.OUT_DIR / name).read_bytes())
    state = tmp_path / "kansas_income_years.csv"
    state.write_text(state.read_text(encoding="utf-8").replace("75402", "75403"), encoding="utf-8")
    problems = module.verify_against_first(out_dir=tmp_path)
    assert problems == ["20000 2024 median_household_income: version 1 to 2 gives ('75402', '75403'), listed None"]


def test_spot_values():
    module = load_module()
    with (module.OUT_DIR / "county_income_years.csv").open(encoding="utf-8", newline="") as handle:
        table = {(row["county"], int(row["year"])): row for row in csv.DictReader(handle)}
    with (module.OUT_DIR / "kansas_income_years.csv").open(encoding="utf-8", newline="") as handle:
        state = {int(row["year"]): row for row in csv.DictReader(handle)}
    assert (state[2024]["median_household_income"], state[2024]["poverty_all_ages_pct"]) == ("75402", "10.9")
    assert (state[2025]["median_household_income"], state[2025]["poverty_all_ages_pct"]) == ("77697", "10.3")
    assert table[("Johnson", 2025)]["median_household_income"] == "111777"
    assert (state[1993]["median_household_income"], state[1993]["poverty_all_ages_pct"]) == ("29544", "12.2")
    assert table[("Johnson", 2024)]["median_household_income"] == "109357"
    assert table[("Allen", 1993)]["poverty_all_ages"] == "2429"
    assert 1994 not in state and 1996 not in state, "SAIPE made no county estimates for 1994 or 1996"
    assert len({county for (county, _) in table}) == 105


def test_parse_line():
    fips, values = load_module().parse_line("20   1     2429     1932     2926 16.7 13.3 20.1      918      723     1113 22.4 17.6 27.1      603      464      742 19.7 15.1 24.2  25210  22918  27491   Allen County  KS")
    assert fips == "20001" and values[0] == "2429" and values[-3:] == ["25210", "22918", "27491"]


@pytest.mark.parametrize("version", ["v1", "v2"])
def test_release_manifest_is_promoted_and_digests_match(version):
    manifest = json.loads((MANIFESTS / f"kansas-county-income-{version}.json").read_text(encoding="utf-8"))
    module = load_module()
    assert manifest["release_state"] == "CANDIDATE"
    assert manifest["release_scope"]["rights_status"] == "APPROVED"
    assert manifest["promotion_decision_refs"] == [f"release/promotion_decisions/settlements-infrastructure/kansas-county-income-{version}.json"]
    assert all(value is False for value in manifest["governance"].values())
    for artifact in manifest["artifacts"]:
        path = ROOT / artifact["artifact_ref"]
        assert artifact["digest"] == "sha256:" + module.sha256_file(path), artifact["artifact_ref"]
