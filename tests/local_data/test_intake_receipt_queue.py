"""Native synthetic local-upload receipt queue regression; no network."""
import hashlib
import sqlite3
import tempfile
import unittest
from pathlib import Path
from tools.local_data import intake_queue as q, manage

class ReceiptFixture(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        base = Path(self.temp.name)
        self.root = base / "store"
        self.downloads = base / "downloads"
        self.downloads.mkdir()
        self.payload = b"latitude,longitude\n38,-98\n"
        (self.downloads / "sample.csv").write_bytes(self.payload)
        self.item = {"source_id":"fixture","dataset_id":"maps","domain":"geology","version":"v1",
                     "relative_path":"sample.csv","source_uri":"https://example.org/sample.csv",
                     "media_type":"text/csv","rights":{"license_id":None,"redistribution":"unknown"},
                     "sensitivity":"unknown","sha256":hashlib.sha256(self.payload).hexdigest(),
                     "size_bytes":len(self.payload),"captured_at":"2026-09-17T00:00:00Z"}
        self.manifest = {"schema_version":"1","items":[self.item]}
        manage.init_store(self.root)
        args = manage.parser().parse_args(["sync","--root",str(self.root),"--manifest",str(base/"manifest.json"),"--downloads",str(self.downloads)])
        self.run = manage.sync_store(self.root,self.manifest,self.downloads,args)["run_id"]
        self.conn = sqlite3.connect(":memory:")
        self.addCleanup(self.conn.close)
        self.conn.execute("BEGIN")
        q.initialize(self.conn)
        self.conn.commit()

    def test_native_dedup_and_transaction(self):
        self.conn.execute("BEGIN")
        self.assertEqual(q.enqueue_run(self.conn,self.root,self.run),1)
        self.assertEqual(q.enqueue_run(self.conn,self.root,self.run),0)
        self.conn.commit()
        entry, = q.pending(self.conn)
        self.assertEqual(entry.payload_sha256,self.item["sha256"])
        self.conn.execute("BEGIN")
        q.finish(self.conn,entry)
        self.conn.rollback()
        self.assertEqual(q.pending(self.conn),[entry])
        self.conn.execute("BEGIN")
        q.finish(self.conn,entry)
        self.conn.commit()
        self.assertEqual(q.pending(self.conn),[])
    def test_receipt_tamper_fails_without_queue(self):
        path = manage.receipt_path(self.root,"fixture",self.run)
        path.write_bytes(b"{}")
        self.conn.execute("BEGIN")
        with self.assertRaises(ValueError):
            q.enqueue_run(self.conn,self.root,self.run)
        self.assertEqual(q.pending(self.conn),[])
        self.conn.rollback()
    def test_invalid_run_and_bound(self):
        for run in ("../x","local-"+"0"*64):
            with self.assertRaises((ValueError,OSError)):
                q.validate_run(self.root,run)
        with self.assertRaises(ValueError):
            q.validate_run(self.root,self.run,metadata_limit=1)
        with self.assertRaises(ValueError):
            q.pending(self.conn,51)
        with self.assertRaisesRegex(ValueError,"TRANSACTION"):
            q.enqueue_run(self.conn,self.root,self.run)
    def test_metadata_not_payload_integrity(self):
        manage.payload_path(self.root,self.item).write_bytes(b"tampered")
        _, entries = q.validate_run(self.root,self.run)
        self.assertEqual(len(entries),1)
        self.assertEqual(entries[0].payload_sha256,self.item["sha256"])
        # Importing metadata does not establish byte integrity; batch must recheck.

if __name__ == "__main__":
    unittest.main()
