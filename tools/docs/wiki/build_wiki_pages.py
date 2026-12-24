#!/usr/bin/env python3
"""Make the wiki's copies of the help pages and the data gallery.

    python3 tools/docs/wiki/build_wiki_pages.py            write the pages again
    python3 tools/docs/wiki/build_wiki_pages.py --check    only report what is out of date

The guides are written once, in ``docs/help/``, ``docs/gallery/`` and
``docs/installation.md``. The GitHub Wiki is a separate repository, so a link such
as ``../installation.md`` leads nowhere there. This tool copies each guide into
``docs/wiki/`` with addresses that work from the wiki:

* a guide that has its own wiki page becomes a link to that page,
* any other file becomes its address on GitHub, on the ``main`` branch,
* a picture becomes its raw address on GitHub, on the ``main`` branch.

It stops if a link leads to a file or a heading that does not exist. A page that
belongs on the wiki only in part marks that part with ``<!-- wiki:start -->`` and
``<!-- wiki:end -->``. Standard library only. It never contacts the wiki; publishing
is the job of ``sync_kfm_github_wiki.ps1``.
"""
from __future__ import annotations

import argparse
import posixpath
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[3]
WIKI = "docs/wiki"
GITHUB = "https://github.com/bartytime4life/Kansas-Frontier-Matrix"
FILES = f"{GITHUB}/blob/main"
FOLDERS = f"{GITHUB}/tree/main"
PICTURES = "https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main"
MEDIA = {".svg", ".webp", ".jpg", ".jpeg", ".png", ".gif"}


@dataclass(frozen=True)
class Page:
    """One wiki page and the guide it is made from."""

    file: str
    native: str
    source: str
    title: str
    ending: str = ""


PAGES = (
    Page("kansas-in-charts.md", "Kansas-in-Charts", "docs/gallery/README.md", "Kansas in charts"),
    Page("data-catalog.md", "Data-Catalog", "docs/gallery/data-catalog.md", "Data catalog"),
    Page("website-tour.md", "Website-Tour", "docs/help/website.md", "Tour the website"),
    Page("how-it-works.md", "How-It-Works", "docs/help/how-it-works.md", "How KFM works"),
    Page("kfm-suite.md", "The-KFM-Suite", "docs/help/suite.md", "The KFM suite"),
    Page("install-and-update.md", "Install-and-Update", "docs/installation.md", "Install and update KFM",
         "## The full guide\n\nThe [installation guide in the repository](installation.md) has the rest: the test setup, the shared\n"
         "JavaScript workspace, the Studio and every setting."),
    Page("uninstall.md", "Uninstall", "docs/help/uninstall.md", "Uninstall KFM"),
    Page("troubleshooting.md", "Troubleshooting", "docs/help/troubleshooting.md", "Troubleshooting"),
    Page("faq.md", "FAQ", "docs/help/faq.md", "Questions and answers"),
    Page("work-with-kfm.md", "Work-with-KFM", "docs/help/work-with-kfm.md", "Use KFM for a project"),
)
# These pages are written by hand for the wiki, and stand in for a page of the repository.
STAND_INS = {"docs/help/README.md": "Home.md", "docs/wiki/README.md": None}

META = re.compile(r"\A<!-- \[KFM_META_BLOCK_V2\]\n(.*?)\[/KFM_META_BLOCK_V2\] -->\n+", re.DOTALL)
PART = re.compile(r"<!-- wiki:start -->\n(.*?)<!-- wiki:end -->", re.DOTALL)
GALLERY_MARK = re.compile(r"^<!-- gallery:(?:start [a-z0-9 -]+|end) -->\n\n?", re.MULTILINE)
CODE = re.compile(r"(^```.*?^```$|`[^`\n]+`)", re.DOTALL | re.MULTILINE)
LINK = re.compile(r'(\]\(|\b(?:href|src|srcset)=")([^)"\s]+)')


class BrokenLink(ValueError):
    """A guide links to something that is not there."""


