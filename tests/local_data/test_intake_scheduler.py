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

if __name__ == "__main__":
    unittest.main()
