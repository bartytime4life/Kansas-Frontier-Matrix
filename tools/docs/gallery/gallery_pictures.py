"""The larger pictures used by the README, the help pages and the wiki.

The hero, the number strip and the dataset wall are drawn from the released
tables, like the charts. The three diagrams describe the repository itself;
their paths are checked by ``tests/docs/test_data_gallery.py`` so a moved folder
cannot leave a picture pointing at nothing.
"""
from __future__ import annotations

import csv
import json
import statistics
from dataclasses import dataclass, replace
from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import Callable, Iterable, Sequence

import gallery_charts as charts
from gallery_charts import DATA, ROOT, commas, kansas
from gallery_svg import DARK, LIGHT, Chart, MapFrame, Theme, bar_path, bucket, num, polyline, wrap

SERIF = "Georgia,'Times New Roman',serif"
MANIFESTS = ROOT / "release" / "manifests"
PAGE = 960  # close to the width GitHub gives a page, so 14-unit text stays readable there

# The hero sits on the navy of the KFM mark in both page themes.
NAVY = replace(DARK, name="navy", surface="#0B1F3A", raised="#122B4F", grid="#1F3B66", axis="#4A6C9C",
               ink="#FFFFFF", muted="#BECCE0")


class Board(Chart):
    """A free-form picture: same drawing tools as a chart, no built-in title or source line."""

    def __post_init__(self) -> None:
        self.top, self.bottom = 0, self.height

    def paragraph(self, x: float, y: float, text: str, size: float, width: float, *, colour: str | None = None,
                  weight: int = 400, leading: float = 1.4) -> float:
        """Wrapped text. Returns the baseline of the line after the last one."""
        for line in wrap(text, size, width, bold=weight >= 600):
            self.text(x, y, line, size, weight=weight, colour=colour)
            y += size * leading
        return y

    def box(self, x: float, y: float, width: float, height: float, *, fill: str | None = None, border: str | None = None,
            radius: float = 12, dash: str | None = None) -> None:
        extra = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<rect x="{num(x)}" y="{num(y)}" width="{num(width)}" height="{num(height)}" rx="{num(radius)}" '
                 f'fill="{fill or self.theme.raised}" stroke="{border or self.theme.grid}"{extra}/>')

    def card(self, x: float, y: float, width: float, height: float, heading: str, text: str, path: str = "") -> None:
        """A titled box: what it is, what it does, and where it lives in the repository."""
        self.box(x, y, width, height)
        self.text(x + 18, y + 30, heading, 17, weight=700)
        below = self.paragraph(x + 18, y + 53, text, 14.5, width - 36, colour=self.theme.muted)
        if path:
            self.text(x + 18, max(below + 4, y + height - 16), path, 13, colour=self.theme.series[0], weight=600)

    def arrow(self, points: Sequence[tuple[float, float]], colour: str, *, dash: str | None = None, width: float = 2) -> None:
        (x1, y1), (x2, y2) = points[-2], points[-1]
        length = max(((x2 - x1) ** 2 + (y2 - y1) ** 2) ** 0.5, 0.01)
        ux, uy = (x2 - x1) / length, (y2 - y1) / length
        stem = [*points[:-1], (x2 - ux * 8, y2 - uy * 8)]
        self.path(polyline(stem), stroke=colour, width=width, extra=f'stroke-dasharray="{dash}"' if dash else "")
        self.path(f"M{num(x2)} {num(y2)}L{num(x2 - ux * 11 - uy * 5.5)} {num(y2 - uy * 11 + ux * 5.5)}"
                  f"L{num(x2 - ux * 11 + uy * 5.5)} {num(y2 - uy * 11 - ux * 5.5)}Z", fill=colour)


@dataclass(frozen=True)
class Picture:
    slug: str
    draw: Callable[[Theme], Chart]


# --- facts about the releases -------------------------------------------------

@lru_cache(maxsize=1)
def releases() -> tuple[dict, ...]:
    """Every release record with a published dataset, in folder order."""
    return tuple(json.loads(path.read_text(encoding="utf-8")) for path in sorted(MANIFESTS.glob("*/*.published.json")))


