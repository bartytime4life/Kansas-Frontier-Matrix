#!/usr/bin/env python3
"""Fine-tune a Kraken reader on accepted pages and measure its errors on the test pages.

    python scripts/field-notes/train.py <collect.py output> <base model> <new output folder> [--device cuda:0]

It stops unless all 200 pages were settled: accepted by collect.py, or held. Errors are counted by `ketos test` on
pages from volumes the reader never saw. The base model is measured on the same pages, so the gain is visible.
--rehearsal runs the same steps on fewer pages to check the machinery. Its folder says so and must not be published.

Base model used in planning: McCATMuS, https://doi.org/10.5281/zenodo.13788177 (CC BY 4.0).
Needs Python 3.10 to 3.12: pip install kraken opencv-python-headless
"""
import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from prepare import PAGES, cut  # noqa: E402

SETS = ("train", "validation", "test")


def ready(summary: dict, pages: list[dict]) -> list[str]:
    """Reasons this is not the finished sprint. Empty when it is."""
    held, accepted = set(summary["pages_held"]), {name for names in summary["pages_accepted"].values() for name in names}
    missing = [page["id"] for page in pages if page["id"] not in held | accepted]
    reasons = [f"{len(missing)} of {len(pages)} pages are not settled yet"] if missing else []
    return reasons + [f"no accepted {name} pages" for name in SETS if not summary["pages_accepted"][name]]


def rates(report: str) -> dict:
    """Error counts from the ketos test report. Stops when they are missing, so none is ever filled in."""
    count = lambda label: (match := re.search(rf"^(-?[\d.]+)%?\s+{label}$", report, re.M)) and float(match[1])
    characters, errors, words = count("Characters"), count("Errors"), count("Word Accuracy")
    if not characters or errors is None or words is None:
        raise SystemExit("ketos test gave no error count. Nothing was recorded.\n" + report[-2000:])
    return {"characters": int(characters), "errors": int(errors), "character_error_rate": round(errors / characters, 4), "word_error_rate": round(1 - words / 100, 4)}


def run(ketos: str, *args: str) -> str:
    done = subprocess.run([ketos, *args], capture_output=True, text=True)
    if done.returncode:
        raise SystemExit(f"ketos {' '.join(args)} failed\n{(done.stdout + done.stderr)[-3000:]}")
    return done.stdout + done.stderr


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("truth", type=Path)
    parser.add_argument("base", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--device", default="cpu")
    parser.add_argument("--rehearsal", action="store_true")
    parser.add_argument("--epochs", type=int, help="fixed number of epochs, for a rehearsal")
    args = parser.parse_args()
    pages = json.loads(PAGES.read_text())
    summary = json.loads((args.truth / "summary.json").read_text())
    reasons = ready(summary, pages)
    if reasons and not args.rehearsal:
        raise SystemExit("Not training: " + "; ".join(reasons) + ".")
    if args.out.exists():
        raise SystemExit(f"{args.out} already exists. Use a new folder so that results are not mixed.")
    args.out.mkdir(parents=True)
    ketos = shutil.which("ketos", path=str(Path(sys.executable).parent)) or shutil.which("ketos") or "ketos"

    import cv2
    by_id = {page["id"]: page for page in pages}
    work = args.out / "work"
    work.mkdir()
    def place(name: str) -> None:
        cv2.imwrite(str(work / f"{name}.png"), cut(by_id[name]))
        shutil.copy(args.truth / f"{name}.xml", work)
    names = {part: summary["pages_accepted"][part] for part in SETS}
    with ThreadPoolExecutor(6) as pool:
        list(pool.map(place, [name for part in SETS for name in names[part]]))
    for part in SETS:
        (work / f"{part}.txt").write_text("".join(f"{(work / name).resolve()}.xml\n" for name in names[part]))

    test = ("-f", "page", "-u", "NFD", "-e", str(work / "test.txt"))
    before = run(ketos, "-d", args.device, "test", "-m", str(args.base), *test)
    stop = ("-q", "fixed", "-N", str(args.epochs)) if args.epochs else ()
    run(ketos, "-d", args.device, "train", "-f", "page", "-i", str(args.base), "--resize", "union", "-u", "NFD", "-r", "0.0001",
        "-o", str(args.out / "model"), "-t", str(work / "train.txt"), "-e", str(work / "validation.txt"), *stop)
    best = sorted((args.out / "model").glob("best_*"))
    if not best:
        raise SystemExit("Training wrote no best model. Nothing was recorded.")
    after = run(ketos, "-d", args.device, "test", "-m", str(best[-1]), *test)
    (args.out / "test-before.txt").write_text(before)
    (args.out / "test-after.txt").write_text(after)
    result = {
        "rehearsal": bool(args.rehearsal), "may_be_published": not args.rehearsal,
        "model": best[-1].name, "model_sha256": hashlib.sha256(best[-1].read_bytes()).hexdigest(),
        "base_model": args.base.name, "base_model_sha256": hashlib.sha256(args.base.read_bytes()).hexdigest(),
        "pages": {part: len(names[part]) for part in SETS}, "pages_held": len(summary["pages_held"]), "readers": summary["readers"], "credits": summary["credits"],
        "test_before_fine_tuning": rates(before), "test_after_fine_tuning": rates(after),
        "kraken": run(ketos, "--version").strip(),
    }
    (args.out / "result.json").write_text(json.dumps(result, indent=1, ensure_ascii=False) + "\n")
    print(json.dumps(result, indent=1, ensure_ascii=False))
