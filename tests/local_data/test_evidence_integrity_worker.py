"""Generated-only worker controls; no real Dev storage."""
import hashlib
import os
from pathlib import Path
from unittest.mock import patch
import tempfile
import unittest

from tools.local_data.intake_studio import evidence_integrity as integrity
from tools.local_data.intake_studio import integrity_receipts


@unittest.skipUnless(os.name == "posix", "candidate requires POSIX descriptors")
class WorkerTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.content = b"synthetic payload"
        self.sha = hashlib.sha256(self.content).hexdigest()
        self.record = {"id": "a" * 32, "sha256": self.sha, "version": 1, "size": len(self.content)}
        self.selection = integrity.Selection("a" * 32, self.sha, 1, "original")
        self.path = self.root / "objects" / self.sha / "original"
        self.path.parent.mkdir(parents=True)
        self.path.write_bytes(self.content)

    def verify(self, reader=None, revalidate=lambda: True):
        return integrity.verify_candidate(self.selection, self.record, None, None,
                                          studio_root=self.root, working_root=None,
                                          reader=reader or integrity.Reader(), revalidate=revalidate)

    def test_original_success_and_exact_budget(self):
        result = self.verify(integrity.Reader(payload_limit=len(self.content)))
        self.assertEqual(result["outcome"], "BYTE_MATCHED")
        self.assertEqual(result["bytesRead"]["payload"], len(self.content))
        self.assertEqual(result["releaseState"], "HOLD")
        self.assertFalse(any(result["authority"].values()))

    def test_same_size_corruption(self):
        self.path.write_bytes(b"X" * len(self.content))
        with self.assertRaisesRegex(integrity.Refused, "MISMATCH"):
            self.verify()

    def test_stale_and_budget(self):
        with self.assertRaisesRegex(integrity.Refused, "LIMIT_EXCEEDED"):
            self.verify(integrity.Reader(payload_limit=1))
        with self.assertRaisesRegex(integrity.Refused, "STALE_SELECTION"):
            self.verify(revalidate=lambda: False)

    def test_link_and_cancel_refusal(self):
        with self.assertRaisesRegex(integrity.Refused, "CANCELLED"):
            self.verify(integrity.Reader(cancelled=lambda: True))
        outside = self.root / "another"
        os.link(self.path, outside)
        with self.assertRaisesRegex(integrity.Refused, "UNSAFE_PATH"):
            self.verify()

    def test_writable_file_is_refused(self):
        self.path.chmod(0o666)
        with self.assertRaisesRegex(integrity.Refused, "UNSAFE_PATH"):
            self.verify()

    def test_revalidation_mutation_is_not_success(self):
        calls = []
        def revalidate():
            calls.append(1)
            if len(calls) == 2:
                self.path.write_bytes(b"X" * len(self.content))
            return True
        with self.assertRaisesRegex(integrity.Refused, "STALE_SELECTION"):
            self.verify(revalidate=revalidate)

    def test_root_replacement_is_not_success(self):
        original_read = os.read
        def read(fd, size):
            result = original_read(fd, size)
            if self.root.exists():
                displaced = self.root.with_name(self.root.name + "-displaced")
                self.addCleanup(__import__("shutil").rmtree, displaced, True)
                self.root.rename(displaced)
                self.root.mkdir(mode=0o700)
            return result
        with patch.object(integrity.os, "read", side_effect=read):
            with self.assertRaises((integrity.Refused, OSError)):
                self.verify()

    def test_receipt_is_local_immutable(self):
        result = self.verify()
        folder = self.root / "evidence-integrity-receipts"
        folder.mkdir(mode=0o700)
        identifier = "a" * 32
        integrity_receipts.persist(self.root, identifier, result)
        target = folder / (identifier + ".json")
        before = target.read_bytes()
        with self.assertRaises(FileExistsError):
            integrity_receipts.persist(self.root, identifier, result)
        self.assertEqual(target.read_bytes(), before)
        self.assertEqual(list(folder.iterdir()), [target])
