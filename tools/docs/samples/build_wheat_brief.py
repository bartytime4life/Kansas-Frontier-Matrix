#!/usr/bin/env python3
"""Make the sample evidence brief: is Sumner County still the top wheat county in Kansas?

    python3 tools/docs/samples/build_wheat_brief.py            write the page and its table again
    python3 tools/docs/samples/build_wheat_brief.py --check    only report what is out of date
    python3 tools/docs/samples/build_wheat_brief.py --pdf chromium    also print the PDF with that browser

Every number comes from the released crops table, which is checked against its published
fingerprint first. A sentence the table no longer supports stops the build. The page and the
table need only the standard library. Print the PDF again whenever the page changes: the PDF
carries the page's fingerprint, and tests/docs/test_wheat_brief.py compares the two.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import subprocess
import tempfile
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SOURCE = "data/published/agriculture/kansas-county-crops/v1/county_crop_years.csv"
RECORD = "release/manifests/agriculture/kansas-county-crops-v1.published.json"
FINGERPRINT = "15dcd1c90306b2292677930674d94b540c13b3431d61c7bacc5b0fcf82f5eb04"
FOLDER = ROOT / "docs/help/samples"
PAGE, TABLE, PDF = (FOLDER / f"sumner-county-wheat.{kind}" for kind in ("html", "csv", "pdf"))
COUNTY = "Sumner"
GITHUB = "https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main"
COUNTIES = 105
NUMBERS = ("none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine")
# Ink, quiet ink, the county's own blue, everyone else, hairlines and paper, from docs/brand/visual-language.md.
INK, MUTED, BLUE, OTHER, LINE = "#0E1F3A", "#51606F", "#2B66AE", "#B8AE9C", "#E8E1D3"


def claim(true: bool, words: str) -> str:
    if not true:
        raise ValueError(f"The released data no longer supports this sentence: {words}")
    return words


def million(bushels: float) -> str:
    return f"{bushels / 1e6:.1f}"


def load() -> dict[int, dict[str, dict[str, float | None]]]:
    """Winter wheat by year and county. A blank stays a blank."""
    data = (ROOT / SOURCE).read_bytes()
    if hashlib.sha256(data).hexdigest() != FINGERPRINT:
        raise ValueError(f"{SOURCE} is not the released file")
    years: dict[int, dict[str, dict[str, float | None]]] = {}
    for row in csv.DictReader(io.StringIO(data.decode("utf-8"))):
        if row["crop"] == "winter_wheat":
            years.setdefault(int(row["year"]), {})[row["county"]] = {
                key: float(row[column]) if row[column] else None
                for key, column in (("bushels", "production_bu"), ("planted", "planted_acres"), ("acres", "harvested_acres"), ("yield", "yield_bu_per_acre"))}
    return years


def ranked(year: dict[str, dict[str, float | None]], key: str = "bushels") -> list[tuple[str, float]]:
    return sorted(((county, row[key]) for county, row in year.items() if row[key] is not None), key=lambda item: (-item[1], item[0]))


def place(order: list[tuple[str, float]], county: str = COUNTY) -> int:
    own = dict(order)[county]
    return 1 + sum(value > own for _, value in order)


def table(years) -> str:
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(["year", "top_county", "top_county_bushels", "second_county", "second_county_bushels", "sumner_bushels", "sumner_place", "counties_with_a_figure"])
    for year in sorted(years):
        order = ranked(years[year])
        writer.writerow([year, order[0][0], round(order[0][1]), order[1][0], round(order[1][1]), round(dict(order)[COUNTY]), place(order), len(order)])
    return out.getvalue()


def columns(years) -> str:
    """Sumner's harvest each year. Blue years led Kansas."""
    first, last = min(years), max(years)
    width, height, left, top, base = 720, 310, 34, 20, 280
    step, tall = (width - left) / (last - first + 1), (base - top) / 24e6
    parts = []
    for mark in range(0, 21, 5):
        y = base - mark * 1e6 * tall
        parts.append(f'<path d="M{left} {y:.1f}H{width}" stroke="{"#B8AE9C" if mark == 0 else LINE}"/><text x="{left - 6}" y="{y + 4:.1f}" text-anchor="end">{mark}</text>')
    middle = lambda year: left + (year - first + 0.5) * step
    for year in sorted(years):
        order = ranked(years[year])
        value = dict(order)[COUNTY]
        parts.append(f'<rect x="{middle(year) - step / 2 + 0.9:.1f}" y="{base - value * tall:.1f}" width="{step - 1.8:.1f}" height="{value * tall:.1f}" rx="1" fill="{BLUE if place(order) == 1 else OTHER}"/>')
    for year in (1926, 1950, 1975, 2000, 2025):
        anchor = "end" if year == 2025 else "start" if year == 1926 else "middle"
        parts.append(f'<text x="{middle(year) + (step / 2 if year == 2025 else -step / 2 if year == 1926 else 0):.1f}" y="{base + 17}" text-anchor="{anchor}">{year}</text>')
    best = max(years, key=lambda year: years[year][COUNTY]["bushels"])
    # The newest year's words stand clear of the taller columns beside it.
    beside = max(rows[COUNTY]["bushels"] for year, rows in years.items() if year > last - 9)
    for year, high, words, anchor in ((best, years[best][COUNTY]["bushels"], f"{best}: {million(years[best][COUNTY]['bushels'])}", "middle"), (last, beside, f"{last}: {million(years[last][COUNTY]['bushels'])}", "end")):
        parts.append(f'<text class="b" x="{middle(year) + (step / 2 if anchor == "end" else 0):.1f}" y="{base - high * tall - 6:.1f}" text-anchor="{anchor}">{words}</text>')
    title = f"{COUNTY} County winter wheat harvest, {first} to {last}, in million bushels. Blue columns are years when it was the largest in Kansas."
    return f'<svg viewBox="0 0 {width} {height}" role="img" aria-label="{escape(title)}">{"".join(parts)}</svg>'


