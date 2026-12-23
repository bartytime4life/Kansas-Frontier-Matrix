#!/usr/bin/env python3
"""Trace the buildings on a 1920 Sanborn sheet and line the sheet up with a 1939 and a 2023 aerial photo.

Needs opencv-python-headless, numpy, shapely and pyproj.

  python scripts/sanborn/prepare.py --cemeteries cemeteries.geojson --boarding-schools schools.geojson

Both place files are required and stay out of the repository. Every traced building must be at least 1,000 m from every
place in both files, the same buffer as policy/rego/heritage/do_not_dig.rego on main. An empty or missing file stops the
run, because a place that was not looked for counts as near.
"""
import argparse
import csv
import json
import math
import sys
import urllib.parse
import urllib.request
from pathlib import Path

import cv2
import numpy as np
import shapely
from pyproj import Transformer
from shapely.geometry import Polygon, shape
from shapely.validation import make_valid

ROOT = Path(__file__).resolve().parents[2]
INPUTS = ROOT / "data/lab-sources/sanborn-garden-city"
PICTURES = ROOT / "public/sanborn"
OUTPUT = ROOT / "app/sanborn-garden-city.json"
SHEET = "https://tile.loc.gov/image-services/iiif/service:gmd:gmd420m:g4204m:g4204gm:g4204gm_g029651920:02965_1920-0006/full/pct:50/0/default.jpg"
AERIALS = {
    "1939": "https://services.kgs.ku.edu/arcgis13/rest/services/IMAGERY_HISTORICAL_PRE_1990/Kansas_1936_to_1939/ImageServer",
    "2023": "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer",
}
BUFFER_M = 1000
# The part of the half-size sheet that is shown, and the part inside it that is traced. The title block is left out.
FRAME = (100, 67, 3150, 3483)
TRACED = (333, 300, 3116, 3483)
TITLE = (2566, 133, 3006, 330)
WIDTH, HEIGHT = 1200, 1344
SMALLEST_M2 = 14

to_utm = Transformer.from_crs(4326, 26914, always_xy=True).transform


def fetch(url, **query):
    request = urllib.request.Request(url + ("?" + urllib.parse.urlencode(query) if query else ""), headers={"User-Agent": "research-script/1.0"})
    with urllib.request.urlopen(request, timeout=120) as response:
        return response.read()


def picture(data):
    image = cv2.imdecode(np.frombuffer(data, "uint8"), cv2.IMREAD_COLOR)
    if image is None:
        sys.exit(f"Not a picture: {data[:200]!r}")
    return image


def fit_sheet():
    """Turn, scale and shift the sheet so its street corners land on today's. No stretching."""
    rows, values, points = [], [], []
    with open(INPUTS / "street_corners.csv", newline="") as file:
        for row in csv.DictReader(file):
            x, y, east, north = (float(row[key]) for key in ("sheet_x", "sheet_y", "utm14n_east", "utm14n_north"))
            rows += [[x, y, 1, 0], [-y, x, 0, 1]]
            values += [east, north]
            points.append((x, y, east, north))
    a, b, c, d = np.linalg.lstsq(np.array(rows), np.array(values), rcond=None)[0]

    def place(x, y):
        return a * x + b * y + c, b * x - a * y + d

    worst = max(math.dist(place(x, y), (east, north)) for x, y, east, north in points)
    if worst > 1.5:
        sys.exit(f"A street corner is {worst:.1f} m off")
    return place, math.hypot(a, b), worst


def near_places(path):
    places = [shapely.transform(shape(item["geometry"]), to_utm, interleaved=False) for item in json.loads(Path(path).read_text())["features"]]
    if not places:
        sys.exit(f"{path} lists no places, so distances are unknown and count as near")
    return places


