"""Only a stuck program is restarted, after two looks and not over and over."""
from __future__ import annotations

import io
import subprocess

from tools.local_data import connection_keeper as keeper


class Bench:
    def __init__(self):
        self.memory, self.now, self.restarted, self.alive, self.count = {}, 1000.0, [], True, 0
        self.gateway = {"unit": "g", "state": "active", "pid": 1}
        self.worker = {"unit": "w", "state": "active", "pid": 2}

    def round(self, *, polls=True, after=60):
        self.now += after
        self.count += polls
        return keeper.look(self.memory, dict(self.gateway), dict(self.worker), self.now, reply=lambda: self.alive,
                           woken=lambda pid: self.count, act=self.restarted.append)


def test_working_programs_are_left_alone():
    b = Bench()
    for _ in range(30):
        assert b.round() == []


def test_a_gateway_that_stops_answering_is_restarted_on_the_second_look_then_given_time():
    b = Bench()
    b.round()
    b.alive = False
    assert b.round() == []
    assert b.round() == [{"event": "restarted", "unit": "g", "why": "not answering"}]
    for _ in range(9):
        b.round()
    assert b.restarted == ["g"]
    b.round()
    assert b.restarted == ["g", "g"]


def test_one_slow_moment_is_not_enough():
    b = Bench()
    for alive in (True, False, True, False, True):
        b.alive = alive
        b.round()
    assert b.restarted == []


def test_a_connection_program_that_never_wakes_is_restarted():
    b = Bench()
    b.round()
    b.round(polls=False)
    assert b.round(polls=False) == [{"event": "restarted", "unit": "w", "why": "not polling"}]
    b.worker["pid"] = 3
    assert b.round() == [] and b.round() == []


def test_two_looks_close_together_do_not_count_twice():
    b = Bench()
    b.round()
    b.round(polls=False)
    b.round(polls=False, after=5)
    assert b.restarted == []


def test_stopped_on_purpose_stays_stopped_and_failed_is_started():
    b = Bench()
    b.round()
    b.gateway.update(state="inactive", pid=0)
    b.alive = False
    for _ in range(5):
        b.round()
    assert b.restarted == []
    b.gateway["state"] = "failed"
    b.round()
    assert b.restarted == ["g"]


def test_a_restart_that_fails_does_not_bring_the_other_forward(tmp_path, monkeypatch, capsys):
    calls, clock = [], [1000.0]

    def act(unit):
        calls.append(unit)
        if unit == "w":
            raise subprocess.TimeoutExpired("systemctl", 90)

    monkeypatch.setattr(keeper.look, "__kwdefaults__", {"act": act})
    monkeypatch.setattr(keeper, "service", lambda unit: {"state": "active", "pid": 1})
    monkeypatch.setattr(keeper, "answers", lambda port: False)
    monkeypatch.setattr(keeper, "wakeups", lambda pid: 7)
    monkeypatch.setattr(keeper.time, "time", lambda: clock[0])
    codes = []
    for _ in range(8):
        codes.append(keeper.main(["--gateway", "g", "--worker", "w", "--state", str(tmp_path / "state.json")]))
        clock[0] += 60
    assert calls == ["g", "w"] and codes.count(1) == 1
    assert '"restart-failed"' in capsys.readouterr().out


def test_any_reply_counts_as_answering(monkeypatch):
    # No socket is opened: the repository's checks run without a network, loopback included.
    class Connection:
        failure = None

        def __init__(self, *args, **kwargs):
            pass

        def request(self, *args, **kwargs):
            if self.failure:
                raise self.failure

        def getresponse(self):
            return io.BytesIO(b"refused")

        def close(self):
            pass

    monkeypatch.setattr(keeper.http.client, "HTTPConnection", Connection)
    assert keeper.answers(8788)
    for failure in (ConnectionRefusedError(), TimeoutError()):
        Connection.failure = failure
        assert not keeper.answers(8788)
