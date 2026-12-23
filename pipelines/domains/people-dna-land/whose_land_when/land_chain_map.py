"""Render the internal "Whose land, when" map: every loaded section, a year slider
and the full chain of any section you select.

One self-contained HTML page, written as an internal file.

Usage (needs ``shapely``)::

    python land_chain_map.py --chain DIR --sections S.ndjson --instruments I.json \
        --counties county_boundaries.geojson --out map.html [--labels L.json]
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
from treaty_to_township import embed, label_slot, rings

TEMPLATE = Path(__file__).resolve().parent / "templates/land_chain_map.html"
SCALE = 10_000  # about 10 m; survey sections are about 1,600 m across


def pack_chains(records: list[dict]) -> tuple[list[dict], list[list]]:
    """Store each distinct link once. A section keeps ``[link index, share]`` pairs in chain order."""
    links, index, packed = [], {}, []
    for record in records:
        chain = []
        for link in record["chain"]:
            bare = {key: value for key, value in link.items() if key != "share"}
            key = json.dumps(bare, sort_keys=True)
            if key not in index:
                index[key] = len(links)
                links.append(bare)
            chain.append([index[key], link.get("share")])
        packed.append(chain)
    return links, packed


def pack_rings(parts: list) -> list[list[int]]:
    """Every ring of every piece of a section, joined as ``land_chain.load_sections`` joins them.

    Outer rings and holes run in opposite directions, so the page fills a section and leaves its holes empty.
    """
    from shapely.geometry.polygon import orient
    from shapely.ops import unary_union

    whole = parts[0] if len(parts) == 1 else unary_union(parts)
    found = []
    for piece in getattr(whole, "geoms", [whole]):
        if piece.geom_type != "Polygon":
            continue
        piece = orient(piece.simplify(0.0004))
        for ring in (piece.exterior, *piece.interiors):
            found.append([round(n * SCALE) for x, y in list(ring.coords)[:-1] for n in (x, y)])
    return found


def map_data(args: argparse.Namespace) -> dict:
    from shapely.geometry import shape
    from shapely.ops import unary_union

    manifest = require_internal(json.loads((args.chain / "manifest.json").read_text(encoding="utf-8")), "the chain manifest")
    records = read_lines(args.chain / "sections.ndjson.gz")
    pieces: dict[str, list] = {}
    for row in read_lines(args.sections):
        values = {key.lower(): value for key, value in (row.get("properties") or row.get("values") or row).items()}
        raw = row.get("geometry") or values["geometry_geojson"]
        pieces.setdefault(section_key(values["frstdivid"]), []).append(shape(json.loads(raw) if isinstance(raw, str) else raw))
    links, packed = pack_chains(records)
    counties = json.loads(args.counties.read_text(encoding="utf-8"))["features"]
    last = max(feature["properties"]["end_date"] for feature in counties)
    kansas = unary_union([shape(f["geometry"]).buffer(0.0005) for f in counties if f["properties"]["end_date"] == last])
    instruments = {item["id"]: {k: item[k] for k in ("title", "date", "summary", "text_url", "text_read", "stat")}
                   for item in load_instruments(args.instruments)}
    return {**BANNER, "scale": SCALE, "kansas": rings(kansas, 0.01, 3), "links": links, "instruments": instruments,
            "sections": [[r["section_id"], pack_rings(pieces[r["section_id"]]), chain] for r, chain in zip(records, packed)],
            "coverage": manifest["stage_coverage"], "counts": manifest["counts"],
            "label_slot": label_slot(json.loads(args.labels.read_text(encoding="utf-8")) if args.labels else None)}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    for name in ("chain", "sections", "instruments", "counties", "out"):
        parser.add_argument(f"--{name}", type=Path, required=True)
    parser.add_argument("--labels", type=Path)
    args = parser.parse_args(argv)
    data = map_data(args)
    write_bytes(args.out, embed(TEMPLATE.read_text(encoding="utf-8"), data).encode("utf-8"))
    print(f"{len(data['sections'])} sections, {len(data['links'])} distinct links -> {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
