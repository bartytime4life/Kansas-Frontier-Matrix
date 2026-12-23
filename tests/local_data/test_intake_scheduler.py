"""Synthetic scheduling contract without installed services or real data."""
import fcntl
import select
import subprocess
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
from tools.local_data import intake_scheduler as s, intake_incremental, intake, manage
from tests.local_data import test_intake_receipt_queue as receipt_fixture
from tests.local_data.test_intake_observer import observe_synthetic

class SchedulerTests(unittest.TestCase):
    setUp = receipt_fixture.ReceiptFixture.setUp

    def lock(self):
        p = Path(self.temp.name)/"pipeline.lock"
        if not p.exists():
            with p.open("xb"):
                pass
            p.chmod(0o600)
        return p

    @staticmethod
    def eligible():
        return s.SchedulingState(False,False,False)

    def test_contention_defers_without_operation(self):
        lock = self.lock()
        with lock.open("r+b") as handle:
            fcntl.flock(handle,fcntl.LOCK_EX)
            with patch.object(intake_incremental,"process_batch") as worker:
                result = s.run_once(self.root,lock,observe=self.eligible)
            self.assertEqual((result["reason"],result["exit_code"]),("DEFERRED_LOCK_BUSY",75))
            self.assertFalse(result["collection_completed"])
            worker.assert_not_called()
        self.assertTrue(lock.is_file())

    def test_separate_process_contention_then_release(self):
        lock = self.lock()
        child = subprocess.Popen(
            [sys.executable,"-c",
             "import fcntl,sys; f=open(sys.argv[1],'r+b'); fcntl.flock(f,fcntl.LOCK_EX); print('ready',flush=True); sys.stdin.readline()",
             str(lock)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        try:
            readable,_,_ = select.select([child.stdout],[],[],5)
            self.assertTrue(readable)
            self.assertEqual(child.stdout.readline().strip(),"ready")
            result = s.enqueue_selected(self.root,lock,self.run,observe=self.eligible)
            self.assertEqual(result["reason"],"DEFERRED_LOCK_BUSY")
            child.communicate("\n",timeout=5)
            self.assertEqual(s.enqueue_selected(self.root,lock,self.run,observe=self.eligible)["inserted"],1)
        finally:
            if child.poll() is None:
                child.kill()
                child.communicate(timeout=5)

    def test_observation_priority_and_unknown(self):
        for state,reason in (
            (s.SchedulingState(True,False,False),"DEFERRED_SOURCE_DUE"),
            (s.SchedulingState(False,True,False),"DEFERRED_BACKUP_ACTIVE"),
            (s.SchedulingState(False,False,True),"DEFERRED_STORAGE_PRESSURE"),
            (s.SchedulingState(False,False,None),"DEFERRED_SCHEDULER_UNVERIFIED"),
        ):
            with self.subTest(state=state),patch.object(intake_incremental,"process_batch") as worker:
                result = s.run_once(self.root,self.lock(),observe=lambda:state)
                self.assertEqual(result["reason"],reason)
                worker.assert_not_called()

    def test_missing_and_symlink_lock_are_not_created_or_followed(self):
        lock = Path(self.temp.name)/"pipeline.lock"
        with self.assertRaises(OSError):
            s.run_once(self.root,lock,observe=self.eligible)
        self.assertFalse(lock.exists())
        target = Path(self.temp.name)/"other"
        target.write_bytes(b"original")
        lock.symlink_to(target)
        with self.assertRaises(ValueError):
            s.run_once(self.root,lock,observe=self.eligible)
        self.assertEqual(target.read_bytes(),b"original")

    def test_native_writer_defers_and_preserves_lock(self):
        lock = self.lock()
        with manage.store_lock(self.root):
            result = s.enqueue_selected(self.root,lock,self.run,observe=self.eligible)
        self.assertEqual(result["reason"],"DEFERRED_NATIVE_WRITER_BUSY")
        self.assertTrue(lock.is_file())

    def test_observer_failure_defers(self):
        def unavailable():
            raise RuntimeError("synthetic observer failed")
        with patch.object(intake_incremental,"process_batch") as worker:
            result = s.run_once(self.root,self.lock(),observe=unavailable)
        self.assertEqual(result["reason"],"DEFERRED_SCHEDULER_UNVERIFIED")
        worker.assert_not_called()

    def test_uncertain_observations_do_not_enqueue_or_process(self):
        lock = self.lock()
        original = lock.stat()
        cases = (
            {"next_elapse": "t 18446744073709551615"},
            {"next_elapse": None},
            {"counters": (100, 1100), "read_delays": (1, 0)},
            {"counters": (100, 1100), "read_delays": (0, 1)},
            {"wall_step_us": -3_000_000},
        )
        for options in cases:
            for action in ("enqueue", "batch"):
                with self.subTest(options=options, action=action), \
                        patch.object(s.intake_queue, "enqueue_run", return_value=1) as enqueue, \
                        patch.object(intake_incremental, "process_batch", return_value={"done": 1}) as worker:
                    def observed():
                        return observe_synthetic(self.root, **options)
                    if action == "enqueue":
                        result = s.enqueue_selected(self.root, lock, self.run, observe=observed)
                    else:
                        result = s.run_once(self.root, lock, observe=observed)
                    self.assertEqual(result, {"state": "deferred", "reason": "DEFERRED_SCHEDULER_UNVERIFIED",
                                             "exit_code": 75, "collection_completed": False,
                                             "source_admitted": False, "released": False, "published": False})
                    enqueue.assert_not_called()
                    worker.assert_not_called()
                    self.assertEqual((lock.stat().st_dev, lock.stat().st_ino),
                                     (original.st_dev, original.st_ino))
                    with lock.open("r+b") as handle:
                        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
                        fcntl.flock(handle, fcntl.LOCK_UN)

    def test_zero_progress_deadline_is_deferral_not_collection(self):
        with patch.object(intake_incremental,"process_batch",return_value={"state":"partial","done":0,"held":0,"deferred":"QUEUE_DEADLINE"}):
            result = s.run_once(self.root,self.lock(),observe=self.eligible)
        self.assertEqual(result["exit_code"],75)
        self.assertFalse(result["collection_completed"])

    def test_one_batch_and_lock_release(self):
        lock = self.lock()
        self.assertEqual(s.enqueue_selected(self.root,lock,self.run,observe=self.eligible)["inserted"],1)
        result = s.run_once(self.root,lock,observe=self.eligible)
        self.assertEqual((result["done"],result["state"],result["exit_code"]),(1,"partial",0))
        self.assertFalse(result["collection_completed"])
        self.assertFalse(result["published"])
        with lock.open("r+b") as handle:
            fcntl.flock(handle,fcntl.LOCK_EX | fcntl.LOCK_NB)
            fcntl.flock(handle,fcntl.LOCK_UN)
        self.assertEqual(s.run_once(self.root,lock,observe=self.eligible)["done"],0)

    def test_integrated_integrity_receipt_is_not_native_capture_authority(self):
        from tools.local_data.intake_studio import integrity_receipts
        raw = integrity_receipts.envelope(
            "a" * 32, "original", {"synthetic": True}, "BYTE_MATCHED",
            {"original": "BYTE_MATCHED"}, {"payload": 9, "metadata": 0},
            "b" * 40, "2026-12-08T00:00:00Z", "2026-12-08T00:00:01Z")
        payload = integrity_receipts.validate(raw)["payload"]
        self.assertEqual(payload["release"], "HOLD")
        self.assertFalse(any(payload["authority"].values()))
        with self.assertRaisesRegex(ValueError, "QUEUE_RUN_INVALID"):
            s.enqueue_selected(self.root, self.lock(), payload["id"], observe=self.eligible)
        result = s.enqueue_selected(self.root, self.lock(), self.run, observe=self.eligible)
        self.assertEqual(result["inserted"], 1)
        self.assertFalse(result["source_admitted"])
        self.assertFalse(result["released"])
        self.assertFalse(result["published"])

    def test_integrated_batch_retry_after_ack_failure(self):
        lock = self.lock()
        self.assertEqual(s.enqueue_selected(self.root, lock, self.run, observe=self.eligible)["inserted"], 1)
        with patch.object(s.intake_queue, "finish", side_effect=RuntimeError("synthetic interruption")):
            with self.assertRaises(RuntimeError):
                s.run_once(self.root, lock, observe=self.eligible)
        with intake.open_index(self.root, allow_stale_bindings=True) as conn:
            self.assertEqual(len(s.intake_queue.pending(conn)), 1)
            self.assertEqual(conn.execute("SELECT count(*) FROM items").fetchone()[0], 0)
        result = s.run_once(self.root, lock, observe=self.eligible)
        self.assertEqual(result["done"], 1)
        self.assertFalse(result["collection_completed"])
        self.assertFalse(result["source_admitted"])
        self.assertFalse(result["released"])
        self.assertFalse(result["published"])
        self.assertEqual(s.run_once(self.root, lock, observe=self.eligible)["done"], 0)

if __name__ == "__main__":
    unittest.main()
