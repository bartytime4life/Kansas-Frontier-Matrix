"""Small SVG drawing kit for the KFM data gallery.

Standard library only. It knows how to lay out a titled chart, measure text,
colour values and draw Kansas counties. It does not know anything about the
datasets; those live in ``gallery_charts.py``.

Every colour comes from the four brand hue families in
``docs/brand/visual-language.md`` (river, prairie, cottonwood, ember), stepped
evenly from light to dark. Yellow and amber are reserved for "stale" and are
never used here.
"""
from __future__ import annotations

import json
import math
from dataclasses import dataclass, field
from html import escape
from pathlib import Path
from typing import Iterable, Mapping, Sequence

FONT = "-apple-system,'Segoe UI',Helvetica,Arial,sans-serif"

# Letter widths per 1,000 units for the printable ASCII range, regular then bold. They were
# measured in Inter, which is wider than the system faces named above, so text that fits
# here also fits where the reader's own font is used.
_REGULAR = (
    "281 288 466 633 642 982 644 300 365 365 501 662 288 460 288 360 631 407 610 618 646 608 620 566 "
    "619 620 288 302 662 662 662 511 966 690 654 730 722 601 590 746 743 269 571 672 565 903 753 765 "
    "639 765 644 642 646 744 690 985 682 679 629 365 360 365 471 456 323 562 612 571 612 583 370 613 "
    "591 242 242 549 242 876 591 600 612 612 376 528 327 591 562 818 546 562 552 426 333 426 662 "
)
_BOLD = (
    "237 338 552 649 655 1016 672 339 377 377 559 679 334 468 334 388 674 431 630 646 676 639 649 582 "
    "651 649 334 343 679 679 679 560 1016 747 662 740 722 607 587 750 747 281 584 719 565 932 762 771 "
    "648 777 657 655 667 732 747 1038 738 731 664 377 388 377 487 476 365 581 630 588 630 596 398 632 "
    "623 271 271 580 271 913 623 613 630 630 407 560 366 623 600 850 580 602 573 469 372 469 679 "
)
_WIDTHS = tuple(tuple(int(value) for value in table.split()) for table in (_REGULAR, _BOLD))
_OTHER = {
    "\u00a0": (281, 237), "°": (456, 459), "–": (500, 500), "−": (662, 679), "·": (288, 334), "’": (261, 311), "×": (662,
    679), "¼": (802, 846), "½": (847, 881), "“": (440, 540), "”": (440, 532), "…": (864, 1002), "→":
    (954, 954),
}


def text_width(text: str, size: float, bold: bool = False) -> float:
    """Rendered width of one line, on the generous side."""
    face = 1 if bold else 0
    units = 0
    for char in text:
        code = ord(char) - 32
        units += _WIDTHS[face][code] if 0 <= code < 95 else _OTHER.get(char, (600, 640))[face]
    return units * size / 1000


def wrap(text: str, size: float, width: float, bold: bool = False) -> list[str]:
    """Break text at ordinary spaces; a non-breaking space keeps a number with its unit."""
    lines: list[str] = []
    line = ""
    for word in text.split(" "):
        trial = f"{line} {word}".strip(" ")
        if line and text_width(trial, size, bold) > width:
            lines.append(line)
            line = word
        else:
            line = trial
    if line:
        lines.append(line)
    return lines


def balanced(text: str, size: float, width: float, bold: bool = False) -> list[str]:
    """Wrap to the same number of lines, evened out so no line is left with one word."""
    lines = wrap(text, size, width, bold)
    while len(lines) > 1 and width > 0:
        width -= 6
        tighter = wrap(text, size, width, bold)
        if len(tighter) > len(lines):
            break
        lines = tighter
    return lines


