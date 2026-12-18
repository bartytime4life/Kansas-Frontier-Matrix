"""The committed Kansas county storm history release passes its own stdlib-only checks."""
import csv
import importlib.util
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[4]
MODULE_PATH = ROOT / "pipelines/domains/hazards/kansas_county_storms.py"
MANIFEST = ROOT / "release/manifests/hazards/kansas-county-storms-v1.json"


def load_module():
    spec = importlib.util.spec_from_file_location("kfm_kansas_county_storms", MODULE_PATH)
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
    summary = {row["county"]: row for row in read(module, "county_storm_summary.csv")}
    assert len(summary) == 105
    # The 1991 Andover tornado and the 1966 Topeka tornado are both rated F5.
    assert (summary["Sedgwick"]["strongest_tornado"], summary["Sedgwick"]["strongest_tornado_date"]) == ("F5", "1991-04-26")
    assert (summary["Shawnee"]["strongest_tornado"], summary["Shawnee"]["strongest_tornado_date"]) == ("F5", "1966-06-08")
    assert summary["Kiowa"]["strongest_tornado"] == "EF5"
    report = json.loads((module.OUT_DIR / "validation_report.json").read_text(encoding="utf-8"))
    assert report["storm_events_years"] == [1950, 2025]
    decades = read(module, "county_storm_by_decade.csv")
    assert not [d for d in decades if int(d["decade"]) < 1990 and d["group"] == "winter"]


@pytest.mark.parametrize("value, expected", [
    ("", None), ("K", None), ("0", 0), ("0.00K", 0), ("10.00K", 10_000), (".5K", 500),
    (".03K", 30), ("1.5M", 1_500_000), ("2B", 2_000_000_000),
])
def test_parse_damage(value, expected):
    assert load_module().parse_damage(value) == expected


def test_parse_damage_rejects_garbage():
    with pytest.raises(ValueError):
        load_module().parse_damage("12X")


def test_tornado_rank():
    module = load_module()
    assert [module.tornado_rank(s) for s in ("F0", "EF3", "F5", "EFU", "")] == [0, 3, 5, -1, -1]


def test_manifest_lists_the_committed_files():
    module = load_module()
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    refs = {a["artifact_ref"]: a["digest"] for a in manifest["artifacts"]}
    for name in (*module.OUTPUT_FILES, "sha256sums.txt"):
        ref = f"data/processed/hazards/kansas-county-storms/v1/{name}"
        assert refs[ref] == "sha256:" + module.sha256_file(module.OUT_DIR / name)
