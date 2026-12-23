import importlib.util
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
spec = importlib.util.spec_from_file_location("source_perspectives", ROOT / "tools/heritage/source_perspectives.py")
mod = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = mod
spec.loader.exec_module(mod)


def test_cutler_url_is_settler_booster():
    facets = mod.perspectives_for("http://www.kancoll.org/books/cutler/doniphan/doniphan-co-p1.html")
    assert [f["perspective"] for f in facets] == ["settler_booster"]
    assert facets[0]["source_id"] == "cutler-1883"
    assert "Check facts against other records" in facets[0]["reader_note"]


def test_title_match_is_case_insensitive():
    facets = mod.perspectives_for(title="portrait and biographical record of Leavenworth, Douglas and Franklin counties")
    assert facets and facets[0]["source_id"] == "county-subscription-histories"


def test_unrelated_source_has_no_facet():
    assert mod.perspectives_for("https://www.kshs.org/kansapedia/", "Kansapedia") == []


def test_other_kancoll_books_are_not_tagged():
    assert mod.perspectives_for("http://www.kancoll.org/books/cody/") == []


def test_every_source_names_a_defined_facet():
    data = mod.load_registry()
    assert data["sources"]
    for source in data["sources"]:
        assert source["perspective"] in data["facets"]
        assert source.get("why")