@lru_cache(maxsize=1)
def totals() -> dict[str, int]:
    rows = files = size = sources = 0
    for record in releases():
        for artifact in record["artifacts"]:
            path = ROOT / artifact["artifact_ref"]
            if artifact["role"] == "DATASET":
                files += 1
                size += path.stat().st_size
                if path.suffix == ".csv":
                    with path.open(encoding="utf-8", newline="") as handle:
                        rows += sum(1 for _ in csv.reader(handle)) - 1
            elif artifact["role"] == "EVIDENCE_BUNDLE":
                sources += len(json.loads(path.read_text(encoding="utf-8"))["sources"])
    return {"datasets": len(releases()), "rows": rows, "files": files, "bytes": size, "sources": sources,
            "checksums": sum(len(record["artifacts"]) for record in releases())}


# --- hero ---------------------------------------------------------------------

def _river_map(board: Board, x: float, y: float, width: float) -> None:
    """Kansas drawn from its watersheds, each one joined to the watershed it drains into."""
    frame = MapFrame(board, kansas(), x, y, width)
    board.path("".join(polyline([frame.place(p) for p in ring[:-1]]) + "z" for ring in kansas().rings.values()), fill=board.theme.raised)
    frame.outline(board.theme.axis, 1.6)
    charts.draw_network(board, frame, board.theme.ramps["river"][5], board.theme.ramps["prairie"][5], thick=0.85)


def _facts(board: Board, x: float, y: float, steps: Sequence[float], size: float, small: float, facts: Sequence[tuple[str, str]]) -> None:
    for step, (value, words) in zip(steps, facts):
        board.text(x + step, y, value, size, weight=700)
        board.text(x + step, y + small * 1.5, words, small, colour=board.theme.muted)


def hero(_: Theme) -> Chart:
    theme = NAVY
    facts = totals()
    watersheds = len(charts.drainage()["table"])
    board = Board(theme, 1280, 440, "Kansas Frontier Matrix", "", "",
                  "Kansas Frontier Matrix. Kansas on one map, with the source behind every number. "
                  f"Beside the name is a map of Kansas made of {commas(watersheds)} watersheds, each joined to the one it drains into: "
                  "blue for water bound for the Missouri River, brown for the Arkansas River.")
    _river_map(board, 588, 40, 640)
    board.add(f'<g font-family="{SERIF}">')
    board.text(56, 116, "Kansas", 62)
    board.text(56, 184, "Frontier Matrix", 62)
    board.add("</g>")
    y = board.paragraph(58, 234, "Kansas on one map, with the source behind every number.", 23, 450, colour=theme.muted, leading=1.4)
    y += 16
    board.line(58, y, 508, y, theme.axis)
    _facts(board, 58, y + 46, (0, 186, 350), 31, 18.5, (
        (str(facts["datasets"]), "released datasets"), (f"{facts['rows'] // 1000 * 1000:,}", "rows of data"), ("105", "counties")))
    board.text(1228, 418, f"{commas(watersheds)} real watersheds, each joined to the next one downstream", 18, colour=theme.muted, anchor="end")
    return board


def social_card(_: Theme) -> Chart:
    """The card other sites show beside a link to the repository. GitHub asks for 1280 by 640."""
    facts = totals()
    board = Board(NAVY, 1280, 640, "Kansas Frontier Matrix", "", "",
                  "Kansas Frontier Matrix. Kansas on one map, with the source behind every number. Beside the name is a map of Kansas made of its watersheds.")
    _river_map(board, 560, 62, 664)
    board.add(f'<g font-family="{SERIF}">')
    board.text(64, 176, "Kansas", 74)
    board.text(64, 258, "Frontier Matrix", 74)
    board.add("</g>")
    board.paragraph(66, 320, "Kansas on one map, with the source behind every number.", 27, 440, colour=NAVY.muted, leading=1.4)
    board.line(66, 474, 1214, 474, NAVY.axis)
    _facts(board, 66, 540, (0, 300, 580), 44, 23, (
        (str(facts["datasets"]), "released datasets"), (f"{facts['rows'] // 1000 * 1000:,}", "rows of data"), ("105", "counties")))
    board.text(1214, 540, "kansasfrontiermatrix.com", 26, weight=600, anchor="end")
    board.text(1214, 574.5, "Free. No account.", 23, colour=NAVY.muted, anchor="end")
    return board


# --- numbers ------------------------------------------------------------------

