"""The charts in the KFM data gallery, one function each.

Every number in a title, label or caption is worked out here from the released
tables in ``data/published/``. Nothing is typed in by hand, filled in between
points or smoothed, so a chart can only say what the released files say.
"""
from __future__ import annotations

import csv
import json
import math
import statistics
from collections import Counter, defaultdict
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Callable

from gallery_svg import (
    Chart, Kansas, MapFrame, Theme, bar_path, bucket, commas, compact, num, polyline, text_width,
)

ROOT = Path(__file__).resolve().parents[3]
DATA = ROOT / "data" / "published"
CENSUS_LINES = "County outlines: U.S. Census Bureau."

SETTLEMENTS = "settlements-infrastructure"
SHORT_RIVER = {
    "ARKANSAS R AT SYRACUSE, KS": "Arkansas R. at Syracuse",
    "ARKANSAS R AT GARDEN CITY, KS": "Arkansas R. at Garden City",
    "PAWNEE R AT ROZEL, KS": "Pawnee R. at Rozel",
    "ARKANSAS R AT GREAT BEND, KS": "Arkansas R. at Great Bend",
    "SMOKY HILL R AT ELKADER, KS": "Smoky Hill R. at Elkader",
    "SMOKY HILL R AT ELLSWORTH, KS": "Smoky Hill R. at Ellsworth",
    "SALINE R AT TESCOTT, KS": "Saline R. at Tescott",
    "SOLOMON R AT NILES, KS": "Solomon R. at Niles",
    "REPUBLICAN R AT CLAY CENTER, KS": "Republican R. at Clay Center",
    "ARKANSAS R AT WICHITA, KS": "Arkansas R. at Wichita",
    "ARKANSAS R AT ARKANSAS CITY, KS": "Arkansas R. at Arkansas City",
    "WALNUT R AT WINFIELD, KS": "Walnut R. at Winfield",
    "KANSAS R AT WAMEGO, KS": "Kansas R. at Wamego",
    "KANSAS R AT TOPEKA, KS": "Kansas R. at Topeka",
    "NEOSHO R NR IOLA, KS": "Neosho R. near Iola",
    "MARAIS DES CYGNES R NR OTTAWA, KS": "Marais des Cygnes near Ottawa",
    "KANSAS R AT DESOTO, KS": "Kansas R. at De Soto",
}


@lru_cache(maxsize=1)
def current_releases() -> tuple[tuple[Path, dict], ...]:
    """The newest release record of every dataset, in folder order. An older version stays on file but is not shown."""
    newest: dict[str, tuple[int, Path, dict]] = {}
    for path in sorted((ROOT / "release" / "manifests").glob("*/*.published.json")):
        record = json.loads(path.read_text(encoding="utf-8"))
        _, _, dataset, version = record["release_id"].split(":")
        number = int(version.removeprefix("v"))
        if dataset not in newest or number > newest[dataset][0]:
            newest[dataset] = (number, path, record)
    return tuple((path, record) for _, path, record in newest.values())


@lru_cache(maxsize=None)
def rows(path: str) -> tuple[dict[str, str], ...]:
    with (DATA / path).open(encoding="utf-8", newline="") as handle:
        return tuple(csv.DictReader(handle))


@lru_cache(maxsize=1)
def kansas() -> Kansas:
    return Kansas(Path(__file__).with_name("kansas_county_outline.json"))


@dataclass(frozen=True)
class Entry:
    slug: str
    section: str
    dataset: str
    draw: Callable[[Theme], Chart]
    caption: Callable[[], str]


def signed(value: float, digits: int = 0) -> str:
    return f"{'+' if value > 0 else '−' if value < 0 else ''}{abs(value):.{digits}f}"


def claim(holds: bool, words: str) -> str:
    """Return the words only while the numbers still support them."""
    if not holds:
        raise ValueError(f"The data no longer supports this wording: {words}")
    return words


def map_chart(theme: Theme, title: str, subtitle: str, source: str, description: str,
              width: int = 900, height: int = 640, below: int = 0) -> tuple[Chart, MapFrame]:
    """A chart whose plot is one map of Kansas; ``below`` leaves room for labels under the state."""
    chart = Chart(theme, width, height, title, subtitle, f"{source} {CENSUS_LINES}", description)
    top = chart.top + 46
    map_width = min(width - 2 * chart.margin, (chart.bottom - below - top) / kansas().height * kansas().width)
    return chart, MapFrame(chart, kansas(), (width - map_width) / 2, top, map_width)


def label_county(chart: Chart, frame: MapFrame, fips: str, value: str, fill: str, size: float = 12.5) -> None:
    """Write a county's name and value inside its own shape."""
    x, y = frame.centre(fips)
    colour = "#0B1626" if luminous(fill) else "#FFFFFF"
    chart.text(x, y - 1, kansas().names[fips], size, anchor="middle", weight=600, colour=colour)
    chart.text(x, y + 13, value, size, anchor="middle", colour=colour)


def corner_callout(chart: Chart, frame: MapFrame, fips: str, value: str) -> None:
    """Name a county near Kansas City from the empty corner across the Missouri River."""
    right = chart.width - chart.margin
    frame.callout(fips, kansas().names[fips], value, right, frame.y + 12, elbow=(right - 20, frame.y + 36))


def in_words(count: int) -> str:
    """Small counts as words, for the middle of a sentence."""
    return ("no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine")[count] if count < 10 else commas(count)


def listed(words: list[str]) -> str:
    return f"{', '.join(words[:-1])} and {words[-1]}"


def luminous(colour: str) -> bool:
    """True when near-black text reads better than white on this fill."""
    red, green, blue = (int(colour[i:i + 2], 16) / 255 for i in (1, 3, 5))
    linear = [value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4 for value in (red, green, blue)]
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2] > 0.2


# Each colouring returns the fill of every county, the steps of its legend and the class breaks.
Colouring = tuple[dict[str, str], list[str], list[float]]


def shade(values: dict[str, float], edges: list[float], colours: list[str]) -> Colouring:
    return {fips: colours[bucket(value, edges)] for fips, value in values.items()}, colours, edges


# --- people -----------------------------------------------------------------

def population() -> dict[str, dict[int, int]]:
    table: dict[str, dict[int, int]] = defaultdict(dict)
    for row in rows(f"{SETTLEMENTS}/kansas-county-population-estimates/v1/county_population_years.csv"):
        table[row["county_fips"]][int(row["year"])] = int(row["population"])
    return table


def population_change_facts() -> dict:
    table = population()
    first, last = min(min(v) for v in table.values()), max(max(v) for v in table.values())
    change = {fips: years[last] / years[first] - 1 for fips, years in table.items()}
    return {"first": first, "last": last, "change": change,
            "fewer": sum(value < 0 for value in change.values()),
            "state": sum(y[last] for y in table.values()) / sum(y[first] for y in table.values()) - 1,
            "now": sum(y[last] for y in table.values())}


def population_colours(theme: Theme) -> Colouring:
    low, high = theme.ramps["prairie"], theme.ramps["river"]
    return shade(population_change_facts()["change"], [-0.40, -0.25, -0.10, 0, 0.10, 0.25, 0.50],
                 [low[6], low[4], low[2], low[1], high[1], high[2], high[4], high[6]])


def population_change(theme: Theme) -> Chart:
    facts = population_change_facts()
    change, names = facts["change"], kansas().names
    ranked = sorted(change, key=change.get)
    fills, colours, _ = population_colours(theme)
    chart, frame = map_chart(
        theme,
        f"{facts['fewer']} of {len(change)} counties have fewer people than in {facts['first']}",
        f"Change in county population, {facts['first']} to {facts['last']}. "
        f"Kansas as a whole grew {facts['state'] * 100:.0f}% to {commas(facts['now'])}.",
        "Source: U.S. Census Bureau counts and yearly estimates, KFM dataset kansas-county-population-estimates v1.",
        f"Map of Kansas counties coloured by population change from {facts['first']} to {facts['last']}. "
        f"{facts['fewer']} of {len(change)} counties lost people. The fastest growth was in "
        f"{listed([names[fips] for fips in reversed(ranked[-5:])])}; the largest losses were in {listed([names[fips] for fips in ranked[:5]])}.",
    )
    frame.fill(fills)
    chart.steps_legend(chart.margin, chart.top + 2, colours,
                       ["−40%", "−25%", "−10%", "0", "+10%", "+25%", "+50%"], swatch=58)
    bottom, top = ranked[0], ranked[-1]
    label_county(chart, frame, bottom, f"{signed(change[bottom] * 100)}%", fills[bottom])
    corner_callout(chart, frame, top, f"{signed(change[top] * 100)}%")
    return chart


def population_change_caption() -> str:
    facts = population_change_facts()
    change, names = facts["change"], kansas().names
    ranked = sorted(change, key=change.get)
    return (f"Kansas grew {facts['state'] * 100:.0f}% between {facts['first']} and {facts['last']}, but "
            f"{facts['fewer']} of 105 counties shrank. {names[ranked[-1]]} County {claim(change[ranked[-1]] > 1, 'more than doubled')} "
            f"({signed(change[ranked[-1]] * 100)}%); {names[ranked[0]]} County lost {claim(-0.5 < change[ranked[0]] < -0.44, 'almost half its people')} "
            f"({signed(change[ranked[0]] * 100)}%).")


