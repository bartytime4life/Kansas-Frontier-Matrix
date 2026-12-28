"""The data gallery must match the released data and stay readable for everyone."""
from __future__ import annotations

import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from types import SimpleNamespace

import pytest

ROOT = Path(__file__).resolve().parents[2]
TOOL = ROOT / "tools" / "docs" / "gallery"
PICTURES = sorted((ROOT / "docs" / "gallery").glob("*/*.svg"))
SVG = "{http://www.w3.org/2000/svg}"
# Yellow and amber are kept for stale data. See docs/brand/visual-language.md.
RESERVED = ("#C9A227", "#9A7A12", "#D9B440", "#DDBB55", "#E3C46A")


@pytest.fixture(scope="module")
def tool():
    sys.path.insert(0, str(TOOL))
    try:
        import build_gallery
        import gallery_catalog
        import gallery_charts
        import gallery_diagrams
        import gallery_pictures
        yield SimpleNamespace(build=build_gallery, catalog=gallery_catalog, charts=gallery_charts, diagrams=gallery_diagrams, pictures=gallery_pictures)
    finally:
        while str(TOOL) in sys.path:
            sys.path.remove(str(TOOL))


def test_every_picture_and_page_matches_the_released_data():
    done = subprocess.run([sys.executable, "-B", str(TOOL / "build_gallery.py"), "--check"], capture_output=True, text=True, check=False)
    assert done.returncode == 0, done.stdout + done.stderr


@pytest.mark.parametrize("path", PICTURES, ids=lambda path: path.stem)
def test_pictures_are_labelled_and_self_contained(path):
    source = path.read_text(encoding="utf-8")
    root = ET.fromstring(source)
    assert root.get("role") == "img" and root.get("aria-labelledby") == "t d" and root.get("viewBox")
    for tag in ("title", "desc"):
        assert (root.findtext(f"{SVG}{tag}") or "").strip(), f"{path.name} has no {tag}"
    used = {element.tag.removeprefix(SVG) for element in root.iter()}
    assert used <= {"svg", "title", "desc", "rect", "path", "text", "circle", "g"}, used
    assert "http" not in source.replace('xmlns="http://www.w3.org/2000/svg"', "")
    assert not [colour for colour in RESERVED if colour.lower() in source.lower()]
    # Small text disappears when GitHub fits a picture to the page.
    smallest = min(float(size) for size in re.findall(r'font-size="([\d.]+)"', source))
    assert smallest * 838 / float(root.get("width")) >= 10.4, smallest


def test_every_released_dataset_has_a_chart_a_tile_and_an_entry(tool):
    released = {record["release_id"].split(":")[2] for record in tool.pictures.releases()}
    assert {entry.dataset for entry in tool.charts.GALLERY} == released
    assert {item.note.dataset for item in tool.catalog.datasets()} == released
    assert len(tool.pictures._tiles()) == len(released)


def test_every_picture_is_shown_on_a_page(tool):
    pages = "".join(path.read_text(encoding="utf-8") for path in tool.build.pages())
    assert not [slug for slug in tool.build.drawings() if f"/{slug}.svg" not in pages]


def test_diagrams_name_real_folders_and_real_options(tool):
    assert not [path for path in tool.pictures.SUITE_PATHS if not (ROOT / path).is_dir()]
    script = (ROOT / "scripts" / "dev" / "uninstall.py").read_text(encoding="utf-8")
    options = set(re.findall(r'add_argument\("(--[a-z-]+)"', script)) - {"--yes", "--confirm", "--root", "--home"}
    assert options == {"--site-data", "--services", "--studio", "--studio-files", "--data-store"}


def test_the_board_of_subjects_shows_every_registered_subject(tool):
    register = (ROOT / "control_plane" / "domain_lane_register.yaml").read_text(encoding="utf-8")
    assert sorted(lane for lane, *_ in tool.diagrams.SUBJECTS) == sorted(re.findall(r"^\s*- lane_id: (\S+)", register, re.MULTILINE))


def test_every_released_dataset_may_be_used_in_paid_work(tool):
    assert [item.note.dataset for item in tool.catalog.datasets() if not item.commercial] == []


def test_only_the_newest_version_of_a_dataset_is_shown(tool):
    """County history v1 keeps the old, wrong terms on file, so no page may point at it."""
    history = next(item for item in tool.catalog.datasets() if item.note.dataset == "kansas-county-history")
    assert history.folder.endswith("/v2") and "Newberry" in history.terms
    assert len(tool.pictures.releases()) == len({record["release_id"].split(":")[2] for record in tool.pictures.releases()})
    assert not [path for path in tool.build.pages() if "kansas-county-history/v1" in path.read_text(encoding="utf-8")]


def test_a_claim_the_data_no_longer_supports_stops_the_build(tool):
    assert tool.charts.claim(True, "still true") == "still true"
    with pytest.raises(ValueError, match="no longer supports"):
        tool.charts.claim(False, "every river ran dry")