def numbers(theme: Theme) -> Chart:
    facts = totals()
    first = min(charts.rows(f"{charts.SETTLEMENTS}/kansas-county-history/v1/county_versions.csv"), key=lambda row: row["start_date"])
    tiles = (
        (str(facts["datasets"]), "released datasets", "free to download"),
        (commas(facts["rows"]), "rows of data", f"in {facts['files']} files, {facts['bytes'] / 1e6:.0f} MB in all"),
        ("105", "Kansas counties", "every one covered"),
        (commas(facts["sources"]), "source files", "each one fingerprinted on arrival"),
        (first["start_date"][:4], "earliest record", charts.claim(first["name"] == "Kansas Terr.", "when Kansas became a territory")),
        (commas(facts["checksums"]), "released files", "data, checks and source records"),
    )
    board = Board(theme, PAGE, 268, "KFM in numbers", "", "",
                  "KFM in numbers: " + "; ".join(f"{value} {name}, {note}" for value, name, note in tiles) + ".")
    width = (PAGE - 60) / 3
    for index, (value, name, note) in enumerate(tiles):
        x, y = 30 + index % 3 * width, 22 + index // 3 * 116
        if index % 3:
            board.line(x, y + 14, x, y + 98, theme.grid)
        board.text(x + 20, y + 52, value, 38, weight=700)
        board.text(x + 20, y + 79, name, 17, weight=600)
        board.text(x + 20, y + 101, note, 15, colour=theme.muted)
    return board


# --- the dataset wall ---------------------------------------------------------

Tile = tuple[str, str, Callable[[Board, float, float, float, float], None]]


def _map(paint: Callable[[Board, MapFrame], None]) -> Callable[[Board, float, float, float, float], None]:
    def draw(board: Board, x: float, y: float, width: float, height: float) -> None:
        size = min(width, height / kansas().height * kansas().width)
        paint(board, MapFrame(board, kansas(), x + (width - size) / 2, y + (height - size * kansas().height / kansas().width) / 2, size))
    return draw


def _filled(colouring: Callable[[Theme], charts.Colouring]) -> Callable[[Board, float, float, float, float], None]:
    return _map(lambda board, frame: frame.fill(colouring(board.theme)[0], gap=0.6))


def _plain(board: Board, frame: MapFrame) -> None:
    frame.fill({fips: board.theme.surface for fips in kansas().rings}, gap=0)
    frame.outline(board.theme.axis, 1)


def _stripes(board: Board, x: float, y: float, width: float, height: float) -> None:
    """One stripe a year for Kansas as a whole, coloured like the full climate chart."""
    state = charts.warmth()["state"]
    colours = board.theme.diverging("river", "ember", 4)
    step = width / len(state)
    groups: dict[int, list[str]] = {}
    for index, value in enumerate(state.values()):
        groups.setdefault(bucket(value, [-3, -2, -1.2, -0.4, 0.4, 1.2, 2, 3]), []).append(f"M{num(x + (index + 0.5) * step)} {num(y)}v{num(height)}")
    for level, parts in sorted(groups.items()):
        board.add(f'<path d="{"".join(parts)}" stroke="{colours[level]}" stroke-width="{num(step + 0.3)}"/>')


def _rivers(board: Board, x: float, y: float, width: float, height: float) -> None:
    gauges = {row["name"]: row["site_no"] for row in charts.rows("hydrology/kansas-river-flow/v1/gauges.csv")}
    flows, colours = charts.flows(), board.theme.diverging("prairie", "river", 3)
    first, last = 1918, 2025
    column, band = width / (last - first + 1), height / len(charts.SHORT_RIVER)
    groups: dict[int, list[str]] = {}
    for index, name in enumerate(charts.SHORT_RIVER):
        series = flows[gauges[name]]
        middle = statistics.median(series.values())
        for year, flow in series.items():
            if first <= year <= last:
                groups.setdefault(bucket(flow / middle, [0.25, 0.5, 0.8, 1.25, 2, 4]), []).append(
                    f"M{num(x + (year - first) * column)} {num(y + (index + 0.5) * band)}h{num(column + 0.2)}")
    for level, parts in sorted(groups.items()):
        board.add(f'<path d="{"".join(parts)}" stroke="{colours[level]}" stroke-width="{num(band - 1.4)}"/>')


