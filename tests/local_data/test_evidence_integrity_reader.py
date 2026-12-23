"""Generated-only bounded I/O regressions."""
import hashlib
import os
from pathlib import Path
import tempfile
import unittest

from tools.local_data.intake_studio.integrity_reader import Budget, Reader


@unittest.skipUnless(os.name == "posix", "POSIX descriptor containment")
class IntegrityReaderTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.path = self.root / "fixture"
        self.path.write_bytes(b"synthetic")

    def test_bounded_hash(self):
        budget = Budget(payload_bytes=9)
        with Reader(self.root, budget) as reader:
            self.assertEqual(reader.hash(self.path, 9), (hashlib.sha256(b"synthetic").hexdigest(), 9))
            with self.assertRaisesRegex(ValueError, "INTEGRITY_BYTE_LIMIT"):
                reader.hash(self.path, 9)
        self.assertEqual(budget.used["payload"], 9)

    def test_separate_metadata_budget(self):
        budget = Budget(payload_bytes=1, metadata_bytes=9)
        with Reader(self.root, budget) as reader:
            self.assertEqual(reader.read(self.path, 9), b"synthetic")
        self.assertEqual(budget.used, {"payload": 0, "metadata": 9})

    def test_symlink_fifo_hardlink_denied(self):
        link = self.root / "link"
        link.symlink_to(self.path)
        fifo = self.root / "fifo"
        os.mkfifo(fifo)
        hard = self.root / "hard"
        os.link(self.path, hard)
        with Reader(self.root, Budget()) as reader:
            for target in (link, fifo, hard, self.path):
                with self.subTest(target=target.name):
                    with self.assertRaises(ValueError):
                        reader.hash(target, 100)

    def test_cancel_and_timeout(self):
        with self.assertRaisesRegex(ValueError, "INTEGRITY_CANCELLED"):
            with Reader(self.root, Budget(cancelled=lambda: True)):
                self.fail("cancelled operation admitted")
        now = [0]
        with Reader(self.root, Budget(seconds=1, clock=lambda: now[0])) as reader:
            now[0] = 1
            with self.assertRaisesRegex(ValueError, "INTEGRITY_TIMEOUT"):
                reader.hash(self.path, 100)

    def test_outside_path_denied(self):
        with Reader(self.root, Budget()) as reader:
            with self.assertRaisesRegex(ValueError, "INTEGRITY_UNSAFE_PATH"):
                reader.hash(self.root.parent / "not-a-fixture", 100)
