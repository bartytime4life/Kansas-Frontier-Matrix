"""Private pipeline health: bounds, stale reports, redaction and session boundaries."""
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import tempfile
import unittest
from tests.local_data import test_intake as service_tests
from tools.local_data.pipeline_health import read_health


class ReportTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.path = self.root / "data/work/pipeline-health.json"
        self.path.parent.mkdir(parents=True)
        self.now = datetime.now(timezone.utc)

    def write(self, **changes):
        value = {"format": "kfm-pipeline-operator-health-v1", "checkedAt": self.now.isoformat().replace("+00:00", "Z"),
                 "state": "checked", "publication": "disabled", "jobs": [{"sourceId": "nws-alerts", "state": "held", "attempts": 3,
                 "reason": "UPSTREAM_TIMEOUT", "exhausted": True, "workerSecret": "SECRET", "path": "/private/SECRET"}],
                 "backup": {"state": "verified-copy", "files": 10}, "restore": {"state": "verified", "matchesLatestBackup": False}}
        value.update(changes)
        self.path.write_text(json.dumps(value))

    def test_missing_and_oversized_reports_fail_without_initializing(self):
        self.assertEqual(read_health(self.root)["state"], "unavailable")
        self.assertFalse(self.path.exists())
        self.path.write_text(" " * 65537)
        self.assertEqual(read_health(self.root)["state"], "unavailable")

    def test_redaction_and_clock_freshness(self):
        self.write()
        value = read_health(self.root, now=self.now)
        self.assertFalse(value["stale"])
        self.assertTrue(value["jobs"][0]["exhausted"])
        self.assertFalse(value["restore"]["matchesLatestBackup"])
        self.assertNotIn("SECRET", json.dumps(value))
        self.assertTrue(read_health(self.root, now=self.now + timedelta(minutes=16))["stale"])
        self.assertTrue(read_health(self.root, now=self.now - timedelta(minutes=2))["stale"])

    def test_symlinks_and_invalid_clocks_fail_closed(self):
        self.write(checkedAt="bad")
        self.assertEqual(read_health(self.root)["state"], "unavailable")
        self.path.unlink()
        target = self.root / "outside.json"
        target.write_text('{"secret":"SECRET"}')
        self.path.symlink_to(target)
        self.assertEqual(read_health(self.root)["state"], "unavailable")

    def test_intake_backup_projection_is_scoped_and_expires(self):
        self.write()
        path = self.path.parent / "intake/backup-status.json"
        path.parent.mkdir()
        stamp = lambda delta: (self.now + timedelta(seconds=delta)).isoformat().replace("+00:00", "Z")
        value = {"format": "kfm-intake-backup-status-v1", "sourceRoot": str(self.root),
                 "state": "verified", "selectedFiles": 2, "verifiedFiles": 2, "checkedAt": stamp(0),
                 "receiptTime": stamp(-120), "verifiedAt": stamp(-30), "proofPath": "/private/SECRET"}
        path.write_text(json.dumps(value))
        proof = read_health(self.root, now=self.now)["intakeBackup"]
        self.assertEqual(proof["verifiedFiles"], 2)
        self.assertNotIn("SECRET", json.dumps(proof))
        stale = read_health(self.root, now=self.now + timedelta(minutes=16))["intakeBackup"]
        self.assertEqual(stale, {"state":"stale", "checkedAt":stamp(0)})
        for change in [{"sourceRoot": "/other"}, {"verifiedFiles": 1}, {"receiptTime":stamp(1)}]:
            path.write_text(json.dumps({**value, **change}))
            self.assertNotIn("intakeBackup", read_health(self.root, now=self.now))


class HealthServiceTests(unittest.TestCase):
    setUp = service_tests.ServiceTests.setUp
    tearDown = service_tests.ServiceTests.tearDown
    request = service_tests.ServiceTests.request

    def test_private_route_retains_backup_when_capture_report_is_unavailable(self):
        work = self.root / "data/work"
        proof_path = work / "intake/backup-status.json"
        proof_path.parent.mkdir(parents=True, exist_ok=True)
        now = datetime.now(timezone.utc)
        stamp = lambda seconds: (now + timedelta(seconds=seconds)).isoformat().replace("+00:00", "Z")
        proof_path.write_text(json.dumps({
            "format": "kfm-intake-backup-status-v1", "sourceRoot": str(self.root),
            "state": "verified", "selectedFiles": 2, "verifiedFiles": 2, "checkedAt": stamp(0),
            "receiptTime": stamp(-120), "verifiedAt": stamp(-30), "proofPath": "/private/SECRET",
        }))
        capture_path = work / "pipeline-health.json"
        for capture in (None, "{", " " * 65537):
            with self.subTest(capture="missing" if capture is None else len(capture)):
                if capture is not None:
                    capture_path.write_text(capture)
                status, value, _ = self.request("GET", "/api/pipeline-health")
                self.assertEqual((status, value["state"], value["stale"]), (200, "unavailable", True))
                self.assertEqual(value["intakeBackup"], {
                    "state": "verified", "selectedFiles": 2, "verifiedFiles": 2, "checkedAt": stamp(0),
                    "receiptTime": stamp(-120), "verifiedAt": stamp(-30),
                })

    def test_private_route_needs_session_and_local_origin(self):
        status, value, _ = self.request("GET", "/api/pipeline-health")
        self.assertEqual(status, 200)
        self.assertEqual(value["state"], "unavailable")
        self.assertEqual(self.request("GET", "/api/pipeline-health", headers={"X-KFM-Session": None})[0], 403)
        self.assertEqual(self.request("GET", "/api/pipeline-health", headers={"Origin": "https://kansas-frontier-matrix-explorer.blackbart-55.chatgpt.site"})[0], 403)
        self.assertEqual(self.request("GET", "/api/pipeline-health?path=elsewhere")[0], 400)
        self.desk.catalog_only = True
        self.assertEqual(self.request("GET", "/api/pipeline-health")[0], 400)