def _ages(board: Board, x: float, y: float, width: float, height: float) -> None:
    table = charts.ages()
    first, last = min(table), max(table)
    top = max(max(table[first].values()), max(table[last].values())) * 1.05
    for year, colour in ((first, board.theme.series[1]), (last, board.theme.series[0])):
        values = list(table[year].values())
        points = [(x + index * width / (len(values) - 1), y + height - value / top * height) for index, value in enumerate(values)]
        board.path(polyline(points), stroke=colour, width=2.8)
    board.line(x, y + height, x + width, y + height, board.theme.axis)
    board.key(x + 4, y + height - 14, ((board.theme.series[1], str(first)), (board.theme.series[0], str(last))), size=16)


def _insurance(board: Board, x: float, y: float, width: float, height: float) -> None:
    county, state = charts.insurance()
    first, last, top = min(state), max(state), 28
    place = lambda series: polyline([(x + (year - first) / (last - first) * width, y + height - series[year] / top * height) for year in sorted(series)])
    board.path("".join(place(series) for series in county.values()), stroke=board.theme.muted, width=0.7, opacity=0.25)
    board.path(place(state), stroke=board.theme.series[0], width=3)
    board.line(x, y + height, x + width, y + height, board.theme.axis)


def _jobs(board: Board, x: float, y: float, width: float, height: float) -> None:
    _, sectors, _ = charts.sector_jobs()
    ranked = sorted(sectors, key=sectors.get, reverse=True)[:6]
    band = height / len(ranked)
    names = {**charts.SECTOR_NAMES, "62": "Health care", "72": "Hotels and food", "48": "Transport", "54": "Professional"}
    left = 150
    for index, code in enumerate(ranked):
        middle = y + (index + 0.5) * band
        board.text(x + left - 8, middle + 5.5, names[code], 16.5, anchor="end", colour=board.theme.muted)
        board.path(bar_path(x + left, middle - 5.5, sectors[code] / sectors[ranked[0]] * (width - left), 11, "r", 3), fill=board.theme.series[0])


def _homes(board: Board, x: float, y: float, width: float, height: float) -> None:
    built = [sum(values) for values in charts.permits().values()]
    slot = width / len(built)
    board.path("".join(bar_path(x + index * slot + 0.8, y + height - value / max(built) * height, slot - 1.6, value / max(built) * height, "u", 2)
                       for index, value in enumerate(built)), fill=board.theme.series[0])
    board.line(x, y + height, x + width, y + height, board.theme.axis)


def _watersheds(board: Board, x: float, y: float, width: float, height: float) -> None:
    facts = charts.drainage()
    inside = sum(facts["inside"].values())
    map_width = height / kansas().height * kansas().width
    frame = MapFrame(board, kansas(), x + width - map_width, y, map_width)
    _plain(board, frame)
    charts.draw_network(board, frame, board.theme.series[0], board.theme.series[1], thick=0.55, least=1)
    line = y + 40
    for colour, region, river in ((board.theme.series[0], "10", "Missouri"), (board.theme.series[1], "11", "Arkansas")):
        board.add(f'<rect x="{num(x)}" y="{num(line - 14)}" width="14" height="14" rx="3" fill="{colour}"/>')
        board.text(x + 23, line - 1, f"{facts['inside'][region] / inside * 100:.0f}% drains to", 17.5)
        board.text(x + 23, line + 21, f"the {river} River", 17.5)
        line += 66


def _span(path: str, column: str = "year") -> str:
    years = [int(row[column]) for row in charts.rows(path) if row[column]]
    return f"{min(years)} to {max(years)}"