def census_history() -> dict[str, dict[int, int]]:
    table: dict[str, dict[int, int]] = defaultdict(dict)
    for row in rows(f"{SETTLEMENTS}/kansas-county-history/v2/county_population.csv"):
        if row["population"]:
            table[row["fips"]][int(row["year"])] = int(row["population"])
    return table


def peak_years() -> dict[str, int]:
    return {fips: max(years, key=lambda year: (years[year], year)) for fips, years in census_history().items()}


def peak_colours(theme: Theme) -> Colouring:
    ramp = theme.ramps["prairie"]
    return shade(peak_years(), [1900, 1920, 1940, 1980, 2020],
                 [ramp[6], ramp[5], ramp[3], ramp[2], ramp[1], theme.series[0]])


def peak_decade(theme: Theme) -> Chart:
    peaks = peak_years()
    early = sum(year <= 1930 for year in peaks.values())
    latest = sum(year == 2020 for year in peaks.values())
    fills, colours, _ = peak_colours(theme)
    chart, frame = map_chart(
        theme,
        f"{early} of 105 counties peaked by 1930",
        f"The census year when each county had its most people, 1860 to 2020. Only {latest} were at their highest in 2020.",
        "Source: federal census counts from the KU Kansas Statistical Abstract, KFM dataset kansas-county-history v2.",
        f"Map of Kansas counties by the census year of peak population. {early} of 105 peaked in 1930 or earlier; {latest} peaked in 2020.",
    )
    frame.fill(fills)
    chart.steps_legend(chart.margin, chart.top + 2, colours,
                       ["1890", "1900–10", "1920–30", "1940–70", "1980–2010", "2020"],
                       swatch=84, edge_labels=False)
    return chart


def peak_decade_caption() -> str:
    peaks = Counter(peak_years().values())
    early = sum(count for year, count in peaks.items() if year <= 1930)
    return (f"{early} of 105 counties had their highest census count in 1930 or earlier, and {peaks[1890]} of them "
            f"as far back as 1890. {peaks[2020]} were still setting new highs in 2020.")


def ages() -> dict[int, dict[str, int]]:
    table: dict[int, dict[str, int]] = defaultdict(dict)
    for row in rows(f"{SETTLEMENTS}/kansas-county-age/v1/kansas_age_sex_years.csv"):
        table[int(row["year"])][row["age_group"]] = int(row["male"]) + int(row["female"])
    return table


def older_share(table: dict[str, int]) -> float:
    older = sum(count for group, count in table.items() if int(group.split("-")[0].rstrip("+")) >= 65)
    return older / sum(table.values())


def age_shift(theme: Theme) -> Chart:
    table = ages()
    first, last = min(table), max(table)
    before, after = older_share(table[first]), older_share(table[last])
    groups = list(table[first])
    peak = max(range(8), key=lambda index: table[first][groups[index]])
    later = peak + (last - first) // 5
    chart = Chart(
        theme, 900, 640, "Kansas is getting older",
        f"People in each five-year age group. Those 65 and over went from {before * 100:.1f}% of Kansans to {after * 100:.1f}%.",
        "Source: U.S. Census Bureau estimates by age and sex, KFM dataset kansas-county-age v1.",
        f"Two lines of population by five-year age group. In {first} the largest group under 40 was {spoken(groups[peak])}; "
        f"by {last} that generation was {spoken(groups[later])}. People 65 and over rose from {before * 100:.1f}% to {after * 100:.1f}% of Kansans.",
    )
    left, right, top, bottom = 84, 868, chart.top + 34, chart.bottom - 34
    high = 250_000
    step = (right - left) / (len(groups) - 1)
    y = lambda value: bottom - value / high * (bottom - top)
    for tick in range(0, high + 1, 50_000):
        chart.line(left, y(tick), right, y(tick), theme.axis if tick == 0 else None)
        chart.text(left - 12, y(tick) + 5, compact(tick) if tick else "0", 13, anchor="end", colour=theme.muted)
    for index, group in enumerate(groups):
        if index % 2 == 0 and index < len(groups) - 2 or index == len(groups) - 1:
            chart.text(left + index * step, bottom + 22, group.replace("-", "–"), 13, colour=theme.muted,
                       anchor="end" if index == len(groups) - 1 else "middle")
    lines = {year: [(left + index * step, y(table[year][group])) for index, group in enumerate(groups)] for year in (first, last)}
    chart.path(polyline(lines[last]) + f"L{num(right)} {num(bottom)}L{num(left)} {num(bottom)}Z", fill=theme.series[0], opacity=0.12)
    for year, colour in ((first, theme.series[1]), (last, theme.series[0])):
        chart.path(polyline(lines[year]), stroke=colour, width=2.5)
    for year, index, words in ((first, peak, f"{spoken(groups[peak])} in {first}"),
                               (last, later, f"the same generation, {last - first} years on")):
        x, py = lines[year][index]
        chart.dot(x, py, 5.5, theme.series[1] if year == first else theme.series[0])
        chart.text(x, py - 15, words, 15, weight=700, anchor="middle", halo=True)
    chart.key(left, chart.top + 12, [(theme.series[1], str(first)), (theme.series[0], str(last))])
    return chart


def spoken(group: str) -> str:
    return f"{group.rstrip('+')} and over" if group.endswith("+") else group.replace("-", " to ")


def age_shift_caption() -> str:
    table = ages()
    first, last = min(table), max(table)
    summary = rows(f"{SETTLEMENTS}/kansas-county-age/v1/county_age_summary_years.csv")
    flips = {year: sum(int(row["age_65_plus"]) > int(row["under_20"]) for row in summary if row["year"] == str(year))
             for year in (first, last)}
    return (f"People 65 and over went from {older_share(table[first]) * 100:.1f}% of Kansas in {first} to "
            f"{older_share(table[last]) * 100:.1f}% in {last}. They now outnumber everyone under 20 in "
            f"{flips[last]} counties, up from {flips[first]}.")


def places() -> tuple[list[dict[str, str]], dict[str, int]]:
    table = rows(f"{SETTLEMENTS}/kansas-places/v1/places.csv")
    counts = {row["place_id"]: int(row["population"])
              for row in rows(f"{SETTLEMENTS}/kansas-places/v1/place_population.csv") if row["year"] == "2020"}
    return list(table), counts


def draw_towns(chart: Chart, frame: MapFrame, size: float = 1) -> dict[str, tuple[float, float, float]]:
    """Counted places as dots with area in step with population. Returns where each one landed."""
    table, counts = places()
    spots = {}
    for row in table:
        if row["place_id"] in counts and row["latitude"]:
            x, y = frame.at(float(row["longitude"]), float(row["latitude"]))
            spots[row["name"]] = (max(1.7, math.sqrt(counts[row["place_id"]]) / 15) * size, x, y)
    for radius, x, y in sorted(spots.values(), reverse=True):
        ring = f' stroke="{chart.theme.surface}" stroke-width="{num(max(size, 0.6))}"' if radius > 4 * size else ""
        chart.add(f'<circle cx="{num(x)}" cy="{num(y)}" r="{num(radius)}" fill="{chart.theme.series[0]}" fill-opacity=".88"{ring}/>')
    return spots


def towns(theme: Theme) -> Chart:
    table, counts = places()
    small = sum(count < 500 for count in counts.values())
    gone = [row for row in table if row["place_id"] not in counts and row["latitude"]]
    chart, frame = map_chart(
        theme,
        f"{small} of {len(counts)} Kansas towns have fewer than 500 people",
        "Every city and census-designated place counted in 2020, sized by population.",
        "Source: U.S. Census Bureau, USGS place names and KU town tables, KFM dataset kansas-places v1.",
        f"Dot map of {len(counts)} Kansas cities and census-designated places sized by 2020 population, plus {len(gone)} historical places. "
        f"{small} have fewer than 500 people; the median is {statistics.median(counts.values()):.0f}.",
    )
    frame.fill({fips: theme.raised for fips in kansas().rings}, gap=1)
    frame.borders(theme.grid, 1)
    frame.outline(theme.axis)
    for row in gone:
        x, y = frame.at(float(row["longitude"]), float(row["latitude"]))
        chart.add(f'<circle cx="{num(x)}" cy="{num(y)}" r="3.4" fill="none" stroke="{theme.series[1]}" stroke-width="1.6"/>')
    spots = draw_towns(chart, frame)
    for name, side in (("Wichita", "left"), ("Topeka", "below"), ("Manhattan", "above"), ("Overland Park", "below"),
                       ("Salina", "right"), ("Hays", "above"), ("Dodge City", "above"), ("Garden City", "above"),
                       ("Goodland", "above"), ("Pittsburg", "left"), ("Liberal", "above"), ("Emporia", "below")):
        radius, x, y = spots[name]
        if side in ("above", "below"):
            shift = -radius - 6 if side == "above" else radius + 17
            half = text_width(name, 13.5, bold=True) / 2
            chart.text(min(x, chart.width - chart.margin - half), y + shift, name, 13.5, weight=600, anchor="middle", halo=True)
        else:
            shift = radius + 6 if side == "right" else -radius - 6
            chart.text(x + shift, y + 5, name, 13.5, weight=600, anchor="start" if side == "right" else "end", halo=True)
    x = chart.margin
    for value in (500, 10_000, 100_000):
        radius = max(1.7, math.sqrt(value) / 15)
        chart.dot(x + radius, chart.top + 18, radius, theme.series[0], ring=False)
        chart.text(x + 2 * radius + 8, chart.top + 23, commas(value), 13.5, colour=theme.muted)
        x += 2 * radius + 8 + text_width(commas(value), 13.5) + 22
    chart.add(f'<circle cx="{num(x + 4)}" cy="{num(chart.top + 18)}" r="3.4" fill="none" stroke="{theme.series[1]}" stroke-width="1.6"/>')
    chart.text(x + 14, chart.top + 23, f"historical town or post ({len(gone)})", 13.5, colour=theme.muted)
    return chart