def trace(sheet, metres):
    """Sanborn colors: yellow is frame, pink is brick, blue is stone or concrete, brown is fireproof."""
    lab = cv2.cvtColor(cv2.GaussianBlur(sheet, (5, 5), 0), cv2.COLOR_BGR2LAB).astype("int16")
    area = np.zeros(sheet.shape[:2], bool)
    area[TRACED[1]:TRACED[3], TRACED[0]:TRACED[2]] = True
    area[TITLE[1]:TITLE[3], TITLE[0]:TITLE[2]] = False
    light, red, yellow = (lab[..., i] - np.median(lab[..., i][area]) for i in range(3))
    fireproof = (abs(red) < 12) & (yellow > 4) & (yellow <= 22) & (light < -45)
    colors = {
        "frame": (yellow > 14) & (red < 12) & ~fireproof,
        "brick": (red > 12) & (light > -75),
        "stone or concrete": (yellow < -9) & (red < 6),
        "fireproof": fireproof,
    }
    found = []
    for material, mask in colors.items():
        mask = (mask & area).astype("uint8")
        for step in (cv2.MORPH_CLOSE, cv2.MORPH_OPEN):
            mask = cv2.morphologyEx(mask, step, np.ones((9, 9), "uint8"))
        for contour in cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0]:
            contour = cv2.approxPolyDP(contour, 3.5, True)[:, 0, :]
            if len(contour) < 4:
                continue
            outline = make_valid(Polygon(contour))
            if outline.geom_type != "Polygon":
                outline = max((part for part in outline.geoms if part.geom_type == "Polygon"), key=lambda part: part.area, default=None)
            if outline is None:
                continue
            size, roundness = outline.area * metres**2, 4 * math.pi * outline.area / outline.length**2
            if size < (100 if material == "fireproof" else SMALLEST_M2) or (roundness < .12 and material != "frame"):
                continue
            found.append((material, outline, size))
    # A frame core drawn inside a stone building is part of that building.
    found = [item for item in found if not any(other is not item and other[1].convex_hull.intersection(item[1]).area > .95 * item[1].area and other[1].area > item[1].area for other in found)]
    return sorted(found, key=lambda item: (round(item[1].centroid.y / 300), item[1].centroid.x))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--cemeteries", required=True)
    parser.add_argument("--boarding-schools", required=True)
    options = parser.parse_args()
    avoid = {"cemetery": near_places(options.cemeteries), "boardingSchool": near_places(options.boarding_schools)}

    sheet = picture(fetch(SHEET))
    place, scale, worst = fit_sheet()
    outlines = trace(sheet, scale * 2)
    nearest = {}
    for kind, places in avoid.items():
        nearest[kind] = min(Polygon([place(2 * x, 2 * y) for x, y in outline.exterior.coords]).buffer(0).distance(spot) for _, outline, _ in outlines for spot in places)
        if nearest[kind] < BUFFER_M:
            sys.exit(f"A traced building is within {BUFFER_M} m of a {kind} place. Nothing written.")

    with open(INPUTS / "readings.csv", newline="") as file:
        readings = {int(row["building"]): row for row in csv.DictReader(file)}
    if set(readings) != set(range(1, len(outlines) + 1)):
        sys.exit(f"readings.csv does not match the {len(outlines)} traced buildings")

    x0, y0, x1, y1 = FRAME
    zoom = WIDTH / (x1 - x0)
    buildings = []
    for number, (material, outline, size) in enumerate(outlines, 1):
        points = " ".join(f"{(x - x0) * zoom:.0f},{(y - y0) * zoom:.0f}" for x, y in list(outline.exterior.coords)[:-1])
        buildings.append({"id": number, "material": material, "m2": round(size), "in1939": readings[number]["in_1939"], "in2023": readings[number]["in_2023"], "points": points})

    PICTURES.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(PICTURES / "garden-city-1920.webp"), cv2.resize(sheet[y0:y1, x0:x1], (WIDTH * 2, HEIGHT * 2), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, 72])
    u, v = np.meshgrid(np.arange(WIDTH) + .5, np.arange(HEIGHT) + .5)
    east, north = place(2 * (u / zoom + x0), 2 * (v / zoom + y0))
    box = [east.min() - 5, north.min() - 5, east.max() + 5, north.max() + 5]
    size = [int((box[2] - box[0]) / .25), int((box[3] - box[1]) / .25)]
    for year, service in AERIALS.items():
        photo = picture(fetch(service + "/exportImage", f="image", bbox=",".join(map(str, box)), bboxSR=26914, imageSR=26914, size=f"{size[0]},{size[1]}", format="png", adjustAspectRatio="false", **({"bandIds": "0,1,2"} if year == "2023" else {})))
        height, width = photo.shape[:2]
        across = ((east - box[0]) / (box[2] - box[0]) * width - .5).astype("float32")
        down = ((box[3] - north) / (box[3] - box[1]) * height - .5).astype("float32")
        cv2.imwrite(str(PICTURES / f"garden-city-{year}.webp"), cv2.remap(photo, across, down, cv2.INTER_CUBIC), [cv2.IMWRITE_WEBP_QUALITY, 80])

    OUTPUT.write_text(json.dumps({
        "width": WIDTH, "height": HEIGHT,
        "nearestM": {kind: round(distance, -2) for kind, distance in nearest.items()},
        "buildings": buildings,
    }, separators=(",", ":")).replace('{"id"', '\n{"id"') + "\n")
    print(f"{len(buildings)} buildings. Street corners within {worst:.2f} m. Nearest places: " + ", ".join(f"{kind} {distance:.0f} m" for kind, distance in nearest.items()))


if __name__ == "__main__":
    main()
