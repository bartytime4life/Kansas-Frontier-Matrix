#!/usr/bin/env python3
"""Cut the map pictures for /older-map from the USGS historical topographic scans.

Reads app/older-map-pairs.json and writes public/older-map/<scan>-<pair>.webp. Needs: pip install rasterio pillow numpy
"""
import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote

os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MAX_RETRY="3")
import numpy as np
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT
from rasterio.warp import transform
from rasterio.windows import Window

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "older-map"
BUCKET = "https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/HistoricalTopo/GeoTIFF/KS/"
SIZE = 800


def paper_color(scan) -> np.ndarray:
    """The commonest light color in the blank margin under the map."""
    margin = Window(scan.width * 0.05, scan.height * 0.955, scan.width * 0.9, scan.height * 0.025)
    pixels = scan.read(indexes=[1, 2, 3], window=margin, out_shape=(3, 60, 900), resampling=Resampling.average)
    return np.array([np.bincount(band.ravel(), minlength=256)[150:].argmax() + 150 for band in pixels])


def cut(pair: dict, sheet: dict) -> str:
    (lon, lat), km = pair["center"], pair["km"]
    crs = f"EPSG:{26901 + int((lon + 180) // 6)}"
    (x,), (y,) = transform("EPSG:4326", crs, [lon], [lat])
    step = km * 1000 / SIZE
    name = f"KS_{sheet['sheet']}_{sheet['scan']}_{sheet['year']}_{sheet['scale']}_geo.tif"
    with rasterio.open("/vsicurl/" + BUCKET + quote(name)) as scan:
        paper = paper_color(scan)
        resampling = Resampling.average if scan.res[0] < step else Resampling.cubic
        with WarpedVRT(scan, crs=crs, transform=from_origin(x - km * 500, y + km * 500, step, step), width=SIZE, height=SIZE, resampling=resampling) as view:
            pixels = view.read(indexes=[1, 2, 3]).transpose(1, 2, 0)
    # Yellowed paper would give the older map away, so each color is scaled until the paper reads near white.
    pixels = np.clip(pixels * (250 / paper), 0, 255).astype("uint8")
    file = f"{sheet['scan']}-{pair['id']}.webp"
    Image.fromarray(pixels).save(OUT / file, quality=66, method=6)
    return file


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    pairs = json.loads((ROOT / "app" / "older-map-pairs.json").read_text())
    with ThreadPoolExecutor(12) as pool:
        files = list(pool.map(lambda job: cut(*job), [(pair, pair[age]) for pair in pairs for age in ("older", "newer")]))
    print(f"{len(files)} pictures, {sum((OUT / file).stat().st_size for file in files) / 1e6:.1f} MB")