def towns_caption() -> str:
    table, counts = places()
    small = sum(count < 500 for count in counts.values())
    return (f"{len(counts)} cities and census-designated places were counted in 2020. {small} have fewer than 500 people, "
            f"and half have {statistics.median(counts.values()):.0f} or fewer. {len(table) - len(counts)} more places in the "
            "dataset are historical towns, military posts or places no longer counted.")


# --- work and money ---------------------------------------------------------

def income_latest() -> tuple[int, dict[str, int], int]:
    table = rows(f"{SETTLEMENTS}/kansas-county-income/v1/county_income_years.csv")
    year = max(int(row["year"]) for row in table)
    county = {row["county_fips"]: int(row["median_household_income"]) for row in table if int(row["year"]) == year}
    state = next(int(row["median_household_income"]) for row in
                 rows(f"{SETTLEMENTS}/kansas-county-income/v1/kansas_income_years.csv") if int(row["year"]) == year)
    return year, county, state


def income_colours(theme: Theme) -> Colouring:
    return shade(income_latest()[1], [57_500, 62_500, 67_500, 75_000, 90_000], theme.ramp("cottonwood", 6))


def income_map(theme: Theme) -> Chart:
    year, county, state = income_latest()
    ranked = sorted(county, key=county.get)
    low, top = ranked[0], ranked[-1]
    names = kansas().names
    ratio = county[top] / county[low]
    fills, colours, _ = income_colours(theme)
    chart, frame = map_chart(
        theme,
        f"{names[top]} County’s typical income is {claim(1.95 <= ratio < 2.1, 'twice')} {names[low]}’s",
        f"Median household income by county, {year}. Kansas as a whole: ${commas(state)}.",
        "Source: U.S. Census Bureau small-area estimates (each has a margin of error), KFM dataset kansas-county-income v1.",
        f"Map of median household income by Kansas county in {year}, from ${commas(county[low])} in {names[low]} County "
        f"to ${commas(county[top])} in {names[top]} County.",
        height=660, below=36,
    )
    frame.fill(fills)
    chart.steps_legend(chart.margin, chart.top + 2, colours, ["$57.5K", "$62.5K", "$67.5K", "$75K", "$90K"], swatch=72)
    corner_callout(chart, frame, top, f"${commas(county[top])}")
    x, _ = frame.centre(low)
    edge = frame.y + frame.height
    frame.callout(low, names[low], f"${commas(county[low])}", x, edge + 18, anchor="middle", elbow=(x, edge + 5))
    return chart


def income_map_caption() -> str:
    year, county, state = income_latest()
    ranked = sorted(county, key=county.get)
    names = kansas().names
    return (f"In {year} the median household income was ${commas(state)} statewide, from ${commas(county[ranked[0]])} in "
            f"{names[ranked[0]]} County to ${commas(county[ranked[-1]])} in {names[ranked[-1]]} County. "
            "Every figure in the dataset keeps its published margin of error.")


def insurance() -> tuple[dict[str, dict[int, float]], dict[int, float]]:
    county: dict[str, dict[int, float]] = defaultdict(dict)
    for row in rows(f"{SETTLEMENTS}/kansas-county-health-insurance/v1/county_insurance_years.csv"):
        if row["age_group"] == "under_65" and row["income_group"] == "all_incomes" and row["percent_uninsured"]:
            county[row["county_fips"]][int(row["year"])] = float(row["percent_uninsured"])
    return county, county.pop("20000")


def uninsured(theme: Theme) -> Chart:
    county, state = insurance()
    first, last = min(state), max(state)
    top_year = max(state, key=state.get)
    latest = {fips: years[last] for fips, years in county.items() if last in years}
    chart = Chart(
        theme, 900, 640,
        f"Fewer Kansans go without health insurance than in {top_year}",
        "Share of people under 65 with no health insurance. The bold line is Kansas, each thin line one county.",
        "Source: U.S. Census Bureau small-area health insurance estimates, KFM dataset kansas-county-health-insurance v1.",
        f"Line chart of the uninsured share under 65. Kansas peaked at {state[top_year]}% in {top_year} and was {state[last]}% in {last}. 105 thin lines show the counties, from {min(latest.values())}% to {max(latest.values())}% in {last}.",
    )
    left, right, top, bottom = 72, 758, chart.top + 14, chart.bottom - 32
    high = 30
    x = lambda year: left + (year - first) / (last - first) * (right - left)
    y = lambda value: bottom - value / high * (bottom - top)
    for tick in range(0, high + 1, 5):
        chart.line(left, y(tick), right, y(tick), theme.axis if tick == 0 else None)
        chart.text(left - 12, y(tick) + 5, f"{tick}%", 13, anchor="end", colour=theme.muted)
    for year in range(first, last + 1, 4):
        chart.text(x(year), bottom + 22, str(year), 13, anchor="middle", colour=theme.muted)
    quiet = "".join(polyline([(x(year), y(years[year])) for year in sorted(years)]) for years in county.values())
    chart.path(quiet, stroke=theme.muted, width=1, opacity=0.28)
    chart.path(polyline([(x(year), y(state[year])) for year in sorted(state)]), stroke=theme.series[0], width=3.5)
    for year, anchor, dy in ((top_year, "middle", -14), (last, "start", 5)):
        chart.dot(x(year), y(state[year]), 5.5, theme.series[0])
        chart.text(x(year) + (12 if anchor == "start" else 0), y(state[year]) + dy, f"{state[year]}%", 16, weight=700, anchor=anchor, halo=True)
    chart.text(x(last) + 12, y(state[last]) + 23, "Kansas", 13.5, colour=theme.muted)
    ranked = sorted(latest, key=latest.get)
    for fips, shift in ((ranked[-1], -4), (ranked[0], 9)):
        chart.text(x(last) + 12, y(latest[fips]) + shift, f"{kansas().names[fips]} {latest[fips]}%", 13, colour=theme.muted, halo=True)
    return chart


def uninsured_caption() -> str:
    county, state = insurance()
    last, top_year = max(state), max(state, key=state.get)
    latest = {fips: years[last] for fips, years in county.items() if last in years}
    ranked = sorted(latest, key=latest.get)
    names = kansas().names
    return (f"The uninsured share under 65 fell from {state[top_year]}% in {top_year} to {state[last]}% in {last}. "
            f"In {last} it ran from {latest[ranked[0]]}% in {names[ranked[0]]} County to {latest[ranked[-1]]}% in "
            f"{names[ranked[-1]]} County.")


SECTOR_NAMES = {
    "62": "Health care and social help", "31": "Manufacturing", "44": "Retail", "72": "Hotels and restaurants",
    "23": "Construction", "48": "Transport and warehousing", "54": "Professional and technical",
    "42": "Wholesale", "52": "Finance and insurance", "56": "Office and building support", "81": "Other services",
    "51": "Information", "55": "Company head offices", "61": "Private education", "71": "Arts and recreation",
    "53": "Real estate and rental", "22": "Utilities", "21": "Mining, oil and gas", "11": "Farm and forest services",
    "99": "Not classified",
}


def sector_jobs() -> tuple[int, dict[str, int], int]:
    table = rows(f"{SETTLEMENTS}/kansas-county-jobs/v1/county_sector_years.csv")
    year = max(int(row["year"]) for row in table)
    totals: Counter = Counter()
    for row in table:
        if int(row["year"]) == year and row["employees"]:
            totals[row["naics"]] += int(row["employees"])
    return year, {code: count for code, count in totals.items() if code != "total"}, totals["total"]


def jobs(theme: Theme) -> Chart:
    year, sectors, total = sector_jobs()
    ranked = [code for code in sorted(sectors, key=sectors.get, reverse=True)][:13]
    leader = SECTOR_NAMES[ranked[0]]
    chart = Chart(
        theme, 900, 640,
        f"{leader.split(' and ')[0]} is the biggest private employer in Kansas",
        f"Private-sector jobs by industry, March {year}, thirteen largest of twenty. {commas(total)} jobs in all.",
        "Source: U.S. Census Bureau County Business Patterns, KFM dataset kansas-county-jobs v1. Leaves out farm work, railroads, most government jobs and the self-employed.",
        f"Horizontal bars of Kansas private-sector jobs by industry in {year}. {leader} leads with {commas(sectors[ranked[0]])}, then {SECTOR_NAMES[ranked[1]]} with {commas(sectors[ranked[1]])}.",
    )
    left, right = 250, 800
    band = (chart.bottom - chart.top - 8) / len(ranked)
    longest = sectors[ranked[0]]
    for index, code in enumerate(ranked):
        y = chart.top + 6 + index * band
        width = sectors[code] / longest * (right - left)
        chart.text(left - 14, y + band / 2 + 4, SECTOR_NAMES[code], 14.5, anchor="end")
        chart.path(bar_path(left, y + (band - 18) / 2, width, 18, "r"), fill=theme.series[0])
        chart.text(left + width + 10, y + band / 2 + 4, commas(sectors[code]), 14, colour=theme.muted)
    chart.line(left, chart.top + 4, left, chart.top + 8 + band * len(ranked), theme.axis)
    return chart


