"""The committed Kansas county jobs by industry release passes its own stdlib-only checks."""
import csv
import importlib.util
import json
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MODULE_PATH = ROOT / "pipelines/domains/settlements-infrastructure/kansas_county_jobs.py"
MANIFEST = ROOT / "release/manifests/settlements-infrastructure/kansas-county-jobs-v1.json"


def load_module():
    spec = importlib.util.spec_from_file_location("kfm_kansas_county_jobs", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def read(module):
    with (module.OUT_DIR / "county_sector_years.csv").open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def test_committed_dataset_verifies():
    assert load_module().verify() == []


def test_spot_values():
    rows = {(row["county"], int(row["year"]), row["naics"]): row for row in read(load_module())}
    assert rows[("Osage", 1998, "total")]["employees"] == "3657"
    assert rows[("Osage", 2023, "total")]["employees"] == "1737"
    clark = rows[("Clark", 2010, "total")]
    assert (clark["employees"], clark["annual_payroll_thousands"], clark["employees_withheld_range"]) == ("", "", "250-499")
    assert rows[("Finney", 2023, "31")]["employees"] == "3740"
    assert rows[("Allen", 2023, "total")]["noise_flag"] in {"G", "H", "J"}
    assert rows[("Allen", 2000, "total")]["noise_flag"] == "", "no noise flags before 2007"
    assert len({county for (county, _, _) in rows}) == 105


def test_withheld_rows_keep_the_range_and_skip_other_states(tmp_path):
    header = '"fipstate","fipscty","naics","empflag","emp","qp1","ap","est"\n'
    body = ('"20","001","------",,4872,23791,103314,410\n"20","001","21----","B",0,0,0,12\n'
            '"20","001","211///","B",0,0,0,9\n"20","999","------",,50,1,2,3\n"01","001","------",,9,9,9,9\n')
    path = tmp_path / "cbp98co.zip"
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr("cbp98co.txt", header + body)
    rows = load_module().read_year(path, 1998, {"20001": "Allen"})
    assert [(row["naics"], row["employees"], row["employees_withheld_range"]) for row in rows] == [("total", 4872, ""), ("21", "", "20-99")]


def test_release_manifest_is_promoted_and_digests_match():
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    module = load_module()
    assert manifest["release_state"] == "CANDIDATE"
    assert manifest["release_scope"]["rights_status"] == "APPROVED"
    assert manifest["promotion_decision_refs"] == ["release/promotion_decisions/settlements-infrastructure/kansas-county-jobs-v1.json"]
    assert all(value is False for value in manifest["governance"].values())
    for artifact in manifest["artifacts"]:
        path = ROOT / artifact["artifact_ref"]
        assert artifact["digest"] == "sha256:" + module.sha256_file(path), artifact["artifact_ref"]
