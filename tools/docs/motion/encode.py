#!/usr/bin/env python3
"""Turn the frames from record.mjs into the pictures in docs/gallery/motion/.

    python3 tools/docs/motion/encode.py FOLDER [name ...]

Each recording becomes an animated WebP that plays once and a still of its last frame.
The quality starts high and is lowered until the file is under 3.9 MB. Needs Pillow.
"""
import sys
from pathlib import Path

from PIL import Image

OUT = Path(__file__).resolve().parents[3] / "docs/gallery/motion"
SIZE, FPS, MOST = (960, 540), 15, 3_900_000


def small(path: Path) -> Image.Image:
    return Image.open(path).convert("RGB").resize(SIZE, Image.LANCZOS)


def main(folder: str, *only: str) -> None:
    for source in sorted(path for path in Path(folder).iterdir() if path.is_dir()):
        frames = [small(path) for path in sorted(source.glob("*.jpg"))]
        if not frames or (only and source.name not in only):
            continue
        # Whole milliseconds that add up to exactly 15 frames a second.
        times = [round((index + 1) * 1000 / FPS) - round(index * 1000 / FPS) for index in range(len(frames))]
        target = OUT / f"{source.name}.webp"
        for quality in range(80, 20, -6):
            frames[0].save(target, save_all=True, append_images=frames[1:], duration=times, loop=1, quality=quality, method=4)
            if target.stat().st_size < MOST:
                break
        frames[-1].save(target.with_suffix(".jpg"), quality=86, progressive=True)
        print(f"{source.name}: {target.stat().st_size:,} bytes at quality {quality}")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    main(*sys.argv[1:])
