"""Synthetic clock, systemd property and disk counter observations."""
import os
import tempfile
import unittest
from pathlib import Path
from tools.local_data import intake_observer as o, intake_scheduler as s

class ObserverTests(unittest.TestCase):
    def test_source_deadline_and_unknown(self):
        now=100_000_000
        self.assertIs(o.source_due(False,"t 120000000",now),True)
        self.assertIs(o.source_due(False,"t 200000000",now),False)
        self.assertIs(o.source_due(False,"t 0",now),None)
        self.assertIs(o.source_due(False,"t 1",now),None)
        self.assertIs(o.source_due(None,"t 200000000",now),None)
        self.assertIs(o.source_due(True,"",now),True)

    def test_diskstats_exact_device_and_counter_reset(self):
        data="8 1 sda1 1 0 0 0 1 0 0 0 0 123 0\n8 2 sda2 1 0 0 0 1 0 0 0 0 999 0\n"
        self.assertEqual(o.io_ticks(data,(8,1)),123)
        self.assertIsNone(o.io_ticks(data,(8,3)))
        self.assertIsNone(o.io_ticks(data+data,(8,1)))
        self.assertIs(o.disk_pressure(100,1000,1),True)
        self.assertIs(o.disk_pressure(100,200,1),False)
        self.assertIsNone(o.disk_pressure(200,100,1))
        self.assertIsNone(o.disk_pressure(100,200,5))

    def test_observe_fresh_and_expired(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            info=root.stat()
            major,minor=os.major(info.st_dev),os.minor(info.st_dev)
            clock=[0.0]
            ticks=[100,200]
            commands=[]
            def probe(args, timeout):
                commands.append(args)
                if args[0].endswith("busctl"):
                    return "t 300000000"
                return "LoadState=loaded\nActiveState=inactive\n"
            def diskstats():
                return f"{major} {minor} synthetic 1 0 0 0 1 0 0 0 0 {ticks.pop(0)} 0"
            state=o.observe(root,"source.service","source.timer",("backup.service",),probe=probe,diskstats=diskstats,
                monotonic=lambda:clock[0],realtime_us=lambda:100_000_000+int(clock[0]*1e6),
                sleep=lambda seconds:clock.__setitem__(0,clock[0]+seconds))
            self.assertEqual(state,s.SchedulingState(False,False,False))
            self.assertIsNone(s.admission(state))
            self.assertTrue(any("NextElapseUSecRealtime" in args for args in commands))
            clock[0]=0.0
            ticks[:]=[100,200]
            state=o.observe(root,"source.service","source.timer",("backup.service",),probe=probe,diskstats=diskstats,
                monotonic=lambda:clock[0],realtime_us=lambda:100_000_000+int(clock[0]*1e6),
                sleep=lambda seconds:clock.__setitem__(0,10))
            self.assertEqual(state,s.SchedulingState(None,None,None))

    def test_unavailable_status_fails_closed(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            def failed(*_):
                raise OSError("synthetic unavailable")
            state=o.observe(root,"source.service","source.timer",("backup.service",),probe=failed,diskstats=failed,
                monotonic=lambda:0,realtime_us=lambda:100_000_000,sleep=lambda _:None)
            self.assertEqual(s.admission(state),"DEFERRED_SCHEDULER_UNVERIFIED")

    def test_bad_unit_and_ambiguous_scope_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            for name, backups in (("--bad.service",("backup.service",)),("source.service",()),("source.service",("source.service",))):
                with self.assertRaises(ValueError):
                    # flag-shaped names should not reach systemctl
                    o.observe(root,name,"source.timer",backups)

if __name__ == "__main__":
    unittest.main()
