"""Render the teaching module "How a treaty became a township" for one township.

One self-contained HTML page: each treaty that covered the township, the cession
outline turning into the survey grid, then the recorded patents by year. The
``not_legal_boundary`` chip and the Local Contexts slot stay on screen in every
step. The page holds real treaty records, so it is written as an internal file.

Labels come only from a cache answer of ``tools/heritage/local_contexts_labels.py``
(``--labels``). Without one the page says that none is on file; it never invents one.

Usage (needs ``shapely``)::

    python treaty_to_township.py --township KS060090S0050E0 --chain DIR \
        --sections S.ndjson --shapes A.ndjson --instruments I.json \
        --counties county_boundaries.geojson --out module.html [--labels L.json]
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from internal_release import (
    BANNER,
    read_lines,
    require_internal,
    write_bytes,
)
from land_chain import section_key
from royce_crosswalk import load_instruments

TEMPLATE = Path(__file__).resolve().parent / "templates/treaty_to_township.html"
MARKER = "/*MODULE_DATA*/null"
NO_LABEL = "No Local Contexts Label or Notice is on file for this page."


def embed(template: str, data: dict) -> str:
    """Put JSON inside the page without letting any string close the script element."""
    if template.count(MARKER) != 1:
        raise ValueError("the template must hold the data marker exactly once")
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    return template.replace(MARKER, text.replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"))


def label_slot(answer: dict | None) -> dict:
    """What the label slot shows. Notices are shown even when Labels could not be confirmed."""
    if answer is None:
        return {"message": NO_LABEL, "labels": [], "notices": []}
    labels, notices = answer.get("labels"), answer.get("notices") or []
    message = answer.get("labels_message") or ""
    if not labels and not notices and not message:
        message = NO_LABEL
    return {"message": message, "labels": labels or [], "notices": notices}


def steps_for(records: list[dict], instruments: list[dict]) -> list[dict]:
    """Treaties and acts that touched these sections, in date order, with how many sections each touched."""
    by_id = {item["id"]: item for item in instruments}
    touched: dict[str, dict] = {}
    for record in records:
        for link in record["chain"]:
            identifier = link.get("instrument_id")
            if not identifier:
                continue
            step = touched.setdefault(identifier, {"areas": {}, "sections": set()})
            step["sections"].add(record["section_id"])
            step["areas"].setdefault(link["royce"], {"effects": [], "nation": link["nation"], "basis": link.get("basis")})
            effects = step["areas"][link["royce"]]["effects"]
            if link["event"] not in effects:
                effects.append(link["event"])
        for link in record["chain"]:
            for identifier in link.get("confirmed_by", []):
                touched.setdefault(identifier, {"areas": {}, "sections": set()})["sections"].add(record["section_id"])
                area = touched[identifier]["areas"].setdefault(link["royce"], {"effects": [], "nation": link["nation"], "basis": link.get("basis")})
                if "reserved" not in area["effects"]:
                    area["effects"].append("reserved")
    steps = []
    for identifier, step in touched.items():
        item = by_id[identifier]
        steps.append({"date": item["date"], "title": item["title"], "summary": item["summary"], "url": item["text_url"],
                      "stat": item["stat"], "text_read": item["text_read"], "sections": len(step["sections"]),
                      "areas": [{"royce": royce, **area} for royce, area in sorted(step["areas"].items())]})
    return sorted(steps, key=lambda step: (step["date"], step["title"]))


def open_set_asides(records: list[dict]) -> list[dict]:
    """Land set aside for a Nation with no recorded end here, so the page can say that the end is missing."""
    found = {(link["valid_from"][:4], link["nation"]) for r in records for link in r["chain"]
             if link["stage"] == "reservation" and not link["valid_to"]}
    return [{"year": year, "nation": nation} for year, nation in sorted(found)]


def rings(geometry, tolerance: float, decimals: int) -> list[list[list[float]]]:
    simple = geometry.simplify(tolerance)
    parts = getattr(simple, "geoms", [simple])
    return [[[round(x, decimals), round(y, decimals)] for x, y in part.exterior.coords] for part in parts if part.geom_type == "Polygon"]


def module_data(args: argparse.Namespace) -> dict:
    from shapely.geometry import shape
    from shapely.ops import unary_union

    def geometry(values: dict):
        raw = values["geometry_geojson"]
        return shape(json.loads(raw) if isinstance(raw, str) else raw).buffer(0)

    manifest = require_internal(json.loads((args.chain / "manifest.json").read_text(encoding="utf-8")), "the chain manifest")
    records = [r for r in read_lines(args.chain / "sections.ndjson.gz") if r["township_id"] == args.township]
    if not records:
        raise ValueError(f"no sections for township {args.township}")
    drawn: dict[str, list] = {}
    for row in read_lines(args.sections):
        values = {k.lower(): v for k, v in (row.get("properties") or row.get("values") or row).items()}
        if values["plssid"] == args.township:
            shape_ = shape(row["geometry"]) if row.get("geometry") else geometry(values)
            drawn.setdefault(section_key(values["frstdivid"]), []).append(shape_)
    squares = {key: unary_union(parts) for key, parts in drawn.items()}
    steps = steps_for(records, load_instruments(args.instruments))
    wanted = {area["royce"] for step in steps for area in step["areas"]}
    counties = json.loads(args.counties.read_text(encoding="utf-8"))["features"]
    last = max(feature["properties"]["end_date"] for feature in counties)
    kansas = unary_union([shape(f["geometry"]).buffer(0.0005) for f in counties if f["properties"]["end_date"] == last])
    areas = {}
    for row in read_lines(args.shapes):
        values = row.get("values", row)
        if values["cessnum"] in wanted:
            areas[values["cessnum"]] = rings(geometry(values).intersection(kansas.buffer(0.3)), 0.004, 4)
    keep = ("stage", "event", "valid_from", "acres", "for_state", "university", "authority", "source_id")
    sections = [{"id": r["section_id"], "label": r["label"].replace("Section ", ""), "center": r["center"],
                 "rings": rings(squares[r["section_id"]], 0.00005, 5),
                 "treaties": sum(link["stage"] in ("cession", "reservation") for link in r["chain"]),
                 "patents": [{k: link[k] for k in keep if k in link} for link in r["chain"] if link["stage"] in ("patent", "morrill")]}
                for r in records]
    whole = unary_union([squares[r["section_id"]].buffer(0.0002) for r in records])
    return {**BANNER, "township": args.township, "place": args.place, "kansas": rings(kansas, 0.01, 3), "areas": areas,
            "outline": max(rings(whole, 0.0005, 5), key=len), "sections": sections, "steps": steps,
            "open_set_asides": open_set_asides(records),
            "coverage": manifest["stage_coverage"],
            "label_slot": label_slot(json.loads(args.labels.read_text(encoding="utf-8")) if args.labels else None)}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    for name in ("chain", "sections", "shapes", "instruments", "counties", "out"):
        parser.add_argument(f"--{name}", type=Path, required=True)
    parser.add_argument("--township", required=True)
    parser.add_argument("--place", default="", help="plain-words place, for example 'near Riley'")
    parser.add_argument("--labels", type=Path)
    args = parser.parse_args(argv)
    data = module_data(args)
    write_bytes(args.out, embed(TEMPLATE.read_text(encoding="utf-8"), data).encode("utf-8"))
    print(f"{args.township}: {len(data['sections'])} sections, {len(data['steps'])} treaties and acts -> {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
