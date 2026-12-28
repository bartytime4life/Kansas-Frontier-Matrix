"""Try a feed again soon when it stopped only because another run held the pipeline lock.

A feed waits half an hour for the lock and then fails with ``PIPELINE_LOCK_BUSY``. Its next scheduled run can be a day or a week
away. Installed as ``ExecStopPost=python3 -m tools.local_data.sql_feed_retry %i`` on ``kfm-sql-feed@.service``, this reads the
run's own journal lines and, only for that reason, starts the unit again after ``DELAY``. After ``LIMIT`` tries in a row it stops,
and the ordinary failure stands. Any other result clears the count. It always exits 0, so it never changes the feed's result.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import re
import subprocess
import sys

LIMIT = 6
DELAY = "10min"
UNIT = "kfm-sql-feed@{}.service"


def _run(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run(args, capture_output=True, text=True, timeout=60)


def lock_was_busy(feed: str, lines: str) -> bool:
    """True when the run's last word on this feed is that the lock was busy."""
    reason = None
    for line in lines.splitlines():
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if isinstance(event, dict) and event.get("feed") == feed and event.get("event") in ("feed_failed", "feed_done"):
            reason = event.get("reason")
    return reason == "PIPELINE_LOCK_BUSY"


def after_run(feed: str, env: dict, state: Path, run=_run) -> str:
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", feed):
        return "invalid feed name"
    count = state / f"{feed}.count"
    busy = False
    invocation = env.get("INVOCATION_ID", "")
    if env.get("SERVICE_RESULT") == "exit-code" and re.fullmatch(r"[0-9a-f]{32}", invocation):
        lines = run("journalctl", "--user", "--no-pager", "-o", "cat", f"_SYSTEMD_INVOCATION_ID={invocation}").stdout
        busy = lock_was_busy(feed, lines)
    if not busy:
        count.unlink(missing_ok=True)
        return "no retry needed"
    tries = int(count.read_text()) if count.is_file() else 0
    if tries >= LIMIT:
        count.unlink()
        return f"lock still busy after {LIMIT} retries, giving up until the next scheduled run"
    # The timer has a name of its own, so one feed can have only one retry waiting.
    made = run("systemd-run", "--user", "--collect", f"--unit=kfm-feed-retry-{feed}", f"--on-active={DELAY}",
               "systemctl", "--user", "--no-block", "start", UNIT.format(feed))
    if made.returncode:
        return "could not schedule a retry: " + made.stderr.strip()[:200]
    state.mkdir(mode=0o700, parents=True, exist_ok=True)
    count.write_text(str(tries + 1))
    return f"lock was busy, retry {tries + 1} of {LIMIT} in {DELAY}"


def main(argv=None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    try:
        state = Path(os.environ.get("XDG_RUNTIME_DIR", f"/run/user/{os.getuid()}")) / "kfm-feed-retry"
        print("feed retry:", after_run(argv[0], dict(os.environ), state), flush=True)
    except Exception as error:   # the feed's own result must stand, whatever happens here
        print("feed retry failed:", str(error)[:200], flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
