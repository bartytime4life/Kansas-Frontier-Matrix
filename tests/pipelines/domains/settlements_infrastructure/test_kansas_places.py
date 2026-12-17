"""The committed Kansas places gazetteer passes its own stdlib-only checks."""
import csv
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MODULE_PATH = ROOT / "pipelines/domains/settlements-infrastructure/kansas_places.py"
MANIFEST = ROOT / "release/manifests/settlements-infrastructure/kansas-places-v1.json"


def load_module():
    spec = importlib.util.spec_from_file_location("kfm_kansas_places", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def read_places(module):
    with (module.OUT_DIR / "places.csv").open(encoding="utf-8", newline="") as handle:
        return {row["place_id"]: row for row in csv.DictReader(handle)}


def test_committed_dataset_verifies():
    assert load_module().verify() == []


def test_spot_values():
    module = load_module()
    places = read_places(module)
    abilene = places["gnis:485539"]
    assert (abilene["name"], abilene["county"], abilene["census_geoid"], abilene["first_counted"]) == ("Abilene", "Dickinson", "2000125", "1910")
    treece = places["gnis:469375"]
    assert (treece["county"], treece["status"], treece["last_counted"]) == ("Cherokee", "not counted in 2020", "2010")
    assert places["gnis:485192"]["kind"] == "military post"  # Fort Dodge
    assert places["ksah:fort-riley"]["latitude"] == ""  # Camp Whiteside CDP is deliberately unlocated
    rows = (module.OUT_DIR / "place_population.csv").read_text(encoding="utf-8").splitlines()
    assert "gnis:485539,Abilene,1910,4118" in rows


def test_release_manifest_is_promoted_and_digests_match():
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    module = load_module()
    assert manifest["release_state"] == "CANDIDATE"
    assert manifest["release_scope"]["rights_status"] == "APPROVED"
    assert manifest["promotion_decision_refs"] == ["release/promotion_decisions/settlements-infrastructure/kansas-places-v1.json"]
    assert all(value is False for value in manifest["governance"].values())
    for artifact in manifest["artifacts"]:
        path = ROOT / artifact["artifact_ref"]
        assert artifact["digest"] == "sha256:" + module.sha256_file(path), artifact["artifact_ref"]
