"""Synthetic clock, systemd property and disk counter observations."""
import os
import tempfile
import unittest
from pathlib import Path
from tools.local_data import intake_observer as o, intake_scheduler as s


def observe_synthetic(root, *, next_elapse="t 300000000", counters=(100, 200),
                      read_delays=(0.0, 0.0), sleep_seconds=None, wall_step_us=0):
    """Inject every host observation; a read delay precedes its counter snapshot."""
    info = root.stat()
    major, minor = os.major(info.st_dev), os.minor(info.st_dev)
    clock = [0.0]
    wall_reads = [0]
    samples = iter(zip(counters, read_delays))

    def probe(args, timeout):
        if args[0].endswith("busctl"):
            if next_elapse is None:
                raise OSError("synthetic timer unavailable")
            return next_elapse
        return "LoadState=loaded\nActiveState=inactive\n"

    def diskstats():
        ticks, delay = next(samples)
        clock[0] += delay
        if ticks is None:
            return ""
        return f"{major} {minor} synthetic 1 0 0 0 1 0 0 0 0 {ticks} 0"

    def realtime_us():
        offset = wall_step_us if wall_reads[0] else 0
        wall_reads[0] += 1
        return 100_000_000 + int(clock[0] * 1e6) + offset

    def sleep(seconds):
        clock[0] += seconds if sleep_seconds is None else sleep_seconds

    return o.observe(root, "source.service", "source.timer", ("backup.service",),
                     probe=probe, diskstats=diskstats, monotonic=lambda: clock[0],
                     realtime_us=realtime_us, sleep=sleep)


class ObserverTests(unittest.TestCase):
    def test_source_deadline_and_unknown(self):
        now=100_000_000
        self.assertIs(o.source_due(False,"t 120000000",now),True)
        self.assertIs(o.source_due(False,"t 200000000",now),False)
        self.assertIs(o.source_due(False,"t 0",now),None)
        self.assertIs(o.source_due(False,"t 1",now),None)
        self.assertIs(o.source_due(None,"t 200000000",now),None)
        self.assertIs(o.source_due(True,"",now),True)

    def test_realtime_deadline_sentinels_and_bounds(self):
        now = 100_000_000
        for value in ("t 0", "t 18446744073709551615\n", "t 18446744073709551616",
                      "t 99999999999999999999", "t 99999999", "s 200000000",
                      "t -1", "t 200000000\nt 300000000", ""):
            with self.subTest(value=value):
                self.assertIsNone(o.source_due(False, value, now))
        self.assertIs(o.source_due(False, "t 100000000", now), True)
        self.assertIs(o.source_due(False, "t 160000000", now), True)
        self.assertIs(o.source_due(False, "t 160000001", now), False)
        self.assertIs(o.source_due(True, "t 18446744073709551615", now), True)

    def test_diskstats_exact_device_and_counter_reset(self):
        data="8 1 sda1 1 0 0 0 1 0 0 0 0 123 0\n8 2 sda2 1 0 0 0 1 0 0 0 0 999 0\n"
        self.assertEqual(o.io_ticks(data,(8,1)),123)
        self.assertIsNone(o.io_ticks(data,(8,3)))
        self.assertIsNone(o.io_ticks(data+data,(8,1)))
        self.assertIsNone(o.io_ticks(data+"8 1 sda1\n",(8,1)))
        self.assertIsNone(o.io_ticks(data+data.replace("123", "invalid"),(8,1)))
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

    def test_unavailable_timer_defers_even_when_storage_and_backup_clear(self):
        with tempfile.TemporaryDirectory() as directory:
            for value in (None, "", "t 0", "t 18446744073709551615",
                          "t 18446744073709551616"):
                with self.subTest(value=value):
                    state = observe_synthetic(Path(directory), next_elapse=value)
                    self.assertEqual(state, s.SchedulingState(None, False, False))
                    self.assertEqual(s.admission(state), "DEFERRED_SCHEDULER_UNVERIFIED")

    def test_disk_counter_read_timing_bounds(self):
        cases = (
            ("clear", (100, 200), (0, 0), 1, False),
            ("threshold", (100, 900), (0, 0), 1, True),
            ("busy", (100, 1100), (0, 0), 1, True),
            ("delayed first read", (100, 1100), (1, 0), 1, None),
            ("delayed second read", (100, 1100), (0, 1), 1, None),
            ("uncertain at threshold", (100, 900), (0.25, 0), 1, None),
            ("certainly clear despite delay", (100, 200), (1, 0), 1, False),
            ("certainly busy despite delay", (100, 1100), (0.125, 0.125), 1, True),
            ("maximum interval too long", (100, 200), (2.25, 0), 1, None),
            ("minimum interval too short", (100, 200), (1, 0), 0.25, None),
            ("clock reversal during read", (100, 200), (0, -0.25), 1, None),
            ("counter reset", (100, 99), (0, 0), 1, None),
            ("missing first counter", (None, 200), (0, 0), 1, None),
            ("missing second counter", (100, None), (0, 0), 1, None),
        )
        with tempfile.TemporaryDirectory() as directory:
            for name, counters, delays, wait, expected in cases:
                with self.subTest(case=name):
                    state = observe_synthetic(Path(directory), counters=counters,
                                              read_delays=delays, sleep_seconds=wait)
                    self.assertIs(state.storage_pressure_high, expected)
                    reason = (None if expected is False else "DEFERRED_STORAGE_PRESSURE"
                              if expected is True else "DEFERRED_SCHEDULER_UNVERIFIED")
                    self.assertEqual(s.admission(state), reason)

    def test_clock_step_and_expired_observations_defer(self):
        with tempfile.TemporaryDirectory() as directory:
            for options in ({"wall_step_us": 3_000_000}, {"wall_step_us": -3_000_000},
                            {"wall_step_us": -1_500_000},
                            {"sleep_seconds": 10}):
                with self.subTest(options=options):
                    state = observe_synthetic(Path(directory), **options)
                    self.assertEqual(state, s.SchedulingState(None, None, None))
                    self.assertEqual(s.admission(state), "DEFERRED_SCHEDULER_UNVERIFIED")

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
