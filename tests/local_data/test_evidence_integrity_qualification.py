"""Generated-only integration qualification for the unexposed candidate."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from tools.local_data import intake, manage
from tools.local_data.intake_studio import evidence_integrity
from tools.local_data.intake_studio.intake_server import Store
from tools.local_data.intake_studio.integrity_reader import Budget
from tests.local_data.test_intake_studio_handoff import PNG, fake_extract


class EvidenceIntegrityQualificationTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        base = Path(tmp.name).resolve()
        self.root = base / "working"
        manage.init_store(self.root)
        self.store = Store(base / "studio", base / "runtime", kfm_root=self.root,
                           pipeline_lock=base / "pipeline.lock")
        with patch("tools.local_data.intake_studio.intake_server.subprocess.run", side_effect=fake_extract):
            record, _ = self.store.ingest("generated-integrity.png", PNG)
        ready = self.store.review(record["id"], {"version": record["version"], **record["review"],
            "source": "Generated evidence", "reviewer": "QA", "rights": "Owned by me",
            "sensitivity": "Public", "domain": "hydrology", "surface": "Reference library",
            "decision": "Ready for integration review"})
        self.record, _ = self.store.send(ready["id"], {"version": ready["version"]})
        self.transfer = self.record["transfer"]
        self.item = intake.get_item(self.root, self.transfer["itemId"])

    def verify(self, scope="complete-chain"):
        return evidence_integrity.verify_selected(self.store, self.record, self.transfer,
                                                  self.item, Budget(), scope)

    def test_generated_complete_chain(self):
        value = self.verify()
        self.assertEqual(value["outcome"], "BYTE_MATCHED")
        self.assertEqual(value["consumption"]["payload"], 2 * len(PNG))
        self.assertEqual(value["release"], "HOLD")
        self.assertFalse(any(value["authority"].values()))

    def test_same_size_original_corruption(self):
        original = self.store.objects / self.record["sha256"] / "original"
        original.chmod(0o600)
        original.write_bytes(b"x" * len(PNG))
        with self.assertRaisesRegex(ValueError, "ORIGINAL_DIGEST_MISMATCH"):
            self.verify("original")

    def test_same_size_capture_corruption(self):
        payload = self.root / self.item["store_path"]
        payload.chmod(0o600)
        payload.write_bytes(b"x" * len(PNG))
        with self.assertRaisesRegex(ValueError, "STORED_PAYLOAD_CORRUPT"):
            self.verify("capture")

    def test_manifest_removed(self):
        (self.root / self.transfer["manifestPath"]).unlink()
        with self.assertRaises(FileNotFoundError):
            self.verify("capture")
