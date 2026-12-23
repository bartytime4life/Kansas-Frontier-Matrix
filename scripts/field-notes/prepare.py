#!/usr/bin/env python3
"""Cut the 200 field-note pages from the National Archives scans and outline their lines.

Reads app/field-notes-pages.json and writes public/field-notes/<id>.webp and <id>.json. Kraken's own page-layout
model finds the lines. It does not read them. Needs Python 3.10 to 3.12: pip install kraken opencv-python-headless
"""
import json
import sys
import urllib.request
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PAGES = ROOT / "app" / "field-notes-pages.json"
OUT = ROOT / "public" / "field-notes"
WIDTH = 1400  # pixel space of the outlines
SHOWN = 1200  # width of the picture volunteers see


def cut(page: dict):
    """The page as gray pixels in outline space, from the archive's own scan."""
    import cv2
    import numpy as np
    request = urllib.request.Request(page["image"], headers={"User-Agent": "field-note-pages/1.0"})
    scan = cv2.imdecode(np.frombuffer(urllib.request.urlopen(request, timeout=120).read(), "uint8"), 0)
    left, top, right, bottom = page["box"]
    pixels = scan[top:bottom, left:right]
    scale = WIDTH / pixels.shape[1]
    return cv2.resize(pixels, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)


def outline(pixels) -> list[dict]:
    from kraken import blla
    from PIL import Image
    found = blla.segment(Image.fromarray(pixels).convert("RGB")).lines
    whole = lambda points: [[round(x), round(y)] for x, y in points]
    lines = []
    for line in found:
        # Kraken sometimes can't trace a line's edge. A band along its baseline stands in.
        band = [(x, y - 45) for x, y in line.baseline] + [(x, y + 15) for x, y in reversed(line.baseline)]
        lines.append({"baseline": whole(line.baseline), "boundary": whole(line.boundary or band)})
    return lines


def keep_lines(path: Path, lines: list[dict], expected: int) -> bool:
    """Volunteers' work is keyed by line number, so outlines that are already published are never replaced."""
    return len(lines) == expected and (not path.exists() or json.loads(path.read_text()) == lines)


def prepare(page: dict) -> tuple[str, bool]:
    import cv2
    pixels = cut(page)
    lines, saved = outline(pixels), OUT / f"{page['id']}.json"
    if not keep_lines(saved, lines, page["lines"]):
        return page["id"], False
    shown = cv2.resize(pixels, None, fx=SHOWN / WIDTH, fy=SHOWN / WIDTH, interpolation=cv2.INTER_AREA)
    cv2.imwrite(str(OUT / f"{page['id']}.webp"), shown, [cv2.IMWRITE_WEBP_QUALITY, 34])
    saved.write_text(json.dumps(lines, separators=(",", ":")))
    return page["id"], True


if __name__ == "__main__":
    wanted = set(sys.argv[1:])
    pages = [page for page in json.loads(PAGES.read_text()) if not wanted or page["id"] in wanted]
    OUT.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(4) as pool:
        refused = [name for name, written in pool.map(prepare, pages) if not written]
    print(f"{len(pages) - len(refused)} pages written")
    if refused:
        sys.exit("Left as they were, because the lines came out different: " + ", ".join(refused) + ". Give the page a new id to outline it again.")
