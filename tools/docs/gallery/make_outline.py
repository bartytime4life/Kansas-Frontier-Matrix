#!/usr/bin/env python3
"""Make ``kansas_county_outline.json`` from the Census county boundary file.

    curl -LO https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_county_500k.zip
    python3 tools/docs/gallery/make_outline.py cb_2024_us_county_500k.zip

This was run once and only needs running again for a newer Census file. It reads
the shapes with the standard library, projects them so areas compare fairly, and
simplifies each border once, so neighbouring counties still meet exactly.
"""
from __future__ import annotations

import hashlib
import json
import math
import struct
import sys
import zipfile
from pathlib import Path
from typing import Callable

OUTPUT = Path(__file__).with_name("kansas_county_outline.json")
NAME = "cb_2024_us_county_500k"
KANSAS = "20"
WIDTH = 1000  # drawing units across the state
TOLERANCE = 0.45  # how far, in drawing units, a simplified border may stray
PARALLELS, ORIGIN = (37.5, 39.5), (-98.35, 38.5)

Point = tuple[float, float]


def attributes(data: bytes) -> list[dict[str, str]]:
    """Rows of a dBASE table."""
    count = struct.unpack("<I", data[4:8])[0]
    header, length = struct.unpack("<HH", data[8:12])
    fields, at = [], 32
    while data[at] != 0x0D:
        fields.append((data[at:at + 11].split(b"\0")[0].decode(), data[at + 16]))
        at += 32
    rows = []
    for index in range(count):
        record, at, row = data[header + index * length:header + (index + 1) * length], 1, {}
        for name, width in fields:
            row[name] = record[at:at + width].decode("utf-8", "replace").strip()
            at += width
        rows.append(row)
    return rows


def shapes(data: bytes) -> list[list[list[Point]]]:
    """Rings of each polygon in a shapefile."""
    at, out = 100, []
    while at < len(data):
        length = struct.unpack(">II", data[at:at + 8])[1] * 2
        body = data[at + 8:at + 8 + length]
        at += 8 + length
        if struct.unpack("<i", body[:4])[0] == 0:
            out.append([])
            continue
        parts, points = struct.unpack("<ii", body[36:44])
        starts = [*struct.unpack(f"<{parts}i", body[44:44 + 4 * parts]), points]
        numbers = struct.unpack(f"<{2 * points}d", body[44 + 4 * parts:44 + 4 * parts + 16 * points])
        out.append([[(numbers[2 * i], numbers[2 * i + 1]) for i in range(starts[k], starts[k + 1])] for k in range(parts)])
    return out


def projector() -> Callable[[float, float], Point]:
    """Albers equal-area conic, centred on Kansas."""
    first, second = (math.radians(value) for value in PARALLELS)
    longitude0, latitude0 = (math.radians(value) for value in ORIGIN)
    n = (math.sin(first) + math.sin(second)) / 2
    c = math.cos(first) ** 2 + 2 * n * math.sin(first)
    rho0 = math.sqrt(c - 2 * n * math.sin(latitude0)) / n

    def project(longitude: float, latitude: float) -> Point:
        theta = n * (math.radians(longitude) - longitude0)
        rho = math.sqrt(c - 2 * n * math.sin(math.radians(latitude))) / n
        return rho * math.sin(theta), -(rho0 - rho * math.cos(theta))
    return project


def simplify(points: list[Point]) -> list[Point]:
    """Douglas-Peucker: keep only the points that shape the line."""
    if len(points) < 3:
        return points
    (ax, ay), (bx, by) = points[0], points[-1]
    dx, dy = bx - ax, by - ay
    length, best, split = math.hypot(dx, dy), -1.0, 0
    for index in range(1, len(points) - 1):
        x, y = points[index]
        away = abs(dy * (x - ax) - dx * (y - ay)) / length if length else math.hypot(x - ax, y - ay)
        if away > best:
            best, split = away, index
    if best <= TOLERANCE:
        return [points[0], points[-1]]
    return simplify(points[:split + 1])[:-1] + simplify(points[split:])


