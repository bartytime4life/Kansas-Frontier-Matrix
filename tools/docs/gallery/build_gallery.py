#!/usr/bin/env python3
"""Draw the KFM data gallery and fill in the pages that show it.

    python3 tools/docs/gallery/build_gallery.py            draw everything again
    python3 tools/docs/gallery/build_gallery.py --check    only report what is out of date
    python3 tools/docs/gallery/build_gallery.py --social-card card.svg

Pictures go to ``docs/gallery/``. A page asks for a picture, a chart or a data
table with a pair of comments, and this tool writes what belongs between them.
Wiki pages get full addresses, because the GitHub Wiki is a separate repository:

    <!-- gallery:start chart population-change -->
    <!-- gallery:end -->

Standard library only. The same input files always give the same output bytes.
"""
from __future__ import annotations

import argparse
import os
import re
import sys
from functools import lru_cache
from html import escape
from pathlib import Path
from typing import Callable

sys.path.insert(0, str(Path(__file__).resolve().parent))

import gallery_charts as charts  # noqa: E402
from gallery_catalog import Dataset, datasets, size  # noqa: E402
from gallery_charts import GALLERY, ROOT, Entry, commas  # noqa: E402
from gallery_diagrams import DIAGRAMS  # noqa: E402
from gallery_pictures import PICTURES, social_card  # noqa: E402
from gallery_svg import LIGHT, THEMES, Chart  # noqa: E402

OUTPUT = ROOT / "docs" / "gallery"
GALLERY_PAGE = OUTPUT / "README.md"
CATALOG_PAGE = OUTPUT / "data-catalog.md"
WIKI = ROOT / "docs" / "wiki"
WIKI_NAMES = {GALLERY_PAGE: "kansas-in-charts.md", CATALOG_PAGE: "data-catalog.md"}  # see tools/docs/wiki/build_wiki_pages.py
WIKI_PICTURES = "https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main"
SAME_IN_BOTH_THEMES = {"hero"}
PAGES = ("README.md", "docs/README.md", "docs/installation.md", "docs/gallery/*.md", "docs/help/*.md", "docs/wiki/*.md")
BLOCK = re.compile(r"(<!-- gallery:start ([a-z-]+)(?: ([a-z0-9-]+))? -->\n).*?(<!-- gallery:end -->)", re.DOTALL)


@lru_cache(maxsize=1)
def drawings() -> dict[str, tuple[Path, Chart, dict[str, str]]]:
    """Every picture by name: its file, its light version, and the file contents to write."""
    out = {}
    for folder, entries in (("charts", GALLERY), ("pictures", PICTURES + DIAGRAMS)):
        for entry in entries:
            path = OUTPUT / folder / f"{entry.slug}.svg"
            themes = (LIGHT,) if entry.slug in SAME_IN_BOTH_THEMES else THEMES
            drawn = {theme.name: entry.draw(theme) for theme in themes}
            files = {str(path if name == "light" else path.with_name(f"{entry.slug}-dark.svg")): chart.render() for name, chart in drawn.items()}
            out[entry.slug] = (path, drawn["light"], files)
    return out


def relative(target: Path | str, page: Path) -> str:
    """The address to write on a page for a file of the repository."""
    path = ROOT / target
    if page.parent == WIKI:
        return WIKI_NAMES.get(path) or f"{WIKI_PICTURES}/{path.relative_to(ROOT).as_posix()}"
    return os.path.relpath(path, page.parent).replace(os.sep, "/")


def image(slug: str, page: Path, width: str = "100%") -> str:
    path, chart, files = drawings()[slug]
    alt = escape(f"{chart.title}. {chart.description}" if chart.title.rstrip(".") not in chart.description else chart.description)
    source = f'<img src="{relative(path, page)}" width="{width}" alt="{alt}">'
    if len(files) == 1:
        return source
    dark = relative(path.with_name(f"{slug}-dark.svg"), page)
    return f'<picture><source media="(prefers-color-scheme: dark)" srcset="{dark}">{source}</picture>'


def entry_for(slug: str) -> Entry:
    return next(entry for entry in GALLERY if entry.slug == slug)


def dataset_for(name: str) -> Dataset:
    return next(item for item in datasets() if item.note.dataset == name)


def picture(slug: str, page: Path) -> str:
    return image(slug, page)


def chart(slug: str, page: Path) -> str:
    entry = entry_for(slug)
    name = dataset_for(entry.dataset).note.name.lower()
    return f"{image(slug, page)}\n\n{entry.caption()}\n[Get the data: {name}]({relative(CATALOG_PAGE, page)}#{entry.dataset})."


def gallery(_: str, page: Path) -> str:
    """Every chart, grouped by subject."""
    sections = list(dict.fromkeys(entry.section for entry in GALLERY))
    parts = [" · ".join(f"[{name}](#{anchor(name)})" for name in sections)]
    for section in sections:
        parts.append(f"## {section}")
        for entry in GALLERY:
            if entry.section == section:
                parts.append(f'<a id="{entry.slug}"></a>\n\n### {drawings()[entry.slug][1].title}\n\n{chart(entry.slug, page)}')
    return "\n\n".join(parts)