@dataclass(frozen=True)
class Theme:
    name: str
    surface: str
    raised: str
    ink: str
    muted: str
    grid: str
    axis: str
    empty: str
    middle: str
    series: tuple[str, str, str]
    ramps: Mapping[str, tuple[str, ...]]

    def ramp(self, family: str, steps: int) -> list[str]:
        """Evenly spaced steps of one hue, quietest first."""
        colours = self.ramps[family]
        if steps == 1:
            return [colours[4]]
        last = len(colours) - 1
        return [colours[round(index * last / (steps - 1))] for index in range(steps)]

    def diverging(self, low: str, high: str, arm: int) -> list[str]:
        """Two hues around a neutral middle, with equal steps on each side."""
        quiet = 1
        picks = [quiet + round(index * (6 - quiet) / max(arm - 1, 1)) for index in range(arm)]
        return (
            [self.ramps[low][index] for index in reversed(picks)]
            + [self.middle]
            + [self.ramps[high][index] for index in picks]
        )


LIGHT = Theme(
    name="light", surface="#FAF7F0", raised="#FFFFFF", ink="#0E1F3A", muted="#51606F",
    grid="#E8E1D3", axis="#B8AE9C", empty="#ECE7DC", middle="#E6DFD0",
    # Checked for all-pairs separation under colour-blind simulation, 3:1 contrast or better.
    series=("#2B66AE", "#A5501C", "#5A9E6A"),
    ramps={
        "river": ("#CFE0F6", "#A8C7EE", "#83ACE1", "#5E90CF", "#3E74B8", "#275A98", "#164174", "#0C2C53"),
        "prairie": ("#F1D9C8", "#E6BA9C", "#D59B71", "#C07B47", "#A75E20", "#884502", "#643202", "#472100"),
        "cottonwood": ("#CEE5D3", "#A5D1B0", "#7DBA8D", "#55A16C", "#2F874E", "#116B37", "#014F25", "#023718"),
        "ember": ("#F5D6D3", "#ECB4B0", "#DC938E", "#C8716D", "#AE5350", "#8F3B39", "#6C2726", "#4D1918"),
    },
)

DARK = Theme(
    name="dark", surface="#161B22", raised="#1C232C", ink="#E6EDF3", muted="#A3ADB8",
    grid="#262D37", axis="#4A535E", empty="#232A33", middle="#38414C",
    series=("#4B8AD2", "#B8652A", "#5AB389"),
    ramps={
        "river": ("#1F344E", "#284972", "#345F95", "#4376B6", "#5B90D2", "#7FABE3", "#A8C7EE", "#D2E3F9"),
        "prairie": ("#482B15", "#683B17", "#874D1D", "#A76027", "#C27A43", "#D6986C", "#E6BA9C", "#F4DCCC"),
        "cottonwood": ("#1B3B25", "#205431", "#296D40", "#368752", "#51A26A", "#79B98A", "#A5D1B0", "#D1E8D6"),
        "ember": ("#4B2725", "#6C3532", "#8D4441", "#AE5653", "#CA706B", "#DD908B", "#ECB4B0", "#F8D9D6"),
    },
)

THEMES = (LIGHT, DARK)


def num(value: float) -> str:
    """Shortest useful coordinate: one decimal place, no trailing zero."""
    text = f"{value:.1f}"
    return text[:-2] if text.endswith(".0") else text


def commas(value: float) -> str:
    return f"{value:,.0f}"


def compact(value: float) -> str:
    if abs(value) >= 1_000_000:
        return f"{value / 1_000_000:.3g}M"
    if abs(value) >= 10_000:
        return f"{value / 1000:.0f}K"
    return commas(value)


def polyline(points: Sequence[tuple[float, float]]) -> str:
    """Path data in short relative steps."""
    out: list[str] = []
    last_x = last_y = 0.0
    for index, (x, y) in enumerate(points):
        x, y = round(x, 1), round(y, 1)
        if index == 0:
            out.append(f"M{num(x)} {num(y)}")
        else:
            dx, dy = round(x - last_x, 1), round(y - last_y, 1)
            if dx == 0 and dy == 0:
                continue
            out.append(f"l{num(dx)} {num(dy)}")
        last_x, last_y = x, y
    return "".join(out)