def heading_id(text: str) -> str:
    """The name GitHub gives a heading, so ``## Quick start: run it`` becomes ``quick-start-run-it``."""
    plain = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", re.sub(r"<[^>]+>", "", text)).replace("`", "").strip().lower()
    return re.sub(r"[^\w\- ]", "", plain).replace(" ", "-")


@lru_cache(maxsize=None)
def anchors(text: str) -> frozenset[str]:
    prose = re.sub(r"^```.*?^```$", "", text, flags=re.DOTALL | re.MULTILINE)
    found = [heading_id(line) for line in re.findall(r"^#{1,6} (.+)$", prose, re.MULTILINE)]
    repeated = [f"{name}-{number}" for name in set(found) for number in range(1, found.count(name))]
    return frozenset(found) | frozenset(repeated) | frozenset(re.findall(r'\b(?:id|name)="([^"]+)"', prose))


def read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


@lru_cache(maxsize=None)
def body(page: Page) -> str:
    """The guide's own words: no metadata, no tool comments, and only the marked part if it has one."""
    text = META.sub("", read(page.source), count=1)
    part = PART.search(text)
    if part:
        text = f"# {page.title}\n\n{part[1].strip()}\n"
    if page.ending:
        text = f"{text.rstrip()}\n\n{page.ending}\n"
    return GALLERY_MARK.sub("", text)


def updated(page: Page) -> str:
    meta = META.match(read(page.source))
    date = re.search(r"^updated: (\d{4}-\d{2}-\d{2})$", meta[1], re.MULTILINE) if meta else None
    if not date:
        raise ValueError(f"{page.source} has no 'updated' date in its metadata")
    return date[1]


def wiki_page(path: str) -> tuple[str, str] | None:
    """The wiki file that stands for a repository file, with the text a reader will find there."""
    for page in PAGES:
        if page.source == path:
            return page.file, body(page)
    if path in STAND_INS:
        return (STAND_INS[path], read(f"{WIKI}/{STAND_INS[path]}")) if STAND_INS[path] else None
    if posixpath.dirname(path) == WIKI and path.endswith(".md"):
        return posixpath.basename(path), read(path)
    return None


def address(target: str, page: Page) -> str:
    """The address on the wiki for one link in a guide."""
    if re.match(r"[a-z][a-z0-9+.-]*:", target):
        return target
    path, _, name = target.partition("#")
    where = posixpath.normpath(posixpath.join(posixpath.dirname(page.source), path)) if path else page.source
    file = ROOT / unquote(where)
    if not file.exists():
        raise BrokenLink(f"{page.source} links to {target}, which does not exist")
    if name and file.suffix == ".md" and name not in anchors(read(where)):
        raise BrokenLink(f"{page.source} links to {target}, but {where} has no such heading")
    suffix = f"#{name}" if name else ""
    if file.suffix.lower() in MEDIA:
        return f"{PICTURES}/{where}"
    if file.is_dir():
        return f"{FOLDERS}/{where}"
    if not path and name in anchors(body(page)):
        return suffix
    # A guide that is copied only in part ends with a link to the whole one.
    whole = not path or (page.ending and where == page.source)
    copy = None if whole else wiki_page(where)
    if copy and (not name or name in anchors(copy[1])):
        return f"{copy[0]}{suffix}"
    return f"{FILES}/{where}{suffix}"


def converted(text: str, page: Page) -> str:
    """The text with every link outside code changed to its address on the wiki."""
    pieces = CODE.split(text)
    # The words of a link can be code, as in [`file.py`](file.py). Each piece of code
    # is set aside while the links are changed, so that such a link stays whole.
    code = pieces[1::2]
    held = "".join(piece if index % 2 == 0 else f"\x00{index // 2}\x00" for index, piece in enumerate(pieces))
    changed = LINK.sub(lambda link: link[1] + address(link[2], page), held)
    return re.sub(r"\x00(\d+)\x00", lambda mark: code[int(mark[1])], changed)


def render(page: Page) -> str:
    header = (
        "<!--\nKFM_WIKI_SOURCE\n"
        f"page_id: {page.native}\ntitle: {page.title}\nstatus: public guide\nupdated: {updated(page)}\n"
        "authority: orientation-only; repository evidence and adopted authority outrank this page\n"
        f"source_path: {WIKI}/{page.file}\n"
        f"made_from: {page.source}\n"
        "made_by: tools/docs/wiki/build_wiki_pages.py. Edit the guide it is made from, not this copy.\n"
        "publication_effect: none until reviewed source is separately synchronized\n-->\n\n"
    )
    return header + converted(body(page), page)


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Make the wiki's copies of the help pages and the data gallery.")
    parser.add_argument("--check", action="store_true", help="report pages that are out of date and change nothing")
    args = parser.parse_args(arguments)
    plan = {ROOT / WIKI / page.file: render(page) for page in PAGES}
    changed = [path for path, text in plan.items() if not path.is_file() or path.read_text(encoding="utf-8") != text]
    if args.check:
        for path in changed:
            print(f"Out of date: {path.relative_to(ROOT)}")
        if changed:
            print("Run: python3 tools/docs/wiki/build_wiki_pages.py")
            return 1
        print(f"The wiki copies are up to date: {len(plan)} pages.")
        return 0
    for path in changed:
        path.write_text(plan[path], encoding="utf-8")
    print(f"Wrote {len(changed)} pages. {len(plan) - len(changed)} were already up to date.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