def _tiles() -> tuple[tuple[int, Tile], ...]:
    town, weather, water, farm = "settlements-infrastructure", "atmosphere", "hydrology", "agriculture"
    _, counted = charts.places()
    quake_years = [int(when) for when, *_ in charts.quakes()]
    wide, one = 2, 1
    return (
        (wide, ("Climate", f"One stripe for each year, {_span(f'{weather}/kansas-county-climate/v1/county_climate_annual.csv')}: blue cool, red warm", _stripes)),
        (one, ("Population", f"Change by county, {_span(f'{town}/kansas-county-population-estimates/v1/county_population_years.csv')}", _filled(charts.population_colours))),
        (one, ("Towns", f"{len(counted)} places counted in 2020", _map(lambda board, frame: (_plain(board, frame), charts.draw_towns(board, frame, 0.34))))),
        (one, ("County history", "Census year each county peaked", _filled(charts.peak_colours))),
        (one, ("Age", f"People by age, {min(charts.ages())} and {max(charts.ages())}", _ages)),
        (wide, ("River flow", "17 gauges, one row each, 1918 to 2025: brown low, blue high", _rivers)),
        (one, ("Earthquakes", f"{commas(len(quake_years))} recorded, {min(quake_years)} to {max(quake_years)}", _map(lambda board, frame: (_plain(board, frame), charts.draw_quakes(board, frame, 0.5))))),
        (one, ("Storms", "Tornado records per square mile", _filled(charts.tornado_colours))),
        (one, ("Groundwater", "Drop in water level at 597 wells", _map(lambda board, frame: (_plain(board, frame), charts.draw_wells(board, frame, 0.5))))),
        (one, ("Household income", f"County medians, {charts.income_latest()[0]}", _filled(charts.income_colours))),
        (one, ("Health insurance", f"Share without it, {min(charts.insurance()[1])} to {max(charts.insurance()[1])}", _insurance)),
        (one, ("Jobs", f"Largest private industries, {charts.sector_jobs()[0]}", _jobs)),
        (one, ("Homes permitted", f"Each year, {min(charts.permits())} to {max(charts.permits())}", _homes)),
        (one, ("Farm size", "Average acres, 2022", _filled(charts.farm_colours))),
        (wide, ("Watersheds", f"{commas(len(charts.drainage()['table']))} small basins, joined downstream", _watersheds)),
        (one, ("Crops", "Winter wheat acres, 2016 to 2025", _filled(lambda theme: charts.crop_colours(theme, "winter_wheat")))),
        (one, ("Cattle", f"Cattle per person, {charts.cattle_facts()['year']}", _filled(charts.cattle_colours))),
    )


def wall(theme: Theme) -> Chart:
    tiles = _tiles()
    if len(tiles) != len(releases()):
        raise ValueError("The wall must show every released dataset once")
    margin, gap, columns, tall = 36, 18, 4, 244
    unit = (1280 - 2 * margin - (columns - 1) * gap) / columns
    count = sum(width for width, _ in tiles) // columns
    board = Board(theme, 1280, 150 + count * (tall + gap) + 44, f"{len(tiles)} released datasets at a glance", "", "",
                  f"A wall of small charts, one for each released dataset: {charts.listed([name.lower() for _, (name, *_) in tiles])}.")
    board.text(margin, 70, f"{len(tiles)} datasets, one Kansas", 40, weight=700)
    board.text(margin, 108, "Every tile is drawn from a released table that anyone can download.", 22, colour=theme.muted)
    x, y = margin, 140
    for width, (name, note, paint) in tiles:
        room = width * unit + (width - 1) * gap
        board.box(x, y, room, tall)
        board.text(x + 16, y + 34, name, 21, weight=700)
        board.text(x + 16, y + 59, note, 16.5, colour=theme.muted)
        paint(board, x + 16, y + 76, room - 32, tall - 94)
        x += room + gap
        if x > 1280 - margin - unit / 2:
            x, y = margin, y + tall + gap
    board.text(margin, board.height - 22, "Sources: Census Bureau, USGS, NOAA, USDA, FEMA and the University of Kansas. "
               "Outlines: Census Bureau.", 17, colour=theme.muted)
    board.text(1280 - margin, board.height - 22, "kansasfrontiermatrix.com", 17, weight=600, colour=theme.muted, anchor="end")
    return board


# --- how one number gets here -------------------------------------------------

