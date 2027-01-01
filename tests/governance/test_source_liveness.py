import importlib.util
import io
import json
import tempfile
import unittest
from contextlib import redirect_stdout
from datetime import date
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
TOOL = ROOT / "tools/probes/source_liveness.py"
spec = importlib.util.spec_from_file_location("source_liveness", TOOL)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


def _write_repo(tmp: Path, calendar: dict, manifests: dict[str, list[dict]]) -> Path:
    (tmp / "data/registry").mkdir(parents=True)
    (tmp / mod.CALENDAR).write_text(yaml.safe_dump(calendar), encoding="utf-8")
    for rel, sources in manifests.items():
        path = tmp / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"sources": sources}), encoding="utf-8")
    return tmp


MANIFEST = "data/raw/hydrology/demo/capture-manifest.json"


def _entry(**overrides):
    entry = {
        "id": "demo",
        "title": "Demo service",
        "host": "example.gov",
        "status": "active",
        "action_status": "none",
        "checked_on": "2026-12-01",
        "used_by": [{"dataset": "demo", "manifest": MANIFEST}],
    }
    entry.update(overrides)
    return entry


class RepositoryCalendarTests(unittest.TestCase):
    def test_repository_calendar_is_valid_and_covers_every_pin(self):
        calendar = mod.load_calendar(ROOT)
        pins = mod.load_pins(ROOT)
        self.assertGreater(len(pins), 0)
        report = mod.check_calendar(calendar, pins, ROOT, date(2026, 12, 23))
        self.assertEqual(report["errors"], [])


    def test_each_yearly_table_has_the_last_year_it_was_released_with(self):
        rows = {row["table"]: row for row in mod.load_calendar(ROOT)["yearly_tables"]}
        for name, row in rows.items():
            reports = list((ROOT / "data/published").glob(f"*/{name}/v*/validation_report.json"))
            if not reports:
                self.assertIn(name, {"kansas-state-well-levels", "kansas-statewide-crops"}, "only the website holds these two")
                continue
            newest = max(reports, key=lambda path: int(path.parent.name[1:]))
            report = json.loads(newest.read_text(encoding="utf-8"))
            years = [value for key, value in report.items() if key in {"years", "storm_events_years"}]
            years += [crop["years"] for crop in report["crops"].values()] if name == "kansas-county-crops" else []
            if years and name != "kansas-river-flow":
                self.assertEqual(row["last_year"], years[-1][-1], name)


class YearlyTableTests(unittest.TestCase):
    ROW = {"table": "demo", "title": "Demo", "source": "demo-source", "last_year": 2025, "next_year": 2026,
           "look_on": "2027-01-12", "date_basis": "published", "dates_page": "https://example.gov", "checked_on": "2027-01-01"}

    def check(self, *rows, today=date(2027, 1, 1)):
        errors, notes = [], []
        mod.check_yearly_tables(list(rows), {"demo-source"}, today, errors, notes)
        return errors, notes

    def test_a_table_is_quiet_until_its_day_and_then_a_note(self):
        self.assertEqual(self.check(self.ROW), ([], []))
        errors, notes = self.check(self.ROW, today=date(2027, 1, 12))
        self.assertEqual(errors, [])
        self.assertEqual(notes, ["demo: look for 2026 now, see https://example.gov"])

    def test_mistakes_are_errors(self):
        for change, text in (({"next_year": 2027}, "must follow"), ({"date_basis": "guess"}, "date_basis"),
                             ({"source": "nobody"}, "unknown source"), ({"look_on": "soon"}, "YYYY-MM-DD")):
            errors, _ = self.check({**self.ROW, **change})
            self.assertTrue(any(text in error for error in errors), change)
        self.assertTrue(any("listed twice" in error for error in self.check(self.ROW, self.ROW)[0]))
        self.assertIn("demo: missing title", self.check({k: v for k, v in self.ROW.items() if k != "title"})[0])


