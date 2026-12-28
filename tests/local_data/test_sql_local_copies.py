"""The light check, the space floor, the nightly run and the check inside a compressed image, on throwaway databases."""
from __future__ import annotations

from contextlib import closing, contextmanager
import hashlib
import io
import json
import shutil
import sqlite3
import subprocess
import sys
import unittest
from unittest.mock import patch

from tests.local_data import test_sql_chunks as base
from tools.local_data import sql_chunks as chunks
from tools.local_data import sql_local_copies as copies


def fake_build(dest, name, image):
    """Stands in for mksquashfs: the image is a folder holding the streamed copy."""
    manifest = next(m for p, m in chunks._manifests(dest) if p.name == name)
    with open(image, "wb") as out:
        if chunks.stream(dest, manifest, out):
            raise chunks.ChunkError("SNAPSHOT_CHUNK_DAMAGED")


@contextmanager
def fake_mount(image):
    root = image.parent / "mounted"
    root.mkdir()
    shutil.copy(image, root / copies.NAME)
    yield root


class LightCheckTests(base.ChunkCase):
    damage = base.DamageTests.damage

    def test_it_passes_a_good_copy_and_leaves_a_receipt(self):
        name = self.take()["snapshot"]
        self.assertEqual(chunks.verify(self.dest, now=self.clock)["level"], "hash")
        self.assertTrue((self.dest / "hashes" / name).is_file())
        self.assertFalse((self.dest / "checks" / name).exists(), "it is not recorded as a check of the database")

    def test_it_runs_while_a_backup_holds_the_lock(self):
        self.take()
        with chunks._exclusive(self.dest):
            self.assertEqual(chunks.verify(self.dest, now=self.clock)["state"], "verified")

    def test_a_backup_can_run_while_it_reads(self):
        self.take()
        real, taken = chunks._read_chunk, []

        def read(dest, digest):
            if not taken:
                taken.append(None)
                self.load(60)
                self.assertEqual(self.take()["state"], "stored")
            return real(dest, digest)
        with patch.object(chunks, "_read_chunk", read):
            self.assertEqual(chunks.verify(self.dest, now=self.clock)["state"], "verified")

    def test_a_copy_pruned_during_the_check_is_not_called_damage(self):
        self.take()
        real, taken = chunks._read_chunk, []

        def read(dest, digest):
            if not taken:
                taken.append(None)
                self.load(200)
                self.take(keep=1)
            return real(dest, digest)
        with patch.object(chunks, "_read_chunk", read):
            result = chunks.verify(self.dest, now=self.clock)
        self.assertEqual(result["snapshot"], self.manifests()[-1])

    def test_damage_fails_it_and_the_next_copy_repairs_it(self):
        for how in ("wrong", "cut", "missing"):
            with self.subTest(how=how):
                shutil.rmtree(self.dest, ignore_errors=True)
                name = self.take()["snapshot"]
                self.damage(self.manifest(name)["chunks"][2], how)
                with self.assertRaisesRegex(chunks.ChunkError, "SNAPSHOT_CHUNK_DAMAGED 1"):
                    chunks.verify(self.dest, now=self.clock)
                self.assertFalse((self.dest / "hashes" / name).exists())
                self.assertEqual(self.take()["new_chunks"], 1)
                self.assertEqual(chunks.verify(self.dest, now=self.clock)["state"], "verified")

    def test_damage_found_while_a_backup_runs_is_reported_and_left_in_place(self):
        name = self.take()["snapshot"]
        digest = self.manifest(name)["chunks"][2]
        self.damage(digest)
        with chunks._exclusive(self.dest), self.assertRaisesRegex(chunks.ChunkError, "quarantined 0"):
            chunks.verify(self.dest, now=self.clock)
        self.assertTrue(chunks._chunk(self.dest, digest).exists())

    def test_the_newest_verified_copy_outlives_keep(self):
        good = self.take()["snapshot"]
        chunks.verify(self.dest, now=self.clock)
        for _ in range(3):
            self.load(60)
            newest = self.take(keep=1)["snapshot"]
        self.assertEqual(self.manifests(), sorted([good, newest]))
        self.assertEqual(self.rows(self.restored(good)), 300)

    def test_a_wrong_whole_file_hash_fails_even_when_every_chunk_is_good(self):
        name = self.take()["snapshot"]
        path = self.dest / "manifests" / name
        manifest = json.loads(path.read_text())
        path.write_text(json.dumps({**manifest, "chunks": manifest["chunks"][::-1]}))
        with self.assertRaisesRegex(chunks.ChunkError, "SNAPSHOT_DIGEST_MISMATCH"):
            chunks.verify(self.dest, now=self.clock)

    def test_the_space_floor_stops_a_copy_and_keeps_the_earlier_one(self):
        first = self.take()["snapshot"]
        self.load(300)
        with self.assertRaisesRegex(chunks.ChunkError, "SNAPSHOT_SPACE_FLOOR"):
            self.take(min_free=100)
        self.assertEqual(self.manifests(), [first])
        self.assertEqual(self.rows(self.restored(first)), 300)

    def test_cat_streams_the_exact_copy_and_fails_on_damage(self):
        name = self.take()["snapshot"]
        command = [sys.executable, "-m", "tools.local_data.sql_chunks", "cat", "--dest", str(self.dest), "--manifest", name]
        done = subprocess.run(command, cwd=base.REPO, capture_output=True)
        self.assertEqual((done.returncode, hashlib.sha256(done.stdout).hexdigest()), (0, self.manifest(name)["sha256"]))
        self.damage(self.manifest(name)["chunks"][1])
        self.assertEqual(subprocess.run(command, cwd=base.REPO, capture_output=True).returncode, 1)


