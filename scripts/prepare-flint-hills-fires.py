"""Builds the Flint Hills fire maps and county totals for /labs/flint-hills-fires.

Usage: python3 scripts/prepare-flint-hills-fires.py PERIMETERS_DIR COUNTIES_DIR
Needs geopandas, rasterio and Pillow. The folders are the unpacked prairie_perims_DD.zip and
cb_2023_us_county_500k.zip; data/lab-sources/flint-hills-fires/README.md has their addresses and checksums.

Acres are measured from the outlines on a 30 m grid, so ground drawn twice in one spring counts once.
"""
import csv
import json
import sys
from pathlib import Path

import geopandas as gpd
import numpy as np
from PIL import Image
from rasterio.features import rasterize
from rasterio.transform import from_origin
from shapely.geometry import box

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public/data/flint-hills-fires/v1"
CELL, STEP = 30, 5  # metres per measured cell; measured cells per side of one map pixel
ACRES = CELL * CELL / 4046.8564224
FULL_FROM = 2009  # first year the whole region was mapped from every usable satellite image
MARGIN = 6000
FIRE = (242, 125, 38)
FREQUENCY = [(1, (139, 66, 21)), (3, (184, 82, 18)), (6, (227, 112, 31)), (9, (249, 162, 81)), (12, (255, 220, 168))]
TOWNS = ["Manhattan", "Junction City", "Council Grove", "Emporia", "Cottonwood Falls", "El Dorado", "Eureka", "Wichita", "Topeka", "Sedan"]


