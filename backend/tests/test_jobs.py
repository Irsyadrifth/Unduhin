"""In-memory job manager and TTL cleanup behaviour."""

from __future__ import annotations

import os
import time
from dataclasses import replace
from datetime import timedelta

import pytest

from app.config import settings
from app.errors import AppError
from app.jobs import JobManager, parse_iso, utcnow


@pytest.fixture()
def manager(tmp_path):
    cfg = replace(settings, tmp_dir=tmp_path, cleanup_interval_seconds=10)
    cfg.jobs_dir.mkdir(parents=True, exist_ok=True)
    instance = JobManager(cfg)
    try:
        yield instance, cfg
    finally:
        instance.shutdown()


def _complete(manager: JobManager, job_id: str, work_dir) -> None:
    output = work_dir / "output.mp4"
    output.write_bytes(b"video-bytes")
    manager.complete(
        job_id,
        output_path=output,
        filename="clip.mp4",
        fmt="MP4",
        title="Clip",
        size=output.stat().st_size,
        duration=12.345,
    )


def test_create_and_public_shape(manager):
    mgr, _ = manager
    job = mgr.create("download", fmt="MP4")
    public = mgr.public(job.id)

    assert set(public) == {
        "id",
        "kind",
        "status",
        "progress",
        "stage",
        "title",
        "filename",
        "format",
        "size",
        "duration",
        "error",
        "error_code",
        "created_at",
        "updated_at",
        "expires_at",
        "download_url",
    }
    assert public["status"] == "queued"
    assert public["kind"] == "download"
    assert public["format"] == "MP4"
    assert public["download_url"] is None
    assert public["progress"] == 0
    assert job.work_dir.is_dir()
    assert mgr.active_count() == 1


def test_progress_is_monotonic_and_never_reaches_100(manager):
    mgr, _ = manager
    job = mgr.create("download")
    mgr.set_stage(job.id, "Mengunduh")
    mgr.progress(job.id, 40.2, "Mengunduh media")
    mgr.progress(job.id, 12, "Mundur tidak boleh")
    mgr.progress(job.id, 250, "Selesai?")

    public = mgr.public(job.id)
    assert public["status"] == "processing"
    assert public["progress"] == 99
    assert public["stage"] == "Selesai?"
    assert mgr.active_count() == 1


def test_complete_sets_download_url_and_expiry(manager):
    mgr, cfg = manager
    job = mgr.create("trim", fmt="MP4")
    _complete(mgr, job.id, job.work_dir)

    public = mgr.public(job.id)
    assert public["status"] == "completed"
    assert public["progress"] == 100
    assert public["filename"] == "clip.mp4"
    assert public["size"] == len(b"video-bytes")
    assert public["duration"] == 12.35
    assert public["download_url"] == f"/api/jobs/{job.id}/download"
    assert public["expires_at"] is not None
    assert mgr.active_count() == 0

    expires_at = parse_iso(public["expires_at"])
    updated_at = parse_iso(public["updated_at"])
    assert expires_at is not None and updated_at is not None
    assert expires_at - updated_at == timedelta(minutes=cfg.file_ttl_minutes)


def test_failed_job_has_no_download_url(manager):
    mgr, _ = manager
    job = mgr.create("download", fmt="MP3")
    mgr.fail(job.id, "Video tidak tersedia", "DOWNLOAD_FAILED")

    public = mgr.public(job.id)
    assert public["status"] == "failed"
    assert public["error"] == "Video tidak tersedia"
    assert public["error_code"] == "DOWNLOAD_FAILED"
    assert public["download_url"] is None
    assert public["expires_at"] is not None


def test_unknown_job_raises_not_found(manager):
    mgr, _ = manager
    with pytest.raises(AppError) as excinfo:
        mgr.public("missing")
    assert excinfo.value.status_code == 404
    assert excinfo.value.code == "JOB_NOT_FOUND"


def test_discard_removes_record_and_directory(manager):
    mgr, _ = manager
    job = mgr.create("convert", fmt="MP3")
    assert job.work_dir.exists()
    mgr.discard(job.id)
    assert not job.work_dir.exists()
    with pytest.raises(AppError):
        mgr.public(job.id)
    assert mgr.active_count() == 0


def test_expired_completed_job_is_marked_and_cleaned_on_access(manager):
    mgr, _ = manager
    job = mgr.create("download", fmt="MP4")
    _complete(mgr, job.id, job.work_dir)
    job.expires_at = utcnow() - timedelta(seconds=1)

    public = mgr.public(job.id)
    assert public["status"] == "expired"
    assert public["download_url"] is None
    assert not job.work_dir.exists()


def test_completed_job_with_missing_output_is_marked_expired(manager):
    mgr, _ = manager
    job = mgr.create("download", fmt="MP4")
    _complete(mgr, job.id, job.work_dir)
    (job.work_dir / "output.mp4").unlink()

    assert mgr.public(job.id)["status"] == "expired"


def test_cleanup_expires_due_jobs_and_removes_orphan_directories(manager):
    mgr, cfg = manager
    done = mgr.create("download", fmt="MP4")
    _complete(mgr, done.id, done.work_dir)
    done.expires_at = utcnow() - timedelta(seconds=5)

    failed = mgr.create("convert", fmt="GIF")
    mgr.fail(failed.id, "boom", "PROCESSING_FAILED")
    failed.expires_at = utcnow() - timedelta(seconds=5)

    fresh = mgr.create("download", fmt="MP4")
    _complete(mgr, fresh.id, fresh.work_dir)

    stale_orphan = cfg.jobs_dir / "orphan-old"
    fresh_orphan = cfg.jobs_dir / "orphan-new"
    stale_orphan.mkdir()
    fresh_orphan.mkdir()
    (stale_orphan / "leftover.bin").write_bytes(b"0" * 32)
    old = time.time() - cfg.cleanup_interval_seconds - 60
    os.utime(stale_orphan, (old, old))

    removed = mgr.cleanup()
    assert removed == 2
    assert mgr.public(done.id)["status"] == "expired"
    assert not done.work_dir.exists()
    assert mgr.public(failed.id)["status"] == "expired"
    assert not failed.work_dir.exists()
    assert mgr.public(fresh.id)["status"] == "completed"
    assert fresh.work_dir.exists()
    assert not stale_orphan.exists()
    assert fresh_orphan.exists()


def test_shutdown_prevents_new_submissions(tmp_path):
    cfg = replace(settings, tmp_dir=tmp_path)
    cfg.jobs_dir.mkdir(parents=True, exist_ok=True)
    mgr = JobManager(cfg)
    mgr.shutdown()
    with pytest.raises(AppError) as excinfo:
        mgr.submit("abc", lambda *_: None)
    assert excinfo.value.status_code == 503
    assert excinfo.value.code == "SERVER_SHUTTING_DOWN"
