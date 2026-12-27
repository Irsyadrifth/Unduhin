"""In-memory job queue with hard TTL cleanup for temporary files."""

from __future__ import annotations

import logging
import shutil
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable

from .config import Settings, settings
from .errors import AppError

logger = logging.getLogger("unduhin.jobs")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def iso(moment: datetime | None) -> str | None:
    if moment is None:
        return None
    return moment.isoformat().replace("+00:00", "Z")


def parse_iso(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


@dataclass
class JobRecord:
    id: str
    kind: str
    work_dir: Path
    status: str = "queued"
    progress: int = 0
    stage: str = "Menunggu antrean"
    title: str | None = None
    filename: str | None = None
    format: str | None = None
    size: int | None = None
    duration: float | None = None
    error: str | None = None
    error_code: str | None = None
    created_at: datetime = field(default_factory=utcnow)
    updated_at: datetime = field(default_factory=utcnow)
    expires_at: datetime | None = None
    output_path: Path | None = None

    def to_public(self) -> dict[str, Any]:
        is_complete = self.status == "completed" and self.output_path is not None
        return {
            "id": self.id,
            "kind": self.kind,
            "status": self.status,
            "progress": self.progress,
            "stage": self.stage,
            "title": self.title,
            "filename": self.filename,
            "format": self.format,
            "size": self.size,
            "duration": self.duration,
            "error": self.error,
            "error_code": self.error_code,
            "created_at": iso(self.created_at),
            "updated_at": iso(self.updated_at),
            "expires_at": iso(self.expires_at),
            "download_url": f"/api/jobs/{self.id}/download" if is_complete else None,
        }


class JobManager:
    def __init__(self, cfg: Settings) -> None:
        self.settings = cfg
        self._lock = threading.RLock()
        self._jobs: dict[str, JobRecord] = {}
        self._executor = ThreadPoolExecutor(
            max_workers=cfg.max_concurrent_jobs, thread_name_prefix="unduhin-job"
        )
        self._closed = False

    # ------------------------------------------------------------------ create
    def create(self, kind: str, *, title: str | None = None, fmt: str | None = None) -> JobRecord:
        job_id = uuid.uuid4().hex[:16]
        work_dir = self.settings.jobs_dir / job_id
        work_dir.mkdir(parents=True, exist_ok=True)
        record = JobRecord(id=job_id, kind=kind, work_dir=work_dir, title=title, format=fmt)
        with self._lock:
            self._jobs[job_id] = record
        return record

    def submit(self, job_id: str, func: Callable[..., None], *args: Any) -> None:
        if self._closed:
            raise AppError(503, "SERVER_SHUTTING_DOWN", "Server sedang dimatikan.")
        self._executor.submit(self._run, job_id, func, args)

    def _run(self, job_id: str, func: Callable[..., None], args: tuple[Any, ...]) -> None:
        try:
            func(job_id, *args)
        except AppError as exc:
            self.fail(job_id, exc.message, exc.code)
        except Exception:  # noqa: BLE001 - defensive boundary around worker jobs
            logger.exception("Unhandled error in job %s", job_id)
            self.fail(
                job_id,
                "Terjadi kesalahan saat memproses media. Coba lagi atau gunakan link lain.",
                "PROCESSING_FAILED",
            )

    def discard(self, job_id: str) -> None:
        """Forget a queued job and remove its directory (used when upload validation fails)."""

        with self._lock:
            job = self._jobs.pop(job_id, None)
        if job:
            self._remove_dir(job.work_dir)

    # ------------------------------------------------------------------ update
    def update(self, job_id: str, **fields: Any) -> None:
        with self._lock:
            job = self._jobs.get(job_id)
            if not job:
                return
            for key, value in fields.items():
                if hasattr(job, key):
                    setattr(job, key, value)
            job.updated_at = utcnow()

    def progress(self, job_id: str, progress: float, stage: str | None = None) -> None:
        value = int(max(0, min(99, round(progress))))
        with self._lock:
            job = self._jobs.get(job_id)
            if not job or job.status in {"completed", "failed", "expired"}:
                return
            job.status = "processing"
            job.progress = max(job.progress, value)
            if stage is not None:
                job.stage = stage
            job.updated_at = utcnow()

    def set_stage(self, job_id: str, stage: str) -> None:
        with self._lock:
            job = self._jobs.get(job_id)
            if not job or job.status in {"completed", "failed", "expired"}:
                return
            job.status = "processing"
            job.stage = stage
            job.updated_at = utcnow()

    def complete(
        self,
        job_id: str,
        *,
        output_path: Path,
        filename: str,
        fmt: str,
        title: str,
        size: int,
        duration: float | None,
    ) -> None:
        now = utcnow()
        with self._lock:
            job = self._jobs.get(job_id)
            if not job:
                return
            job.status = "completed"
            job.progress = 100
            job.stage = "Selesai"
            job.output_path = output_path
            job.filename = filename
            job.format = fmt
            job.title = title
            job.size = size
            job.duration = round(duration, 2) if duration is not None else None
            job.error = None
            job.error_code = None
            job.updated_at = now
            job.expires_at = now + timedelta(minutes=self.settings.file_ttl_minutes)

    def fail(self, job_id: str, message: str, code: str) -> None:
        now = utcnow()
        with self._lock:
            job = self._jobs.get(job_id)
            if not job:
                return
            job.status = "failed"
            job.stage = "Gagal"
            job.error = message
            job.error_code = code
            job.output_path = None
            job.updated_at = now
            job.expires_at = now + timedelta(minutes=self.settings.file_ttl_minutes)

    # ------------------------------------------------------------------ lookup
    def get(self, job_id: str) -> JobRecord:
        with self._lock:
            job = self._jobs.get(job_id)
            if not job:
                raise AppError(404, "JOB_NOT_FOUND", "Tugas tidak ditemukan atau sudah dibersihkan.")
            self._expire_if_needed(job, utcnow())
            return job

    def public(self, job_id: str) -> dict[str, Any]:
        with self._lock:
            job = self.get(job_id)
            return job.to_public()

    def active_count(self) -> int:
        with self._lock:
            return sum(1 for job in self._jobs.values() if job.status in {"queued", "processing"})

    def _expire_if_needed(self, job: JobRecord, now: datetime) -> None:
        if job.status == "completed" and job.expires_at and now >= job.expires_at:
            self._mark_expired(job)
        elif (
            job.status == "completed"
            and job.output_path is not None
            and not job.output_path.exists()
        ):
            self._mark_expired(job)

    def _mark_expired(self, job: JobRecord) -> None:
        job.status = "expired"
        job.stage = "Kedaluwarsa"
        job.output_path = None
        job.updated_at = utcnow()
        self._remove_dir(job.work_dir)

    # ----------------------------------------------------------------- cleanup
    def cleanup(self) -> int:
        """Delete expired job files and orphaned work directories."""

        now = utcnow()
        removed = 0
        with self._lock:
            for job in self._jobs.values():
                if job.status in {"completed", "failed"} and job.expires_at and now >= job.expires_at:
                    if job.status == "completed":
                        self._mark_expired(job)
                    else:
                        job.status = "expired"
                        job.stage = "Kedaluwarsa"
                        job.updated_at = now
                        self._remove_dir(job.work_dir)
                    removed += 1
                elif job.status == "completed" and job.output_path and not job.output_path.exists():
                    self._mark_expired(job)
                    removed += 1

            # Drop very old records from memory after a day.
            stale_ids = [
                jid
                for jid, job in self._jobs.items()
                if job.status in {"expired", "completed", "failed"}
                and now - job.updated_at > timedelta(hours=24)
            ]
            for jid in stale_ids:
                del self._jobs[jid]

        # Remove work directories that are not tracked by any live job.
        active_dirs = {
            job.id
            for job in list(self._jobs.values())
            if job.status in {"queued", "processing", "completed"}
        }
        if self.settings.jobs_dir.exists():
            for child in self.settings.jobs_dir.iterdir():
                if child.is_dir() and child.name not in active_dirs:
                    try:
                        age = now.timestamp() - child.stat().st_mtime
                        if age > self.settings.cleanup_interval_seconds:
                            shutil.rmtree(child, ignore_errors=True)
                    except OSError:
                        continue
        return removed

    @staticmethod
    def _remove_dir(path: Path) -> None:
        shutil.rmtree(path, ignore_errors=True)

    def shutdown(self) -> None:
        self._closed = True
        self._executor.shutdown(wait=False, cancel_futures=True)


job_manager = JobManager(settings)
