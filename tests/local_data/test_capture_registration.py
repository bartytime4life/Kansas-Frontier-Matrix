import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from tools.local_data import capture_registration, intake, manage, sql_feeds


def capture(root, source="usgs-streamflow"):
    body = b'{"type":"FeatureCollection","features":[]}'
    digest = hashlib.sha256(body).hexdigest()
    relative = f"{source}/objects/sha256/{digest}/payload"
    payload = root / "data/quarantine" / relative
    payload.parent.mkdir(parents=True)
    payload.write_bytes(body)
    record = {"sourceId": source, "sha256": digest, "byteLength": len(body)}
    receipt_bytes = json.dumps(record).encode()
    receipt = root / "data/receipts/ingest/pc-pipeline" / (hashlib.sha256(receipt_bytes).hexdigest() + ".json")
    receipt.parent.mkdir(parents=True, exist_ok=True)
    receipt.write_bytes(receipt_bytes)
    return {receipt: record}, relative, payload


class CaptureRegistrationTests(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        manage.init_store(self.root)
        intake.analyze(self.root)
        self.ctx = sql_feeds.Context(self.root, self.root / "unused.sqlite", lock=self.root / "pipeline.lock")

    def test_register_does_not_require_discovery_or_grant_approval(self):
        scanned, relative, _ = capture(self.root)
        unrelated, _, _ = capture(self.root, "other-source")
        scanned.update(unrelated)
        self.assertEqual(capture_registration.register_recent_captures(self.ctx, scanned), 1)
        self.assertEqual(capture_registration.register_recent_captures(self.ctx, scanned), 0)
        with intake.open_index(self.root) as conn:
            self.assertEqual(conn.execute("SELECT relative_path,status,declared_json FROM items").fetchall(),
                             [(relative, "review", None)])

    def test_changed_payload_does_not_register(self):
        scanned, _, payload = capture(self.root)
        payload.write_bytes(payload.read_bytes().replace(b"Feature", b"Example"))
        with self.assertRaisesRegex(sql_feeds.FeedError, "^CAPTURE_DIGEST_MISMATCH$"):
            capture_registration.register_recent_captures(self.ctx, scanned)
        with intake.open_index(self.root) as conn:
            self.assertIsNone(conn.execute("SELECT 1 FROM items").fetchone())

    def test_source_with_declarations_uses_full_intake(self):
        scanned, _, _ = capture(self.root)
        (self.root / "data/quarantine/usgs-streamflow/versions").mkdir()
        self.assertEqual(capture_registration.register_recent_captures(self.ctx, scanned), 0)
        with intake.open_index(self.root) as conn:
            self.assertIsNone(conn.execute("SELECT 1 FROM items").fetchone())