def jobs_caption() -> str:
    year, sectors, total = sector_jobs()
    ranked = sorted(sectors, key=sectors.get, reverse=True)
    table = rows(f"{SETTLEMENTS}/kansas-county-jobs/v1/county_sector_years.csv")
    first = min(int(row["year"]) for row in table)
    counts: dict[int, dict[str, int]] = defaultdict(dict)
    for row in table:
        if row["naics"] == "total" and int(row["year"]) in (first, year) and row["employees"]:
            counts[int(row["year"])][row["county_fips"]] = int(row["employees"])
    fewer = sum(counts[year][fips] < counts[first][fips] for fips in counts[year] if fips in counts[first])
    return (f"Of {commas(total)} private-sector jobs in {year}, {sectors[ranked[0]] / total * 100:.0f}% were in "
            f"{SECTOR_NAMES[ranked[0]].lower()} and {sectors[ranked[1]] / total * 100:.0f}% in {SECTOR_NAMES[ranked[1]].lower()}. "
            f"The state had more jobs than in {first}, but {fewer} of 105 counties had fewer.")


def permits() -> dict[int, tuple[int, int, int]]:
    table: dict[int, list[int]] = defaultdict(lambda: [0, 0, 0])
    for row in rows(f"{SETTLEMENTS}/kansas-county-housing-permits/v1/county_permit_years.csv"):
        year = table[int(row["year"])]
        year[0] += int(row["units_1"] or 0)
        year[1] += int(row["units_2"] or 0) + int(row["units_3_4"] or 0)
        year[2] += int(row["units_5_plus"] or 0)
    return {year: tuple(values) for year, values in sorted(table.items())}


def homes(theme: Theme) -> Chart:
    table = permits()
    totals = {year: sum(values) for year, values in table.items()}
    peak, low, last = max(totals, key=totals.get), min(totals, key=totals.get), max(totals)
    chart = Chart(
        theme, 900, 640,
        f"Home building never returned to its {peak} high",
        f"New homes given building permits each year, {min(totals)} to {last}. {commas(sum(totals.values()))} in all.",
        "Source: U.S. Census Bureau Building Permits Survey, KFM dataset kansas-county-housing-permits v1. Places without permit systems are not counted.",
        f"Stacked columns of homes permitted per year by building type. The high was {commas(totals[peak])} in {peak}, the low {commas(totals[low])} in {low}, and {commas(totals[last])} in {last}.",
    )
    left, right, top, bottom = 78, 868, chart.top + 56, chart.bottom - 30
    high = 16_000
    slot = (right - left) / len(totals)
    width = slot - 5
    y = lambda value: bottom - value / high * (bottom - top)
    for tick in range(0, high + 1, 4000):
        chart.line(left, y(tick), right, y(tick), theme.axis if tick == 0 else None)
        chart.text(left - 12, y(tick) + 5, compact(tick) if tick else "0", 13, anchor="end", colour=theme.muted)
    names = ("One-family houses", "Two to four homes", "Five or more homes")
    colours = (theme.series[0], theme.series[2], theme.series[1])
    data = ["", "", ""]
    for index, (year, values) in enumerate(table.items()):
        x = left + index * slot + 2.5
        base = 0
        for part, value in enumerate(values):
            bar_top, bar_bottom = y(base + value), y(base)
            gap = 1 if base else 0
            is_last = part == 2
            depth = bar_bottom - bar_top - gap - (1 if not is_last else 0)
            if depth > 0.4:
                if is_last:
                    data[part] += bar_path(x, bar_top, width, depth, "u", 3)
                else:
                    data[part] += f"M{num(x)} {num(bar_top + 1)}h{num(width)}v{num(depth)}h{num(-width)}z"
            base += value
        if year % 5 == 0:
            chart.text(x + width / 2, bottom + 22, str(year), 13, anchor="middle", colour=theme.muted)
    for colour, path in zip(colours, data):
        chart.path(path, fill=colour)
    for year in (peak, low, last):
        x = left + (list(totals).index(year) + 0.5) * slot
        if year == low:
            neighbours = max(totals.get(near, 0) for near in range(year - 2, year + 3))
            chart.line(x, y(totals[year]) - 4, x, y(neighbours) - 8, theme.ink, 1.2)
            chart.text(x, y(neighbours) - 15, f"{commas(totals[year])} in {year}", 15, weight=700, anchor="middle", halo=True)
        elif year == last:
            chart.text(x + width / 2, y(totals[year]) - 9, commas(totals[year]), 15, weight=700, anchor="end", halo=True)
        else:
            chart.text(x, y(high) - 8, f"{commas(totals[year])} in {year}", 15, weight=700, anchor="middle", halo=True)
    chart.key(left, chart.top + 12, zip(colours, names))
    return chart


def homes_caption() -> str:
    totals = {year: sum(values) for year, values in permits().items()}
    peak, low, last = max(totals, key=totals.get), min(totals, key=totals.get), max(totals)
    return (f"Kansas issued permits for {commas(totals[peak])} homes in {peak}, {commas(totals[low])} in {low} and "
            f"{commas(totals[last])} in {last}. The dataset has every reporting county and the size of each building.")


# --- water ------------------------------------------------------------------

@lru_cache(maxsize=1)
def drainage() -> dict:
    table = rows("hydrology/kansas-watersheds/v1/watersheds.csv")
    down = {row["huc12"]: row["to_huc12"] for row in table}
    area = {row["huc12"]: float(row["area_sqkm"]) for row in table}
    ups: dict[str, list[str]] = defaultdict(list)
    for code, target in down.items():
        if target in down and target != code:
            ups[target].append(code)
    totals: dict[str, float] = {}

    def upstream(code: str) -> float:
        stack = [(code, False)]
        open_codes = set()
        while stack:
            current, ready = stack.pop()
            if current in totals:
                continue
            if ready:
                totals[current] = area[current] + sum(totals.get(child, 0) for child in ups[current])
                continue
            if current in open_codes:
                continue
            open_codes.add(current)
            stack.append((current, True))
            stack.extend((child, False) for child in ups[current])
        return totals[code]

    for code in down:
        upstream(code)
    inside: Counter = Counter()
    for row in table:
        if row["county_fips"]:
            inside[row["huc12"][:2]] += float(row["area_sqkm"])
    return {"table": table, "down": down, "totals": totals, "inside": inside,
            "points": {row["huc12"]: (float(row["label_longitude"]), float(row["label_latitude"])) for row in table}}


RIVER_LABELS = (
    ("Republican", -98.62, 40.06, "middle"), ("Solomon", -99.05, 39.50, "middle"),
    ("Saline", -99.55, 39.10, "middle"), ("Smoky Hill", -100.35, 38.62, "middle"),
    ("Kansas River", -95.75, 39.26, "middle"), ("Big Blue", -96.42, 39.72, "start"),
    ("Arkansas", -99.35, 37.98, "middle"), ("Cimarron", -100.75, 37.18, "middle"),
    ("Neosho", -95.62, 37.98, "start"), ("Verdigris", -95.98, 37.32, "start"),
    ("Marais des Cygnes", -95.30, 38.38, "middle"), ("Walnut", -96.82, 37.62, "start"),
)


def draw_network(chart: Chart, frame: MapFrame, north: str, south: str, *, thick: float = 1, least: int = 0) -> None:
    """Join each watershed to the next one downstream; ``least`` drops the thinnest classes for small maps."""
    facts = drainage()
    points, totals = facts["points"], facts["totals"]
    limits = [300, 1000, 3000, 8000, 20_000, 45_000]
    widths = [0.9, 1.4, 2.0, 2.9, 4.0, 5.4, 7.0]
    paths: dict[tuple[str, int], list[str]] = defaultdict(list)
    for code, target in facts["down"].items():
        if target not in points or target == code:
            continue
        start, end = frame.at(*points[code]), frame.at(*points[target])
        level = bucket(totals[code], limits)
        if level >= least:
            paths[code[:2], level].append(polyline([start, end]))
    for (region, level), parts in sorted(paths.items(), key=lambda item: item[0][1]):
        chart.path("".join(parts), stroke=north if region == "10" else south, width=widths[level] * thick)


def watersheds(theme: Theme) -> Chart:
    facts = drainage()
    total = sum(facts["inside"].values())
    share = {region: value / total * 100 for region, value in facts["inside"].items()}
    chart, frame = map_chart(
        theme,
        claim(all(45 <= value <= 55 for value in share.values()), "Half of Kansas drains north, half drains south"),
        f"{commas(len(facts['table']))} watersheds, each joined by a straight line to the one it flows into. "
        "Thicker lines carry more land upstream.",
        "Source: USGS Watershed Boundary Dataset, KFM dataset kansas-watersheds v1. Lines join watershed centres; they are not surveyed channels.",
        f"Network map of {commas(len(facts['table']))} watersheds in and around Kansas. {share['10']:.0f}% of the land drains to the Missouri River and {share['11']:.0f}% to the Arkansas River.",
        height=660,
    )
    frame.fill({fips: theme.raised for fips in kansas().rings}, gap=1)
    frame.outline(theme.axis, 1.6)
    draw_network(chart, frame, theme.series[0], theme.series[1])
    for name, longitude, latitude, anchor in RIVER_LABELS:
        x, y = frame.at(longitude, latitude)
        chart.text(x, y, name, 14, weight=600, anchor=anchor, halo=True)
    chart.key(chart.margin, chart.top + 14, [
        (theme.series[0], f"To the Missouri River, {share['10']:.0f}% of the land"),
        (theme.series[1], f"To the Arkansas River, {share['11']:.0f}%"),
    ])
    return chart


