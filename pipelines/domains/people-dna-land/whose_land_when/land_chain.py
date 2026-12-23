"""One valid-time chain per survey section: cession, reservation, allotment,
General Land Office patent, Morrill Act parcel.

A chain lists what the loaded sources record, in date order. It does not say who
owned or held the section between two records. The rules:

* A reservation interval opens when an instrument assigns, reserves, recognizes
  or transfers land to a Nation, and closes only when a later recorded
  instrument on the same Royce area cedes it or orders its sale.
* If a later instrument names the area but its effect on that area is not
  known, the interval stays open and says so.
* A stage whose source is not loaded is reported as ``not_loaded``. An empty
  stage never means that nothing happened.
* ``share`` is the part of the section inside the recorded area. Overlaps under
  ``MIN_SHARE`` are treated as drawing error and only counted.
* Patentee names are never read into the output.

Usage (needs ``shapely`` and ``pyproj``, operator tools and not CI dependencies)::

    python land_chain.py build --sections S.ndjson --shapes A.ndjson \
        --crosswalk X.json --parcels PARCELS.csv --out DIR
    python land_chain.py verify DIR        # standard library only
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from internal_release import (
    BANNER,
    canonical,
    read_lines,
    require_internal,
    write_bytes,
)

FORMAT = "kfm-land-chain/v1"
STAGES = ("cession", "reservation", "allotment", "patent", "morrill")
MIN_SHARE = 0.01
OPENS = {"assigned", "reserved", "recognized", "transferred"}
CLOSES = {"ceded", "ceded_in_trust", "sale_authorized"}
UNCLEAR = {"named"}
SECTION_ID = re.compile(r"^[A-Z]{2}\d{6}[NS]\d{4}[EW]\dSN\d{3}$")
FORBIDDEN_KEYS = {"patentee", "patentees", "name", "person", "entryman"}


def area_links(area: dict) -> list[dict]:
    """Chain links for one Royce area, before they are cut to a section."""
    links, open_link = [], None
    # Within one instrument a cession comes before what it reserves back.
    order = {"ceded": 0, "ceded_in_trust": 0, "sale_authorized": 0}
    for event in sorted(area["events"], key=lambda item: (item["date"], item["instrument_id"])):
        common = {"royce": area["royce"], "instrument_id": event["instrument_id"], "nation": event["nation"],
                  **({"basis": event["basis"]} if event.get("basis") else {})}
        for effect in sorted(event["effects"], key=lambda name: order.get(name, 1)):
            if effect in CLOSES:
                if open_link:
                    open_link.update(valid_to=event["date"], valid_to_basis=event["instrument_id"])
                    open_link = None
                links.append({"stage": "cession", "event": effect, "valid_from": event["date"], "valid_to": None, **common})
            elif effect in OPENS:
                if open_link and open_link["nation"] == event["nation"]:
                    open_link.setdefault("confirmed_by", []).append(event["instrument_id"])
                    continue
                # Two instruments can assign one area to different Nations together; keep both open.
                link = {"stage": "reservation", "event": effect, "valid_from": event["date"], "valid_to": None, **common}
                if open_link and effect == "transferred":
                    open_link.update(valid_to=event["date"], valid_to_basis=event["instrument_id"])
                elif open_link:
                    link["together_with"] = open_link["instrument_id"]
                    link["_pair"] = open_link
                links.append(link)
                open_link = link
            elif effect == "allotment_provided":
                links.append({"stage": "allotment", "event": effect, "valid_from": event["date"], "valid_to": None, **common})
            else:
                if effect in UNCLEAR and open_link:
                    open_link.setdefault("unclear_after", event["date"])
                links.append({"stage": "cession", "event": effect, "valid_from": event["date"], "valid_to": None, **common})
    # Latest first, so an end recorded for the last of several joint assignments reaches every earlier one.
    for link in reversed(links):
        pair = link.pop("_pair", None)
        if pair and link["valid_to"] and not pair["valid_to"]:
            pair.update(valid_to=link["valid_to"], valid_to_basis=link["valid_to_basis"])
    return links


def iso_date(text: str) -> str | None:
    text = (text or "").strip()
    return f"{text[:4]}-{text[4:6]}-{text[6:]}" if re.fullmatch(r"\d{8}", text) else None


def number(text: str) -> float | None:
    try:
        return round(float((text or "").replace(",", "")), 2)
    except ValueError:
        return None


def parcel_links(row: dict) -> tuple[str, list[dict]]:
    """A Morrill parcel gives a patent link (when dated) and a Morrill link. Names are dropped here."""
    date, acres = iso_date(row["Date_Patent"]), number(row["Acres"])
    source = row["Source_ID"]
    links = [{"stage": "morrill", "event": "selected" if row["LG_Reason"].startswith("On ") else "patented_for_college",
              "valid_from": date, "valid_to": None, "for_state": row["LG_State"], "university": row["University"],
              "acres": acres, "source_id": source}]
    if date:
        links.append({"stage": "patent", "event": "patented", "valid_from": date, "valid_to": None, "acres": acres,
                      "authority": "Morrill Act of 1862 (agricultural college)", "source_id": source})
    return row["MTRS"], links


def sort_links(links: list[dict]) -> list[dict]:
    return sorted(links, key=lambda x: (x["valid_from"] or "9999", STAGES.index(x["stage"]), x.get("royce", ""),
                                        x.get("source_id", ""), x["event"]))


def coverage(crosswalk: dict, parcels: bool) -> dict:
    return {
        "cession": {"status": "loaded", "source": "Royce areas digitized by the USDA Forest Service"},
        "reservation": {"status": "loaded", "source": "Royce areas with treaty texts",
                        "note": "Royce numbers only land later ceded, so reservations still held today can be missing"},
        "allotment": {"status": "provision_only", "source": "treaty texts",
                      "note": "the treaty allowed allotment in this area; no allotment record is matched to the section"},
        "patent": {"status": "partial" if parcels else "not_loaded",
                   "note": "only patents issued for Morrill Act parcels; homestead, cash, railroad and other patents are not loaded"},
        "morrill": {"status": "loaded" if parcels else "not_loaded",
                    "source": "Robert Lee, Morrill Act of 1862 Indigenous Land Parcels Database, High Country News, March 2020"},
    }


def assemble(sections: list[dict], overlaps: dict[str, list[tuple[str, float]]], crosswalk: dict,
             parcels: list[dict]) -> tuple[list[dict], dict]:
    by_area = {area["royce"]: area_links(area) for area in crosswalk["areas"]}
    by_section: dict[str, list[dict]] = defaultdict(list)
    for row in parcels:
        section, links = parcel_links(row)
        by_section[section].extend(links)
    known, records = {section["section_id"] for section in sections}, []
    if len(known) != len(sections):
        raise ValueError("a section is listed twice")
    for section in sections:
        identifier = section["section_id"]
        links = [{**link, "share": round(share, 3)} for royce, share in overlaps.get(identifier, []) for link in by_area[royce]]
        links += by_section.get(identifier, [])
        records.append({"section_id": identifier, "township_id": section["township_id"], "label": section["label"],
                        "center": section["center"], "chain": sort_links(links)})
    records.sort(key=lambda item: item["section_id"])
    unmatched = sorted(set(by_section) - known)
    return records, {"sections": len(records), "sections_without_any_link": sum(not r["chain"] for r in records),
                     "parcels": len(parcels),
                     "parcel_sections_not_in_grid": len(unmatched)}


def section_key(identifier: str) -> str:
    """BLM writes some sections without the trailing duplicate digit (``SN01`` for ``SN010``)."""
    return identifier + "0" if re.search(r"SN\d{2}$", identifier) else identifier


def load_sections(path: Path) -> tuple[list[dict], list, int]:
    """Section rows as the BLM service returns them (GeoJSON features) or as archive rows.

    A section drawn in several pieces is joined into one shape. Also returns how many extra pieces there were.
    """
    from shapely.geometry import shape
    from shapely.ops import unary_union

    pieces: dict[str, list] = defaultdict(list)
    first: dict[str, dict] = {}
    for row in read_lines(path):
        values = {key.lower(): value for key, value in (row.get("properties") or row.get("values") or row).items()}
        geometry = row.get("geometry") or values["geometry_geojson"]
        if values.get("frstdivtyp") not in (None, "SN"):
            continue
        key = section_key(values["frstdivid"])
        pieces[key].append(shape(json.loads(geometry) if isinstance(geometry, str) else geometry))
        first.setdefault(key, values)
    sections, shapes = [], []
    for key, values in first.items():
        polygon = pieces[key][0] if len(pieces[key]) == 1 else unary_union(pieces[key])
        center = polygon.representative_point()
        sections.append({"section_id": key, "township_id": values["plssid"],
                         "label": f"Section {values['frstdivno'].lstrip('0')}", "center": [round(center.x, 5), round(center.y, 5)]})
        shapes.append(polygon)
    return sections, shapes, sum(map(len, pieces.values())) - len(pieces)


def measure(sections: list[dict], shapes: list, areas: Path, wanted: set[str]) -> tuple[dict, int]:
    import numpy
    import shapely
    from pyproj import Transformer
    from shapely.geometry import shape

    project = Transformer.from_crs(4326, 5070, always_xy=True)

    def flat(geometries):
        moved = shapely.transform(numpy.asarray(geometries, dtype=object),
                                  lambda xy: numpy.column_stack(project.transform(xy[:, 0], xy[:, 1])))
        return shapely.make_valid(moved)

    numbers, outlines = [], []
    for row in read_lines(areas):
        values = row.get("values", row)
        if values["cessnum"] in wanted:
            geometry = values["geometry_geojson"]
            numbers.append(values["cessnum"])
            outlines.append(shape(json.loads(geometry) if isinstance(geometry, str) else geometry))
    if set(numbers) != wanted:
        raise ValueError(f"no outline for areas {sorted(wanted - set(numbers))}")
    outlines, squares = flat(outlines), flat(shapes)
    tree, sizes = shapely.STRtree(squares), shapely.area(squares)
    overlaps: dict[str, list[tuple[str, float]]] = defaultdict(list)
    slivers = 0
    for royce, outline in zip(numbers, outlines):
        shapely.prepare(outline)
        hits = tree.query(outline, predicate="intersects")
        inside = shapely.contains_properly(outline, squares[hits])
        shares = numpy.ones(len(hits))
        edge = hits[~inside]
        shares[~inside] = shapely.area(shapely.intersection(squares[edge], outline)) / sizes[edge]
        for index, share in zip(hits, shares):
            if share < MIN_SHARE:
                slivers += 1
            else:
                overlaps[sections[index]["section_id"]].append((royce, min(float(share), 1.0)))
    return overlaps, slivers


def verify(folder: Path) -> list[str]:
    """Problems found in a built folder. Standard library only."""
    problems = []
    manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    if manifest.get("release_state") != "internal" or "not_legal_boundary" not in manifest.get("chips", []):
        problems.append("the manifest must be internal and carry not_legal_boundary")
    for name, digest in manifest["files"].items():
        if "sha256:" + hashlib.sha256((folder / name).read_bytes()).hexdigest() != digest:
            problems.append(f"{name} does not match its digest")
    records = read_lines(folder / "sections.ndjson.gz")
    if len(records) != manifest["counts"]["sections"] or len({r["section_id"] for r in records}) != len(records):
        problems.append("section count or identity is wrong")
    for record in records:
        where = record["section_id"]
        if not SECTION_ID.match(where):
            problems.append(f"{where}: not a section identifier")
        if record["chain"] != sort_links(record["chain"]):
            problems.append(f"{where}: chain is out of order")
        for link in record["chain"]:
            if FORBIDDEN_KEYS & set(link):
                problems.append(f"{where}: carries a person's name")
            if link["valid_to"] and (not link["valid_from"] or link["valid_to"] < link["valid_from"]):
                problems.append(f"{where}: an interval ends before it starts")
            if "share" in link and not MIN_SHARE <= link["share"] <= 1:
                problems.append(f"{where}: share is out of range")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)
    build = commands.add_parser("build")
    for name in ("sections", "shapes", "crosswalk", "out"):
        build.add_argument(f"--{name}", type=Path, required=True)
    build.add_argument("--parcels", type=Path)
    build.add_argument("--state", default="KS")
    commands.add_parser("verify").add_argument("folder", type=Path)
    args = parser.parse_args(argv)
    if args.command == "verify":
        problems = verify(args.folder)
        print("\n".join(problems[:50]) or "ok")
        return int(bool(problems))
    crosswalk = require_internal(json.loads(args.crosswalk.read_text(encoding="utf-8")), str(args.crosswalk))
    parcels = []
    if args.parcels:
        with args.parcels.open(encoding="cp1252", newline="") as handle:
            parcels = [row for row in csv.DictReader(handle) if row["Loc_State"] == args.state]
    sections, shapes, extra_pieces = load_sections(args.sections)
    overlaps, slivers = measure(sections, shapes, args.shapes, {area["royce"] for area in crosswalk["areas"]})
    records, counts = assemble(sections, overlaps, crosswalk, parcels)
    payload = b"".join(canonical(record) for record in records)
    files = {"sections.ndjson.gz": write_bytes(args.out / "sections.ndjson.gz", payload)}
    stages = Counter(stage for r in records for stage in {link["stage"] for link in r["chain"]})
    manifest = {"format": FORMAT, **BANNER, "files": files, "stage_coverage": coverage(crosswalk, bool(parcels)),
                "counts": {**counts, "slivers_ignored": slivers, "extra_section_pieces_joined": extra_pieces, "sections_by_stage": {s: stages[s] for s in STAGES}}}
    write_bytes(args.out / "manifest.json", canonical(manifest))
    print(json.dumps(manifest["counts"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
