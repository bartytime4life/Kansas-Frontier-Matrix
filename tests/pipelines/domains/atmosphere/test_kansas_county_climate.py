"""The committed Kansas county climate history passes its own stdlib-only checks."""
import csv
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MODULE_PATH = ROOT / "pipelines/domains/atmosphere/kansas_county_climate.py"
MANIFEST = ROOT / "release/manifests/atmosphere/kansas-county-climate-v1.json"


def load_module():
    spec = importlib.util.spec_from_file_location("kfm_kansas_county_climate", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def test_committed_dataset_verifies():
    assert load_module().verify() == []


def test_spot_values():
    module = load_module()
    with (module.OUT_DIR / "county_climate_annual.csv").open(encoding="utf-8", newline="") as handle:
        rows = {(row["county"], row["year"]): row for row in csv.DictReader(handle)}
    assert len(rows) == 105 * 131
    allen = rows[("Allen", "1895")]
    assert (allen["fips"], allen["temp_mean_f"], allen["precip_in"]) == ("20001", "53.48", "41.03")
    report = json.loads((module.OUT_DIR / "validation_report.json").read_text(encoding="utf-8"))
    assert report["extremes"]["driest_year"]["county"] == "Grant"
    assert report["extremes"]["driest_year"]["year"] == 1956
    assert report["source_partial_years"]["tmpccy"] == [2026]


def test_fixed_width_records():
    module = load_module()
    source = module.SOURCE_BY_KEY["pcpncy"]
    line = ("14001011895" + "".join(f"{v:7.2f}" for v in (0.9, 0.44, 1.73, 1.35, 4.86, 4.76,
                                                          5.43, 6.86, 5.16, 0.34, 2.97, -9.99)) + "   \n")
    fips, year, values = module.parse_line(line, source)
    assert (fips, year, values[0], values[-1]) == ("20001", 1895, 0.9, None)
    assert module.parse_line("15" + line[2:], source) is None


def test_manifest_lists_the_committed_files():
    module = load_module()
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    refs = {a["artifact_ref"]: a["digest"] for a in manifest["artifacts"]}
    for name in (*module.OUTPUT_FILES, "sha256sums.txt"):
        ref = f"data/processed/atmosphere/kansas-county-climate/v1/{name}"
        assert refs[ref] == "sha256:" + module.sha256_file(module.OUT_DIR / name)