def watersheds_caption() -> str:
    facts = drainage()
    total = sum(facts["inside"].values())
    return (f"{commas(len(facts['table']))} small watersheds and where each one drains. "
            f"{facts['inside']['10'] / total * 100:.0f}% of the land sends its water to the Missouri River and "
            f"{facts['inside']['11'] / total * 100:.0f}% to the Arkansas River.")


SINCE = 2005


def wells() -> list[tuple[float, float, float, str]]:
    return [(float(row["change_ft"]), float(row["longitude"]), float(row["latitude"]), row["county"])
            for row in rows("hydrology/kansas-groundwater-levels/v1/wells.csv")
            if row["change_ft"] and int(row["last_winter"]) >= SINCE]


def well_colours(theme: Theme) -> list[str]:
    ramp = theme.ramps["prairie"]
    return [theme.series[0], ramp[1], ramp[2], ramp[3], ramp[4 if theme.name == "light" else 5], ramp[6]]


def draw_wells(chart: Chart, frame: MapFrame, size: float = 1) -> None:
    """Wells as dots, darker and larger the further the water has dropped."""
    colours = well_colours(chart.theme)
    groups: dict[int, list[str]] = defaultdict(list)
    for change, longitude, latitude, _ in wells():
        x, y = frame.at(longitude, latitude)
        groups[bucket(change, [0, 10, 25, 50, 100])].append(f"M{num(x)} {num(y)}h0")
    for level in sorted(groups):
        width = (5.2, 5.2, 5.8, 6.6, 7.8, 9.6)[level] * size
        chart.path("".join(groups[level]), stroke=chart.theme.surface, width=width + 2 * size)
        chart.path("".join(groups[level]), stroke=colours[level], width=width)


def groundwater(theme: Theme) -> Chart:
    table = wells()
    deep = sum(change >= 50 for change, *_ in table)
    worst = max(table)
    colours = well_colours(theme)
    chart, frame = map_chart(
        theme,
        "Under western Kansas, the water table has dropped",
        f"Change in depth to groundwater since the 1960s at {len(table)} wells measured again in {SINCE} or later. "
        f"{deep} are down 50 feet or more.",
        "Source: USGS winter readings, KFM dataset kansas-groundwater-levels v1. Each well is compared with its own 1961 to 1970 average; last readings run to 2015.",
        f"Dot map of {len(table)} wells coloured by change in depth to water since the 1960s. The largest drops, up to {worst[0]:.0f} feet in {worst[3]} County, are in the southwest. {sum(change < 0 for change, *_ in table)} wells rose.",
    )
    frame.fill({fips: theme.raised for fips in kansas().rings}, gap=1)
    frame.borders(theme.grid, 1)
    frame.outline(theme.axis)
    draw_wells(chart, frame)
    x, y = frame.at(worst[1], worst[2])
    ring = f'r="8.5" fill="none" stroke="{theme.ink}" stroke-width="2"'
    chart.add(f'<circle cx="{num(x)}" cy="{num(y)}" {ring}/>')
    note = frame.x + frame.width * 0.36, frame.y + frame.height - 30
    chart.add(f'<circle cx="{num(note[0])}" cy="{num(note[1])}" {ring}/>')
    chart.text(note[0] + 16, note[1] + 5, f"Largest drop: {worst[0]:.0f} feet, {worst[3]} County", 14.5, weight=600, halo=True)
    chart.steps_legend(chart.margin, chart.top + 2, colours,
                       ["rose", "0–10", "10–25", "25–50", "50–100", "100+"], swatch=64, edge_labels=False, unit="feet deeper to water")
    return chart


def groundwater_caption() -> str:
    table = wells()
    worst = max(table)
    return (f"At {len(table)} wells measured both in the 1960s and since {SINCE}, {sum(c >= 50 for c, *_ in table)} are down "
            f"50 feet or more and {sum(c >= 100 for c, *_ in table)} are down 100 or more. The largest drop is "
            f"{worst[0]:.0f} feet, in {worst[3]} County.")


def flows() -> dict[str, dict[int, float]]:
    table: dict[str, dict[int, float]] = defaultdict(dict)
    for row in rows("hydrology/kansas-river-flow/v1/gauge_annual_flow.csv"):
        table[row["site_no"]][int(row["water_year"])] = float(row["mean_cfs"])
    return table


def river_years(theme: Theme) -> Chart:
    table = flows()
    gauges = {row["name"]: row for row in rows("hydrology/kansas-river-flow/v1/gauges.csv")}
    picked = [name for name in SHORT_RIVER if name in gauges]
    series = {name: table[gauges[name]["site_no"]] for name in picked}
    middle = {name: statistics.median(values.values()) for name, values in series.items()}
    first, last = 1896, max(year for values in series.values() for year in values)
    garden = "ARKANSAS R AT GARDEN CITY, KS"
    since = low_since(series[garden], middle[garden])
    fifties = sum(statistics.mean(values[year] for year in range(1953, 1957)) < middle[name] * 2 / 3
                  for name, values in series.items() if all(year in values for year in range(1953, 1957)))
    chart = Chart(
        theme, 900, 640,
        f"Garden City’s river has run low every year since {since}",
        "Average flow each water year against that gauge’s own middle year. "
        "Brown years ran low, blue years ran high, gaps were not measured.",
        "Source: USGS daily streamflow, KFM dataset kansas-river-flow v1. Rows run from west to east. Low means under half the middle year.",
        f"Heat map of yearly flow at {len(picked)} long-running Kansas river gauges, {first} to {last}. The Arkansas River at Garden City "
        f"has been under half its middle year since {since}. From 1953 to 1956, {fifties} gauges averaged less than two thirds of their middle year.",
    )
    edges = [0.25, 0.5, 0.8, 1.25, 2, 4]
    colours = theme.diverging("prairie", "river", 3)
    left, top = 258, chart.top + 60
    column = (868 - left) / (last - first + 1)
    band = (chart.bottom - 26 - top) / len(picked)
    for index, name in enumerate(picked):
        y = top + index * band
        chart.text(left - 12, y + band / 2 + 5, SHORT_RIVER[name], 14, anchor="end", weight=700 if name == garden else 400)
        groups: dict[int, list[str]] = defaultdict(list)
        for year, flow in series[name].items():
            if year >= first:
                groups[bucket(flow / middle[name], edges)].append(
                    f"M{num(left + (year - first) * column)} {num(y + band / 2)}h{num(column + 0.2)}")
        for level, parts in sorted(groups.items()):
            chart.add(f'<path d="{"".join(parts)}" stroke="{colours[level]}" stroke-width="{num(band - 3)}"/>')
    for year in range(1900, last + 1, 20):
        x = left + (year - first + 0.5) * column
        chart.text(x, top + band * len(picked) + 18, str(year), 13, anchor="middle", colour=theme.muted)
    for year, name in ((1935, "Dust Bowl"), (1954.5, "1950s drought"), (1993, "1993 flood")):
        x = left + (year - first + 0.5) * column
        chart.text(x, top - 9, name, 13, weight=600, anchor="middle")
    chart.steps_legend(chart.margin, chart.top + 2, colours, ["¼", "½", "0.8", "1¼", "2", "4"], swatch=40, unit="times the middle year")
    return chart


def low_since(series: dict[int, float], middle: float) -> int:
    """First year of the unbroken run of years under half the middle year that reaches the present."""
    year = max(series)
    while year - 1 in series and series[year - 1] < middle / 2 and series[year] < middle / 2:
        year -= 1
    return year


def river_years_caption() -> str:
    table = flows()
    gauges = {row["name"]: row["site_no"] for row in rows("hydrology/kansas-river-flow/v1/gauges.csv")}
    garden = table[gauges["ARKANSAS R AT GARDEN CITY, KS"]]
    early = [flow for year, flow in garden.items() if year < 1970]
    late = [flow for year, flow in garden.items() if year >= 1970]
    return (f"{len(SHORT_RIVER)} long-running gauges, each measured against its own middle year. The Arkansas River at "
            f"Garden City averaged {statistics.mean(early):.0f} cubic feet a second in the measured years before 1970 and "
            f"{statistics.mean(late):.0f} since. It has run under half its middle year every year since "
            f"{low_since(garden, statistics.median(garden.values()))}.")


# --- weather ----------------------------------------------------------------

@lru_cache(maxsize=1)
def climate() -> dict[str, dict[int, dict[str, float]]]:
    table: dict[str, dict[int, dict[str, float]]] = defaultdict(dict)
    for row in rows("atmosphere/kansas-county-climate/v1/county_climate_annual.csv"):
        table[row["fips"]][int(row["year"])] = {"temp": float(row["temp_mean_f"]), "pdsi": float(row["pdsi_mean"])}
    return table


