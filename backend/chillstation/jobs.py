"""The download queue.

Jobs are rows in the database, so they survive restarts: anything that was
queued or running when the server stopped goes back in the queue on start.
yt-dlp blocks, so each job runs on a worker thread; every state change is
committed and published to clients over Server-Sent Events.
"""
from __future__ import annotations

import logging
import threading
from concurrent.futures import ThreadPoolExecutor
from typing import TYPE_CHECKING

from sqlalchemy import select

from .models import DownloadJob
from .present import job_out
from .services import downloader

if TYPE_CHECKING:
    from .context import Context

log = logging.getLogger(__name__)


class JobManager:
    def __init__(self, ctx: Context) -> None:
        self.ctx = ctx
        self.pool = ThreadPoolExecutor(max_workers=max(1, ctx.settings.workers), thread_name_prefix="chill-dl")
        self._cancelled: set[int] = set()
        self._lock = threading.Lock()
        self._closing = False
        self.process = downloader.process  # swapped in tests

    # ------------------------------------------------------------ control

    def resume(self) -> list[int]:
        """Re-queue jobs a previous run didn't finish."""
        with self.ctx.Session() as session:
            jobs = session.scalars(select(DownloadJob).where(DownloadJob.status.in_(DownloadJob.ACTIVE))
                                   .order_by(DownloadJob.id)).all()
            for job in jobs:
                if job.status != DownloadJob.QUEUED:
                    job.status, job.progress, job.message = DownloadJob.QUEUED, 0, "Waiting to resume"
            session.commit()
            ids = [j.id for j in jobs]
        self.submit(ids)
        if ids:
            log.info("Resuming %d downloads", len(ids))
        return ids

    def submit(self, ids: list[int]) -> None:
        for job_id in ids:
            self.pool.submit(self._run, job_id)

    def cancel(self, job_id: int) -> None:
        with self._lock:
            self._cancelled.add(job_id)
        with self.ctx.Session() as session:
            job = session.get(DownloadJob, job_id)
            if job and job.status == DownloadJob.QUEUED:
                job.status, job.message = DownloadJob.CANCELLED, "Cancelled"
                session.commit()
                self._publish(job)

    def shutdown(self) -> None:
        self._closing = True
        self.pool.shutdown(wait=False, cancel_futures=True)

    # ------------------------------------------------------------ worker

    def _publish(self, job: DownloadJob) -> None:
        self.ctx.events.publish("job", job_out(job).model_dump(mode="json"))

    def _stop_requested(self, job_id: int) -> bool:
        return self._closing or job_id in self._cancelled

    def _run(self, job_id: int) -> None:
        if self._closing:
            return
        with self.ctx.Session() as session:
            job = session.get(DownloadJob, job_id)
            if job is None or job.status not in DownloadJob.ACTIVE:
                return
            if job_id in self._cancelled:
                job.status, job.message = DownloadJob.CANCELLED, "Cancelled"
                session.commit()
                self._publish(job)
                return
            job.attempts += 1

            def update(**fields) -> None:
                for name, value in fields.items():
                    setattr(job, name, value)
                session.commit()
                self._publish(job)

            hooks = downloader.Hooks(update=update, cancelled=lambda: self._stop_requested(job_id))
            try:
                self.process(self.ctx.settings, session, job, hooks)
                session.commit()
                self._publish(job)
                self.ctx.events.publish("library", {"reason": "download", "track_id": job.track_id})
            except downloader.Cancelled:
                session.rollback()
                if self._closing and job_id not in self._cancelled:
                    job.status, job.progress, job.message = DownloadJob.QUEUED, 0, "Waiting to resume"
                else:
                    job.status, job.message = DownloadJob.CANCELLED, "Cancelled"
                session.commit()
                self._publish(job)
            except downloader.DownloadError as exc:
                session.rollback()
                job.status, job.message = DownloadJob.ERROR, str(exc)[:300]
                session.commit()
                self._publish(job)
            except Exception as exc:  # keep the worker alive whatever yt-dlp throws
                log.exception("Download %s failed", job_id)
                session.rollback()
                job.status, job.message = DownloadJob.ERROR, f"Download failed: {str(exc)[:240]}"
                session.commit()
                self._publish(job)
            finally:
                with self._lock:
                    self._cancelled.discard(job_id)