def one_number(theme: Theme) -> Chart:
    """Follow the Kansas population total from the Census file to a page, with its real checksums."""
    name = "kansas-county-population-estimates"
    record = next(item for item in releases() if f":{name}:" in item["release_id"])
    table = next(item for item in record["artifacts"] if item["artifact_ref"].endswith("county_population_years.csv"))
    capture = json.loads((ROOT / record["evidence_bundle_refs"][0]).read_text(encoding="utf-8"))
    source = capture["sources"][-1]
    checks = json.loads((DATA / "settlements-infrastructure" / name / "v1" / "validation_report.json").read_text(encoding="utf-8"))
    year = checks["years"][1]
    people = commas(charts.population_change_facts()["now"])
    short = lambda digest: digest.removeprefix("sha256:")[:12]
    first, counties, rows = checks["years"][0], checks["counties"], checks["county_rows"]
    complete = charts.claim(counties * (year - first + 1) == rows, "none missing")
    released = date.fromisoformat(record["temporal"]["released_at"][:10])
    steps = (
        ("An agency publishes", f"The {capture['publisher']} posts its yearly county estimates.", source["filename"], f"{source['bytes'] / 1e6:.1f} MB"),
        ("KFM records it", "The file’s fingerprint is saved, so a changed file is caught.", "capture-manifest.json", f"fingerprint {short(source['sha256'])}"),
        ("KFM checks it", f"{counties} counties, {first} to {year}: {commas(rows)} rows, {complete}.", "validation_report.json", "result of every check"),
        ("KFM releases it", f"Released {released:%B} {released.day}, {released.year}, with a record of the exact bytes.", table["artifact_ref"].rsplit("/", 1)[1], f"fingerprint {short(table['digest'])}"),
        ("A page shows it", f"{people} people in {year}, with the source beside the number.", "charts and county pages", "same bytes, same number"),
    )
    board = Board(theme, PAGE, 104 + len(steps) * 86 + 18, "How one number gets here", "", "",
                  f"Five steps for one number, {people} people in Kansas in {year}. "
                  + " ".join(f"{index}. {head}: {text}" for index, (head, text, *_) in enumerate(steps, 1)))
    board.text(30, 50, f"How one number gets here: {people} Kansans", 26, weight=700)
    board.text(30, 78, "Every released dataset goes through the same steps. These file names and fingerprints are real.", 16, colour=theme.muted)
    top, tall, dot = 104, 86, 52
    board.line(dot, top + 30, dot, top + (len(steps) - 1) * tall + 30, theme.series[0], 2)
    for index, (head, text, where, mark) in enumerate(steps):
        y = top + index * tall
        board.box(84, y, PAGE - 114, tall - 14)
        board.dot(dot, y + 36, 16, theme.series[0])
        board.text(dot, y + 41.5, str(index + 1), 16, weight=700, anchor="middle", colour="#FFFFFF" if theme is LIGHT else "#0B1626")
        board.text(104, y + 30, head, 17.5, weight=700)
        board.text(104, y + 54, text, 15.5, colour=theme.muted)
        board.text(PAGE - 50, y + 30, where, 15, weight=600, anchor="end", colour=theme.series[0])
        board.text(PAGE - 50, y + 54, mark, 14.5, anchor="end", colour=theme.muted)
    return board


# --- the parts and how they connect -------------------------------------------

SUITE_PATHS = ("pipelines/", "data/published/", "docs/", "apps/site/source/", "apps/governed-api/", "tools/local_data/", "tools/local_data/intake_studio/")


