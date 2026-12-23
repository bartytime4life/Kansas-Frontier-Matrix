"""Royce crosswalk, section chains, homestead counts and the internal pages, on invented data only."""
import importlib
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[4]
LANE = ROOT / "pipelines/domains/people-dna-land/whose_land_when"
sys.path.insert(0, str(LANE))
gate = importlib.import_module("internal_release")
crosswalk = importlib.import_module("royce_crosswalk")
chain = importlib.import_module("land_chain")
homestead = importlib.import_module("homestead_outcomes")
module = importlib.import_module("treaty_to_township")

SCAN = "https://babel.example.org/cgi/pt?id=uc1.31210003349790;view=1up;seq="


def instrument(date, page, *tracts, **extra):
    return {"id": f"{date}:x", "date": date, "kind": "treaty", "title": f"Example treaty {date}", "kappler_page": page,
            "text_url": "https://example.org/t", "stat": None, "text_read": True, "summary": "Invented.",
            "tracts": [{"royce": r, "effects": e, "nation": n} for r, e, n in tracts], **extra}


def area(number, *dates, state="KS"):
    row = {"cessnum": number, "state": state, "schdtrb": "Example Nation", "presdaytrb": "", "statecounty": "KS:Allen; NE:Gage",
           "mapname1": "Kansas 1", "mapurl1": "https://example.org/plate"}
    for slot, (date, seq) in enumerate(dates, 1):
        row |= {f"cessdate{slot}": date, f"date{slot}link_kappler_treaty": f"{SCAN}{seq}", f"date{slot}link_royce_schedule": "https://example.org/r"}
    return row


def event(date, effects, nation="Example Nation"):
    return {"date": date, "instrument_id": f"{date}:x", "effects": effects, "nation": nation}


def links(*events):
    return chain.area_links({"royce": "900", "events": list(events)})


def test_crosswalk_joins_on_number_and_date_and_reports_every_disagreement():
    rows = [area("900", ("1850-01-01", 108), ("1860-01-01", 999)), area("901", ("1851-01-01", 9)), area("902", ("1850-01-01", 1), state="OK")]
    items = [instrument("1850-01-01", 100, ("900", ["assigned"], "Example Nation")),
             instrument("1860-01-01", 200, ("900", ["ceded"], "Example Nation"), ("950", ["ceded"], "Other"))]
    result = crosswalk.build(rows, items)
    assert [a["royce"] for a in result["areas"]] == ["900", "901"]
    assert [(i["royce"], i["code"]) for i in result["issues"]] == [
        ("900", "KAPPLER_PAGE_MISMATCH"), ("901", "NO_INSTRUMENT"), ("950", "NOT_IN_FOREST_SERVICE_ROWS")]
    assert result["areas"][0]["counties_as_listed"] == ["Allen"]
    assert result["release_state"] == "internal" and "not_legal_boundary" in result["chips"]


def test_a_reservation_closes_only_on_a_recorded_cession_or_sale():
    opened, ceded = links(event("1850-01-01", ["assigned"]), event("1860-01-01", ["ceded"]))
    assert (opened["stage"], opened["valid_to"], opened["valid_to_basis"]) == ("reservation", "1860-01-01", "1860-01-01:x")
    assert ceded["stage"] == "cession"
    opened, _named = links(event("1850-01-01", ["assigned"]), event("1861-01-01", ["named"]))
    assert opened["valid_to"] is None and opened["unclear_after"] == "1861-01-01"


def test_land_ceded_and_reserved_back_the_same_day_stays_a_reservation():
    found = links(event("1850-01-01", ["assigned"]), event("1854-01-01", ["reserved", "ceded", "allotment_provided"]))
    reservations = [link for link in found if link["stage"] == "reservation"]
    assert [(link["valid_from"], link["valid_to"]) for link in reservations] == [("1850-01-01", "1854-01-01"), ("1854-01-01", None)]
    assert [link["stage"] for link in found].count("allotment") == 1


def test_two_nations_assigned_one_area_both_close():
    first, second, _ = links(event("1832-10-27", ["assigned"], "A"), event("1832-10-29", ["assigned"], "B"), event("1854-01-01", ["ceded"], "A and B"))
    assert first["valid_to"] == second["valid_to"] == "1854-01-01"
    assert second["together_with"] == "1832-10-27:x"


