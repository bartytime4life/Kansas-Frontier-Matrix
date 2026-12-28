"""The moving pictures must stay light, stop by themselves and have a still for people who turn motion off."""
from __future__ import annotations

import re
import struct
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
MOTION = ROOT / "docs/gallery/motion"
PAGES = [ROOT / "README.md", *sorted((ROOT / "docs/help").glob("*.md")), *sorted((ROOT / "docs/gallery").glob("*.md")), *sorted((ROOT / "docs/wiki").glob("*.md"))]
FILMS = sorted(MOTION.glob("*.webp"))


def chunks(data: bytes):
    at = 12
    while at < len(data):
        size = struct.unpack("<I", data[at + 4:at + 8])[0]
        yield data[at:at + 4], data[at + 8:at + 8 + size]
        at += 8 + size + size % 2


def test_there_are_five():
    assert {film.stem for film in FILMS} == {"through-time", "opening", "county-arrival", "light-table", "journey"}


@pytest.mark.parametrize("film", FILMS, ids=lambda film: film.stem)
def test_each_is_light_short_and_plays_once(film):
    data = film.read_bytes()
    assert len(data) < 4_000_000
    assert film.with_suffix(".jpg").is_file()
    parts = list(chunks(data))
    loops = [struct.unpack("<H", body[4:6])[0] for name, body in parts if name == b"ANIM"]
    seconds = sum(int.from_bytes(body[12:15], "little") for name, body in parts if name == b"ANMF") / 1000
    assert loops == [1] and 5 < seconds <= 10


def test_every_page_offers_the_still_and_describes_the_picture():
    shown = set()
    for page in PAGES:
        text = page.read_text(encoding="utf-8")
        for name in re.findall(r'<img src="[^"]*gallery/motion/([a-z-]+)\.webp"', text):
            shown.add(name)
            assert re.search(rf'<source media="\(prefers-reduced-motion: reduce\)" srcset="[^"]*/{name}\.jpg"><img src="[^"]*/{name}\.webp" width="100%" alt="[^"]{{40,}}">', text), (page.name, name)
    assert shown == {film.stem for film in FILMS}


def test_the_front_pages_open_with_one():
    for page in ("README.md", "docs/wiki/Home.md"):
        text = (ROOT / page).read_text(encoding="utf-8")
        assert "gallery/motion/through-time.webp" in text[:text.index("\n## ")]
        first = re.search(r'<(?:img|source)[^>]*srcs?e?t?="([^"]+)"', text)
        assert first and "gallery/motion/through-time" in first[1]
