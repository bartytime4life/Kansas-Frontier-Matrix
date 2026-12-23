"""Disposable synthetic Linux tests. Never address the actual Dev mount."""
import hashlib
import importlib.util
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

if sys.platform != "linux" or sys.version_info < (3, 10):
    raise unittest.SkipTest("Linux Python 3.10+")
spec = importlib.util.spec_from_file_location(
    "kit", Path(__file__).resolve().parents[1] / "tools/local_data/dev_kit_zip.py")
kit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(kit)


class KitTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.inbox = self.root / "incoming"
        self.inbox.mkdir(mode=0o700)
        self.archive = self.inbox / "KFM-example.zip"
        self.make()

    def make(self, name="dir/sample"):
        with zipfile.ZipFile(self.archive, "w") as z:
            z.writestr(name, b"abc")
        self.sha = hashlib.sha256(self.archive.read_bytes()).hexdigest()

    def apply(self):
        return kit.process(self.root, self.archive, self.sha, True)

    def test_plan_and_cleanup(self):
        other = self.inbox / "other.zip"
        other.touch()
        kit.process(self.root, self.archive, self.sha)
        self.assertTrue(self.archive.exists())
        self.assertFalse((self.root / self.sha).exists())
        self.assertEqual(self.apply()["release"], "HOLD")
        self.assertFalse(self.archive.exists())
        self.assertTrue(other.exists())
        self.assertEqual((self.root / self.sha / "dir/sample").read_bytes(), b"abc")

    def test_retry(self):
        raw = self.archive.read_bytes()
        self.apply()
        self.archive.write_bytes(raw)
        self.apply()
        self.archive.write_bytes(raw)
        (self.root / self.sha / "dir/sample").write_bytes(b"xyz")
        with self.assertRaises(ValueError):
            self.apply()
        self.assertTrue(self.archive.exists())

    def test_wrong_digest(self):
        self.sha = "0" * 64
        with self.assertRaises(ValueError):
            self.apply()
        self.assertTrue(self.archive.exists())

    def test_paths(self):
        for name in ["../bad", "/abs", "C:/bad", "a\\b"]:
            self.make(name)
            with self.assertRaises(ValueError):
                self.apply()
            self.assertTrue(self.archive.exists())

    def test_link(self):
        entry = zipfile.ZipInfo("link")
        entry.external_attr = 0o120777 << 16
        self.make(entry)
        with self.assertRaises(ValueError):
            self.apply()

    def test_reserve(self):
        with patch.object(kit.shutil, "disk_usage") as usage:
            usage.return_value.free = 0
            with self.assertRaises(ValueError):
                self.apply()
        self.assertTrue(self.archive.exists())

    def test_interrupted(self):
        with patch.object(kit.shutil, "copyfileobj", side_effect=OSError):
            with self.assertRaises(OSError):
                self.apply()
        self.assertEqual(list(self.root.iterdir()), [self.inbox])
        self.assertTrue(self.archive.exists())

    def test_missing_mount(self):
        with patch.object(kit, "MOUNT", self.root), patch.object(kit, "LABEL", self.archive):
            with self.assertRaises(ValueError):
                kit.mounted_root()

    def test_latest(self):
        older = self.inbox / "KFM-old.zip"
        older.touch()
        kit.os.utime(older, (1, 1))
        old = kit.os.umask(0o077)
        self.addCleanup(kit.os.umask, old)
        with patch.object(kit, "mounted_root", return_value=self.root), patch.object(
                sys, "argv", ["kit", "--apply", "--sha256", self.sha]):
            kit.main()
        self.assertTrue(older.exists())
        self.assertFalse(self.archive.exists())


if __name__ == "__main__":
    unittest.main()