def suite(theme: Theme) -> Chart:
    facts = totals()
    board = Board(theme, PAGE, 892, "How the parts of KFM fit together", "", "",
                  "Diagram of the KFM suite. Public sources feed the pipelines and the website’s live map layers. Pipelines produce the released datasets. "
                  "Released datasets feed the website, the charts and the guides. On your own computer, optional tools keep a local data store and a private Studio; "
                  "the governed API answers only from snapshots a person approved.")
    blue, brown = theme.series[0], theme.series[1]
    board.text(30, 50, "How the parts fit together", 26, weight=700)
    board.text(30, 78, "Solid lines run today. The dashed line needs a person to approve first.", 16, colour=theme.muted)
    top, tall = 134, 432

    board.box(30, top, 216, tall)
    board.text(48, top + 32, "Public sources", 17.5, weight=700)
    y = top + 66
    for name, what in (("U.S. Census Bureau", "people, homes and jobs"), ("USGS", "rivers, wells, earthquakes"), ("NOAA", "climate and storms"),
                       ("USDA", "crops, cattle and farms"), ("FEMA", "disaster declarations"), ("KU and Newberry Library", "history tables, county lines")):
        board.text(48, y, name, 15, weight=600)
        board.text(48, y + 20, what, 14, colour=theme.muted)
        y += 60

    left, room = 302, 360
    board.box(left, top, room, tall, fill=theme.surface, border=theme.axis)
    board.text(left + 18, top + 32, "This repository", 17.5, weight=700)
    board.text(left + 160, top + 32, "code, data and guides", 14.5, colour=theme.muted)
    rows = (("Pipelines", "Download each source, check it and shape it into tables.", "pipelines/"),
            ("Released datasets", f"{facts['datasets']} datasets with checksums and release records.", "data/published/"),
            ("Guides, charts and wiki", "How it works, how to install it and what the data shows.", "docs/"),
            ("Site copy", "An older copy of the website for your computer.", "apps/site/source/"))
    for index, (heading, text, path) in enumerate(rows):
        y = top + 50 + index * 94
        board.box(left + 16, y, room - 32, 78)
        board.text(left + 32, y + 26, heading, 16, weight=700)
        board.text(left + room - 32, y + 26, path, 13.5, weight=600, colour=blue, anchor="end")
        board.paragraph(left + 32, y + 47, text, 14, room - 64, colour=theme.muted, leading=1.32)

    website = 718
    board.box(website, top, 212, tall)
    board.text(website + 18, top + 32, "Public website", 17.5, weight=700)
    y = board.paragraph(website + 18, top + 54, "kansasfrontiermatrix.com", 14, 190, weight=600, colour=blue) + 18
    for name, what in (("Explorer map", "layers from official services"), ("105 county pages", "drawn from the datasets"),
                       ("Stories, games and labs", "free to use"), ("Sources and terms", "beside each number")):
        board.text(website + 18, y, name, 15, weight=600)
        board.text(website + 18, y + 20, what, 14, colour=theme.muted)
        y += 60
    board.paragraph(website + 18, y + 8, "Kept on its own branch and published by hand.", 14, 178, colour=theme.muted)

    low = 634
    board.box(30, low, PAGE - 60, 200, fill=theme.surface, border=theme.axis)
    board.text(48, low + 32, "On your own computer", 17.5, weight=700)
    board.text(250, low + 32, "optional and private; these stay on this computer", 14.5, colour=theme.muted)
    wide = (PAGE - 60 - 32 - 2 * 28) / 3
    for index, (heading, text, path) in enumerate((
            ("Local data store", "Keeps your downloads and private files outside Git, in ten labelled folders.", "tools/local_data/"),
            ("Private Studio", "Reads photos and PDFs on this computer and holds them for your review.", "tools/local_data/intake_studio/"),
            ("Governed API", "Answers with evidence, or says it cannot, from approved snapshots only.", "apps/governed-api/"))):
        board.card(46 + index * (wide + 28), low + 48, wide, 136, heading, text, path)

    board.arrow([(246, top + 89), (left + 16, top + 89)], blue)
    centre = left + room / 2
    for index in range(2):
        board.arrow([(centre, top + 128 + index * 94), (centre, top + 144 + index * 94)], blue)
    board.arrow([(left + room - 16, top + 183), (website, top + 183)], blue)
    board.arrow([(138, top), (138, top - 22), (website + 106, top - 22), (website + 106, top)], blue)
    board.text(PAGE / 2, top - 27, "live map layers", 14, colour=theme.muted, anchor="middle")
    board.arrow([(138, top + tall), (138, low)], blue)
    board.text(152, (top + tall + low) / 2 + 5, "downloads you choose", 14, colour=theme.muted)
    first, last = 46 + wide / 2, 46 + 2 * (wide + 28) + wide / 2
    board.arrow([(46 + wide + 28, low + 116), (46 + wide, low + 116)], blue)
    board.arrow([(first, low + 184), (first, low + 226), (last, low + 226), (last, low + 184)], brown, dash="7 5")
    board.text(PAGE / 2, low + 231, "approved snapshots", 14, colour=theme.muted, anchor="middle", halo=True)
    return board


# --- install and uninstall ----------------------------------------------------

