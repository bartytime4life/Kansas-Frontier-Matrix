"""Restart the live-data gateway or its connection program when it is running but no longer working.

systemd restarts a program that exits. It cannot see one that is still there but stuck, so a timer
runs this every minute. The gateway must answer any loopback request; the connection program wakes at
least every half minute to poll the site, so its main thread must have been scheduled since the last
look. Two bad looks in a row restart that one service, at most once in ten minutes. A service someone
stopped on purpose is left stopped. Nothing here reads a key, a database or the content of a question.
"""
from __future__ import annotations

import argparse
import http.client
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time

LOOKS, QUIET_SECONDS, MIN_GAP = 2, 600, 45


def service(unit: str) -> dict:
    raw = subprocess.run(["systemctl", "--user", "show", unit, "--property=ActiveState,MainPID"],
                         capture_output=True, text=True, timeout=20, check=True).stdout
    values = dict(line.split("=", 1) for line in raw.splitlines() if "=" in line)
    return {"state": values.get("ActiveState", ""), "pid": int(values.get("MainPID") or 0)}


def answers(port: int, timeout: float = 10) -> bool:
    """Any HTTP reply will do: an unsigned request is refused, and refusing it takes a working gateway."""
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=timeout)
    try:
        connection.request("GET", "/")
        connection.getresponse().read(65536)
        return True
    except (OSError, http.client.HTTPException):
        return False
    finally:
        connection.close()


def wakeups(pid: int) -> int | None:
    """How often the program's main thread has gone to sleep and been woken."""
    try:
        for line in Path(f"/proc/{pid}/status").read_text().splitlines():
            if line.startswith("voluntary_ctxt_switches:"):
                return int(line.split()[1])
    except (OSError, ValueError):
        pass
    return None


def restart(unit: str) -> None:
    # A stopped (SIGSTOP) or stuck program ignores a polite stop, so do not wait the usual 90 seconds for it.
    subprocess.run(["systemctl", "--user", "kill", "--signal=SIGKILL", unit], timeout=20, check=False)
    subprocess.run(["systemctl", "--user", "reset-failed", unit], timeout=20, check=False)
    subprocess.run(["systemctl", "--user", "restart", unit], timeout=90, check=True)


def look(memory: dict, gateway: dict, worker: dict, now: float, *, reply, woken, act=restart) -> list[dict]:
    """One round. `gateway` and `worker` are {unit, state, pid}; returns what was restarted and why."""
    done = []
    for role, found in (("gateway", gateway), ("worker", worker)):
        m = memory.setdefault(role, {})
        if found["pid"] != m.get("pid"):
            m.update(pid=found["pid"], bad=0, wakeups=None, seen=now)
        if found["state"] == "failed":
            bad, m["bad"], why = True, LOOKS - 1, "failed"
        elif found["state"] != "active":
            m["bad"] = 0
            continue
        elif role == "gateway":
            bad, why = not reply(), "not answering"
        else:
            count = woken(found["pid"])
            if m["wakeups"] is not None and now - m["seen"] < MIN_GAP:
                continue
            bad, why = m["wakeups"] is not None and count == m["wakeups"], "not polling"
            m.update(wakeups=count, seen=now)
        m["bad"] = m["bad"] + 1 if bad else 0
        if m["bad"] >= LOOKS and now - m.get("restarted", 0) >= QUIET_SECONDS:
            # Recorded either way, so that one failed restart cannot bring another service's forward.
            m.update(bad=0, restarted=now, wakeups=None)
            try:
                act(found["unit"])
                done.append({"event": "restarted", "unit": found["unit"], "why": why})
            except (OSError, subprocess.SubprocessError) as error:
                done.append({"event": "restart-failed", "unit": found["unit"], "why": why, "error": type(error).__name__})
    return done


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--gateway", default="kfm-local-data-gateway.service")
    parser.add_argument("--worker", default="kfm-local-data-worker.service")
    parser.add_argument("--port", type=int, default=8788)
    parser.add_argument("--state", type=Path, required=True)
    args = parser.parse_args(argv)
    try:
        memory = json.loads(args.state.read_text())
    except (OSError, ValueError):
        memory = {}
    done = look(memory, {"unit": args.gateway, **service(args.gateway)}, {"unit": args.worker, **service(args.worker)}, time.time(),
                reply=lambda: answers(args.port), woken=wakeups)
    with tempfile.NamedTemporaryFile("w", dir=args.state.parent, delete=False) as handle:
        json.dump(memory, handle)
    os.replace(handle.name, args.state)
    for line in done:
        print(json.dumps(line))
    return int(any(line["event"] == "restart-failed" for line in done))


if __name__ == "__main__":
    raise SystemExit(main())
