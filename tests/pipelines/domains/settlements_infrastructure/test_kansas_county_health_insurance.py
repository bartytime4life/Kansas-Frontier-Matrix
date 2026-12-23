"""The committed Kansas county health insurance release passes its own stdlib-only checks."""
import csv
import importlib.util
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MODULE_PATH = ROOT / "pipelines/domains/settlements-infrastructure/kansas_county_health_insurance.py"
MANIFEST = ROOT / "release/manifests/settlements-infrastructure/kansas-county-health-insurance-v1.json"


def load_module():
    spec = importlib.util.spec_from_file_location("kfm_kansas_county_health_insurance", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def read(module):
    with (module.OUT_DIR / "county_insurance_years.csv").open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def test_committed_dataset_verifies():
    assert load_module().verify() == []


def test_verify_catches_a_relabelled_year(tmp_path):
    module = load_module()
    shutil.copytree(module.OUT_DIR, tmp_path, dirs_exist_ok=True)
    data = tmp_path / "county_insurance_years.csv"
    data.write_text(data.read_text(encoding="utf-8").replace("\n20000,Kansas,2008,", "\n20000,Kansas,2007,"), encoding="utf-8")
    sums = "".join(f"{module.sha256_file(tmp_path / name)}  {name}\n" for name in sorted(module.OUTPUT_FILES))
    (tmp_path / "sha256sums.txt").write_text(sums, encoding="utf-8")
    assert any("9 missing, 9 unexpected" in problem for problem in module.verify(tmp_path))


def test_spot_values():
    rows = {(row["county"], int(row["year"]), row["age_group"], row["income_group"]): row for row in read(load_module())}
    assert rows[("Kansas", 2008, "under_65", "all_incomes")]["uninsured"] == "305209"
    assert rows[("Kansas", 2024, "under_65", "all_incomes")]["percent_uninsured"] == "10.1"
    assert rows[("Johnson", 2024, "under_65", "all_incomes")]["percent_uninsured"] == "6.3"
    assert rows[("Kansas", 2013, "18_to_64", "at_or_below_138_pct_poverty")]["percent_uninsured"] == "37.8"


def test_reads_kept_groups_and_skips_the_rest():
    module = load_module()
    header = ("year,version,statefips,countyfips,geocat,agecat,racecat,sexcat,iprcat,NIPR,nipr_moe,NUI,nui_moe,NIC,"
              "nic_moe,PCTUI,pctui_moe,PCTIC,pctic_moe,PCTELIG,pctelig_moe,PCTLIIC,pctliic_moe,state_name,county_name,")
    lines = ["Filename: x", "  Variable  Format  Description", header]
    for geo, county, name in (("40", "000", ""), ("50", "001", "Allen County")):
        for age in ("0", "1", "4", "2"):
            for ipr in ("0", "1", "3", "4"):
                lines.append(f"2015,        ,20,{county},{geo},{age},0,0,{ipr}, 1000, 10, 100, 5, 900, 5, 10.0, 0.5,"
                             f" 90.0, 0.5, 10.0, 0.5, 90.0, 0.5,Kansas ,{name} ,")
    lines.append("2015,        ,01,001,50,0,0,0,0, 1, 1, 1, 1, 0, 1, 100.0, 1, 0.0, 1, 1, 1, 1, 1,Alabama,Autauga County,")
    rows = module.read_year("\n".join(lines), 2015, {"20000": "Kansas", "20001": "Allen"})
    assert len(rows) == 18
    assert {row["county_fips"] for row in rows} == {"20000", "20001"}
    assert {row["age_group"] for row in rows} == {"under_65", "under_19", "18_to_64"}


def test_release_manifest_is_promoted_and_digests_match():
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    module = load_module()
    assert manifest["release_state"] == "CANDIDATE"
    assert manifest["release_scope"]["rights_status"] == "APPROVED"
    assert manifest["promotion_decision_refs"] == ["release/promotion_decisions/settlements-infrastructure/kansas-county-health-insurance-v1.json"]
    assert all(value is False for value in manifest["governance"].values())
    for artifact in manifest["artifacts"]:
        path = ROOT / artifact["artifact_ref"]
        assert artifact["digest"] == "sha256:" + module.sha256_file(path), artifact["artifact_ref"]