def warmth() -> dict:
    table = climate()
    years = sorted(next(iter(table.values())))
    base = {fips: statistics.mean(series[year]["temp"] for year in range(1901, 2001)) for fips, series in table.items()}
    departure = {fips: {year: series[year]["temp"] - base[fips] for year in years} for fips, series in table.items()}
    state = {year: statistics.mean(departure[fips][year] for fips in departure) for year in years}
    change = statistics.mean(state[y] for y in years[-30:]) - statistics.mean(state[y] for y in years[:30])
    return {"years": years, "departure": departure, "state": state, "change": change}


def climate_quilt(theme: Theme) -> Chart:
    facts = warmth()
    years, departure, state = facts["years"], facts["departure"], facts["state"]
    hottest = max(state, key=state.get)
    order = sorted(departure, key=lambda fips: kansas().centre(fips)[0])
    cell_w, cell_h = 6, 4
    chart = Chart(
        theme, 900, 712,
        f"{len(years)} years of heat and cold in 105 counties",
        f"Each cell is one county in one year, against that county’s own 1901 to 2000 average. "
        f"The last 30 years ran {facts['change']:.1f}\u00a0°F warmer than the first 30.",
        "Source: NOAA county climate records (nClimDiv), KFM dataset kansas-county-climate v1. Rows run from west (top) to east (bottom).",
        f"Heat map with a row for each Kansas county and a column for each year from {years[0]} to {years[-1]}. "
        f"{hottest} was the warmest year, {state[hottest]:.1f} °F above average. "
        f"The last 30 years averaged {facts['change']:.1f} °F warmer than the first 30.",
    )
    edges = [-3, -2, -1.2, -0.4, 0.4, 1.2, 2, 3]
    colours = theme.diverging("river", "ember", 4)
    left, top = 57, round(chart.bottom - 24 - len(order) * cell_h)
    runs: dict[int, list[str]] = defaultdict(list)
    for index, fips in enumerate(order):
        y = top + index * cell_h + cell_h / 2
        levels = [bucket(departure[fips][year], edges) for year in years]
        start = 0
        for position in range(1, len(levels) + 1):
            if position == len(levels) or levels[position] != levels[start]:
                runs[levels[start]].append(f"M{left + start * cell_w} {num(y)}h{(position - start) * cell_w}")
                start = position
    for level in sorted(runs):
        chart.add(f'<path d="{"".join(runs[level])}" stroke="{colours[level]}" stroke-width="{cell_h}" shape-rendering="crispEdges"/>')
    bottom = top + len(order) * cell_h
    for year in range(1900, years[-1] + 1, 20):
        chart.text(left + (year - years[0] + 0.5) * cell_w, bottom + 19, str(year), 13, anchor="middle", colour=theme.muted)
    for year in (1934, 1954, hottest):
        chart.text(left + (year - years[0] + 0.5) * cell_w, top - 8, str(year), 14, weight=700, anchor="middle")
    chart.text(left - 12, top + 2, "West", 13, anchor="end", colour=theme.muted, rotate=-90)
    chart.text(left - 12, bottom, "East", 13, anchor="start", colour=theme.muted, rotate=-90)
    chart.steps_legend(left, chart.top + 2, colours, ["−3", "−2", "−1.2", "−0.4", "+0.4", "+1.2", "+2", "+3"], swatch=48,
                       unit="°F from the county’s average")
    return chart


def climate_quilt_caption() -> str:
    facts = warmth()
    state = facts["state"]
    hottest = max(state, key=state.get)
    return (f"{commas(len(facts['years']) * len(facts['departure']))} county-years of temperature, {facts['years'][0]} to "
            f"{facts['years'][-1]}. {hottest} was the warmest, {state[hottest]:.1f} °F above the 1901 to 2000 average, and the "
            f"last 30 years ran {facts['change']:.1f} °F warmer than the first 30.")


def drought_years() -> dict[int, float]:
    table = climate()
    years = sorted(next(iter(table.values())))
    return {year: statistics.mean(series[year]["pdsi"] for series in table.values()) for year in years}


