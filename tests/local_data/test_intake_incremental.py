"""Positive-only receipt batches against disposable native captures."""
import unittest
from unittest.mock import patch
from tools.local_data import intake, intake_incremental as inc, intake_queue as q, manage
from tests.local_data import test_intake_receipt_queue as receipt_fixture

class IncrementalTests(unittest.TestCase):
    setUp = receipt_fixture.ReceiptFixture.setUp
    def enqueue(self):
        with intake.writer_lock(self.root), intake.open_index(self.root,allow_stale_bindings=True) as conn:
            conn.commit()
            conn.execute("BEGIN")
            q.initialize(conn)
            q.enqueue_run(conn,self.root,self.run)
            conn.commit()
    def state(self):
        with intake.open_index(self.root,allow_stale_bindings=True) as conn:
            return conn.execute("SELECT state,reason FROM intake_receipt_queue").fetchone()
    def test_incremental_never_full_scan_and_ack(self):
        self.enqueue()
        with patch.object(intake,"discover",side_effect=AssertionError("full scan")):
            result = inc.process_batch(self.root)
        self.assertEqual((result["done"],result["held"],result["state"]),(1,0,"partial"))
        self.assertEqual(self.state(),("done",None))
        with intake.open_index(self.root,allow_stale_bindings=True) as conn:
            self.assertEqual(conn.execute("SELECT count(*) FROM items WHERE present=1").fetchone()[0],1)
            self.assertIsNone(conn.execute("SELECT value FROM meta WHERE key='quarantine_binding_version'").fetchone())
        self.assertEqual(inc.process_batch(self.root)["done"],0)
    def test_tampered_payload_held_not_indexed(self):
        self.enqueue()
        manage.payload_path(self.root,self.item).write_bytes(b"x"*len(self.payload))
        result = inc.process_batch(self.root)
        self.assertEqual((result["done"],result["held"]),(0,1))
        self.assertEqual(self.state(),("held","QUEUE_PAYLOAD_INTEGRITY"))
        with intake.open_index(self.root,allow_stale_bindings=True) as conn:
            self.assertEqual(conn.execute("SELECT count(*) FROM items").fetchone()[0],0)
    def test_additional_binding_held(self):
        self.enqueue()
        extra = dict(self.item, version="v2")
        args = manage.parser().parse_args(["sync","--root",str(self.root),"--manifest","unused","--downloads",str(self.downloads)])
        manage.sync_store(self.root,{"schema_version":"1","items":[extra]},self.downloads,args)
        result = inc.process_batch(self.root)
        self.assertEqual((result["done"],result["held"]),(0,1))
        self.assertEqual(self.state(),("held","QUEUE_BINDING_AMBIGUOUS"))
    def test_ack_failure_rolls_back_index(self):
        self.enqueue()
        with patch.object(q,"finish",side_effect=RuntimeError("crash")):
            with self.assertRaises(RuntimeError):
                inc.process_batch(self.root)
        self.assertEqual(self.state(),("pending",None))
        with intake.open_index(self.root,allow_stale_bindings=True) as conn:
            self.assertEqual(conn.execute("SELECT count(*) FROM items").fetchone()[0],0)
    def test_existing_raw_history_never_absent(self):
        raw = self.root / "data/raw/older.csv"
        raw.write_bytes(self.payload)
        intake.analyze(self.root)
        raw.unlink()
        self.enqueue()
        self.assertEqual(inc.process_batch(self.root)["done"],1)
        with intake.open_index(self.root) as conn:
            self.assertEqual(conn.execute("SELECT present FROM items WHERE lane='raw'").fetchone(),(1,))

    def test_binding_limit_does_not_ack(self):
        self.enqueue()
        with patch.object(inc,"MAX_BINDING_ENTRIES",1):
            result=inc.process_batch(self.root)
        self.assertEqual((result["done"],result["held"]),(0,1))
        self.assertEqual(self.state(),("held","QUEUE_BINDING_LIMIT"))

    def test_bound_leaves_pending(self):
        self.enqueue()
        with patch.object(inc,"MAX_BATCH_BYTES",1):
            result=inc.process_batch(self.root)
        self.assertEqual(result["deferred"],"QUEUE_BATCH_BYTES")
        self.assertEqual(self.state(),("pending",None))

if __name__ == "__main__":
    unittest.main()