class CalendarRuleTests(unittest.TestCase):
    def run_check(self, entries, sources=None, today=date(2026, 12, 23)):
        with tempfile.TemporaryDirectory() as tmp:
            root = _write_repo(
                Path(tmp),
                {"schema_version": 1, "warn_days": 30, "sources": entries},
                {MANIFEST: sources if sources is not None else [{"key": "a", "url": "https://example.gov/a.csv"}]},
            )
            return mod.check_calendar(mod.load_calendar(root), mod.load_pins(root), root, today)

    def test_uncovered_pin_is_an_error(self):
        report = self.run_check([_entry(host="other.gov")])
        self.assertTrue(any("no calendar entry covers example.gov" in e for e in report["errors"]))

    def test_entry_must_list_the_manifest_it_covers(self):
        report = self.run_check([_entry(used_by=[])])
        self.assertTrue(any("does not list it in used_by" in e for e in report["errors"]))

    def test_sunsetting_needs_date_and_replacement(self):
        report = self.run_check([_entry(status="sunsetting")])
        self.assertIn("demo: sunsetting entries need a sunset_date", report["errors"])
        self.assertIn("demo: sunsetting entries need a replacement", report["errors"])

    def test_open_action_near_sunset_warns(self):
        report = self.run_check([_entry(status="sunsetting", sunset_date="2027-01-10", replacement="v2", action_status="open")])
        self.assertEqual(report["errors"], [])
        self.assertEqual(report["warnings"], ["demo: sunset date 2027-01-10 is in 18 days and the action is still open"])

    def test_done_action_near_sunset_is_only_a_note(self):
        report = self.run_check([_entry(status="sunsetting", sunset_date="2027-01-10", replacement="v2", action_status="done")])
        self.assertEqual(report["warnings"], [])
        self.assertEqual(len(report["notes"]), 1)

    def test_longest_url_prefix_wins(self):
        entries = [
            _entry(id="host-wide"),
            _entry(id="narrow", url_prefix="https://example.gov/v0/"),
        ]
        self.assertEqual(mod.match_entry("https://example.gov/v0/items", entries)["id"], "narrow")
        self.assertEqual(mod.match_entry("https://example.gov/v1/items", entries)["id"], "host-wide")

    def test_prefix_entry_does_not_cover_other_paths_on_its_host(self):
        entries = [_entry(id="narrow", url_prefix="https://example.gov/v0/")]
        self.assertIsNone(mod.match_entry("https://example.gov/v1/items", entries))

    def test_bad_date_and_status_are_errors(self):
        report = self.run_check([_entry(status="maybe", checked_on="soon")])
        self.assertIn("demo: unknown status 'maybe'", report["errors"])
        self.assertIn("demo: checked_on is not a YYYY-MM-DD date", report["errors"])


class LiveCheckTests(unittest.TestCase):
    def test_missing_file_is_error_unless_expected(self):
        pins = [
            {"manifest": MANIFEST, "key": "a", "url": "https://example.gov/a.csv"},
            {"manifest": MANIFEST, "key": "b", "url": "https://daily.example.gov/b.csv"},
        ]
        calendar = {"sources": [_entry(), _entry(id="daily", host="daily.example.gov", status="rolling_edition", expected_gone=True)]}
        report = mod.check_live(calendar, pins, probe=lambda url: "404", workers=1)
        self.assertEqual(report["errors"], ["demo: 404 https://example.gov/a.csv"])
        self.assertEqual(report["notes"], ["daily: 404 https://daily.example.gov/b.csv (expected)"])
        self.assertEqual(report["by_entry"]["demo"], {"ok": 0, "gone": 1})

    def test_sunsetting_source_missing_before_its_date_is_an_error(self):
        pins = [{"manifest": MANIFEST, "key": "a", "url": "https://example.gov/a.csv"}]
        calendar = {"sources": [_entry(status="sunsetting", degradation_starts="2027-01-11", sunset_date="2027-02-22", replacement="v2")]}
        early = mod.check_live(calendar, pins, probe=lambda url: "404", workers=1, today=date(2026, 12, 23))
        self.assertEqual(early["errors"], ["demo: 404 https://example.gov/a.csv"])
        late = mod.check_live(calendar, pins, probe=lambda url: "404", workers=1, today=date(2027, 1, 11))
        self.assertEqual(late["errors"], [])

    def test_main_offline_writes_report_without_network(self):
        def no_network(url):
            raise AssertionError("offline mode must not probe")
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "report.json"
            with redirect_stdout(io.StringIO()):
                code = mod.main(["--today", "2026-12-23", "--json", str(out)], probe=no_network)
            self.assertEqual(code, 0)
            report = json.loads(out.read_text())
            self.assertNotIn("live", report)
            self.assertEqual(report["calendar"]["errors"], [])


if __name__ == "__main__":
    unittest.main()
