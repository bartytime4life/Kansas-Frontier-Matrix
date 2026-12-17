"""The committed Kansas county history dataset passes its own stdlib-only checks."""
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MODULE_PATH = ROOT / "pipelines/domains/settlements-infrastructure/kansas_county_history.py"
MANIFEST = ROOT / "release/manifests/settlements-infrastructure/kansas-county-history-v1.json"


def load_module():
    spec = importlib.util.spec_from_file_location("kfm_kansas_county_history", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def test_committed_dataset_verifies():
    assert load_module().verify() == []


def test_spot_values():
    module = load_module()
    rows = (module.OUT_DIR / "county_population.csv").read_text(encoding="utf-8").splitlines()
    assert "20173,Sedgwick,2020,523824,ksah_2pop12" in rows
    assert "20001,Allen,1900,19507,ksah_2pop16" in rows


def test_release_manifest_digests_match_files():
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    module = load_module()
    assert manifest["release_state"] == "CANDIDATE"
    assert manifest["release_scope"]["rights_status"] == "APPROVED"
    assert all(value is False for value in manifest["governance"].values())
    for artifact in manifest["artifacts"]:
        path = ROOT / artifact["artifact_ref"]
        assert artifact["digest"] == "sha256:" + module.sha256_file(path), artifact["artifact_ref"]