def write_csv(path, header, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(header)
        writer.writerows(rows)


def save_png(name, index, colors):
    """Index 0 is clear; the rest are colours with their own opacity."""
    image = Image.fromarray(index.astype("uint8"))
    image.putpalette([0, 0, 0] + [part for color in colors for part in color[:3]])
    image.save(PUBLIC / name, optimize=True, bits=4, transparency=bytes([0] + [color[3] for color in colors]))


def main(perimeters, counties_dir):
    fires = gpd.read_file(next(Path(perimeters).glob("*.shp"))).to_crs(5070).sort_values(["Ig_Date", "Event_ID"])
    fires["year"] = fires.Ig_Date.astype(str).str[:4].astype(int)
    counties = gpd.read_file(next(Path(counties_dir).glob("*.shp")))
    counties = counties[counties.STATEFP == "20"].to_crs(5070).sort_values("GEOID")
    counties = counties[counties.intersects(box(*fires.total_bounds))].reset_index(drop=True)

    size = CELL * STEP
    west, south, east, north = counties.total_bounds
    west, north = np.floor(west / size) * size, np.ceil(north / size) * size
    width, height = (int(np.ceil(span / size)) * STEP for span in (east - west, north - south))
    grid = dict(out_shape=(height, width), transform=from_origin(west, north, CELL, CELL), dtype="uint8")
    county = rasterize(((shape, i + 1) for i, shape in enumerate(counties.geometry)), **grid)
    kansas, bins = county > 0, len(counties) + 1
    land = np.bincount(county.ravel(), minlength=bins)

    times, seen, scenes, years, burned = np.zeros((height, width), "uint8"), np.zeros((height, width), bool), [], {}, {}
    for year, rows in fires.groupby("year"):
        mask = np.zeros((height, width), bool)
        for row in rows.itertuples():
            x0, y0, x1, y1 = row.geometry.bounds
            above, below = (int(np.clip((north - y) // CELL + edge, 0, height)) for y, edge in ((y1, 0), (y0, 1)))
            before, after = (int(np.clip((x - west) // CELL + edge, 0, width)) for x, edge in ((x0, 0), (x1, 1)))
            drawn = np.zeros((0, 0), bool)
            if above < below and before < after:
                part = (slice(above, below), slice(before, after))
                corner = from_origin(west + before * CELL, north - above * CELL, CELL, CELL)
                drawn = rasterize([(row.geometry, 1)], (below - above, after - before), transform=corner, dtype="uint8").astype(bool) & kansas[part]
                mask[part] |= drawn
            scenes.append([row.Event_ID, str(row.Ig_Date)[:10], row.Incid_Type, row.Post_ID, row.BurnBndAc, round(row.geometry.area / 4046.8564224), round(drawn.sum() * ACRES)])
        years[year] = mask
        burned[year] = np.bincount(county[mask], minlength=bins)
        seen |= mask
        if year >= FULL_FROM:
            times += mask

    # Crop the drawings to the burned part of Kansas, on whole map pixels.
    down, across = np.where(seen.any(1))[0], np.where(seen.any(0))[0]
    pad = MARGIN // CELL
    top, left = (max(0, axis[0] - pad) // STEP * STEP for axis in (down, across))
    bottom, right = (min(limit, axis[-1] + pad) // STEP * STEP for axis, limit in ((down, height), (across, width)))
    blocks = lambda grid: grid[top:bottom, left:right].reshape((bottom - top) // STEP, STEP, (right - left) // STEP, STEP).mean((1, 3))

    PUBLIC.mkdir(parents=True, exist_ok=True)
    shades = [(*FIRE, alpha) for alpha in (64, 128, 192, 255)]
    for year, mask in years.items():
        save_png(f"{year}.png", np.ceil(blocks(mask) * 4), shades)
    average = np.rint(blocks(times))
    save_png("frequency.png", np.searchsorted([least for least, _ in FREQUENCY], average, side="right"), [(*color, 255) for _, color in FREQUENCY])

    origin_x, origin_y = west + left * CELL, north - top * CELL
    place = lambda x, y: (round((x - origin_x) / size), round((origin_y - y) / size))
    view = [(right - left) // STEP, (bottom - top) // STEP]

    def outline(shape):
        path = ""
        for part in getattr(shape.simplify(150), "geoms", [shape.simplify(150)]):
            path += "M" + "L".join("{} {}".format(*place(x, y)) for x, y in part.exterior.coords[:-1]) + "Z"
        return path

    count, full = np.zeros((18, bins), int), sum(year >= FULL_FROM for year in years)
    for n in range(18):
        count[n] = np.bincount(county[times == n], minlength=bins)
    window = box(origin_x, origin_y - view[1] * size, origin_x + view[0] * size, origin_y)
    shown, table = [], []
    for i, row in enumerate(counties.itertuples(), start=1):
        total = sum(burned[year][i] for year in burned)
        if not row.geometry.intersects(window):
            continue
        shown.append({"fips": row.GEOID, "name": row.NAME, "path": outline(row.geometry), "acres": round(land[i] * ACRES),
                      "ever": round(count[1:, i].sum() * ACRES), "half": round(count[9:, i].sum() * ACRES), "burned": bool(total)})
        if total:
            table += [[year, row.GEOID, row.NAME, round(burned[year][i] * ACRES), round(100 * burned[year][i] / land[i], 2)] for year in years]
    table.sort(key=lambda row: (row[0], row[1]))

    places = [row for row in csv.DictReader((ROOT / "data/kansas-places-v1/places.csv").open()) if row["name"] in TOWNS and row["kind"] == "city"]
    points = gpd.GeoSeries.from_xy([float(p["longitude"]) for p in places], [float(p["latitude"]) for p in places], crs=4269).to_crs(5070)
    towns = [{"name": p["name"], "at": place(point.x, point.y)} for p, point in zip(places, points)]

    summary = []
    for year, rows in fires.groupby("year"):
        acres = round(sum(burned[year][1:]) * ACRES)
        summary.append([year, "whole region" if year >= FULL_FROM else "single fires", len(rows), str(rows.Ig_Date.min())[:10], str(rows.Ig_Date.max())[:10], acres])

    write_csv(PUBLIC / "county_years.csv", ["year", "county_fips", "county", "acres_burned", "percent_of_county"], table)
    write_csv(PUBLIC / "kansas_years.csv", ["year", "mapped", "records", "first_image_or_fire", "last_image_or_fire", "acres_burned"], summary)
    write_csv(PUBLIC / "source_records.csv", ["event_id", "date", "type", "after_image", "acres_listed", "acres_drawn", "acres_drawn_in_kansas"], scenes)
    model = {
        "width": view[0], "height": view[1], "springs": full,
        "timesBurned": [round(n * ACRES) for n in count[:, 1:].sum(1)],
        "towns": towns, "counties": shown,
        "years": [dict(zip(["year", "whole", "records", "first", "last", "acres"], [row[0], row[0] >= FULL_FROM, *row[2:]])) for row in summary],
        "byCounty": {fips: [row[3] for row in table if row[1] == fips] for fips in sorted({row[1] for row in table})},
    }
    target = ROOT / "app/labs/flint-hills-fires/flint-hills-fires.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(model, separators=(",", ":"), default=int) + "\n")


if __name__ == "__main__":
    main(*sys.argv[1:3])