def drought(theme: Theme) -> Chart:
    table = drought_years()
    driest, wettest = min(table, key=table.get), max(table, key=table.get)
    ten = sorted(table, key=table.get)[:10]
    decades = Counter(year // 10 * 10 for year in ten)
    chart = Chart(
        theme, 900, 600,
        f"{decades[1930] + decades[1950]} of the 10 driest years came in the 1930s and 1950s",
        f"Palmer drought index averaged over the 105 counties, {min(table)} to {max(table)}. "
        "Below zero is drier than usual for that place.",
        "Source: NOAA county climate records (nClimDiv), KFM dataset kansas-county-climate v1.",
        f"Column chart of the yearly average Palmer drought index for Kansas. The driest year was {driest} ({table[driest]:.1f}) and the wettest {wettest} (+{table[wettest]:.1f}).",
    )
    left, right, top, bottom = 66, 868, chart.top + 40, chart.bottom - 26
    slot = (right - left) / len(table)
    y = lambda value: top + (5.5 - value) / 11 * (bottom - top)
    for tick in (-4, -2, 0, 2, 4):
        chart.line(left, y(tick), right, y(tick), theme.axis if tick == 0 else None)
        chart.text(left - 12, y(tick) + 5, signed(tick) or "0", 13, anchor="end", colour=theme.muted)
    dry, wet = [], []
    for index, (year, value) in enumerate(table.items()):
        x = left + index * slot + 0.75
        if value >= 0:
            wet.append(bar_path(x, y(value), slot - 1.5, y(0) - y(value), "u", 2))
        else:
            dry.append(bar_path(x, y(0), slot - 1.5, y(value) - y(0), "d", 2))
        if year % 20 == 0:
            chart.text(x + slot / 2, bottom + 20, str(year), 13, anchor="middle", colour=theme.muted)
    chart.path("".join(wet), fill=theme.series[0])
    chart.path("".join(dry), fill=theme.series[1])
    for year in (driest, 1934, wettest):
        x = left + (year - min(table) + 0.5) * slot
        value = table[year]
        chart.text(x, y(value) + (18 if value < 0 else -9), str(year), 14, weight=700, anchor="middle", halo=True)
    chart.key(left, chart.top + 12, [(theme.series[0], "Wetter than usual"), (theme.series[1], "Drier than usual")])
    return chart


def drought_caption() -> str:
    table = drought_years()
    ten = sorted(table, key=table.get)[:10]
    decades = Counter(year // 10 * 10 for year in ten)
    return (f"Ranked by the Palmer drought index, {ten[0]} was the driest year since {min(table)}. "
            f"Of the ten driest years, {in_words(decades[1930])} fell in the 1930s and {in_words(decades[1950])} in the 1950s.")


def tornado_rates() -> tuple[dict[str, int], dict[str, float]]:
    counts = {row["fips"]: int(row["tornado_events"]) for row in rows("hazards/kansas-county-storms/v1/county_storm_summary.csv")}
    land = {row["fips"]: float(row["land_area_acres"]) / 640 for row in rows("agriculture/kansas-county-farms/v1/county_farms.csv")}
    return counts, {fips: count / land[fips] * 1000 for fips, count in counts.items()}


def tornado_colours(theme: Theme) -> Colouring:
    return shade(tornado_rates()[1], [30, 45, 60, 75, 90], theme.ramp("ember", 6))


def tornadoes(theme: Theme) -> Chart:
    counts, _ = tornado_rates()
    fills, colours, edges = tornado_colours(theme)
    chart, frame = map_chart(
        theme,
        f"{commas(sum(counts.values()))} tornado records since 1950, and every county has some",
        "Tornado records per 1,000 square miles, 1950 to 2025.",
        "Source: NOAA Storm Events Database, KFM dataset kansas-county-storms v1. Each county a tornado crossed has its own record; spotting improved over time.",
        f"Map of tornado records per 1,000 square miles by Kansas county, 1950 to 2025. The most records are in {kansas().names[max(counts, key=counts.get)]} County with {max(counts.values())}; the fewest in {kansas().names[min(counts, key=counts.get)]} with {min(counts.values())}.",
    )
    frame.fill(fills)
    chart.steps_legend(chart.margin, chart.top + 2, colours, [str(edge) for edge in edges], swatch=64, unit="records per 1,000 square miles")
    top = max(counts, key=counts.get)
    label_county(chart, frame, top, f"{counts[top]} records", fills[top], 11.5)
    return chart


def tornadoes_caption() -> str:
    counts, _ = tornado_rates()
    summary = rows("hazards/kansas-county-storms/v1/county_storm_summary.csv")
    top, low = max(counts, key=counts.get), min(counts, key=counts.get)
    names = kansas().names
    return (f"The storm dataset sums up {commas(sum(int(row['events']) for row in summary))} NOAA records from 1950 to 2025. "
            f"{commas(sum(counts.values()))} are tornadoes: {counts[top]} in {names[top]} County, {counts[low]} in {names[low]}.")


def quakes() -> list[tuple[float, float, dict[str, str]]]:
    out = []
    for row in rows("hazards/kansas-county-earthquakes/v1/county_earthquakes.csv"):
        year, month, day = (int(part) for part in row["date_utc"].split("-"))
        out.append((year + (month - 1) / 12 + (day - 1) / 372, float(row["magnitude"]), row))
    return out


QUAKE_SIZES = (2.6, 3.6, 6.4, 10.5)


def draw_quakes(chart: Chart, frame: MapFrame, size: float = 1) -> None:
    """Earthquakes as dots in four sizes: under magnitude 2, 2 to 3, 3 to 4, and 4 and up."""
    colour = chart.theme.series[1]
    groups: dict[int, list[str]] = defaultdict(list)
    for _, magnitude, row in quakes():
        x, y = frame.at(float(row["longitude"]), float(row["latitude"]))
        groups[bucket(magnitude, [2, 3, 4])].append(f"M{num(x)} {num(y)}h0")
    for level in sorted(groups):
        width = QUAKE_SIZES[level] * size
        if level >= 2:
            chart.path("".join(groups[level]), stroke=chart.theme.raised, width=width + 1.6 * size)
        chart.path("".join(groups[level]), stroke=colour, width=width, opacity=(0.42, 0.55, None, None)[level])


def earthquakes(theme: Theme) -> Chart:
    table = quakes()
    years = Counter(int(when) for when, *_ in table)
    burst = years[2014] + years[2015] + years[2016]
    when, size, record = max(table, key=lambda item: item[1])
    counties = Counter(row["fips"] for _, _, row in table).most_common(2)
    names = kansas().names
    first, last = min(years), max(years)
    chart, frame = map_chart(
        theme,
        f"{burst / len(table) * 100:.0f}% of recorded Kansas earthquakes came in three years",
        f"{commas(len(table))} earthquakes of magnitude {min(m for _, m, _ in table):g} and up, {first} to {last}. "
        f"{names[counties[0][0]]} and {names[counties[1][0]]} counties had {sum(n for _, n in counties) / len(table) * 100:.0f}% of them.",
        "Source: USGS earthquake catalog, KFM dataset kansas-county-earthquakes v1. Few instruments were watching before 2014, so earlier small quakes are missing.",
        f"Map of {commas(len(table))} Kansas earthquakes with columns of how many were recorded each year. {commas(burst)} fell in 2014 to 2016. "
        f"The largest was magnitude {size}, {record['place'].split(',')[0]}, on {record['date_utc']}.",
        height=800, below=182,
    )
    frame.fill({fips: theme.raised for fips in kansas().rings}, gap=1)
    frame.borders(theme.grid, 1)
    frame.outline(theme.axis)
    draw_quakes(chart, frame)
    x = chart.margin
    for width, words in zip(QUAKE_SIZES, ("under 2", "2 to 3", "3 to 4", "magnitude 4 and up")):
        chart.dot(x + 6, chart.top + 14, width / 2, theme.series[1], ring=False)
        chart.text(x + 18, chart.top + 19, words, 13.5, colour=theme.muted)
        x += 18 + text_width(words, 13.5) + 22
    x, y = frame.at(float(record["longitude"]), float(record["latitude"]))
    chart.add(f'<circle cx="{num(x)}" cy="{num(y)}" r="9" fill="none" stroke="{theme.ink}" stroke-width="2"/>')
    month = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November",
             "December")[int(record["date_utc"][5:7]) - 1]
    chart.text(frame.x + 26, frame.y + frame.height - 40, f"Magnitude {size}, {month} {record['date_utc'][:4]}", 14.5, weight=700, halo=True)
    chart.text(frame.x + 26, frame.y + frame.height - 21, f"near {record['place'].split(' of ')[-1].split(',')[0]}, in the ring", 13.5, colour=theme.muted, halo=True)
    left, right, bottom = 58, 868, chart.bottom - 26
    top = frame.y + frame.height + 46
    slot = (right - left) / (last - first + 1)
    high = max(years.values())
    chart.text(chart.margin, top - 16, "Recorded each year", 14, weight=600)
    chart.line(left, bottom, right, bottom, theme.axis)
    chart.text(left + (2008 - first) * slot, bottom - 14, f"Only {sum(n for year, n in years.items() if year < 2014)} recorded from {first} to 2013", 13.5,
               anchor="end", colour=theme.muted)
    for year in range(first, last + 1):
        x = left + (year - first) * slot
        tall = years[year] / high * (bottom - top - 8)
        if tall >= 0.5:
            chart.path(bar_path(x + 1.5, bottom - tall, slot - 3, tall, "u", 3), fill=theme.series[1])
        if year % 5 == 0:
            chart.text(x + slot / 2, bottom + 19, str(year), 13, anchor="middle", colour=theme.muted)
        if year in (2014, 2015, 2016):
            chart.text(x + slot / 2 + {2014: -6, 2015: 0, 2016: 8}[year], bottom - tall - 7, commas(years[year]), 13, weight=600, anchor="middle", halo=True)
    return chart


def earthquakes_caption() -> str:
    table = quakes()
    burst = sum(2014 <= when < 2017 for when, *_ in table)
    top = Counter(row["county"] for _, _, row in table).most_common(2)
    return (f"{commas(burst)} of {commas(len(table))} recorded earthquakes fell in 2014, 2015 and 2016. "
            f"{top[0][0]} County had {commas(top[0][1])} and {top[1][0]} {commas(top[1][1])}. "
            f"{sum(m >= 4 for _, m, _ in table)} reached magnitude 4.")


# --- land -------------------------------------------------------------------

CROPS = (("winter_wheat", "Winter wheat"), ("corn", "Corn"), ("soybeans", "Soybeans"), ("sorghum", "Sorghum"))
CROP_YEARS = (2016, 2025)


@lru_cache(maxsize=1)
def crop_acres() -> dict[str, dict[str, float]]:
    table: dict[str, dict[str, list[int]]] = defaultdict(lambda: defaultdict(list))
    for row in rows("agriculture/kansas-county-crops/v1/county_crop_years.csv"):
        if CROP_YEARS[0] <= int(row["year"]) <= CROP_YEARS[1] and row["harvested_acres"]:
            table[row["crop"]][row["county_fips"]].append(int(row["harvested_acres"]))
    return {crop: {fips: statistics.mean(values) for fips, values in counties.items()} for crop, counties in table.items()}


def crop_colours(theme: Theme, crop: str) -> Colouring:
    return shade(crop_acres()[crop], [10_000, 25_000, 50_000, 100_000, 150_000], theme.ramp("cottonwood", 6))


def crops(theme: Theme) -> Chart:
    colours = crop_colours(theme, CROPS[0][0])[1]
    chart = Chart(
        theme, 900, 700,
        "Four crops, four different maps of Kansas",
        f"Average acres harvested per county, {CROP_YEARS[0]} to {CROP_YEARS[1]}, using the years USDA published.",
        f"Source: USDA National Agricultural Statistics Service, KFM dataset kansas-county-crops v1. {CENSUS_LINES}",
        "Four small maps of harvested acres by county. Wheat fills the south-central and western counties, corn the northeast, northwest and southwest, soybeans the east, and sorghum the west and center.",
    )
    chart.steps_legend(chart.margin, chart.top + 2, colours, ["10K", "25K", "50K", "100K", "150K"], swatch=58, unit="acres", none_label="no figure published")
    width = 404
    for index, (crop, name) in enumerate(CROPS):
        x = chart.margin + (index % 2) * (width + 28)
        y = chart.top + 72 + (index // 2) * (width * 0.5165 + 40)
        frame = MapFrame(chart, kansas(), x, y, width)
        frame.fill(crop_colours(theme, crop)[0], gap=0.9)
        chart.text(x + 2, y - 9, name, 16, weight=700)
    return chart


def crops_caption() -> str:
    table = crop_acres()
    names = kansas().names
    leaders = {crop: max(counties, key=counties.get) for crop, counties in table.items()}
    parts = [f"{name.lower()} in {names[leaders[crop]]}" for crop, name in CROPS]
    return ("Where each crop is harvested, averaged over the years USDA published. The leading counties: "
            f"{', '.join(parts[:-1])} and {parts[-1]}.")


def wheat_yields() -> dict[str, dict[int, float]]:
    table: dict[str, dict[int, float]] = defaultdict(dict)
    for row in rows("agriculture/kansas-county-crops/v1/county_crop_years.csv"):
        if row["crop"] == "winter_wheat" and row["yield_bu_per_acre"]:
            table[row["county_fips"]][int(row["year"])] = float(row["yield_bu_per_acre"])
    return table


def wheat_middle() -> dict[int, float]:
    by_year: dict[int, list[float]] = defaultdict(list)
    for series in wheat_yields().values():
        for year, value in series.items():
            by_year[year].append(value)
    return {year: statistics.median(values) for year, values in sorted(by_year.items())}


def wheat(theme: Theme) -> Chart:
    by_year: dict[int, list[float]] = defaultdict(list)
    for series in wheat_yields().values():
        for year, value in series.items():
            by_year[year].append(value)
    middle = wheat_middle()
    spread = {year: statistics.quantiles(values, n=20, method="inclusive") for year, values in by_year.items()}
    first, last = min(middle), max(middle)
    low = min(middle, key=middle.get)
    chart = Chart(
        theme, 900, 640,
        f"A century of Kansas wheat: {middle[first]:.0f} bushels an acre to {middle[last]:.0f}",
        f"Winter wheat yield, {first} to {last}. The line is the middle county. Half of all counties fall in the darker band, "
        "four in five in the lighter one.",
        "Source: USDA National Agricultural Statistics Service, KFM dataset kansas-county-crops v1. USDA published no county wheat figures for 2024.",
        f"Line and bands of winter wheat yields. The middle county rose from {middle[first]:.0f} bushels an acre in {first} to {middle[last]:.0f} in {last}; "
        f"the lowest year was {low} at {middle[low]:.0f}.",
    )
    left, right, top, bottom = 60, 826, chart.top + 22, chart.bottom - 28
    high = 80
    x = lambda year: left + (year - first) / (last - first) * (right - left)
    y = lambda value: bottom - value / high * (bottom - top)
    chart.text(left, top - 8, "bushels an acre", 13, colour=theme.muted)
    for tick in range(0, high + 1, 20):
        chart.line(left, y(tick), right, y(tick), theme.axis if tick == 0 else None)
        chart.text(left - 12, y(tick) + 5, str(tick), 13, anchor="end", colour=theme.muted)
    for year in range(1930, last + 1, 15):
        chart.text(x(year), bottom + 20, str(year), 13, anchor="middle", colour=theme.muted)
    runs: list[list[int]] = [[]]
    for year in range(first, last + 1):
        if year in middle:
            runs[-1].append(year)
        elif runs[-1]:
            runs.append([])
    bands = theme.ramps["cottonwood"]
    for low_step, high_step, colour in ((1, 17, bands[0]), (4, 14, bands[1])):
        for run in runs:
            upper, lower = [(x(year), y(spread[year][high_step])) for year in run], [(x(year), y(spread[year][low_step])) for year in run]
            if len(run) == 1:
                chart.path(f"M{num(upper[0][0])} {num(upper[0][1])}V{num(lower[0][1])}", stroke=colour, width=5)
            else:
                chart.path(polyline(upper + lower[::-1]) + "z", fill=colour)
    for run in runs:
        if len(run) > 1:
            chart.path(polyline([(x(year), y(middle[year])) for year in run]), stroke=theme.series[2], width=3)
    chart.dot(x(low), y(middle[low]), 5.5, theme.series[2])
    chart.text(x(low), y(middle[low]) + 24, f"{middle[low]:.0f} in {low}", 15.5, weight=700, anchor="middle", halo=True)
    chart.dot(x(last), y(middle[last]), 5.5, theme.series[2])
    chart.text(x(last) + 11, y(middle[last]) + 5, f"{middle[last]:.0f}", 15.5, weight=700, halo=True)
    return chart


def wheat_caption() -> str:
    middle = wheat_middle()
    first, last = min(middle), max(middle)
    return (f"The middle county went from {middle[first]:.0f} bushels an acre in {first} to {middle[last]:.0f} in {last}. "
            f"The lowest year was {min(middle, key=middle.get)}, at {min(middle.values()):.0f}. "
            "Gaps are years USDA did not publish.")


def cattle_facts() -> dict:
    table = rows("agriculture/kansas-county-cattle/v1/county_cattle_years.csv")
    year = max(int(row["year"]) for row in table)
    head = {row["county_fips"]: int(row["all_cattle_head"]) for row in table if int(row["year"]) == year and row["all_cattle_head"]}
    people = {fips: series[max(series)] for fips, series in population().items()}
    ratio = {fips: count / people[fips] for fips, count in head.items()}
    return {"year": year, "head": head, "ratio": ratio, "people_year": max(max(s) for s in population().values()),
            "state": sum(head.values()) / sum(people.values())}


def cattle_colours(theme: Theme) -> Colouring:
    return shade(cattle_facts()["ratio"], [1, 5, 10, 20, 40], theme.ramp("prairie", 6))


def cattle(theme: Theme) -> Chart:
    facts = cattle_facts()
    ratio = facts["ratio"]
    more = sum(value > 1 for value in ratio.values())
    fills, colours, _ = cattle_colours(theme)
    chart, frame = map_chart(
        theme,
        f"Cattle outnumber people in {more} of 105 counties",
        f"Cattle on January 1, {facts['year']}, divided by people in {facts['people_year']}. Statewide there are {facts['state']:.1f} for every person.",
        "Source: USDA cattle estimates and Census population estimates, KFM datasets kansas-county-cattle and kansas-county-population-estimates v1.",
        f"Map of cattle per person by Kansas county. {more} counties have more cattle than people. The highest is {kansas().names[max(ratio, key=ratio.get)]} County with {max(ratio.values()):.0f} per person.",
    )
    frame.fill(fills)
    chart.steps_legend(chart.margin, chart.top + 2, colours, ["1", "5", "10", "20", "40"], swatch=64, unit="cattle for each person")
    top = max(ratio, key=ratio.get)
    label_county(chart, frame, top, f"{ratio[top]:.0f} to 1", fills[top], 11.5)
    return chart


def cattle_caption() -> str:
    facts = cattle_facts()
    top = max(facts["ratio"], key=facts["ratio"].get)
    return (f"Kansas had {sum(facts['head'].values()) / 1e6:.2f} million cattle on January 1, {facts['year']}, about "
            f"{facts['state']:.1f} for every person. {kansas().names[top]} County has {facts['ratio'][top]:.0f} for each resident.")


def farm_facts() -> tuple[dict[str, float], int, int]:
    table = rows("agriculture/kansas-county-farms/v1/county_farms.csv")
    size = {row["fips"]: int(row["land_in_farms_acres_2022"]) / int(row["farms_2022"]) for row in table}
    return size, sum(int(row["farms_2022"]) for row in table), sum(int(row["land_in_farms_acres_2022"]) for row in table)


def farm_colours(theme: Theme) -> Colouring:
    return shade(farm_facts()[0], [250, 500, 800, 1200, 1600], theme.ramp("cottonwood", 6))


def farms(theme: Theme) -> Chart:
    size, count, land = farm_facts()
    fills, colours, _ = farm_colours(theme)
    ranked = sorted(size, key=size.get)
    chart, frame = map_chart(
        theme,
        f"Farms average {commas(size[ranked[-1]])} acres in {kansas().names[ranked[-1]]}, {commas(size[ranked[0]])} in {kansas().names[ranked[0]]}",
        f"Average farm size in acres, 2022. Kansas had {commas(count)} farms averaging {commas(land / count)} acres.",
        "Source: USDA Census of Agriculture, compiled by the KU Kansas Statistical Abstract, KFM dataset kansas-county-farms v1.",
        f"Map of average farm size by Kansas county in 2022, from {commas(size[ranked[0]])} acres in {kansas().names[ranked[0]]} County to {commas(size[ranked[-1]])} in {kansas().names[ranked[-1]]} County.",
    )
    frame.fill(fills)
    chart.steps_legend(chart.margin, chart.top + 2, colours, ["250", "500", "800", "1,200", "1,600"], swatch=68, unit="acres per farm")
    return chart


def farms_caption() -> str:
    size, count, land = farm_facts()
    order = sorted(size, key=lambda fips: kansas().centre(fips)[0])
    table = {row["fips"]: row for row in rows("agriculture/kansas-county-farms/v1/county_farms.csv")}
    west, east = (sum(int(table[f]["land_in_farms_acres_2022"]) for f in third) / sum(int(table[f]["farms_2022"]) for f in third)
                  for third in (order[:35], order[-35:]))
    return (f"{commas(count)} farms on {land / 1e6:.1f} million acres in 2022, {commas(land / count)} acres each on average. "
            f"In the 35 westernmost counties the average is {commas(west)} acres; in the 35 easternmost it is {commas(east)}.")


GALLERY: tuple[Entry, ...] = (
    Entry("climate-quilt", "Weather and hazards", "kansas-county-climate", climate_quilt, climate_quilt_caption),
    Entry("drought-years", "Weather and hazards", "kansas-county-climate", drought, drought_caption),
    Entry("tornado-records", "Weather and hazards", "kansas-county-storms", tornadoes, tornadoes_caption),
    Entry("earthquakes", "Weather and hazards", "kansas-county-earthquakes", earthquakes, earthquakes_caption),
    Entry("watershed-network", "Water", "kansas-watersheds", watersheds, watersheds_caption),
    Entry("river-years", "Water", "kansas-river-flow", river_years, river_years_caption),
    Entry("groundwater-change", "Water", "kansas-groundwater-levels", groundwater, groundwater_caption),
    Entry("population-change", "People and places", "kansas-county-population-estimates", population_change, population_change_caption),
    Entry("peak-census-year", "People and places", "kansas-county-history", peak_decade, peak_decade_caption),
    Entry("age-shift", "People and places", "kansas-county-age", age_shift, age_shift_caption),
    Entry("towns", "People and places", "kansas-places", towns, towns_caption),
    Entry("household-income", "Work and money", "kansas-county-income", income_map, income_map_caption),
    Entry("uninsured", "Work and money", "kansas-county-health-insurance", uninsured, uninsured_caption),
    Entry("jobs-by-industry", "Work and money", "kansas-county-jobs", jobs, jobs_caption),
    Entry("homes-permitted", "Work and money", "kansas-county-housing-permits", homes, homes_caption),
    Entry("crop-maps", "Farms and land", "kansas-county-crops", crops, crops_caption),
    Entry("wheat-century", "Farms and land", "kansas-county-crops", wheat, wheat_caption),
    Entry("cattle-per-person", "Farms and land", "kansas-county-cattle", cattle, cattle_caption),
    Entry("farm-size", "Farms and land", "kansas-county-farms", farms, farms_caption),
)