def parcel(**extra):
    return {"MTRS": "KS060010S0010E0SN010", "Date_Patent": "18690501", "Acres": "1,160.5", "Source_ID": "1", "LG_State": "ZZ",
            "LG_Reason": "Patented under Morrill Act in favor of ZZ", "University": "Example College", "Patentees": "A PERSON", **extra}


def test_parcels_drop_names_and_keep_undated_records_undated():
    section, found = chain.parcel_links(parcel())
    assert section == "KS060010S0010E0SN010" and {link["stage"] for link in found} == {"morrill", "patent"}
    assert "A PERSON" not in json.dumps(found) and found[0]["acres"] == 1160.5
    _, undated = chain.parcel_links(parcel(Date_Patent="", LG_Reason="On ZZ selection list"))
    assert [(link["event"], link["valid_from"]) for link in undated] == [("selected", None)]


def test_short_section_numbers_match_the_long_form():
    assert chain.section_key("KS060010S0010E0SN01") == "KS060010S0010E0SN010"
    assert chain.section_key("KS060010S0010E0SN010") == "KS060010S0010E0SN010"


def built(tmp_path):
    cross = crosswalk.build([area("900", ("1850-01-01", 108))], [instrument("1850-01-01", 100, ("900", ["ceded"], "Example Nation"))])
    section = {"section_id": "KS060010S0010E0SN010", "township_id": "KS060010S0010E0", "label": "Section 1", "center": [-97, 39]}
    records, counts = chain.assemble([section], {section["section_id"]: [("900", 0.5)]}, cross, [parcel(), parcel(MTRS="KS060010S0010E0SN990")])
    digest = gate.write_bytes(tmp_path / "sections.ndjson.gz", b"".join(gate.canonical(r) for r in records))
    manifest = {**gate.BANNER, "files": {"sections.ndjson.gz": digest}, "counts": counts}
    (tmp_path / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    return records, counts


def test_chain_is_in_date_order_and_verifies(tmp_path):
    records, counts = built(tmp_path)
    assert [link["stage"] for link in records[0]["chain"]] == ["cession", "patent", "morrill"]
    assert counts["parcel_sections_not_in_grid"] == 1
    assert chain.verify(tmp_path) == []


def test_verify_catches_an_added_name(tmp_path):
    records, _ = built(tmp_path)
    records[0]["chain"][0]["patentee"] = "A PERSON"
    gate.write_bytes(tmp_path / "sections.ndjson.gz", b"".join(gate.canonical(r) for r in records))
    problems = chain.verify(tmp_path)
    assert any("person's name" in p for p in problems) and any("digest" in p for p in problems)


def test_stages_without_a_source_never_read_as_nothing_happened():
    stages = chain.coverage({}, False)
    assert set(stages) == set(chain.STAGES)
    assert stages["patent"]["status"] == stages["morrill"]["status"] == "not_loaded"
    assert stages["allotment"]["status"] == "provision_only"


def entries(township, **counts):
    return [{"plssid": township, "outcome": outcome, "entry_year": "1880"} for outcome, n in counts.items() for _ in range(n)]


BIG, SMALL, ONE_SIDED = "KS060010S0010W0", "KS060010S0020W0", "KS060010S0030W0"


def test_failed_homesteads_are_counts_with_small_townships_hidden():
    rows = entries(BIG, patented=6, cancelled=5, relinquished=1) + entries(SMALL, patented=5, cancelled=4) + entries(ONE_SIDED, patented=20, cancelled=1)
    result = {t["plssid"]: t for t in homestead.build(rows, {"patented", "cancelled"})["townships"]}
    assert result[BIG] == {"plssid": BIG, "status": "shown", "patented": 6, "cancelled": 6, "failed_share": 0.5}
    assert result[SMALL] == {"plssid": SMALL, "status": "too_few_to_show"}
    assert result[ONE_SIDED] == {"plssid": ONE_SIDED, "status": "too_few_to_show"}


def test_patents_alone_give_no_failure_share():
    (only,) = homestead.build(entries(BIG, patented=30), {"patented"})["townships"]
    assert only == {"plssid": BIG, "status": "cancelled_not_loaded", "patented": 30}
    with pytest.raises(ValueError, match="leaves cancelled out"):
        homestead.build(entries(BIG, cancelled=30), {"patented"})


@pytest.mark.parametrize("change", [{"name": "A PERSON"}, {"plssid": "KS060010S0010W0SN010"}, {"outcome": "lost"}])
def test_homestead_input_with_names_or_exact_places_is_refused(change):
    with pytest.raises(ValueError):
        homestead.build([{**entries(BIG, patented=1)[0], **change}], {"patented", "cancelled"})


def test_heritage_outputs_cannot_land_in_the_public_repository(tmp_path):
    assert gate.safe_output(tmp_path / "x.json")
    assert gate.safe_output(ROOT / "data/work/people-dna-land/whose_land_when/x.json")
    for path in ("docs/x.json", "data/published/x.json"):
        with pytest.raises(gate.InternalOnlyError):
            gate.safe_output(ROOT / path)
    with pytest.raises(gate.InternalOnlyError):
        gate.require_internal({"release_state": "public"}, "x")


def test_page_text_cannot_break_out_of_the_script():
    page = module.embed(f"<script>const D = {module.MARKER};</script>", {"t": "</script><script>alert(1)//\u2028"})
    assert page.count("</script>") == 1 and "\u2028" not in page


@pytest.mark.parametrize("name", ["treaty_to_township.html", "land_chain_map.html"])
def test_templates_keep_the_chip_and_label_slot_and_hold_no_real_data(name):
    text = (LANE / "templates" / name).read_text(encoding="utf-8")
    assert text.count(module.MARKER) == 1
    bar = text.split('<div class="bar">')[1].split("</div>")[0]
    assert 'title="not_legal_boundary"' in bar and 'id="slot"' in bar
    assert "position:sticky" in text and 'content="noindex"' in text


def test_label_slot_never_invents_a_label_and_keeps_notices_when_the_hub_is_down():
    assert module.label_slot(None) == {"message": module.NO_LABEL, "labels": [], "notices": []}
    down = module.label_slot({"labels": None, "labels_message": "Could not be confirmed.", "notices": [{"name": "Example Notice"}]})
    assert down == {"message": "Could not be confirmed.", "labels": [], "notices": [{"name": "Example Notice"}]}


def test_steps_list_each_treaty_once_with_the_sections_it_touched():
    items = [instrument("1850-01-01", 1, ("900", ["assigned"], "N")), instrument("1860-01-01", 2, ("900", ["ceded"], "N"))]
    found = links(event("1850-01-01", ["assigned"], "N"), event("1860-01-01", ["ceded"], "N"))
    steps = module.steps_for([{"section_id": "a", "chain": found}, {"section_id": "b", "chain": found[:1]}], items)
    assert [(s["date"], s["sections"], s["areas"][0]["effects"]) for s in steps] == [("1850-01-01", 2, ["assigned"]), ("1860-01-01", 1, ["ceded"])]


def test_module_names_set_asides_that_have_no_recorded_end():
    ended = links(event("1850-01-01", ["assigned"], "A"), event("1860-01-01", ["ceded"], "A"))
    still_open = links(event("1838-01-01", ["assigned"], "B"))
    records = [{"section_id": "a", "chain": ended + still_open}, {"section_id": "b", "chain": still_open}]
    assert module.open_set_asides(records) == [{"year": "1838", "nation": "B"}]


def test_a_cession_ends_every_joint_reservation_not_only_the_last_two():
    found = links(event("1832-10-01", ["assigned"], "A"), event("1832-10-02", ["assigned"], "B"),
                  event("1832-10-03", ["assigned"], "C"), event("1854-01-01", ["ceded"], "A, B and C"))
    assert [link["valid_to"] for link in found] == ["1854-01-01"] * 3 + [None]


def test_an_outline_outside_every_county_is_reported():
    assert crosswalk.outline_disagrees(["Allen"], []) and crosswalk.outline_disagrees(["Allen"], ["Riley"])
    assert not crosswalk.outline_disagrees(["Allen"], ["Allen", "Riley"]) and not crosswalk.outline_disagrees([], [])


def test_the_map_keeps_every_piece_and_hole_of_a_section():
    geometry = pytest.importorskip("shapely.geometry")
    land_map = importlib.import_module("land_chain_map")
    holed = geometry.box(0, 0, 1, 1).difference(geometry.box(0.4, 0.4, 0.6, 0.6))
    packed = land_map.pack_rings([holed, geometry.box(2, 0, 3, 1)])
    assert len(packed) == 3
    assert sorted(max(ring[::2]) for ring in packed) == [6000, 10000, 30000]
