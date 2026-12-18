"""The committed Kansas county cattle release passes its own stdlib-only checks."""
import csv
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MODULE_PATH = ROOT / "pipelines/domains/agriculture/kansas_county_cattle.py"
MANIFEST = ROOT / "release/manifests/agriculture/kansas-county-cattle-v1.json"


def load_module():
    spec = importlib.util.spec_from_file_location("kfm_kansas_county_cattle", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def rows(module):
    with (module.OUT_DIR / "county_cattle_years.csv").open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def test_committed_dataset_verifies():
    assert load_module().verify() == []


def test_spot_values():
    module = load_module()
    table = {(row["county"], int(row["year"])): row for row in rows(module)}
    haskell = table[("Haskell", 1975)]
    assert (haskell["all_cattle_head"], haskell["beef_cows_head"], haskell["milk_cows_head"], haskell["on_feed_head"]) == ("116000", "3500", "100", "99000")
    assert table[("Haskell", 2023)]["all_cattle_head"] == "420000"
    assert not any(row["on_feed_head"] for (_, year), row in table.items() if year > 2013), "NASS stopped county cattle on feed after 2013"
    state_1975 = sum(int(row["all_cattle_head"]) for (_, year), row in table.items() if year == 1975 and row["all_cattle_head"])
    assert state_1975 == 6_400_000
    assert len({county for (county, _) in table}) == 105


def test_values_parse():
    module = load_module()
    assert module._number("1,234,000") == "1234000"
    assert module._number(" (D) ") == ""


def test_release_manifest_is_promoted_and_digests_match():
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    module = load_module()
    assert manifest["release_state"] == "CANDIDATE"
    assert manifest["release_scope"]["rights_status"] == "APPROVED"
    assert manifest["promotion_decision_refs"] == ["release/promotion_decisions/agriculture/kansas-county-cattle-v1.json"]
    assert all(value is False for value in manifest["governance"].values())
    for artifact in manifest["artifacts"]:
        path = ROOT / artifact["artifact_ref"]
        assert artifact["digest"] == "sha256:" + module.sha256_file(path), artifact["artifact_ref"]
