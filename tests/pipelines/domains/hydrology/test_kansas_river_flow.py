"""The committed Kansas river flow release passes its own stdlib-only checks."""
import csv
import importlib.util
import json
import sys
from pathlib import Path

import pytest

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


def interval(start, end, value, days, computation_id="x"):
    return {"start_date": start, "end_date": end, "interval_type": "water_year", "value": value, "sample_count": days,
            "approval_status": "approved", "computation_id": computation_id, "computation": "arithmetic_mean"}


def answer(site, values, statistic="00003"):
    """A statistics API answer in the shape USGS returned on 2026-12-21, for one gauge."""
    series = {"parameter_code": "00060", "unit_of_measure": "ft^3/s", "parent_time_series_id": "s1",
              "parent_statistic_id": statistic, "parent_statistic_name": "Mean", "values": values}
    return {"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": None, "properties": {"monitoring_location_id": f"USGS-{site}", "data": [series]}}]}


def test_requests_use_the_replacement_service():
    url = load_module().query_url(["06892350", "06889000"])
    assert url.startswith("https://api.waterdata.usgs.gov/statistics/")
    assert "monitoring_location_id=USGS-06892350&monitoring_location_id=USGS-06889000" in url
    assert "interval_type=WY" in url and "approval_status=approved" in url


def test_answer_digest_covers_values_only():
    module = load_module()
    first, second = interval("1950-10-01", "1951-09-30", "10.5", 365), interval("1951-10-01", "1952-09-30", "7", 366)
    digest = module.answer_digest(answer("06892350", [first, second]))
    assert digest == module.answer_digest(answer("06892350", [second, {**first, "computation_id": "recomputed"}]))
    assert digest != module.answer_digest(answer("06892350", [{**first, "value": "10.6"}, second]))


def test_other_statistics_are_ignored_and_other_units_refused():
    module = load_module()
    values = [interval("1950-10-01", "1951-09-30", "10.5", 365)]
    assert module.parse_intervals(answer("06892350", values, statistic="00001")) == []
    metric = answer("06892350", values)
    metric["features"][0]["properties"]["data"][0]["unit_of_measure"] = "m^3/s"
    with pytest.raises(SystemExit, match="unexpected series"):
        module.parse_intervals(metric)


def test_build_keeps_only_complete_water_years(tmp_path, monkeypatch):
    module = load_module()
    raw, out = tmp_path / "raw", tmp_path / "out"
    values = [
        interval("1950-10-01", "1951-09-30", "10.5", 365),
        interval("1951-10-01", "1952-09-30", "7.25", 366),
        interval("1952-10-01", "1953-09-30", "9", 364),  # a missing day
        interval("1953-10-02", "1954-09-30", "9", 364),  # starts late
        interval("1955-10-01", "1956-09-30", "9", 365),  # a leap year with a missing day
    ]
    monkeypatch.setattr(module, "batches", lambda: [["06892350"]])
    monkeypatch.setattr(module, "_fetch", lambda sites: answer(sites[0], values))
    module.capture(raw)
    module.build(raw, out)
    assert module.verify(out) == []
    assert (out / "gauge_annual_flow.csv").read_text(encoding="utf-8").splitlines()[1:] == ["06892350,1951,10.5,365", "06892350,1952,7.25,366"]
    difference = module.compare(out)
    assert difference["shared"] == 2 and difference["added"] == {}
    assert 1993 in difference["dropped"]["06892350"]
    assert [row["water_year"] for row in difference["changed"]] == [1951, 1952]


def test_build_refuses_changed_captures_and_the_released_directory(tmp_path, monkeypatch):
    module = load_module()
    monkeypatch.setattr(module, "batches", lambda: [["06892350"]])
    monkeypatch.setattr(module, "_fetch", lambda sites: answer(sites[0], [interval("1950-10-01", "1951-09-30", "10.5", 365)]))
    module.capture(tmp_path)
    with pytest.raises(SystemExit, match="v1 is released"):
        module.build(tmp_path, module.OUT_DIR)
    changed = answer("06892350", [interval("1950-10-01", "1951-09-30", "99", 365)])
    (tmp_path / module.raw_name(0)).write_text(json.dumps(changed), encoding="utf-8")
    with pytest.raises(SystemExit, match="differs from its digest"):
        module.build(tmp_path, tmp_path / "out")


def test_paging_follows_tokens_and_stops_on_a_repeat(monkeypatch):
    module = load_module()
    monkeypatch.setattr(module.time, "sleep", lambda seconds: None)
    pages = iter([{"features": [1], "next": "a"}, {"features": [2], "next": None}])
    monkeypatch.setattr(module, "_get", lambda url: next(pages))
    assert module._fetch(["06892350"])["features"] == [1, 2]
    monkeypatch.setattr(module, "_get", lambda url: {"features": [], "next": "a"})
    with pytest.raises(SystemExit, match="repeated a page token"):
        module._fetch(["06892350"])


def test_capture_refuses_the_released_manifest_directory():
    module = load_module()
    before = (module.RELEASED_RAW_DIR / module.CAPTURE_MANIFEST).read_bytes()
    with pytest.raises(SystemExit, match="released v1 capture manifest"):
        module.capture(module.RELEASED_RAW_DIR)
    assert (module.RELEASED_RAW_DIR / module.CAPTURE_MANIFEST).read_bytes() == before


def test_median_matches_the_written_means(tmp_path, monkeypatch):
    module = load_module()
    values = [interval(f"{year - 1}-10-01", f"{year}-09-30", "27.397260273972602" if year % 2 else "27.4", 366 if year % 4 == 0 else 365)
              for year in range(1991, 2011)]
    monkeypatch.setattr(module, "batches", lambda: [["06892350"]])
    monkeypatch.setattr(module, "_fetch", lambda sites: answer(sites[0], values))
    module.capture(tmp_path / "raw")
    module.build(tmp_path / "raw", tmp_path / "out")
    assert module.verify(tmp_path / "out") == []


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