class ImageCheckTests(base.ChunkCase):
    def run_check(self, **options):
        return copies.image_check(self.dest, self.root, min_free=0, now=self.clock,
                                  **{"build": fake_build, "mount": fake_mount, **options})

    def test_it_checks_the_database_and_leaves_no_image(self):
        name = self.take()["snapshot"]
        result = self.run_check(level="integrity")
        self.assertEqual((result["state"], result["level"], result["source_rows"]), ("verified", "integrity", 300))
        self.assertTrue((self.dest / "checks" / name).is_file())
        self.assertEqual(list(self.root.glob("image-*")), [])

    def test_a_corrupt_database_or_a_changed_image_gets_no_receipt(self):
        with closing(self.open()) as db:
            page = db.execute("SELECT rootpage FROM sqlite_master WHERE name='kfm_values_geo'").fetchone()[0]
        with open(self.db_path, "r+b") as out:
            out.seek((page - 1) * 4096)
            out.write(b"\xee" * 4096)
        name = self.take()["snapshot"]
        with self.assertRaisesRegex(chunks.ChunkError, "SNAPSHOT_INTEGRITY_FAILED"):
            self.run_check()

        def bad_build(dest, manifest, image):
            fake_build(dest, manifest, image)
            with open(image, "r+b") as out:
                out.seek(5000)
                out.write(b"\x00\x01\x02")
        with self.assertRaisesRegex(chunks.ChunkError, "SNAPSHOT_DIGEST_MISMATCH"):
            self.run_check(build=bad_build)
        self.assertFalse((self.dest / "checks" / name).exists())
        self.assertEqual(list(self.root.glob("image-*")), [])

    def test_it_does_not_start_without_room(self):
        self.take()
        with self.assertRaisesRegex(chunks.ChunkError, "SNAPSHOT_SPACE_FLOOR"):
            copies.image_check(self.dest, self.root, min_free=100, build=fake_build, mount=fake_mount)

    @unittest.skipUnless(shutil.which("mksquashfs"), "mksquashfs is not installed")
    def test_the_real_image_holds_the_exact_copy(self):
        name = self.take()["snapshot"]
        image = self.root / "copy.img"
        copies.build_image(self.dest, name, image)
        subprocess.run(["unsquashfs", "-quiet", "-no-progress", "-d", str(self.root / "out"), str(image)], check=True,
                       stdout=subprocess.DEVNULL)
        self.assertEqual(base.sha(self.root / "out" / copies.NAME), self.manifest(name)["sha256"])


class NightlyTests(base.ChunkCase):
    def test_one_failure_does_not_stop_the_next_database_and_is_reported(self):
        status = self.root / "status.json"
        pairs = [(self.root / "missing.sqlite", self.root / "backup" / "missing"), (self.db_path, self.dest)]
        report = copies.nightly(pairs, keep=2, min_free=0, status=status, device_check=False)
        self.assertEqual(report["state"], "failed")
        self.assertEqual(report["databases"]["missing"]["reason"], "DATABASE_MISSING")
        self.assertEqual(report["databases"]["kfm-bulk"]["hash"]["result"], "ok")
        self.assertEqual(json.loads(status.read_text())["state"], "failed")

    def test_the_command_exits_1_when_a_copy_fails(self):
        with patch("sys.stdout", new_callable=io.StringIO):
            self.assertEqual(copies.main(["nightly", "--copy", f"{self.root / 'none.sqlite'}={self.dest}"]), 1)