def bar_path(x: float, y: float, width: float, height: float, end: str, radius: float = 4) -> str:
    """A bar that is square at its baseline and rounded at its data end."""
    r = max(0.0, min(radius, width / 2 if end in "ud" else width, height if end in "ud" else height / 2))
    x2, y2 = x + width, y + height
    if end == "u":
        return f"M{num(x)} {num(y2)}V{num(y + r)}Q{num(x)} {num(y)} {num(x + r)} {num(y)}H{num(x2 - r)}Q{num(x2)} {num(y)} {num(x2)} {num(y + r)}V{num(y2)}Z"
    if end == "d":
        return f"M{num(x)} {num(y)}V{num(y2 - r)}Q{num(x)} {num(y2)} {num(x + r)} {num(y2)}H{num(x2 - r)}Q{num(x2)} {num(y2)} {num(x2)} {num(y2 - r)}V{num(y)}Z"
    if end == "r":
        return f"M{num(x)} {num(y)}H{num(x2 - r)}Q{num(x2)} {num(y)} {num(x2)} {num(y + r)}V{num(y2 - r)}Q{num(x2)} {num(y2)} {num(x2 - r)} {num(y2)}H{num(x)}Z"
    return f"M{num(x2)} {num(y)}H{num(x + r)}Q{num(x)} {num(y)} {num(x)} {num(y + r)}V{num(y2 - r)}Q{num(x)} {num(y2)} {num(x + r)} {num(y2)}H{num(x2)}Z"


