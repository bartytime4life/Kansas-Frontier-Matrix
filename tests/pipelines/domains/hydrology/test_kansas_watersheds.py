"""The committed Kansas watersheds release passes its own stdlib-only checks."""
import csv
import importlib.util
import json
import sys
from pathlib import Path

import pytest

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


def series(site, begin, end, **extra):
    """One combined-metadata feature in the shape USGS returned on 2026-12-21."""
    properties = {"id": f"series-{site}-{begin}", "monitoring_location_id": f"USGS-{site}", "agency_code": "USGS",
                  "monitoring_location_number": site, "monitoring_location_name": f"GAUGE  {site}", "site_type_code": "ST",
                  "hydrologic_unit_code": "102701040101", "drainage_area": 99.0, "parameter_code": "00060",
                  "statistic_id": "00003", "data_type": "Daily values", "begin": begin, "end": end, **extra}
    return {"properties": properties, "geometry": {"type": "Point", "coordinates": [-95.5, 39.0]}}


def test_gauge_list_joins_series_and_reports_undated_ones():
    module = load_module()
    gauges, undated = module.parse_gauges({"features": [
        series("06892350", "1950-10-01T06:00:00+00:00", "1960-09-30T06:00:00+00:00"),
        series("06892350", "1917-07-08T06:00:00+00:00", "1940-09-30T06:00:00+00:00"),
        series("06818494", None, None, drainage_area=None),
        series("06813000", "2000-01-01T06:00:00+00:00", "2001-01-01T06:00:00+00:00", site_type_code="ST-DCH", drainage_area=None),
        series("01234567", "2000-01-01T06:00:00+00:00", "2001-01-01T06:00:00+00:00", site_type_code="LK"),
    ]})
    assert undated == ["06818494"]
    assert [gauge["site_no"] for gauge in gauges] == ["06813000", "06892350"]
    canal, river = gauges
    assert (river["begin"], river["end"], river["drainage_area"], river["huc8"]) == ("1917-07-08", "1960-09-30", "99", "10270104")
    assert (river["name"], canal["drainage_area"]) == ("GAUGE 06892350", "")


def test_gauge_list_uses_the_replacement_service_and_build_keeps_v1(tmp_path):
    module = load_module()
    assert module.GAUGES_URL.startswith("https://api.waterdata.usgs.gov/ogcapi/v1/")
    with pytest.raises(SystemExit, match="v1 is released"):
        module.build(tmp_path, module.OUT_DIR)
    with pytest.raises(SystemExit, match="run capture first"):
        module.build(tmp_path, tmp_path / "out")


def test_capture_refuses_the_released_manifest_directory():
    module = load_module()
    before = (module.RELEASED_RAW_DIR / module.CAPTURE_MANIFEST).read_bytes()
    with pytest.raises(SystemExit, match="released v1 capture manifest"):
        module.capture(module.RELEASED_RAW_DIR)
    assert (module.RELEASED_RAW_DIR / module.CAPTURE_MANIFEST).read_bytes() == before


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
