"""The committed Kansas county age profiles release passes its own stdlib-only checks."""
import csv
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MODULE_PATH = ROOT / "pipelines/domains/settlements-infrastructure/kansas_county_age.py"
MANIFEST = ROOT / "release/manifests/settlements-infrastructure/kansas-county-age-v1.json"


def load_module():
    spec = importlib.util.spec_from_file_location("kfm_kansas_county_age", MODULE_PATH)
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
    summary = {(row["county"], int(row["year"])): row for row in read(module, "county_age_summary_years.csv")}
    assert summary[("Jewell", 2025)]["median_age"] == "50.5"
    assert summary[("Riley", 2025)]["median_age"] == "25.6"
    assert summary[("Jewell", 1990)]["median_age"] == "", "no median age is computed before 2010"
    state = read(module, "kansas_age_sex_years.csv")
    oldest = {row["year"]: int(row["male"]) + int(row["female"]) for row in state if row["age_group"] == "85+"}
    assert (oldest["1990"], oldest["2025"]) == (42174, 63246)
    assert len({county for (county, _) in summary}) == 105


def test_1990s_rows_join_infants_and_split_sexes(tmp_path):
    path = tmp_path / "stch-icen1995.txt"
    path.write_text("95  20001  0 1 1    10\n95  20001  1 2 2    20\n95  20001 18 3 1     5\n95  01001  0 1 1    99\n", encoding="latin-1")
    year, counts = load_module().read_1990s(path)
    groups = counts[("20001", 1995)]
    assert year == 1995
    assert groups[0] == [10, 20] and groups[17] == [5, 0]
    assert ("01001", 1995) not in counts


def test_owner_approval_keeps_internal_candidate_and_digests_match():
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    module = load_module()
    assert manifest["lifecycle_state"] == manifest["release_state"] == "CANDIDATE"
    assert manifest["execution_mode"] == "FIXTURE_ONLY"
    assert manifest["release_scope"]["audience"] == "INTERNAL"
    assert manifest["release_scope"]["rights_status"] == "APPROVED"
    assert manifest["promotion_decision_refs"] == ["release/promotion_decisions/settlements-infrastructure/kansas-county-age-v1.json"]
    decision = json.loads((ROOT / manifest["promotion_decision_refs"][0]).read_text(encoding="utf-8"))
    assert decision["decision"] == "APPROVE"
    assert decision["evidence_ref"] == MANIFEST.relative_to(ROOT).as_posix()
    for gate in ("policy_evaluated", "signatures_verified", "promotion_authorized",
                 "release_authorized", "publication_authorized", "public_use_allowed"):
        assert manifest["governance"][gate] is False
    assert all(value is False for value in manifest["governance"].values())
    for artifact in manifest["artifacts"]:
        path = ROOT / artifact["artifact_ref"]
        assert artifact["digest"] == "sha256:" + module.sha256_file(path), artifact["artifact_ref"]
