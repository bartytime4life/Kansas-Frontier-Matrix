"""The sample brief must match the released data, and its PDF must match its page."""
from __future__ import annotations

import hashlib
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TOOL = ROOT / "tools/docs/samples/build_wheat_brief.py"
BRIEF = ROOT / "docs/help/samples/sumner-county-wheat"


def test_the_page_and_table_match_the_released_data():
    done = subprocess.run([sys.executable, "-B", str(TOOL), "--check"], capture_output=True, text=True, check=False)
    assert done.returncode == 0, done.stdout + done.stderr


def test_the_pdf_was_printed_from_this_page_and_has_two_pages():
    data = BRIEF.with_suffix(".pdf").read_bytes()
    page = hashlib.sha256(BRIEF.with_suffix(".html").read_bytes()).hexdigest()
    assert data.startswith(b"%PDF-") and data.endswith(f"% page-sha256 {page}\n".encode("ascii"))
    assert re.search(rb"/Type\s*/Pages\b[^>]*?/Count 2\b|/Count 2\b[^>]*?/Type\s*/Pages\b", data)


def test_it_says_it_is_a_sample_on_both_pages_and_names_no_price():
    text = BRIEF.with_suffix(".html").read_text(encoding="utf-8")
    assert text.count('<span class="sample">Sample</span>') == 2
    assert "not ordered by a client" in text and "$" not in text


def test_the_project_page_repeats_the_brief_correctly():
    text = BRIEF.with_suffix(".html").read_text(encoding="utf-8")
    page = (ROOT / "docs/help/work-with-kfm.md").read_text(encoding="utf-8")
    assert "12.4 million" in text and "38% more" in text and "ranked 53rd of 71" in text and "64 of 99" in text
    assert "12.4 million bushels, 38% more" in page and "52 of the 71 counties" in page and "All 99 years" in page
    gallery = (ROOT / "docs/gallery/README.md").read_text(encoding="utf-8")
    for fact in ("77 of 105 counties", "1.9 °F warmer than the first 30", "71% of recorded Kansas earthquakes came in three years"):
        assert fact in page and fact in gallery, fact
