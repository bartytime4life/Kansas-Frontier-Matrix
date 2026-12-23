"""Read-only local scheduling observer candidate; not installed or invoked by timers."""
from __future__ import annotations

import math
import os
import re
import subprocess
import time
from pathlib import Path
from typing import Callable

from tools.local_data.intake_scheduler import SchedulingState

MAX_OBSERVATION_SECONDS = 6.0
SOURCE_GUARD_US = 60_000_000
DISK_BUSY_FRACTION = 0.80
# systemd's USEC_INFINITY is UINT64_MAX, not a scheduled deadline.
_USEC_INFINITY = (1 << 64) - 1
_ACTIVE = {"active","activating","deactivating","reloading","refreshing"}
_UNIT = re.compile(r"[A-Za-z0-9_.@-]{1,128}")


def _unit(name: str, suffix: str) -> str:
    if not isinstance(name,str) or not _UNIT.fullmatch(name) or name.startswith("-") or not name.endswith(suffix):
        raise ValueError("SCHEDULING_UNIT_INVALID")
    return name


def _object_path(name: str) -> str:
    return "/org/freedesktop/systemd1/unit/" + "".join(
        chr(byte) if chr(byte).isascii() and chr(byte).isalnum() else f"_{byte:02x}"
        for byte in name.encode("ascii"))


def _probe(args: list[str], timeout: float) -> str:
    completed = subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True,
                               text=True, timeout=timeout, check=True,
                               env={**os.environ,"LC_ALL":"C"})
    if len(completed.stdout) > 4096:
        raise ValueError("SCHEDULER_OUTPUT_LIMIT")
    return completed.stdout


def _diskstats() -> str:
    with Path("/proc/diskstats").open("r",encoding="ascii") as handle:
        data = handle.read(65537)
    if len(data) > 65536:
        raise ValueError("SCHEDULER_DISKSTATS_LIMIT")
    return data


def io_ticks(data: str, device: tuple[int,int]) -> int | None:
    """Linux diskstats field 10 after device name: milliseconds doing I/O."""
    ticks = None
    for line in data.splitlines():
        parts = line.split()
        if len(parts) < 2:
            continue
        try:
            key = (int(parts[0]),int(parts[1]))
        except ValueError:
            continue
        if key != device:
            continue
        # A short/malformed matching row is unknown, even alongside a valid row.
        if ticks is not None or len(parts) < 14:
            return None
        try:
            ticks = int(parts[12])
        except ValueError:
            return None
        if ticks < 0:
            return None
    return ticks


def disk_pressure(before: int | None, after: int | None, elapsed: float) -> bool | None:
    if before is None or after is None or after < before or not 0.5 <= elapsed <= 3:
        return None
    return (after-before)/(elapsed*1000) >= DISK_BUSY_FRACTION


def _state(output: str) -> bool | None:
    values = {}
    for line in output.splitlines():
        key, sep, value = line.partition("=")
        if not sep or key not in ("LoadState","ActiveState") or key in values:
            return None
        values[key] = value
    if values.get("LoadState") != "loaded":
        return None
    state = values.get("ActiveState")
    if state in _ACTIVE:
        return True
    if state == "inactive":
        return False
    return None


def source_due(active: bool | None, next_elapse: str, now_us: int) -> bool | None:
    if active is True:
        return True
    if active is not False:
        return None
    match = re.fullmatch(r"t ([0-9]{1,20})\s*",next_elapse)
    if not match or type(now_us) is not int or not 0 < now_us < _USEC_INFINITY:
        return None
    due = int(match.group(1))
    if not 0 < due < _USEC_INFINITY or due < now_us:
        return None
    return due-now_us <= SOURCE_GUARD_US


def observe(root: Path, source_service: str, source_timer: str, backups: tuple[str,...], *,
            probe: Callable[[list[str],float],str] = _probe,
            diskstats: Callable[[],str] = _diskstats,
            monotonic: Callable[[],float] = time.monotonic,
            realtime_us: Callable[[],int] = lambda: time.time_ns()//1000,
            sleep: Callable[[float],None] = time.sleep) -> SchedulingState:
    """Read-only short sample. Missing, stale, unknown or unsupported stays HOLD."""
    service = _unit(source_service,".service")
    timer = _unit(source_timer,".timer")
    if not isinstance(backups,tuple) or not 1 <= len(backups) <= 8 or len(set(backups)) != len(backups):
        raise ValueError("SCHEDULING_BACKUP_SCOPE")
    names = tuple(_unit(name,".service") for name in backups)
    if service in names:
        raise ValueError("SCHEDULING_UNIT_OVERLAP")
    started = monotonic()
    initial_clock = realtime_us()
    if (not math.isfinite(started) or type(initial_clock) is not int
            or not 0 < initial_clock < _USEC_INFINITY):
        return SchedulingState(None,None,None)
    deadline = started + MAX_OBSERVATION_SECONDS
    def bounded(args):
        remaining = deadline-monotonic()
        if remaining <= 0:
            raise ValueError("SCHEDULER_OBSERVATION_EXPIRED")
        return probe(args,min(1.5,remaining))
    def service_state(name):
        try:
            return _state(bounded(["/usr/bin/systemctl","--user","show",name,
                                   "-p","LoadState","-p","ActiveState","--no-pager"]))
        except (ValueError,OSError,subprocess.SubprocessError):
            return None
    active = service_state(service)
    try:
        next_time = "" if active is not False else bounded([
            "/usr/bin/busctl","--user","get-property","org.freedesktop.systemd1",
            _object_path(timer),"org.freedesktop.systemd1.Timer","NextElapseUSecRealtime"])
    except (ValueError,OSError,subprocess.SubprocessError):
        next_time = ""
    backup_states = [service_state(name) for name in names]
    backup = True if True in backup_states else (False if all(v is False for v in backup_states) else None)
    pressure = None
    last_sample_end = started
    try:
        info = root.stat()
        device = (os.major(info.st_dev),os.minor(info.st_dev))
        if deadline-monotonic() >= 1.0:
            first_start = monotonic()
            a = io_ticks(diskstats(),device)
            first_end = monotonic()
            sleep(1)
            second_start = monotonic()
            b = io_ticks(diskstats(),device)
            second_end = monotonic()
            last_sample_end = second_end
            after = root.stat()
            if ((info.st_dev,info.st_ino) == (after.st_dev,after.st_ino)
                    and started <= first_start <= first_end <= second_start <= second_end <= deadline):
                # Each snapshot lies somewhere inside its read window. The true
                # interval is between these two limits; a delayed first or second
                # read must not make possibly busy storage appear clear.
                longest = disk_pressure(a,b,second_end-first_start)
                shortest = disk_pressure(a,b,second_start-first_end)
                if longest is shortest:
                    pressure = longest
    except (OSError,ValueError):
        pass
    finished = monotonic()
    final_clock = realtime_us()
    # A delayed sample or real-time clock step invalidates the whole observation.
    if (not started <= last_sample_end <= finished <= deadline
            or not math.isfinite(finished) or type(final_clock) is not int
            or not initial_clock <= final_clock < _USEC_INFINITY or abs(
                (final_clock-initial_clock)/1e6 - (finished-started)) > 2):
        return SchedulingState(None,None,None)
    return SchedulingState(source_due(active,next_time,final_clock),backup,pressure)
