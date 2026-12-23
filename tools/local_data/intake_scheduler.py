"""Unexposed, one-shot coordination candidate. No service or timer installation."""
from __future__ import annotations

import fcntl
import os
import stat
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

from tools.local_data import intake, intake_incremental, intake_queue, manage
from tools.local_data.acquisition import validate_root
from tools.local_data.file_io import check_directory

DEFERRED_EXIT = 75


@dataclass(frozen=True)
class SchedulingState:
    """Trusted fresh local observation, never accepted from public input."""
    source_due: bool | None
    backup_active: bool | None
    storage_pressure_high: bool | None


def admission(state: SchedulingState) -> str | None:
    if not isinstance(state,SchedulingState) or any(
            type(value) is not bool for value in (state.source_due,state.backup_active,state.storage_pressure_high)):
        return "DEFERRED_SCHEDULER_UNVERIFIED"
    if state.source_due:
        return "DEFERRED_SOURCE_DUE"
    if state.backup_active:
        return "DEFERRED_BACKUP_ACTIVE"
    if state.storage_pressure_high:
        return "DEFERRED_STORAGE_PRESSURE"
    return None


def _deferred(reason: str) -> dict:
    return {"state":"deferred","reason":reason,"exit_code":DEFERRED_EXIT,
            "collection_completed":False,"source_admitted":False,"released":False,"published":False}


def _lock_identity(info):
    return (info.st_dev,info.st_ino,info.st_uid,stat.S_IMODE(info.st_mode),info.st_nlink)


def _validate_lock(info) -> None:
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077 or info.st_nlink != 1:
        raise ValueError("PIPELINE_LOCK_UNSAFE")


def _guarded(root: Path, lock: Path, observe: Callable[[], SchedulingState], operation: Callable[[],dict]) -> dict:
    """Acquire existing pipeline lock once; never remove/create/replace it."""
    validate_root(root)
    if not lock.is_absolute() or lock.name != "pipeline.lock" or ".." in lock.parts:
        raise ValueError("PIPELINE_LOCK_INVALID")
    check_directory(lock.parent)
    before = lock.lstat()
    _validate_lock(before)
    fd = os.open(lock,os.O_RDWR | getattr(os,"O_NOFOLLOW",0) | getattr(os,"O_NONBLOCK",0))
    try:
        opened = os.fstat(fd)
        _validate_lock(opened)
        if _lock_identity(before) != _lock_identity(opened):
            raise ValueError("PIPELINE_LOCK_CHANGED")
        try:
            fcntl.flock(fd,fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return _deferred("DEFERRED_LOCK_BUSY")
        if _lock_identity(lock.lstat()) != _lock_identity(opened):
            raise ValueError("PIPELINE_LOCK_CHANGED")
        # Sample under exclusion; failure/unknown must not authorize a job.
        try:
            reason = admission(observe())
        except Exception:
            reason = "DEFERRED_SCHEDULER_UNVERIFIED"
        if reason:
            return _deferred(reason)
        if _lock_identity(lock.lstat()) != _lock_identity(opened):
            raise ValueError("PIPELINE_LOCK_CHANGED_BEFORE_OPERATION")
        try:
            result = operation()
        except ValueError as error:
            if str(error) in ("STORE_LOCKED","INTAKE_BUSY"):
                return _deferred("DEFERRED_NATIVE_WRITER_BUSY")
            raise
        if _lock_identity(lock.lstat()) != _lock_identity(opened):
            raise ValueError("PIPELINE_LOCK_CHANGED_AFTER_OPERATION")
        deferred_only = result.get("deferred") and not result.get("done") and not result.get("held")
        return {**result,"exit_code":DEFERRED_EXIT if deferred_only else 0,"collection_completed":False,
                "source_admitted":False,"released":False,"published":False}
    finally:
        os.close(fd)


def enqueue_selected(root: Path, lock: Path, run: str, *, observe: Callable[[],SchedulingState]) -> dict:
    """Explicit native receipt selection only; no recursive receipt discovery."""
    def enqueue():
        with manage.store_lock(root),intake.writer_lock(root),intake.open_index(root,allow_stale_bindings=True) as conn:
            conn.commit()
            conn.execute("BEGIN IMMEDIATE")
            intake_queue.initialize(conn)
            count = intake_queue.enqueue_run(conn,root,run)
            conn.commit()
            return {"state":"queued","inserted":count}
    return _guarded(root,lock,observe,enqueue)


def run_once(root: Path, lock: Path, *, observe: Callable[[],SchedulingState], limit: int = 5) -> dict:
    """One eligible batch, then return and release lock; no repeat loop."""
    return _guarded(root,lock,observe,lambda: intake_incremental.process_batch(root,limit=limit))
