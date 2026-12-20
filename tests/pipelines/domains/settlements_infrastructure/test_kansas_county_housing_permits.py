"""The committed Kansas county building permits release passes its own stdlib-only checks."""
import csv
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MODULE_PATH = ROOT / "pipelines/domains/settlements-infrastructure/kansas_county_housing_permits.py"
MANIFEST = ROOT / "release/manifests/settlements-infrastructure/kansas-county-housing-permits-v1.json"


def load_module():
    spec = importlib.util.spec_from_file_location("kfm_kansas_county_housing_permits", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def read(module):
    with (module.OUT_DIR / "county_permit_years.csv").open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def test_committed_dataset_verifies():
    assert load_module().verify() == []


def test_spot_values():
    rows = {(row["county"], int(row["year"])): row for row in read(load_module())}
    assert rows[("Johnson", 1999)]["units_total"] == "7377"
    assert rows[("Johnson", 2025)]["units_5_plus"] == "1145"
    assert rows[("Sedgwick", 2010)]["reported_units_total"] == "1000"
    assert not any(county in {"Elk", "Sheridan"} for (county, _) in rows), "no reporting permit place, so no rows"


def test_reads_annual_rows_and_skips_other_states(tmp_path):
    numbers = ",".join(["2", "2", "300", "1", "2", "90", "0", "0", "0", "1", "6", "500"] * 2)
    path = tmp_path / "co1995a.txt"
    path.write_text("Survey,FIPS\nDate,State\n\n"
                    f"9599  ,     20  , 001  , 2  , 4  , Allen County  , {numbers}\n"
                    f"9599  ,     01  , 001  , 3  , 6  , Autauga County  , {numbers}\n", encoding="latin-1")
    rows = load_module().read_year(path, 1995, {"20001": "Allen"})
    assert [(row["county"], row["units_total"], row["value_dollars"]) for row in rows] == [("Allen", 10, 890)]


def test_release_manifest_is_promoted_and_digests_match():
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    module = load_module()
    assert manifest["release_state"] == "CANDIDATE"
    assert manifest["release_scope"]["rights_status"] == "APPROVED"
    assert manifest["promotion_decision_refs"] == ["release/promotion_decisions/settlements-infrastructure/kansas-county-housing-permits-v1.json"]
    assert all(value is False for value in manifest["governance"].values())
    for artifact in manifest["artifacts"]:
        path = ROOT / artifact["artifact_ref"]
        assert artifact["digest"] == "sha256:" + module.sha256_file(path), artifact["artifact_ref"]