@dataclass
class Chart:
    """One finished picture: title, one-line explanation, plot, source line."""

    theme: Theme
    width: int
    height: int
    title: str
    subtitle: str
    source: str
    description: str
    body: list[str] = field(default_factory=list)
    margin: int = 32
    top: float = 0
    bottom: float = 0

    TITLE = 26
    SUBTITLE = 16
    SOURCE = 13

    def __post_init__(self) -> None:
        inner = self.width - 2 * self.margin
        y = self.margin + self.TITLE * 0.82
        for line in balanced(self.title, self.TITLE, inner, bold=True):
            self.text(self.margin, y, line, self.TITLE, weight=700)
            y += self.TITLE * 1.2
        y += 2
        for line in balanced(self.subtitle, self.SUBTITLE, inner):
            self.text(self.margin, y - 4, line, self.SUBTITLE, colour=self.theme.muted)
            y += self.SUBTITLE * 1.35
        self.top = y + 4
        brand = "kansasfrontiermatrix.com"
        brand_width = text_width(brand, self.SOURCE, bold=True)
        lines = self.source_lines(inner, inner - brand_width - 28)
        y = self.height - 22 - (len(lines) - 1) * self.SOURCE * 1.35
        self.bottom = y - self.SOURCE - 12
        for line in lines:
            self.text(self.margin, y, line, self.SOURCE, colour=self.theme.muted)
            y += self.SOURCE * 1.35
        self.text(self.width - self.margin, self.height - 22, brand, self.SOURCE, weight=600,
                  anchor="end", colour=self.theme.muted)

    def source_lines(self, full: float, beside_brand: float) -> list[str]:
        """Few lines, with a last line that is as long as it can be and still clears the site name."""
        best: list[str] = []
        for width in range(int(beside_brand), int(full) + 1, 6):
            lines = wrap(self.source, self.SOURCE, width)
            last = text_width(lines[-1], self.SOURCE)
            if last <= beside_brand and (not best or (-len(lines), last) > (-len(best), text_width(best[-1], self.SOURCE))):
                best = lines
        return best or wrap(self.source, self.SOURCE, beside_brand)

    def add(self, *parts: str) -> None:
        self.body.extend(parts)

    def text(self, x: float, y: float, value: str, size: float = 14, *, weight: int = 400,
             anchor: str = "start", colour: str | None = None, halo: bool = False,
             rotate: float | None = None) -> None:
        attributes = [f'x="{num(x)}"', f'y="{num(y)}"', f'font-size="{num(size)}"',
                      f'fill="{colour or self.theme.ink}"']
        if weight != 400:
            attributes.append(f'font-weight="{weight}"')
        if anchor != "start":
            attributes.append(f'text-anchor="{anchor}"')
        if halo:
            attributes.append(f'stroke="{self.theme.surface}" stroke-width="4" stroke-linejoin="round" paint-order="stroke"')
        if rotate is not None:
            attributes.append(f'transform="rotate({num(rotate)} {num(x)} {num(y)})"')
        self.add(f"<text {' '.join(attributes)}>{escape(value)}</text>")

    def line(self, x1: float, y1: float, x2: float, y2: float, colour: str | None = None,
             width: float = 1, dash: str | None = None) -> None:
        extra = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<path d="M{num(x1)} {num(y1)}L{num(x2)} {num(y2)}" stroke="{colour or self.theme.grid}" stroke-width="{num(width)}"{extra}/>')

    def path(self, data: str, *, fill: str = "none", stroke: str | None = None, width: float = 2,
             opacity: float | None = None, extra: str = "") -> None:
        parts = [f'<path d="{data}" fill="{fill}"']
        if stroke:
            parts.append(f'stroke="{stroke}" stroke-width="{num(width)}" stroke-linejoin="round" stroke-linecap="round"')
        if opacity is not None:
            parts.append(f'opacity="{opacity:g}"')
        if extra:
            parts.append(extra)
        self.add(" ".join(parts) + "/>")

    def dot(self, x: float, y: float, radius: float, fill: str, ring: bool = True) -> None:
        stroke = f' stroke="{self.theme.surface}" stroke-width="2"' if ring else ""
        self.add(f'<circle cx="{num(x)}" cy="{num(y)}" r="{num(radius)}" fill="{fill}"{stroke}/>')

    def steps_legend(self, x: float, y: float, colours: Sequence[str], edges: Sequence[str],
                     *, swatch: float = 44, unit: str = "", none_label: str = "",
                     edge_labels: bool = True) -> float:
        """A row of touching colour steps with the break values written between them."""
        for index, colour in enumerate(colours):
            self.add(f'<rect x="{num(x + index * swatch)}" y="{num(y)}" width="{num(swatch - 2)}" height="12" rx="2" fill="{colour}"/>')
        if edge_labels:
            for index, label in enumerate(edges):
                self.text(x + (index + 1) * swatch - 1, y + 28, label, 13, anchor="middle", colour=self.theme.muted)
        else:
            for index, label in enumerate(edges):
                self.text(x + index * swatch + swatch / 2 - 1, y + 28, label, 13, anchor="middle", colour=self.theme.muted)
        end = x + len(colours) * swatch
        if unit:
            self.text(end + 8, y + 11, unit, 13, colour=self.theme.muted)
            end += 8 + text_width(unit, 13)
        if none_label:
            self.add(f'<rect x="{num(end + 16)}" y="{num(y)}" width="22" height="12" rx="2" fill="{self.theme.empty}" stroke="{self.theme.axis}" stroke-width="1"/>')
            self.text(end + 44, y + 11, none_label, 13, colour=self.theme.muted)
        return y + 28

    def key(self, x: float, y: float, entries: Iterable[tuple[str, str]], gap: float = 22, size: float = 14) -> float:
        """Colour chips followed by their names, on one line."""
        for colour, name in entries:
            self.add(f'<rect x="{num(x)}" y="{num(y + 3 - size)}" width="{num(size)}" height="{num(size)}" rx="3" fill="{colour}"/>')
            self.text(x + size + 6, y + 1, name, size)
            x += size + 6 + text_width(name, size) + gap
        return x

    def render(self) -> str:
        w, h, theme = self.width, self.height, self.theme
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
            f'role="img" aria-labelledby="t d" font-family="{FONT}">\n'
            f'<title id="t">{escape(self.title)}</title>\n<desc id="d">{escape(self.description)}</desc>\n'
            f'<rect x=".5" y=".5" width="{w - 1}" height="{h - 1}" rx="14" fill="{theme.surface}" stroke="{theme.grid}"/>\n'
            + "\n".join(self.body)
            + "\n</svg>\n"
        )


