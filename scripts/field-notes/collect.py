#!/usr/bin/env python3
"""Turn volunteers' files into checked ground truth.

    python scripts/field-notes/collect.py <folder of files> <output folder> [--decisions decisions.json]

A line is accepted when two different readers typed the same words, or when a third person settled it in the
decisions file ({"<page id>": {"<line>": "words", or null for no writing}}). A page is accepted when every line is.
Pages that any reader marked as mentioning graves, a burial ground or a village are held and never written out.
Uses only the standard library.
"""
import argparse
import json
import re
import unicodedata
from collections import defaultdict
from pathlib import Path
from xml.sax.saxutils import escape, quoteattr

ROOT = Path(__file__).resolve().parents[2]
FORMAT = "kfm-field-notes-transcription"
NO_WRITING = None


def tidy(text: str) -> str:
    """Spacing and look-alike marks only. Spelling, capitals and punctuation stay as typed."""
    text = unicodedata.normalize("NFC", text).replace("\u2019", "'").replace("\u2032", "'").replace("\u2033", '"').replace("\u201d", '"').replace("\u201c", '"')
    return re.sub(r"\s+", " ", text).strip()


def read(folder: Path, pages: dict) -> tuple[dict, set, list, set]:
    """Each reader's newest answer for each page, the held pages, any problems, and credits."""
    typed, held, problems, credits = defaultdict(dict), set(), [], set()
    files = []
    for path in sorted(folder.glob("*.json")):
        try:
            data = json.loads(path.read_text())
            if data["format"] != FORMAT or data["version"] != 1 or not re.fullmatch(r"[0-9a-f]{8}", data["reader"]) or not isinstance(data["pages"], list):
                raise ValueError("not a field-notes file")
            files.append((str(data["savedAt"]), path.name, data))
        except (ValueError, KeyError, TypeError) as problem:
            problems.append(f"{path.name}: {problem}")
    for _, name, data in sorted(files, key=lambda item: item[:2]):
        for work in data["pages"]:
            page = pages.get(work.get("id"))
            if not page or work.get("lineCount") != page["lines"]:
                problems.append(f"{name}: page {work.get('id')} does not match the page list")
                continue
            # A held page stays held even when the rest of the entry is damaged or a later file unticks it.
            if work.get("sensitive"):
                held.add(page["id"])
            lines, skipped = work.get("lines"), work.get("skipped")
            if not isinstance(lines, dict) or not isinstance(skipped, list):
                problems.append(f"{name}: page {page['id']} is damaged")
                continue
            answers = {int(line): tidy(text) for line, text in lines.items() if line.isdigit() and isinstance(text, str) and tidy(text)}
            answers.update({line: NO_WRITING for line in skipped if isinstance(line, int)})
            if set(answers) != set(range(page["lines"])):
                problems.append(f"{name}: page {page['id']} is not finished")
                continue
            typed[page["id"]][data["reader"]] = answers
        if isinstance(data.get("credit"), str) and data["credit"].strip():
            credits.add(data["credit"].strip())
    return typed, held, problems, credits


def settle(answers: dict, count: int, decided: dict) -> tuple[dict, dict]:
    """Lines two readers agree on or a third person decided, and the lines still open with what each reader typed."""
    accepted, open_lines = {}, {}
    for line in range(count):
        if str(line) in decided:
            value = decided[str(line)]
            accepted[line] = NO_WRITING if value is None else tidy(value)
            continue
        votes = defaultdict(list)
        for reader, lines in answers.items():
            votes[lines[line]].append(reader)
        agreed = [text for text, readers in votes.items() if len(readers) >= 2]
        if len(agreed) == 1:
            accepted[line] = agreed[0]
        else:
            open_lines[line] = {reader: lines[line] for reader, lines in sorted(answers.items())}
    return accepted, open_lines


def page_xml(page: dict, shapes: list, accepted: dict) -> str:
    points = lambda values: " ".join(f"{x},{y}" for x, y in values)
    lines = []
    for number, shape in enumerate(shapes):
        text = accepted[number]
        # A word nobody could read teaches a reader nothing, so that line is left out.
        if text is NO_WRITING or not text or "[?]" in text:
            continue
        lines.append(f'<TextLine id="l{number}"><Coords points="{points(shape["boundary"])}"/><Baseline points="{points(shape["baseline"])}"/>'
                     f"<TextEquiv><Unicode>{escape(text)}</Unicode></TextEquiv></TextLine>")
    width, height = page["width"], page["height"]
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<PcGts xmlns="http://schema.primaresearch.org/PAGE/gts/pagecontent/2019-07-15">'
            f'<Page imageFilename={quoteattr(page["id"] + ".png")} imageWidth="{width}" imageHeight="{height}">'
            f'<TextRegion id="r"><Coords points="0,0 {width},0 {width},{height} 0,{height}"/>' + "".join(lines) + "</TextRegion></Page></PcGts>\n")


def collect(folder: Path, out: Path, decisions: dict, pages: dict, shapes_of) -> dict:
    typed, held, problems, credits = read(folder, pages)
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob("*.xml"):
        old.unlink()  # a page can be held or reopened later
    accepted_pages, review, compared, same = defaultdict(list), {}, 0, 0
    for name, answers in sorted(typed.items()):
        page = pages[name]
        if name in held:
            continue
        if len(answers) >= 2:
            first, second = [answers[reader] for reader in sorted(answers)][:2]
            compared += page["lines"]
            same += sum(first[line] == second[line] for line in range(page["lines"]))
        if len(answers) < 2:
            continue
        accepted, open_lines = settle(answers, page["lines"], decisions.get(name, {}))
        if open_lines:
            review[name] = open_lines
        else:
            (out / f"{name}.xml").write_text(page_xml(page, shapes_of(page), accepted))
            accepted_pages[page["set"]].append(name)
    summary = {
        "pages_needed": len(pages), "pages_typed_once": sum(len(a) == 1 for n, a in typed.items() if n not in held),
        "pages_accepted": {name: sorted(accepted_pages[name]) for name in ("train", "validation", "test")},
        "pages_waiting_for_a_third_reader": sorted(review), "pages_held": sorted(held),
        "lines_two_readers_compared": compared, "lines_two_readers_agreed": same,
        "readers": len({reader for answers in typed.values() for reader in answers}), "credits": sorted(credits), "problems": problems,
    }
    (out / "summary.json").write_text(json.dumps(summary, indent=1, ensure_ascii=False) + "\n")
    (out / "review.json").write_text(json.dumps(review, indent=1, ensure_ascii=False) + "\n")
    return summary


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("folder", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--decisions", type=Path)
    args = parser.parse_args()
    page_list = {page["id"]: page for page in json.loads((ROOT / "app" / "field-notes-pages.json").read_text())}
    summary = collect(args.folder, args.out, json.loads(args.decisions.read_text()) if args.decisions else {}, page_list,
                      lambda page: json.loads((ROOT / "public" / "field-notes" / f"{page['id']}.json").read_text()))
    done = sum(len(names) for names in summary["pages_accepted"].values())
    print(f"{done} of {summary['pages_needed']} pages accepted, {len(summary['pages_waiting_for_a_third_reader'])} need a third reader, {len(summary['pages_held'])} held, {len(summary['problems'])} problems. See {args.out}/summary.json")
