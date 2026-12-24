"""Diagrams that explain how KFM works, for the wiki.

They stand where flow charts used to come out too small to read at page width.
The words are written here. The board of subjects also counts the released
datasets, and ``tests/docs/test_data_gallery.py`` compares its subjects with
``control_plane/domain_lane_register.yaml``.
"""
from __future__ import annotations

from collections import Counter
from typing import Sequence

import gallery_charts as charts
from gallery_charts import commas
from gallery_pictures import PAGE, Board, Picture, _river_map, releases
from gallery_svg import LIGHT, Chart, Theme, text_width, wrap

GAP = 34


def _heading(board: Board, title: str, subtitle: str) -> None:
    board.text(30, 50, title, 26, weight=700)
    board.text(30, 78, subtitle, 16, colour=board.theme.muted)


# --- steps, three to a row ----------------------------------------------------

def _chain(theme: Theme, title: str, subtitle: str, steps: Sequence[tuple[str, str]], *, around: bool = False) -> Chart:
    """Numbered cards with an arrow from each one to the next, and back to the first if it goes around."""
    wide = (PAGE - 60 - 2 * GAP) / 3
    tall = 74 + 21 * max(len(wrap(text, 15, wide - 38)) for _, text in steps)
    top, between = (124 if around else 104), 46
    rows = -(-len(steps) // 3)
    blue = theme.series[0]
    board = Board(theme, PAGE, top + rows * tall + (rows - 1) * between + 26, title, "", "",
                  f"{title}. {subtitle} " + " ".join(f"{index}. {head}: {text}" for index, (head, text) in enumerate(steps, 1))
                  + (" Then it starts again." if around else ""))
    _heading(board, title, subtitle)

    def corner(index: int) -> tuple[float, float]:
        return 30 + index % 3 * (wide + GAP), top + index // 3 * (tall + between)

    for index, (head, text) in enumerate(steps):
        x, y = corner(index)
        board.box(x, y, wide, tall)
        board.dot(x + 32, y + 32, 14, blue, ring=False)
        board.text(x + 32, y + 37.5, str(index + 1), 15.5, weight=700, anchor="middle", colour="#FFFFFF" if theme is LIGHT else "#0B1626")
        board.text(x + 56, y + 38, head, 17.5, weight=700)
        board.paragraph(x + 20, y + 73, text, 15, wide - 38, colour=theme.muted)
        if index + 1 == len(steps):
            break
        next_x, next_y = corner(index + 1)
        if next_y == y:
            board.arrow([(x + wide, y + tall / 2), (next_x, y + tall / 2)], blue)
        else:
            board.arrow([(x + wide / 2, y + tall), (x + wide / 2, y + tall + between / 2),
                         (next_x + wide / 2, y + tall + between / 2), (next_x + wide / 2, next_y)], blue)
    if around:
        x, y = corner(len(steps) - 1)
        board.arrow([(x + wide, y + tall / 2), (PAGE - 15, y + tall / 2), (PAGE - 15, top - 20), (30 + wide / 2, top - 20), (30 + wide / 2, top)],
                    theme.series[1], dash="7 5")
    return board


def claim(theme: Theme) -> Chart:
    return _chain(theme, "How to read a claim", "Each step can be opened and checked. If one is missing, the claim is weaker.", (
        ("Source and date", "Who published it, and when it was true."),
        ("Recorded changes", "What KFM did to the file, one step at a time."),
        ("Evidence and limits", "What supports the claim, and what it cannot say."),
        ("Review and release", "A person approves it before it goes out."),
        ("The claim you see", "With its place, its dates and its source."),
        ("Correction", "If it is wrong, it is corrected or taken back in the open."),
    ))


def lifecycle(theme: Theme) -> Chart:
    return _chain(theme, "The life of a dataset", "Each arrow is a decision that gets written down. No file moves on by itself.", (
        ("Found", "A useful source. Nothing has been copied yet."),
        ("Raw", "Saved exactly as it came, with its fingerprint."),
        ("Work or quarantine", "Checked and tidied, or held back if its rights are unclear."),
        ("Processed", "One clean shape, with every change written down."),
        ("Catalog", "Listed with its source, its years and its limits."),
        ("Published", "Released by a person, and still open to correction."),
    ))


def loop(theme: Theme) -> Chart:
    return _chain(theme, "A person decides, AI does the legwork", "One question goes around like this, and the answer raises the next one.", (
        ("A person asks", "The question, its limits and what done looks like."),
        ("Sources first", "What is published, by whom and under what terms."),
        ("AI drafts", "Code, charts and words, with a record of what it made."),
        ("Checks run", "Tests, data checks and reviews on every change."),
        ("A person decides", "Merge it, change it or drop it."),
        ("It goes out", "Published by hand, with a note of what changed."),
    ), around=True)


def study(theme: Theme) -> Chart:
    return _chain(theme, "How a study is planned", "The way to judge the result is written down before anyone sees the result.", (
        ("Question", "What is measured, where and when, and what data supports it."),
        ("Plan the test", "How it will be scored, and what would count as failure."),
        ("A simple baseline", "The plain answer that a better method has to beat."),
        ("Held-out data", "Judged on places and years the method has not seen."),
        ("Shake it", "Change the assumptions and see if the answer survives."),
        ("Report it either way", "Limits and failures included, reviewed by someone qualified."),
    ))


def wiki(theme: Theme) -> Chart:
    return _chain(theme, "From a guide to this wiki", "The repository holds the words. The wiki is a checked copy of them.", (
        ("Edit the guide", "In docs/help, docs/gallery or docs/installation.md."),
        ("Make the copies", "build_wiki_pages.py writes the ten wiki copies again."),
        ("Merge", "The checks pass and the owner merges the change."),
        ("Dry run", "List what would change, and follow every link."),
        ("Publish", "The owner approves the push to the wiki."),
        ("Read it back", "Compare every live page with its source."),
    ))


# --- what happens when a map opens --------------------------------------------

def request(theme: Theme) -> Chart:
    you, agency, released, inspect, keep = (
        ("You choose", "A place, a subject and a time."),
        ("An agency’s service", "Live layers, such as radar, river gauges and roads."),
        ("KFM’s released files", "Numbers that were checked and then fixed in place."),
        ("You inspect", "The source, its date and its limits sit beside the result."),
        ("You keep it", "A link, a saved view or a dated report."),
    )
    title, subtitle = "What happens when you open a map", "Live layers and released numbers take different roads. Each keeps its own source."
    wide, tall, top = (PAGE - 60 - 3 * GAP) / 4, 122, 104
    middle = top + tall + 12
    board = Board(theme, PAGE, top + 2 * tall + 24 + 28, title, "", "",
                  f"{title}. {subtitle} {you[0]}: {you[1]} The map then asks {agency[0].lower().replace('’', chr(39))} ({agency[1][:-1].lower()}) "
                  f"or KFM’s released files ({released[1][:-1].lower()}). {inspect[0]}: {inspect[1]} {keep[0]}: {keep[1]}")
    _heading(board, title, subtitle)
    left = [30 + index * (wide + GAP) for index in range(4)]
    board.card(left[0], middle - tall / 2, wide, tall, *you)
    board.card(left[1], top, wide, tall, *agency)
    board.card(left[1], top + tall + 24, wide, tall, *released)
    board.card(left[2], middle - tall / 2, wide, tall, *inspect)
    board.card(left[3], middle - tall / 2, wide, tall, *keep)
    blue = theme.series[0]
    for y in (top + tall / 2, top + tall * 1.5 + 24):
        turn = left[1] - GAP / 2 - 3
        board.arrow([(left[0] + wide, middle), (turn, middle), (turn, y), (left[1], y)], blue)
        turn = left[2] - GAP / 2 - 3
        board.arrow([(left[1] + wide, y), (turn, y), (turn, middle), (left[2], middle)], blue)
    board.arrow([(left[2] + wide, middle), (left[3], middle)], blue)
    return board


# --- the subjects -------------------------------------------------------------

SUBJECTS = (  # lane in control_plane/domain_lane_register.yaml, name, what it holds and what it keeps apart
    ("settlements-infrastructure", "Settlements", "Counties, towns, homes, jobs and services."),
    ("hydrology", "Hydrology", "Rivers, wells and watersheds. A reading is not a forecast."),
    ("agriculture", "Agriculture", "Crops, cattle and farms by county, never by owner."),
    ("hazards", "Hazards", "Storms, quakes and declared disasters. Not a warning service."),
    ("atmosphere", "Atmosphere", "Weather and climate, with measured and modeled kept apart."),
    ("soil", "Soil", "Soil types, their layers and how wet they are."),
    ("geology", "Geology", "Rock and wells. What lies between two wells is a model."),
    ("flora", "Flora", "Plant records. Rare plants are not pinpointed."),
    ("fauna", "Fauna", "Animal records. A sighting is not a population."),
    ("habitat", "Habitat", "Land cover, and an estimate of what it suits."),
    ("archaeology", "Archaeology", "Sites and collections. Exact places are held back."),
    ("people-dna-land", "People, DNA & land", "Family and land history. Living people stay private."),
    ("roads-rail-trade", "Roads, rail & trade", "Routes old and new, with the date of each map."),
)


def subjects(theme: Theme) -> Chart:
    counts = Counter(next(item["artifact_ref"] for item in record["artifacts"] if item["role"] == "DATASET").split("/")[2] for record in releases())
    charts.claim(set(counts) <= {lane for lane, *_ in SUBJECTS}, "every dataset has a subject")
    watersheds = len(charts.drainage()["table"])
    columns, gap, top = 4, 14, 104
    wide = (PAGE - 60 - (columns - 1) * gap) / columns
    tall = 54 + 19 * max(len(wrap(text, 14, wide - 32)) for *_, text in SUBJECTS)
    title = "Thirteen subjects, one Kansas"
    subtitle = f"Each keeps apart things that are easy to confuse. Blue marks the {_WORDS[len(counts)]} with released datasets."
    board = Board(theme, PAGE, top + 5 * tall + 4 * gap + 28, title, "", "",
                  f"{title}. {subtitle} " + " ".join(f"{name}{f' ({_datasets(counts[lane])})' if counts[lane] else ''}: {text}" for lane, name, text in SUBJECTS)
                  + f" In the middle is a map of Kansas made of {commas(watersheds)} watersheds.")
    _heading(board, title, subtitle)
    # Clockwise from the top left; the last cell holds the total.
    cells = [(column, 0) for column in range(4)] + [(3, row) for row in range(1, 4)] + [(column, 4) for column in (2, 1, 0)] + [(0, row) for row in (3, 2, 1)]
    blue = theme.series[0]
    corner = lambda column, row: (30 + column * (wide + gap), top + row * (tall + gap))
    for (lane, name, text), cell in zip(SUBJECTS, cells, strict=True):
        x, y = corner(*cell)
        board.box(x, y, wide, tall, border=blue if counts[lane] else None)
        board.text(x + 16, y + 28, name, 16, weight=700)
        if counts[lane]:
            board.text(x + wide - 14, y + 28, _datasets(counts[lane]), 13.5, weight=600, colour=blue, anchor="end")
        board.paragraph(x + 16, y + 50, text, 14, wide - 32, colour=theme.muted, leading=19 / 14)
    x, y = corner(3, 4)
    board.box(x, y, wide, tall, fill=blue, border=blue)
    on_blue = "#FFFFFF" if theme is LIGHT else "#0B1626"
    total = str(sum(counts.values()))
    board.text(x + 16, y + 50, total, 40, weight=700, colour=on_blue)
    beside = 28 + text_width(total, 40, bold=True)
    board.paragraph(x + beside, y + 32, "datasets released so far", 15, wide - beside - 10, weight=600, colour=on_blue, leading=1.3)
    board.text(x + 16, y + tall - 18, "Free to download", 14, colour=on_blue)

    room = 2 * wide + gap - 20
    x, y = corner(1, 1)
    high = charts.kansas().height * room / charts.kansas().width
    space = 3 * tall + 2 * gap
    _river_map(board, x + 10, y + (space - high) / 2 - 10, room)
    board.text(x + 10 + room / 2, y + (space + high) / 2 + 20, f"{commas(watersheds)} watersheds, each joined to the next one downstream", 14, colour=theme.muted, anchor="middle")
    return board


_WORDS = ("none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen")


def _datasets(count: int) -> str:
    return f"{count} dataset{'' if count == 1 else 's'}"


DIAGRAMS: tuple[Picture, ...] = (
    Picture("request", request),
    Picture("lifecycle", lifecycle),
    Picture("claim", claim),
    Picture("subjects", subjects),
    Picture("study", study),
    Picture("loop", loop),
    Picture("wiki", wiki),
)