def junctions(rings: dict[str, list[Point]]) -> set[Point]:
    """Points where the set of counties that share a border changes."""
    neighbours: dict[Point, set[Point]] = {}
    owners: dict[Point, set[str]] = {}
    for fips, ring in rings.items():
        ring = ring[:-1]
        for index, point in enumerate(ring):
            neighbours.setdefault(point, set()).update((ring[index - 1], ring[(index + 1) % len(ring)]))
            owners.setdefault(point, set()).add(fips)
    found = {point for point, near in neighbours.items() if len(near) > 2}
    for ring in rings.values():
        ring = ring[:-1]
        for index, point in enumerate(ring):
            before, after = owners[ring[index - 1]], owners[ring[(index + 1) % len(ring)]]
            if before & owners[point] != owners[point] & after:
                found.add(point)
    return found


def outline(archive: Path) -> dict:
    with zipfile.ZipFile(archive) as bundle:
        table, geometry = attributes(bundle.read(f"{NAME}.dbf")), shapes(bundle.read(f"{NAME}.shp"))
    counties = [(row, shape) for row, shape in zip(table, geometry) if row["STATEFP"] == KANSAS]
    rings = {row["GEOID"]: [(round(x, 6), round(y, 6)) for x, y in shape[0]] for row, shape in counties}
    project = projector()
    placed = [project(*point) for ring in rings.values() for point in ring]
    left, top = min(x for x, _ in placed), min(y for _, y in placed)
    scale = WIDTH / (max(x for x, _ in placed) - left)
    nodes = junctions(rings)

    arcs: list[list[Point]] = []
    known: dict[tuple[Point, ...], int] = {}
    members: dict[str, list[int]] = {}
    for fips, ring in sorted(rings.items()):
        ring = ring[:-1]
        start = next((index for index, point in enumerate(ring) if point in nodes), 0)
        ring = ring[start:] + ring[:start + 1]
        used, line = [], [ring[0]]
        for index, point in enumerate(ring[1:], 1):
            line.append(point)
            if point in nodes or index == len(ring) - 1:
                key = tuple(line)
                if key[::-1] in known:
                    used.append(~known[key[::-1]])  # a border already drawn, walked the other way
                else:
                    if key not in known:
                        known[key] = len(arcs)
                        arcs.append(simplify([((x - left) * scale, (y - top) * scale) for x, y in (project(*p) for p in line)]))
                    used.append(known[key])
                line = [point]
        members[fips] = used
    return {
        "about": "Kansas county outlines for drawing charts. Simplified and projected; not for measurement.",
        "source": f"U.S. Census Bureau, 2024 cartographic boundary file, counties, 1:500,000 ({NAME}.zip)",
        "source_url": f"https://www2.census.gov/geo/tiger/GENZ2024/shp/{NAME}.zip",
        "source_sha256": hashlib.sha256(archive.read_bytes()).hexdigest(),
        "rights": "U.S. government work, public domain. The Census Bureau asks to be named as the source.",
        "projection": {"name": "Albers equal-area conic", "standard_parallels": list(PARALLELS), "origin": list(ORIGIN),
                       "x0": left, "y0": top, "scale": scale},
        "width": WIDTH, "height": round((max(y for _, y in placed) - top) * scale, 1), "simplify_tolerance": TOLERANCE,
        "names": dict(sorted((row["GEOID"], row["NAME"]) for row, _ in counties)),
        "counties": members,
        "arcs": [[[round(x, 1), round(y, 1)] for x, y in arc] for arc in arcs],
    }


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    document = outline(Path(sys.argv[1]))
    OUTPUT.write_text(json.dumps(document, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {OUTPUT.name}: {len(document['counties'])} counties, {len(document['arcs'])} borders.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
