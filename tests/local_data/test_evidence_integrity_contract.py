"""Synthetic exact-binding regression; no real Dev files."""
import hashlib
import unittest

from tools.local_data import intake, manage
from tools.local_data.intake_studio import handoff, integrity_contract


class IntegrityContractTests(unittest.TestCase):
    def fixture(self):
        record = {"id": "a" * 32, "sha256": hashlib.sha256(b"synthetic").hexdigest(),
                  "size": 9, "version": 2, "history": [], "name": "synthetic.png",
                  "mime": "image/png", "uploadedAt": "2026-01-01T00:00:00Z",
                  "review": {"domain": "hydrology"}}
        review = manage.canonical({**record, "version": 1, "kind": "KFM_STUDIO_CAPTURE_REVIEW",
                                   "schemaVersion": 1})
        key = hashlib.sha256(review).hexdigest()
        declaration = handoff.capture_declaration(record, key)
        manifest = {"schema_version": "1", "items": [declaration]}
        relative = "studio-" + record["id"] + "-" + key[:16] + "/objects/sha256/" + record["sha256"] + "/payload"
        identity = intake.item_id("quarantine", relative)
        folder = "data/work/intake-studio/" + record["id"] + "/" + key
        transfer = {"state": "CAPTURED_IN_WORKING_DATA", "reviewVersion": 1, "reviewSha256": key,
                    "sourceId": declaration["source_id"], "itemId": identity,
                    "originalSha256": record["sha256"], "captureRunId": manage.run_id(manifest),
                    "reviewPath": folder + "/review.json", "manifestPath": folder + "/capture-manifest.json",
                    "indexed": True, "authority": dict(manage.AUTHORITY)}
        record["transfer"] = transfer
        item = {"id": identity, "present": True, "lane": "quarantine", "sha256": record["sha256"],
                "size_bytes": record["size"], "relative_path": relative,
                "store_path": "data/quarantine/" + relative, "declared": {**declaration, "binding_count": 1}}
        return record, transfer, item, review, manage.canonical(manifest), manage.canonical(transfer)

    def test_exact_historical_binding(self):
        args = self.fixture()
        args[0]["review"] = {"domain": "geology"}
        self.assertEqual(integrity_contract.bind_capture(*args)["items"][0]["domain"], "hydrology")

    def test_tampered_metadata_refused(self):
        for index in (3, 4, 5):
            with self.subTest(index=index):
                args = list(self.fixture())
                args[index] += b"!" if index == 5 else b" "
                with self.assertRaises(ValueError):
                    integrity_contract.bind_capture(*args)

    def test_forged_index_path_refused(self):
        args = self.fixture()
        args[2]["store_path"] = "data/quarantine/unrelated/payload"
        with self.assertRaisesRegex(ValueError, "CAPTURE_INDEX_DECLARATION_MISMATCH"):
            integrity_contract.bind_capture(*args)

    def test_no_authority(self):
        self.assertFalse(any(integrity_contract.AUTHORITY.values()))