def paths(theme: Theme) -> Chart:
    """Five ways to use KFM, from nothing to install to the full private workspace."""
    options = (
        ("Just look", "Open the website. It works on a phone and needs no account.", "Nothing to install", "seconds"),
        ("Use the data", "Download a table, or clone the repository and open the CSV files.", "A browser, or Git", "about a minute"),
        ("Run the checks", "Install the Python tools and prove the released files are intact.", "Python 3.11 or newer", "about 5 minutes"),
        ("Run the site copy", "Build the preserved website and open it on your own computer.", "Linux and Node.js 22", "about 5 minutes"),
        ("Keep private files", "Start the Studio to read and hold photos and PDFs locally.", "Linux and Python 3", "about 10 minutes"),
    )
    tall = 78
    board = Board(theme, PAGE, 104 + len(options) * tall + 18, "Five ways to use KFM", "", "",
                  "Five ways to use KFM. " + " ".join(f"{name}: {text} Needs: {needs}. Time: {time}." for name, text, needs, time in options))
    board.text(30, 50, "Pick how far you want to go", 26, weight=700)
    board.text(30, 78, "Each step works by itself. Most people only need the first one.", 16, colour=theme.muted)
    ramp = theme.ramps["river"]
    for index, (name, text, needs, time) in enumerate(options):
        y = 104 + index * tall
        board.box(30, y, PAGE - 60, tall - 12)
        board.path(f"M31 {num(y + 12)}Q31 {num(y + 1)} 42 {num(y + 1)}V{num(y + tall - 13)}Q31 {num(y + tall - 13)} 31 {num(y + tall - 24)}Z",
                   fill=ramp[index + 2])
        board.text(62, y + 28, name, 17.5, weight=700)
        board.text(62, y + 51, text, 15.5, colour=theme.muted)
        board.text(PAGE - 210, y + 28, needs, 15.5, weight=600)
        board.text(PAGE - 210, y + 51, time, 15, colour=theme.muted)
    return board


def uninstall(theme: Theme) -> Chart:
    groups: Iterable[tuple[str, str, tuple[str, ...]]] = (
        ("Removed", "Installed files inside the repository folder. All can be rebuilt.",
         ("Python tools (.venv)", "Node packages (node_modules)", "Website builds (dist)", "Test and build caches", "The commit check, if added")),
        ("Kept until you ask", "Your own files and settings. Each has its own option.",
         ("Private Studio files, accounts", "Studio settings and logs", "The local data store", "Data saved by the site copy", "Background services")),
        ("Never touched", "The uninstaller has no option for these.",
         ("Tracked files and your edits", "Git history and branches", "Python, Node.js and Git", "Shared download caches", "Your .env settings files")),
    )
    board = Board(theme, PAGE, 384, "What uninstalling removes and keeps", "", "",
                  " ".join(f"{name}: {text} {', '.join(items)}." for name, text, items in groups))
    board.text(30, 50, "What uninstalling removes, and what it keeps", 26, weight=700)
    board.text(30, 78, "The first run only lists what it would remove. Nothing is deleted until you add --yes.", 16, colour=theme.muted)
    gap, width = 18, (PAGE - 60 - 2 * 18) / 3
    for index, (name, text, items) in enumerate(groups):
        x, y, tall = 30 + index * (width + gap), 104, 252
        board.box(x, y, width, tall, dash="6 5" if index == 1 else None, border=theme.axis)
        board.text(x + 20, y + 34, name, 19, weight=700)
        board.paragraph(x + 20, y + 59, text, 15, width - 38, colour=theme.muted)
        line = y + 116
        for item in items:
            board.dot(x + 25, line - 5, 3.5, theme.series[(1, 0, 2)[index]], ring=False)
            board.text(x + 38, line, item, 15.5)
            line += 28
    return board


# --- stripes ------------------------------------------------------------------

def stripes(theme: Theme) -> Chart:
    """A narrow band to close a page with: the climate record, one stripe for each year."""
    years = list(charts.warmth()["state"])
    words = "Kansas temperature, one stripe for each year. Blue ran cooler than average, red ran warmer."
    board = Board(theme, PAGE, 104, "Kansas temperature stripes", "", "",
                  f"{words} The band starts in {years[0]} and ends in {years[-1]}, and most of the red is on the right.")
    _stripes(board, 30, 22, PAGE - 60, 44)
    board.text(30, 87, str(years[0]), 14.5, colour=theme.muted)
    board.text(PAGE / 2, 87, words, 14.5, colour=theme.muted, anchor="middle")
    board.text(PAGE - 30, 87, str(years[-1]), 14.5, colour=theme.muted, anchor="end")
    return board


PICTURES: tuple[Picture, ...] = (
    Picture("hero", hero),
    Picture("numbers", numbers),
    Picture("wall", wall),
    Picture("one-number", one_number),
    Picture("suite", suite),
    Picture("paths", paths),
    Picture("uninstall", uninstall),
    Picture("stripes", stripes),
)
