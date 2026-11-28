"""Owner scope is exact, private, auditable and recoverable after an interrupted write."""
import gzip
import hashlib
import json
from pathlib import Path
import tempfile
import threading
import sqlite3
import unittest
from unittest.mock import patch

from tools.local_data import intake, intake_review, manage, ai_acceptance as ai
from tools.local_data.smart_intake import SmartManager, export_catalog,operator_stopped,ensure_status_indexes,selection_counts
from tests.local_data.test_ai_acceptance import FakeQwen


class SmartIntakeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)/'store';manage.init_store(self.root)
        self.path = self.root/'data/raw/hydrology.csv.gz'
        self.path.write_bytes(gzip.compress(b'station,river_level_m\nQA,2.4\n'))
        intake.analyze(self.root);self.identity = intake.item_id('raw','hydrology.csv.gz')
        self.client = FakeQwen();self.client.hold = True
        self.item = intake.get_item(self.root,self.identity)

    def authorize(self, identity=None, sha=None):
        policy = {'schema':'kfm-owner-private-reference-v1','scope':'private-reference-only',
            'requested_by':'Test owner','authorized_at':manage.utc_now(),'request':'Retain these exact files as private references.',
            'items':{identity or self.identity:{'sha256':sha or self.item['sha256'],'context':intake_review.context(self.item)}}}
        body = manage.canonical(policy);digest = hashlib.sha256(body).hexdigest()
        p=self.root/'data/work/intake/owner-policies'/(digest+'.json');p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(body)
        return digest

    def run_job(self, policy=None):
        manager = SmartManager(self.root,self.client,owner_policy=policy)
        manager.start({'admin':'Test owner','filters':{},'limit':100,'retryHeld':False})
        manager.thread.join(10);self.assertFalse(manager.thread.is_alive())
        return manager,manager.status()['job']

    def test_compressed_csv_is_read_without_an_owner_exception(self):
        self.client.hold=False
        _,job=self.run_job()
        self.assertEqual(job['counts'],{'accepted':1})
        result=intake.get_item(self.root,self.identity)['ai_review']
        self.assertTrue(result['attribution']['text_extraction']['crc_validated'])

    def test_exact_owner_request_retains_model_disagreement_and_sharing_holds(self):
        original=self.path.read_bytes();_,job=self.run_job(self.authorize())
        self.assertEqual(job['counts'],{'accepted':1})
        item=intake.get_item(self.root,self.identity)
        self.assertEqual(item['status'],'reviewed');self.assertEqual(item['ai_review']['recommendation'],'hold')
        self.assertEqual(item['ai_review']['attribution']['acceptance_basis'],'owner_requested_private_reference')
        self.assertIn('REVIEWED_LOCAL_ONLY',item['decision']['holds'])
        self.assertEqual(item['review_history'][0]['rights'],'unknown')
        self.assertEqual(original,self.path.read_bytes());export_catalog(self.root)
        self.assertTrue((self.root/'data/work/intake/smart-catalog/CATALOG.csv').exists())

    def test_another_file_or_digest_is_not_authorized(self):
        _,job=self.run_job(self.authorize(sha='f'*64))
        self.assertEqual(job['counts'],{'held':1})
        self.assertEqual(intake.get_item(self.root,self.identity)['status'],'review')

    def test_interrupted_metadata_write_resumes_without_a_second_review(self):
        manager=SmartManager(self.root,self.client,owner_policy=self.authorize())
        with patch.object(manager,'organize',side_effect=OSError('interrupted')):
            manager.start({'admin':'Test owner','filters':{},'limit':100,'retryHeld':False})
            manager.thread.join(10)
        self.assertEqual(manager.status()['job']['state'],'paused')
        manager.control('resume');manager.thread.join(10)
        self.assertEqual(manager.status()['job']['counts'],{'accepted':1})
        self.assertEqual(self.client.calls,1)
        self.assertEqual(len(intake.get_item(self.root,self.identity)['review_history']),1)

    def test_studio_pause_reaches_a_separate_worker_instance(self):
        entered=threading.Event();release=threading.Event()
        self.client.before=lambda packet:(entered.set(),release.wait(5))
        worker=SmartManager(self.root,self.client)
        worker.start({'admin':'Test owner','filters':{},'limit':100,'retryHeld':False})
        self.assertTrue(entered.wait(5))
        studio=ai.Manager(self.root,FakeQwen())
        studio.control('pause');release.set();worker.thread.join(10)
        self.assertFalse(worker.thread.is_alive())
        self.assertEqual(worker.status()['job']['state'],'paused')
        self.assertTrue(operator_stopped(worker.status()['job']))
        worker.control('resume');worker.thread.join(10)
        self.assertFalse(operator_stopped(worker.status()['job']))

    def test_operator_pause_and_maintenance_pause_are_distinct(self):
        self.assertTrue(operator_stopped({'state':'paused','error':'ADMIN_PAUSED'}))
        self.assertTrue(operator_stopped({'state':'cancelled','error':'ADMIN_CANCELLED'}))
        self.assertFalse(operator_stopped({'state':'paused','error':'INTERRUPTED_RESTART'}))
        self.assertFalse(operator_stopped({'state':'paused','error':None}))

    def test_existing_studio_catalog_opens_while_another_connection_writes(self):
        first=ai.Manager(self.root,FakeQwen())
        writer=sqlite3.connect(self.root/'data/work/intake/index.sqlite')
        try:
            writer.execute('BEGIN IMMEDIATE')
            reader=ai.Manager(self.root,FakeQwen())
            self.assertIsNone(reader.status()['job'])
        finally:
            writer.rollback();writer.close()

    def test_data_maintenance_blocks_acceptance_without_losing_the_pending_task(self):
        phase=Path(self.temp.name)/'phase.json';phase.write_text(json.dumps({'phase':'verifying'}))
        manager=SmartManager(self.root,self.client,maintenance_file=phase)
        with self.assertRaisesRegex(ai.ProviderError,'AI_DATA_MAINTENANCE'):
            manager.start({'admin':'Test owner','filters':{},'limit':10,'retryHeld':False})
        self.assertTrue(manager.status()['maintenance'])
        self.assertEqual(intake.get_item(self.root,self.identity)['status'],'review')

    def test_backup_activation_blocks_workspace_acceptance(self):
        manager=SmartManager(self.root,self.client,backup_units=('test-backup.service',))
        with patch('tools.local_data.smart_intake.subprocess.check_output',return_value='activating\n'):
            with self.assertRaisesRegex(ai.ProviderError,'AI_BACKUP_RUNNING'):
                manager.start({'admin':'Test owner','filters':{},'limit':10,'retryHeld':False})
            self.assertEqual(manager.status()['maintenanceReason'],'backup')
        self.assertEqual(self.client.calls,0)
        self.assertEqual(intake.get_item(self.root,self.identity)['status'],'review')

    def test_backup_starting_during_inference_saves_the_draft_for_resume(self):
        self.client.hold=False
        running=[False]
        self.client.before=lambda packet:running.__setitem__(0,True)
        manager=SmartManager(self.root,self.client,backup_units=('test-backup.service',))
        with patch('tools.local_data.smart_intake.backup_running',side_effect=lambda units:running[0]):
            manager.start({'admin':'Test owner','filters':{},'limit':10,'retryHeld':False})
            manager.thread.join(10)
            self.assertEqual(manager.status()['job']['counts'],{'pending':1})
            self.assertEqual(manager.status()['job']['error'],'AI_BACKUP_RUNNING')
            self.assertEqual(intake.get_item(self.root,self.identity)['status'],'review')
            running[0]=False;self.client.before=None
            manager.control('resume');manager.thread.join(10)
            self.assertEqual(manager.status()['job']['counts'],{'accepted':1})
        self.assertEqual(self.client.calls,1)

    def test_unavailable_backup_status_does_not_allow_acceptance(self):
        manager=SmartManager(self.root,self.client,backup_units=('test-backup.service',))
        with patch('tools.local_data.smart_intake.backup_running',side_effect=OSError('service bus unavailable')):
            with self.assertRaisesRegex(ai.ProviderError,'AI_BACKUP_STATE_UNAVAILABLE'):
                manager.start({'admin':'Test owner','filters':{},'limit':10,'retryHeld':False})
        self.assertEqual(self.client.calls,0)