class Kansas:
    """County outlines from the public-domain Census cartographic file."""

    def __init__(self, path: Path) -> None:
        document = json.loads(path.read_text(encoding="utf-8"))
        self.width = document["width"]
        self.height = document["height"]
        self.names: dict[str, str] = document["names"]
        self._projection = document["projection"]
        self._arcs = document["arcs"]
        self._members = document["counties"]
        self.rings: dict[str, list[tuple[float, float]]] = {}
        uses: dict[int, int] = {}
        for fips, members in self._members.items():
            ring: list[tuple[float, float]] = []
            for member in members:
                index = member if member >= 0 else ~member
                uses[index] = uses.get(index, 0) + 1
                arc = self._arcs[index] if member >= 0 else self._arcs[index][::-1]
                ring.extend(tuple(point) for point in (arc if not ring else arc[1:]))
            self.rings[fips] = ring
        self.edge = [self._arcs[index] for index, count in uses.items() if count == 1]
        self.shared = [self._arcs[index] for index, count in uses.items() if count == 2]

    def project(self, longitude: float, latitude: float) -> tuple[float, float]:
        p = self._projection
        first, second = (math.radians(value) for value in p["standard_parallels"])
        lon0, lat0 = (math.radians(value) for value in p["origin"])
        n = (math.sin(first) + math.sin(second)) / 2
        c = math.cos(first) ** 2 + 2 * n * math.sin(first)
        rho0 = math.sqrt(c - 2 * n * math.sin(lat0)) / n
        rho = math.sqrt(c - 2 * n * math.sin(math.radians(latitude))) / n
        theta = n * (math.radians(longitude) - lon0)
        x, y = rho * math.sin(theta), -(rho0 - rho * math.cos(theta))
        return (x - p["x0"]) * p["scale"], (y - p["y0"]) * p["scale"]

    def centre(self, fips: str) -> tuple[float, float]:
        ring = self.rings[fips]
        area = cx = cy = 0.0
        for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
            cross = x1 * y2 - x2 * y1
            area += cross
            cx += (x1 + x2) * cross
            cy += (y1 + y2) * cross
        return cx / (3 * area), cy / (3 * area)


class MapFrame:
    """Places Kansas inside a chart and draws on it."""

    def __init__(self, chart: Chart, kansas: Kansas, x: float, y: float, width: float) -> None:
        self.chart, self.kansas, self.x, self.y = chart, kansas, x, y
        self.scale = width / kansas.width
        self.width, self.height = width, kansas.height * self.scale

    def at(self, longitude: float, latitude: float) -> tuple[float, float]:
        return self.place(self.kansas.project(longitude, latitude))

    def place(self, point: Sequence[float]) -> tuple[float, float]:
        return self.x + point[0] * self.scale, self.y + point[1] * self.scale

    def centre(self, fips: str) -> tuple[float, float]:
        return self.place(self.kansas.centre(fips))

    def callout(self, fips: str, name: str, value: str, x: float, y: float, anchor: str = "end",
                elbow: tuple[float, float] | None = None) -> None:
        """Name a county from outside the state, joined to it by a thin line."""
        chart = self.chart
        chart.text(x, y, name, 13.5, weight=600, anchor=anchor)
        chart.text(x, y + 16, value, 13.5, anchor=anchor)
        end = self.centre(fips)
        start = elbow or (x, y + 22)
        chart.path(polyline([start, end]), stroke=chart.theme.surface, width=3)
        chart.path(polyline([start, end]), stroke=chart.theme.ink, width=1.2)
        chart.dot(*end, 3.6, chart.theme.ink)

    def fill(self, colours: Mapping[str, str], gap: float = 1.2) -> None:
        """Fill counties, one path per colour, separated by the surface colour."""
        groups: dict[str, list[str]] = {}
        for fips in self.kansas.rings:
            groups.setdefault(colours.get(fips, self.chart.theme.empty), []).append(fips)
        for colour, members in groups.items():
            data = "".join(polyline([self.place(p) for p in self.kansas.rings[f][:-1]]) + "z" for f in members)
            self.chart.path(data, fill=colour, stroke=self.chart.theme.surface, width=gap)

    def borders(self, colour: str | None = None, width: float = 0.8) -> None:
        data = "".join(polyline([self.place(p) for p in arc]) for arc in self.kansas.shared)
        self.chart.path(data, stroke=colour or self.chart.theme.grid, width=width)

    def outline(self, colour: str | None = None, width: float = 1.4) -> None:
        data = "".join(polyline([self.place(p) for p in arc]) for arc in self.kansas.edge)
        self.chart.path(data, stroke=colour or self.chart.theme.axis, width=width)


def bucket(value: float, edges: Sequence[float]) -> int:
    """Index of the class a value falls in; each edge starts the class above it."""
    return sum(value >= edge for edge in edges)