def anchor(heading: str) -> str:
    return re.sub(r"[^a-z0-9 -]", "", heading.lower()).replace(" ", "-")


def use(dataset: Dataset) -> str:
    if dataset.commercial:
        return "Yes, name the source"
    raise ValueError(f"Say what {dataset.note.dataset} may be used for: its terms are non-commercial")


def dataset_table(_: str, page: Path) -> str:
    lines = ["| Dataset | Years | Rows | Commercial use |", "|---|---|---:|---|"]
    for item in datasets():
        lines.append(f"| [{item.note.name}]({relative(CATALOG_PAGE, page)}#{item.note.dataset}) | {item.years} | {commas(item.rows)} | {use(item)} |")
    return "\n".join(lines)


def catalog(_: str, page: Path) -> str:
    """One section for each dataset: what it holds, what it looks like, and every file."""
    parts = []
    for section in dict.fromkeys(item.note.section for item in datasets()):
        parts.append(f"## {section}")
        parts += [_dataset(item, page) for item in datasets() if item.note.section == section]
    return "\n\n".join(parts)


def _dataset(item: Dataset, page: Path) -> str:
    slug = next(entry.slug for entry in GALLERY if entry.dataset == item.note.dataset)
    facts = (("Years", item.years), ("Size", f"{commas(item.rows)} rows, {size(sum(entry.bytes for entry in item.files))}"),
             ("Commercial use", use(item)), ("Terms in the release record", escape(item.terms)),
             ("Published by", "<br>".join(escape(name) for name in item.publishers)))
    side = "<br><br>".join(f"<strong>{name}</strong><br>{value}" for name, value in facts)
    lines = [
        f'<a id="{item.note.dataset}"></a>', "", f"### {item.note.name}", "", item.note.about, "",
        "<table><tr>",
        f'<td width="56%" valign="top"><a href="{relative(GALLERY_PAGE, page)}#{slug}">{image(slug, page)}</a></td>',
        f'<td valign="top">{side}</td>', "</tr></table>", "",
        "| File | Each row is | Rows | Size |", "|---|---|---:|---:|",
        *(f"| [`{entry.name}`]({relative(entry.path, page)}) | {entry.about} | {commas(entry.rows) if entry.rows is not None else 'map'} | {size(entry.bytes)} |"
          for entry in item.files), "",
        f"**Know before you use it.** {item.note.know}", "",
        f"[Dataset card]({relative(item.card, page)}) · [release record]({relative(item.record, page)}) · "
        f"[checksums]({relative(item.folder, page)}/sha256sums.txt)",
    ]
    return "\n".join(lines)


BLOCKS: dict[str, Callable[[str, Path], str]] = {
    "picture": picture, "chart": chart, "gallery": gallery, "dataset-table": dataset_table, "catalog": catalog,
}


def filled(page: Path) -> str:
    """The page with every generated block written again; everything else is kept as it is."""
    def write(found: re.Match[str]) -> str:
        return f"{found[1]}\n{BLOCKS[found[2]](found[3] or '', page)}\n\n{found[4]}"
    return BLOCK.sub(write, page.read_text(encoding="utf-8"))


def pages() -> list[Path]:
    return [path for pattern in PAGES for path in sorted(ROOT.glob(pattern))]


def planned() -> dict[Path, str]:
    """Every file this tool owns or fills in, with the contents it should have."""
    out = {Path(name): text for _, _, files in drawings().values() for name, text in files.items()}
    out.update({page: filled(page) for page in pages()})
    return out


def leftovers(plan: dict[Path, str]) -> list[Path]:
    return [path for folder in ("charts", "pictures") for path in sorted((OUTPUT / folder).glob("*.svg")) if path not in plan]


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Draw the KFM data gallery and fill in the pages that show it.")
    parser.add_argument("--check", action="store_true", help="report files that are out of date and change nothing")
    parser.add_argument("--social-card", metavar="FILE", type=Path, help="only draw the card that other sites show beside a link to the repository")
    args = parser.parse_args(arguments)
    if args.social_card:
        args.social_card.write_text(social_card(LIGHT).render(), encoding="utf-8")
        print(f"Drew {args.social_card}. GitHub takes it as a PNG, 1280 by 640.")
        return 0
    plan = planned()
    changed = [path for path, text in plan.items() if not path.is_file() or path.read_text(encoding="utf-8") != text]
    stale = leftovers(plan)
    if args.check:
        for path in changed + stale:
            print(f"Out of date: {path.relative_to(ROOT)}")
        if changed or stale:
            print("Run: python3 tools/docs/gallery/build_gallery.py")
            return 1
        print(f"The gallery is up to date: {len(drawings())} pictures, {len(datasets())} datasets.")
        return 0
    for path in changed:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(plan[path], encoding="utf-8")
    for path in stale:
        path.unlink()
    print(f"Wrote {len(changed)} files and removed {len(stale)}. {len(plan) - len(changed)} were already up to date.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
