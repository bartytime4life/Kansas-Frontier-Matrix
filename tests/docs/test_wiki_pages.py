"""The wiki's copies of the guides must match the guides and lead somewhere."""
from __future__ import annotations

import importlib.util
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote

import pytest

ROOT = Path(__file__).resolve().parents[2]
TOOL = ROOT / "tools" / "docs" / "wiki" / "build_wiki_pages.py"
SYNC = ROOT / "tools" / "docs" / "wiki" / "sync_kfm_github_wiki.ps1"
WIKI = ROOT / "docs" / "wiki"
GITHUB = "https://github.com/bartytime4life/Kansas-Frontier-Matrix/"
PICTURES = "https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/"


@pytest.fixture(scope="module")
def tool():
    spec = importlib.util.spec_from_file_location("kfm_build_wiki_pages", TOOL)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    try:
        spec.loader.exec_module(module)
        yield module
    finally:
        sys.modules.pop(spec.name, None)


def links(text: str) -> list[str]:
    prose = re.sub(r"^```.*?^```$|`[^`\n]+`", "", text, flags=re.DOTALL | re.MULTILINE)
    return [target for _, target in re.findall(r'(\]\(|\b(?:href|src|srcset)=")([^)"\s]+)', prose)]


def test_every_copy_matches_its_guide():
    done = subprocess.run([sys.executable, "-B", str(TOOL), "--check"], capture_output=True, text=True, check=False)
    assert done.returncode == 0, done.stdout + done.stderr


def test_the_publishing_script_knows_every_copy(tool):
    script = SYNC.read_text(encoding="utf-8")
    published = re.findall(r'"([^"]+\.md)"', re.search(r"\$Pages\s*=\s*@\((.*?)\n\)", script, re.DOTALL)[1])
    sources = dict(re.findall(r'"([^"]+\.md)" = "([^"]+\.md)"', re.search(r"\$SourcePageNames\s*=\s*@\{(.*?)\n\}", script, re.DOTALL)[1]))
    assert {f"{page.native}.md": page.file for page in tool.PAGES}.items() <= sources.items()
    assert {f"{page.native}.md" for page in tool.PAGES} <= set(published)
    # Every published page exists, and every page in the folder is published.
    files = {sources.get(name, name) for name in published}
    assert files == {path.name for path in WIKI.glob("*.md")} - {"README.md"}


def test_the_menu_reaches_every_page():
    menu = {target for target in links((WIKI / "_Sidebar.md").read_text(encoding="utf-8")) if target.endswith(".md")}
    assert menu == {path.name for path in WIKI.glob("*.md")} - {"README.md", "_Sidebar.md", "_Footer.md"}


@pytest.mark.parametrize("path", sorted(path for path in WIKI.glob("*.md") if path.name != "README.md"), ids=lambda path: path.stem)
def test_links_lead_somewhere_from_the_wiki(tool, path):
    text = path.read_text(encoding="utf-8")
    for target in links(text):
        file, _, name = target.partition("#")
        if target.startswith(PICTURES):
            assert (ROOT / file.removeprefix(PICTURES)).is_file(), target
        elif target.startswith((f"{GITHUB}blob/main/", f"{GITHUB}tree/main/")):
            place = ROOT / unquote(file.removeprefix(GITHUB).split("/main/", 1)[1])
            assert place.exists(), target
            if name and place.suffix == ".md":
                assert name in tool.anchors(place.read_text(encoding="utf-8")), target
        elif not re.match(r"[a-z]+:", target):
            # Anything else has to be another wiki page or a heading on this one.
            assert "/" not in file, f"{target} does not work from the wiki"
            words = (WIKI / file).read_text(encoding="utf-8") if file else text
            assert not name or name in tool.anchors(words), target


def test_no_callout_is_hidden_in_a_collapsed_section():
    """GitHub formats "> [!NOTE]" only outside <details>. Inside one, the brackets show as they are, so use a bold label."""
    front = ("README.md", "CONTRIBUTING.md", "docs/README.md", "docs/installation.md", "docs/encyclopedia/README.md", "docs/runbooks/README.md")
    pages = [ROOT / name for name in front] + [path for folder in ("wiki", "help", "gallery") for path in (ROOT / "docs" / folder).glob("*.md")]
    found = []
    for path in pages:
        text = re.sub(r"^```.*?^```$", "", path.read_text(encoding="utf-8"), flags=re.DOTALL | re.MULTILINE)
        inside = 0
        for part in re.split(r"(<details\b|</details>)", text):
            inside += {"<details": 1, "</details>": -1}.get(part, 0)
            if inside:
                found += [f"{path.relative_to(ROOT)}: {line}" for line in re.findall(r"^ *> *\[![A-Z]+\].*$", part, re.MULTILINE)]
    assert not found


def test_a_guide_with_a_dead_link_stops_the_build(tool):
    page = tool.PAGES[0]
    with pytest.raises(tool.BrokenLink, match="does not exist"):
        tool.address("no-such-page.md", page)
    with pytest.raises(tool.BrokenLink, match="no such heading"):
        tool.address("data-catalog.md#no-such-heading", page)


def test_code_is_copied_as_it_is(tool):
    page = next(page for page in tool.PAGES if page.file == "kfm-suite.md")
    text = 'Use `[a](../README.md)` here.\n\n```html\n<img src="../a.svg">\n```\n\n[`docs/`](../README.md)\n'
    changed = tool.converted(text, page)
    assert "`[a](../README.md)`" in changed and '<img src="../a.svg">' in changed
    assert f"[`docs/`]({GITHUB}blob/main/docs/README.md)" in changed


def test_the_gallery_uses_the_same_wiki_names(tool):
    source = (ROOT / "tools" / "docs" / "gallery" / "build_gallery.py").read_text(encoding="utf-8")
    names = {page.source: page.file for page in tool.PAGES}
    assert f'GALLERY_PAGE: "{names["docs/gallery/README.md"]}", CATALOG_PAGE: "{names["docs/gallery/data-catalog.md"]}"' in source
