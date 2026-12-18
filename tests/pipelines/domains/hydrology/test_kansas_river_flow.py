"""The committed Kansas river flow release passes its own stdlib-only checks."""
import csv
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MODULE_PATH = ROOT / "pipelines/domains/hydrology/kansas_river_flow.py"
MANIFEST = ROOT / "release/manifests/hydrology/kansas-river-flow-v1.json"


def load_module():
    spec = importlib.util.spec_from_file_location("kfm_kansas_river_flow", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def rows(module, name):
    with (module.OUT_DIR / name).open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def test_committed_dataset_verifies():
    assert load_module().verify() == []


def test_spot_values():
    module = load_module()
    gauges = {row["site_no"]: row for row in rows(module, "gauges.csv")}
    niles = gauges["06876900"]
    assert (niles["county"], niles["first_year"], niles["complete_years"]) == ("Ottawa", "1898", "113")
    flows = {(row["site_no"], int(row["water_year"])): row for row in rows(module, "gauge_annual_flow.csv")}
    desoto = [float(row["mean_cfs"]) for (site, year), row in flows.items() if site == "06892350" and year <= 2025]
    assert max(desoto) == float(flows[("06892350", 1993)]["mean_cfs"])
    assert min(desoto) == float(flows[("06892350", 1956)]["mean_cfs"])
    assert all(int(row["days"]) in (365, 366) for row in flows.values())


def test_answer_digest_ignores_retrieval_stamp():
    module = load_module()
    first = b"# retrieved: 2026-12-18 03:00:00 -05:00\t(vaas01)\n#\nagency_cd\tsite_no\n"
    second = b"# retrieved: 2027-01-02 11:22:33 -05:00\t(vaas02)\n#\nagency_cd\tsite_no\n"
    assert module.answer_digest(first) == module.answer_digest(second)
    assert module.answer_digest(first) != module.answer_digest(first + b"USGS\t1\n")


def test_release_manifest_is_promoted_and_digests_match():
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    module = load_module()
    assert manifest["release_state"] == "CANDIDATE"
    assert manifest["release_scope"]["rights_status"] == "APPROVED"
    assert manifest["promotion_decision_refs"] == ["release/promotion_decisions/hydrology/kansas-river-flow-v1.json"]
    assert all(value is False for value in manifest["governance"].values())
    for artifact in manifest["artifacts"]:
        path = ROOT / artifact["artifact_ref"]
        assert artifact["digest"] == "sha256:" + module.sha256_file(path), artifact["artifact_ref"]
