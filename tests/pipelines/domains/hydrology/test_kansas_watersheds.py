"""The committed Kansas watersheds release passes its own stdlib-only checks."""
import csv
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MODULE_PATH = ROOT / "pipelines/domains/hydrology/kansas_watersheds.py"
MANIFEST = ROOT / "release/manifests/hydrology/kansas-watersheds-v1.json"


def load_module():
    spec = importlib.util.spec_from_file_location("kfm_kansas_watersheds", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def read(module, name, key):
    with (module.OUT_DIR / name).open(encoding="utf-8", newline="") as handle:
        return {row[key]: row for row in csv.DictReader(handle)}


def test_committed_dataset_verifies():
    assert load_module().verify() == []


def test_spot_values():
    module = load_module()
    gauges = read(module, "gauges.csv", "site_no")
    topeka = gauges["06889000"]
    assert (topeka["county"], topeka["huc12"], topeka["nwis_huc8"], topeka["discharge_begin"]) == ("Shawnee", "102701020902", "10270102", "1917-06-12")
    assert topeka["huc12"].startswith(topeka["nwis_huc8"])
    watersheds = read(module, "watersheds.csv", "huc12")
    assert len(watersheds) == 2057
    assert int(watersheds["102701020902"]["gauges"]) >= 1
    assert all("KS" in row["states"].split(",") for row in watersheds.values())


def test_label_points_fall_inside_their_polygons():
    module = load_module()
    square = [[(0.0, 0.0), (4.0, 0.0), (4.0, 4.0), (0.0, 4.0), (0.0, 0.0)]]
    x, y = module._label_point(square)
    assert module._in_rings(x, y, square)
    # A U shape whose bounding-box centre lies outside the polygon.
    u_shape = [[(0, 0), (3, 0), (3, 3), (2, 3), (2, 1), (1, 1), (1, 3), (0, 3), (0, 0)]]
    x, y = module._label_point(u_shape)
    assert module._in_rings(x, y, u_shape)


def test_release_manifest_is_promoted_and_digests_match():
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    module = load_module()
    assert manifest["release_state"] == "CANDIDATE"
    assert manifest["release_scope"]["rights_status"] == "APPROVED"
    assert manifest["promotion_decision_refs"] == ["release/promotion_decisions/hydrology/kansas-watersheds-v1.json"]
    assert all(value is False for value in manifest["governance"].values())
    for artifact in manifest["artifacts"]:
        path = ROOT / artifact["artifact_ref"]
        assert artifact["digest"] == "sha256:" + module.sha256_file(path), artifact["artifact_ref"]