class SelectionProgressTests(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:');self.addCleanup(self.db.close)
        self.db.execute('CREATE TABLE items(id TEXT PRIMARY KEY,sha256 TEXT,status TEXT,present INTEGER,domain TEXT,family TEXT,lane TEXT,size_bytes INTEGER,profile_json TEXT)')

    def insert(self,identity,sha='expected',status='reviewed',present=1):
        self.db.execute('INSERT INTO items VALUES(?,?,?,?,?,?,?,?,?)',
            (identity,sha,status,present,'hydrology','table','raw',1,'profile '*512))

    def test_counts_preserve_digest_status_presence_and_missing_items(self):
        self.insert('accepted');self.insert('held',status='review')
        self.insert('absent',present=0);self.insert('changed',sha='changed')
        self.insert('invalid-present',present=2)
        ensure_status_indexes(self.db)
        before=self.db.total_changes
        counts=selection_counts(self.db,{key:{'sha256':'expected'} for key in ['accepted','held','absent','changed','missing','invalid-present']})
        self.assertEqual(counts,{'selection':6,'accepted':1,'remaining':5})
        self.assertEqual(self.db.total_changes,before)
        self.assertEqual(selection_counts(self.db,{}),{'selection':0,'accepted':0,'remaining':0})

    def test_unrelated_catalog_rows_do_not_turn_a_small_selection_into_a_scan(self):
        self.insert('selected')
        for number in range(9000):self.insert('unrelated-'+str(number))
        ensure_status_indexes(self.db)
        bindings={key:{'sha256':'expected'} for key in ['selected',*['missing-'+str(n) for n in range(99)]]}
        ticks=[]
        self.db.set_progress_handler(lambda:ticks.append(1) or 0,100)
        try:counts=selection_counts(self.db,bindings)
        finally:self.db.set_progress_handler(None,0)
        self.assertEqual(counts,{'selection':100,'accepted':1,'remaining':99})
        self.assertLess(len(ticks),100,'progress read walked unrelated rows')

    def test_selection_larger_than_one_chunk_keeps_all_identities(self):
        bindings={str(n):{'sha256':'expected'} for n in range(805)}
        for number in range(804):self.insert(str(number))
        self.db.execute("UPDATE items SET present=0 WHERE id='0'")
        self.db.execute("UPDATE items SET status='review' WHERE id='401'")
        self.db.execute("UPDATE items SET sha256='changed' WHERE id='802'")
        ensure_status_indexes(self.db)
        self.assertEqual(selection_counts(self.db,bindings),{'selection':805,'accepted':801,'remaining':4})


if __name__=='__main__':unittest.main()
