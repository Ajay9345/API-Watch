"""APIWatch monitoring worker.

Run with ``python -m app.worker``. It is the only component that schedules
checks; the API never runs a scheduler, so starting several API replicas does
not create competing schedulers. Running more than one worker is also safe
(work is claimed with row locks), though one is enough for most installs.
"""

from __future__ import annotations

import asyncio
import logging
import signal
import time

from sqlalchemy import update
from sqlalchemy.exc import DBAPIError, OperationalError

from app import __version__
from app.config import get_settings
from app.db import session_scope, utcnow
from app.logging_config import configure_logging
from app.models import ApplicationSettings
from app.monitoring.checker import CheckOutcome, run_check
from app.monitoring.scheduler import ClaimedWork, claim_due_monitors, persist_outcome
from app.notifications.dispatcher import dispatch_pending
from app.retention import run_retention

log = logging.getLogger("apiwatch.worker")

RETENTION_INTERVAL = 3600.0
NOTIFY_INTERVAL = 5.0
HEARTBEAT_INTERVAL = 30.0


def _heartbeat() -> None:
    with session_scope() as s:
        s.execute(update(ApplicationSettings).where(ApplicationSettings.id == 1).values(worker_heartbeat_at=utcnow()))


class Worker:
    def __init__(self) -> None:
        self.settings = get_settings()
        self.stopping = asyncio.Event()
        self.in_flight: set[asyncio.Task[None]] = set()
        self._last_retention = 0.0
        self._last_notify = 0.0
        self._last_heartbeat = 0.0

    async def _execute(self, work: ClaimedWork) -> None:
        try:
            if work.spec is None:
                outcome = CheckOutcome(
                    checked_at=utcnow(), success=False, error_category="unexpected", error_message=work.error
                )
            else:
                try:
                    async with asyncio.timeout(self.settings.worker_global_timeout):
                        outcome = await run_check(work.spec)
                except TimeoutError:
                    outcome = CheckOutcome(
                        checked_at=utcnow(),
                        success=False,
                        error_category="timeout",
                        error_message="Check exceeded the worker's global timeout",
                    )
            await self._persist(work.monitor_id, outcome)
        except Exception:
            log.exception("Failed to process monitor %s", work.monitor_id)

    async def _persist(self, monitor_id: int, outcome: CheckOutcome) -> None:
        for attempt in range(5):
            try:
                await asyncio.to_thread(persist_outcome, monitor_id, outcome)
                return
            except (OperationalError, DBAPIError):
                log.warning("Database unavailable while saving result (attempt %s)", attempt + 1)
                await asyncio.sleep(2**attempt)
        log.error("Dropping result for monitor %s after repeated database errors; lease will expire", monitor_id)

    async def _schedule_tick(self) -> None:
        free = self.settings.worker_max_concurrency - len(self.in_flight)
        if free <= 0:
            return
        for work in await asyncio.to_thread(claim_due_monitors, free):
            task = asyncio.create_task(self._execute(work))
            self.in_flight.add(task)
            task.add_done_callback(self.in_flight.discard)

    async def _maintenance_tick(self) -> None:
        now = time.monotonic()
        if now - self._last_heartbeat >= HEARTBEAT_INTERVAL:
            self._last_heartbeat = now
            await asyncio.to_thread(_heartbeat)
        if now - self._last_notify >= NOTIFY_INTERVAL:
            self._last_notify = now
            await dispatch_pending()
        if now - self._last_retention >= RETENTION_INTERVAL:
            self._last_retention = now

            def _retention() -> None:
                with session_scope() as s:
                    run_retention(s)

            await asyncio.to_thread(_retention)

    async def run(self) -> None:
        log.info(
            "APIWatch worker %s started (concurrency=%s, poll=%ss)",
            __version__,
            self.settings.worker_max_concurrency,
            self.settings.worker_poll_interval,
        )
        backoff = 1.0
        while not self.stopping.is_set():
            try:
                await self._schedule_tick()
                await self._maintenance_tick()
                backoff = 1.0
                delay = self.settings.worker_poll_interval
            except (OperationalError, DBAPIError) as e:
                log.warning("Database error in worker loop (%s); retrying in %.0fs", type(e).__name__, backoff)
                delay, backoff = backoff, min(backoff * 2, 60)
            except Exception:
                log.exception("Unexpected worker loop error")
                delay = self.settings.worker_poll_interval
            try:
                await asyncio.wait_for(self.stopping.wait(), timeout=delay)
            except TimeoutError:
                pass
        if self.in_flight:
            log.info("Waiting for %s in-flight checks to finish", len(self.in_flight))
            await asyncio.wait(self.in_flight, timeout=30)
        log.info("Worker stopped")


def main() -> None:
    settings = get_settings()
    configure_logging(settings.log_level)
    worker = Worker()

    async def _main() -> None:
        loop = asyncio.get_running_loop()
        for sig in (signal.SIGTERM, signal.SIGINT):
            loop.add_signal_handler(sig, worker.stopping.set)
        await worker.run()

    asyncio.run(_main())


if __name__ == "__main__":
    main()