def bars(order: list[tuple[str, float]]) -> str:
    row, left, width = 21, 88, 340
    scale = (width - left - 40) / order[0][1]
    parts = []
    for index, (county, value) in enumerate(order):
        y = index * row
        own = county == COUNTY
        parts.append(f'<text {"class=b " if own else ""}x="{left - 8}" y="{y + 14}" text-anchor="end">{county}</text><rect x="{left}" y="{y + 3}" width="{value * scale:.1f}" height="14" rx="2" fill="{BLUE if own else OTHER}"/>'
                     f'<text {"class=b " if own else ""}x="{left + value * scale + 6:.1f}" y="{y + 14}">{million(value)}</text>')
    return f'<svg viewBox="0 0 {width} {len(order) * row}" role="img" aria-label="The ten largest winter wheat harvests of 2025 by county, in million bushels.">{"".join(parts).replace("class=b ", "class=&quot;b&quot; ").replace("&quot;", chr(34))}</svg>'


def page(years) -> str:
    last = max(years)
    order = ranked(years[last])
    (top, most), (second, next_most) = order[:2]
    own = years[last][COUNTY]
    led = [year for year in years if place(ranked(years[year])) == 1]
    recent = [year for year in sorted(years) if year >= 1991]
    lost = [year for year in recent if year not in led]
    lead = round((most / next_most - 1) * 100)
    acres, yields = ranked(years[last], "acres"), ranked(years[last], "yield")
    silent = {county for rows in years.values() for county in rows} - {county for county, _ in order}
    larger = [(county, year) for year, rows in years.items() for county in silent if county in rows and (rows[county]["bushels"] or 0) >= most]
    before_1950 = sum(year < 1950 for year in led)
    best_yield = yields[0]

    answer = claim(top == COUNTY, f"Yes. In {last}, the newest year on file, Sumner County grew more winter wheat than any other Kansas county with a published figure.")
    acres_words = claim(acres[0][0] == COUNTY and place(yields) > 35, f"Sumner leads on acres, not on yield. It harvested {own['acres']:,.0f} acres, the most in Kansas and {round((acres[0][1] / acres[1][1] - 1) * 100)}% more than {acres[1][0]} County. "
                        f"Its {own['yield']:.1f} bushels an acre ranked {place(yields)}rd of {len(yields)}. {best_yield[0]} County had the best yield, {best_yield[1]:.1f}.")
    claim(place(yields) % 10 == 3 and place(yields) != 13, "the ending of the yield's place")
    history = claim(before_1950 == 2 and len(years) == 99, f"It has led in {len(led)} of the {len(years)} years on file, and in {len(recent) - len(lost)} of the {len(recent)} since 1991. Before 1950 it led only twice.")
    silent_words = claim(len(larger) == 1 and len(silent) == COUNTIES - len(order), f"USDA published a {last} figure for {len(order)} of {COUNTIES} counties. For the other {len(silent)} the ranking cannot be checked. "
                         f"Only one of them has ever had a figure as large as Sumner’s in {last}: {larger[0][0]} County, in {larger[0][1]}.")
    hard, winner = years[2007], ranked(years[2007])[0][0]
    claim(all(years[year][COUNTY]["planted"] > years[year][ranked(years[year])[0][0]]["planted"] for year in lost), "Sumner planted more than the winner in every year it lost")
    meaning = claim(hard[COUNTY]["planted"] > 2 * hard[winner]["planted"] and place(ranked(hard)) == 51,
                    f"Planting puts Sumner first, and a hard season is what costs it the lead. In each of those {NUMBERS[len(lost)]} years it had still planted more acres than the county that won. "
                    f"In 2007 it planted {hard[COUNTY]['planted']:,.0f} acres, more than twice {winner} County’s {hard[winner]['planted']:,.0f}, but harvested only {hard[COUNTY]['acres']:,.0f} of them and came 51st.")
    claim(2024 not in years and last == 2025, "2024 is missing and 2025 is the newest year")

    rows = []
    for year in range(last, last - 20, -1):
        if year not in years:
            rows.append(f'<tr><td>{year}</td><td colspan="5" class="none">USDA published no county wheat figures</td></tr>')
            continue
        now = ranked(years[year])
        rows.append(f'<tr{" class=led" if place(now) == 1 else ""}><td>{year}</td><td>{now[0][0]}</td><td>{now[0][1]:,.0f}</td><td>{dict(now)[COUNTY]:,.0f}</td><td>{place(now)}</td><td>{len(now)}</td></tr>')

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Sample brief: Is Sumner County still the top wheat county in Kansas?</title>
<meta name="viewport" content="width=device-width">
<style>
@page {{ size: Letter; margin: 0 }}
* {{ box-sizing: border-box }}
body {{ margin: 0; background: #ddd; color: {INK}; font: 10.5pt/1.45 "Inter", "Helvetica Neue", Arial, "Liberation Sans", sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact }}
section {{ width: 8.5in; height: 11in; margin: 0 auto; padding: .55in .65in .5in; background: #fff; display: flex; flex-direction: column; break-after: page; overflow: hidden }}
section:last-child {{ break-after: auto }}
header, footer {{ display: flex; justify-content: space-between; font-size: 8.5pt; color: {MUTED} }}
header b {{ color: {INK} }}
.sample {{ background: {INK}; color: #fff; padding: 2px 9px; border-radius: 3px; font-weight: 600 }}
footer {{ margin-top: auto; border-top: 1px solid {LINE}; padding-top: 8px }}
h1 {{ font-size: 25pt; line-height: 1.12; letter-spacing: -.02em; margin: .26in 0 .1in; text-wrap: balance }}
h2 {{ font-size: 12.5pt; margin: .2in 0 .05in }}
p {{ margin: 0 0 .08in }}
.answer {{ font-size: 13.5pt; line-height: 1.4; margin-bottom: .16in }}
.facts {{ display: grid; grid-template-columns: repeat(3, 1fr); gap: .2in; border-block: 1px solid {LINE}; padding: .12in 0; margin: 0 }}
.facts b {{ display: block; font-size: 21pt; line-height: 1.15; letter-spacing: -.02em }}
.facts span {{ font-size: 9.5pt; color: {MUTED}; display: block }}
svg {{ width: 100%; display: block }}
svg text {{ font: 11px "Inter", "Helvetica Neue", Arial, "Liberation Sans", sans-serif; fill: {MUTED} }}
svg .b {{ font-weight: 700; fill: {INK} }}
.key {{ font-size: 9pt; color: {MUTED}; margin: 0 0 .06in }}
.key i {{ display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin: 0 5px 0 0; vertical-align: -1px }}
.key i + i, .key span + i {{ margin-left: 14px }}
.two {{ display: grid; grid-template-columns: 1fr 1fr; gap: .35in }}
table {{ width: 100%; border-collapse: collapse; font-size: 8.6pt; line-height: 1.3; font-variant-numeric: tabular-nums }}
th {{ text-align: right; font-weight: 600; color: {MUTED}; border-bottom: 1px solid {OTHER}; padding: 2px 4px; vertical-align: bottom }}
td {{ text-align: right; padding: 1.7px 4px; border-bottom: 1px solid {LINE} }}
th:nth-child(-n+2), td:nth-child(-n+2) {{ text-align: left }}
.led td:nth-child(2) {{ font-weight: 700; color: {BLUE} }}
td.none {{ color: {MUTED}; text-align: left }}
ul {{ margin: 0; padding-left: 1.1em }}
li {{ margin-bottom: .05in }}
.small {{ font-size: 9pt }}
.small code {{ font-size: 7.6pt; overflow-wrap: anywhere }}
a {{ color: {BLUE} }}
</style>
</head>
<body>
<section>
<header><span><b>Kansas Frontier Matrix</b> · Evidence brief</span><span class="sample">Sample</span></header>
<h1>Is Sumner County still the top wheat county in Kansas?</h1>
<p class="answer"><b>{answer.split(" ", 1)[0]}</b> {answer.split(" ", 1)[1]}</p>
<div class="facts">
<div><b>{million(most)} million</b><span>bushels in Sumner County in {last}</span></div>
<div><b>{lead}% more</b><span>than {second} County, in second place with {million(next_most)} million</span></div>
<div><b>{len(led)} of {len(years)}</b><span>years on file in which Sumner County came first</span></div>
</div>
<h2>Sumner County’s winter wheat harvest, {min(years)} to {last}</h2>
<p class="key">Million bushels a year. <i style="background:{BLUE};margin-left:8px"></i><span>Largest in Kansas that year</span> <i style="background:{OTHER}"></i><span>Another county was larger</span></p>
{columns(years)}
<h2>What the record shows</h2>
<p>{history} The {NUMBERS[len(lost)]} it missed since 1991 were {", ".join(map(str, lost[:-1]))} and {lost[-1]}.</p>
<p>{acres_words}</p>
<p><b>What that means.</b> {meaning}</p>
<footer><span>Source: USDA National Agricultural Statistics Service, in KFM’s released crops table, version 1</span><span>1 of 2</span></footer>
</section>
<section>
<header><span><b>Kansas Frontier Matrix</b> · Is Sumner County still the top wheat county in Kansas?</span><span class="sample">Sample</span></header>
<div class="two">
<div>
<h2>The ten largest harvests of {last}</h2>
<p class="key">Million bushels of winter wheat, {len(order)} counties with a figure</p>
{bars(order[:10])}
</div>
<div>
<h2>What this cannot tell you</h2>
<ul class="small">
<li><b>{len(silent)} counties have no {last} figure.</b> {silent_words}</li>
<li><b>2024 is blank.</b> USDA published no county winter wheat figures for that year. A blank is not a zero.</li>
<li><b>2026 is not here yet.</b> The table ends with the {last} harvest.</li>
<li><b>These are estimates.</b> USDA makes them largely from surveys of growers. A close ranking between two counties should be read with care.</li>
</ul>
</div>
</div>
<h2>The last 20 years, row by row</h2>
<table>
<thead><tr><th>Year</th><th>Largest harvest</th><th>Its bushels</th><th>Sumner’s bushels</th><th>Sumner’s place</th><th>Counties with a figure</th></tr></thead>
<tbody>
{chr(10).join(rows)}
</tbody>
</table>
<h2>Sources, and how to check this</h2>
<div class="small">
<p><b>Figures:</b> winter wheat production, harvested acres and yield by county, U.S. Department of Agriculture, National Agricultural Statistics Service, Quick Stats crops file of December 18, 2026. Public domain.</p>
<p><b>Table used:</b> <a href="{GITHUB}/{SOURCE}">county_crop_years.csv</a>, <a href="{GITHUB}/{RECORD}">released by KFM</a> on December 22, 2026. SHA-256 <code>{FINGERPRINT}</code></p>
<p><b>Method:</b> counties are ranked by bushels within each year. Nothing is filled in or adjusted. <a href="{GITHUB}/docs/help/samples/{TABLE.name}">All {len(years)} years of this table</a> and <a href="{GITHUB}/tools/docs/samples/build_wheat_brief.py">the program that made this brief</a> are public.</p>
</div>
<footer><span>A sample made by KFM to show what an evidence brief looks like. It was not ordered by a client. USDA did not review it. <a href="https://kansasfrontiermatrix.com/science/services">Ask about your own question</a></span><span>2&nbsp;of&nbsp;2</span></footer>
</section>
</body>
</html>
"""


def fingerprint(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def print_pdf(text: str, browser: str) -> None:
    """Chromium prints the page, and the page's fingerprint is written in a comment after the PDF's end."""
    with tempfile.TemporaryDirectory() as folder:
        made = Path(folder) / "brief.pdf"
        subprocess.run([browser, "--headless", "--no-sandbox", "--disable-gpu", "--no-pdf-header-footer", f"--print-to-pdf={made}", PAGE.as_uri()], check=True, capture_output=True, timeout=90)
        PDF.write_bytes(made.read_bytes().rstrip() + f"\n% page-sha256 {fingerprint(text)}\n".encode("ascii"))


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Make the sample evidence brief about Sumner County wheat.")
    parser.add_argument("--check", action="store_true", help="report files that are out of date and change nothing")
    parser.add_argument("--pdf", metavar="BROWSER", help="print the PDF too, with this Chromium or Chrome program")
    args = parser.parse_args(arguments)
    years = load()
    plan = {PAGE: page(years), TABLE: table(years)}
    changed = [path for path, text in plan.items() if not path.is_file() or path.read_text(encoding="utf-8") != text]
    if args.check:
        for path in changed:
            print(f"Out of date: {path.relative_to(ROOT)}")
        if not changed:
            print("The sample brief matches the released data.")
        return 1 if changed else 0
    FOLDER.mkdir(parents=True, exist_ok=True)
    for path in changed:
        path.write_text(plan[path], encoding="utf-8")
    if args.pdf:
        print_pdf(plan[PAGE], args.pdf)
    print(f"Wrote {len(changed)} files{' and the PDF' if args.pdf else ''}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
