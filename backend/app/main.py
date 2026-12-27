"""FastAPI entrypoint for Unduhin.

Run locally (single worker, because jobs live in memory):

    uvicorn app.main:app --host 127.0.0.1 --port 8000
"""

from __future__ import annotations

import asyncio
import logging
import mimetypes
import shutil
import threading
import time
import uuid
from contextlib import asynccontextmanager, suppress
from pathlib import Path
from typing import Any, Callable

from fastapi import Depends, FastAPI, File, Form, Request, UploadFile, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException as StarletteHTTPException

from .config import settings
from .errors import AppError
from .jobs import job_manager
from .media import (
    TARGET_ACCEPTS,
    VIDEO_EXTS,
    build_public_info,
    check_binaries,
    extract_raw_info,
    probe_file,
)
from .models import (
    ConvertOptions,
    DownloadRequest,
    InfoRequest,
    SubtitleRequest,
    ThumbnailRequest,
    TrimFields,
)
from .pipeline import (
    run_convert_job,
    run_download_job,
    run_subtitle_job,
    run_thumbnail_job,
    run_trim_job,
)
from .security import client_ip, rate_limiter, validate_public_url

logging.basicConfig(
    level=logging.DEBUG if settings.debug else logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("unduhin")

UPLOAD_OVERHEAD_BYTES = 2 * 1024 * 1024  # multipart boundary / field overhead allowance

_tool_cache: dict[str, Any] = {"at": 0.0, "data": None}
_tool_cache_lock = threading.Lock()


def tool_status_cached() -> dict[str, Any]:
    now = time.monotonic()
    with _tool_cache_lock:
        if _tool_cache["data"] is not None and now - _tool_cache["at"] < 15:
            return _tool_cache["data"]
        data = check_binaries()
        _tool_cache["data"] = data
        _tool_cache["at"] = time.monotonic()
        return data


async def _cleanup_loop() -> None:
    while True:
        try:
            removed = await asyncio.to_thread(job_manager.cleanup)
            if removed:
                logger.info("Auto-cleanup removed %s expired job(s)", removed)
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001 - cleanup loop must survive unexpected errors
            logger.exception("Auto-cleanup iteration failed")
        await asyncio.sleep(max(15, settings.cleanup_interval_seconds))


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings.tmp_dir.mkdir(parents=True, exist_ok=True)
    settings.jobs_dir.mkdir(parents=True, exist_ok=True)
    tools = await asyncio.to_thread(tool_status_cached)
    logger.info(
        "Unduhin API ready | ffmpeg=%s ffprobe=%s yt-dlp=%s | TTL=%s min",
        tools["ffmpeg"],
        tools["ffprobe"],
        tools["yt_dlp"],
        settings.file_ttl_minutes,
    )
    if not (tools["ffmpeg"] and tools["ffprobe"] and tools["yt_dlp"]):
        logger.warning("Some media engines are missing. Check README requirements.")
    cleanup_task = asyncio.create_task(_cleanup_loop(), name="unduhin-cleanup")
    try:
        yield
    finally:
        cleanup_task.cancel()
        with suppress(asyncio.CancelledError):
            await cleanup_task
        job_manager.shutdown()


app = FastAPI(
    title=settings.app_name,
    version=settings.version,
    description=(
        "API untuk mengunduh media publik non-DRM, membuat GIF, ekstrak subtitle/thumbnail, "
        "konversi file lokal, dan memotong klip. Tidak ada mekanisme bypass DRM."
    ),
    lifespan=lifespan,
    docs_url="/api/docs",
    redoc_url=None,
    openapi_url="/api/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.frontend_origins),
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition", "Retry-After"],
)


# --------------------------------------------------------------------------- error handling
def _error_response(exc: AppError) -> JSONResponse:
    headers: dict[str, str] = {"Cache-Control": "no-store"}
    if exc.retry_after is not None:
        headers["Retry-After"] = str(exc.retry_after)
    return JSONResponse(status_code=exc.status_code, content=exc.to_dict(), headers=headers)


@app.exception_handler(AppError)
async def app_error_handler(request: Request, exc: AppError) -> JSONResponse:
    return _error_response(exc)


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    message = "Data yang dikirim tidak valid. Periksa kembali pilihanmu."
    errors = exc.errors()
    if errors:
        first = errors[0]
        raw_msg = str(first.get("msg") or "")
        if raw_msg.startswith("Value error, "):
            raw_msg = raw_msg[len("Value error, ") :]
        if first.get("type") == "missing":
            message = "Data yang dikirim belum lengkap."
        elif raw_msg:
            message = raw_msg
    return JSONResponse(
        status_code=422,
        content={"detail": {"code": "VALIDATION_ERROR", "message": message}},
    )


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    if exc.status_code == 404:
        code, message = "NOT_FOUND", "Endpoint tidak ditemukan."
    elif exc.status_code == 405:
        code, message = "METHOD_NOT_ALLOWED", "Metode tidak diizinkan untuk endpoint ini."
    else:
        code = "HTTP_ERROR"
        message = str(exc.detail) if exc.detail else "Permintaan tidak dapat diproses."
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": {"code": code, "message": message}},
        headers={"Cache-Control": "no-store"},
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={
            "detail": {
                "code": "INTERNAL_ERROR",
                "message": "Terjadi kesalahan pada server. Coba lagi beberapa saat.",
            }
        },
        headers={"Cache-Control": "no-store"},
    )


@app.middleware("http")
async def reject_oversized_uploads(request: Request, call_next: Callable[..., Any]):
    """Reject obviously oversized multipart requests before reading the body."""

    if request.method == "POST" and request.url.path in {"/api/convert", "/api/trim"}:
        content_length = request.headers.get("content-length")
        if content_length and content_length.isdigit():
            if int(content_length) > settings.max_upload_bytes + UPLOAD_OVERHEAD_BYTES:
                exc = AppError(
                    413,
                    "FILE_TOO_LARGE",
                    f"Ukuran file melebihi batas {settings.max_upload_bytes // (1024 * 1024)} MB.",
                )
                return _error_response(exc)
    return await call_next(request)


# --------------------------------------------------------------------------- dependencies
def rate_limit(bucket: str, limit: int):
    def _dependency(request: Request) -> None:
        allowed, retry_after = rate_limiter.check(bucket, client_ip(request), limit)
        if not allowed:
            raise AppError(
                429,
                "RATE_LIMITED",
                f"Terlalu banyak permintaan. Coba lagi dalam {retry_after} detik.",
                retry_after=retry_after,
            )

    return _dependency


def _limits_payload() -> dict[str, Any]:
    return {
        "max_upload_bytes": settings.max_upload_bytes,
        "max_media_seconds": settings.max_media_seconds,
        "max_clip_seconds": settings.max_clip_seconds,
        "max_source_seconds": settings.max_source_seconds,
        "max_gif_seconds": settings.max_gif_seconds,
        "file_ttl_minutes": settings.file_ttl_minutes,
    }


# --------------------------------------------------------------------------- upload helpers
def _original_filename(file: UploadFile) -> str:
    raw = (file.filename or "file").replace("\\", "/")
    return Path(raw).name or "file"


def _extension(filename: str) -> str:
    return Path(filename).suffix.lower().lstrip(".")


async def _save_upload(file: UploadFile, destination: Path) -> int:
    """Stream an UploadFile to disk while enforcing the hard size limit."""

    total = 0
    try:
        with destination.open("wb") as handle:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > settings.max_upload_bytes:
                    raise AppError(
                        413,
                        "FILE_TOO_LARGE",
                        f"Ukuran file melebihi batas {settings.max_upload_bytes // (1024 * 1024)} MB.",
                    )
                handle.write(chunk)
    finally:
        with suppress(Exception):
            await file.close()
    if total == 0:
        raise AppError(422, "EMPTY_FILE", "File yang diunggah kosong.")
    return total


# --------------------------------------------------------------------------- routes
@app.get("/api/health", tags=["system"])
def health() -> dict[str, Any]:
    tools = tool_status_cached()
    ready = bool(tools["ffmpeg"] and tools["ffprobe"] and tools["yt_dlp"])
    return {
        "status": "ok" if ready else "degraded",
        "version": settings.version,
        "tools": tools,
        "limits": _limits_payload(),
        "active_jobs": job_manager.active_count(),
        "max_concurrent_jobs": settings.max_concurrent_jobs,
    }


@app.get("/api", tags=["system"])
def api_root() -> dict[str, Any]:
    return {
        "name": settings.app_name,
        "version": settings.version,
        "docs": "/api/docs",
        "health": "/api/health",
    }


@app.post(
    "/api/info",
    tags=["media"],
    dependencies=[Depends(rate_limit("info", settings.rate_limit_info))],
)
def media_info(payload: InfoRequest) -> dict[str, Any]:
    url = validate_public_url(payload.url)
    raw = extract_raw_info(url)
    return build_public_info(raw, url)


@app.post(
    "/api/download",
    status_code=status.HTTP_202_ACCEPTED,
    tags=["media"],
    dependencies=[Depends(rate_limit("jobs", settings.rate_limit_jobs))],
)
def create_download(payload: DownloadRequest) -> dict[str, Any]:
    url = validate_public_url(payload.url)
    normalized = payload.model_copy(update={"url": url})
    fmt = {"video": "MP4", "audio": payload.audio_format.upper(), "gif": "GIF"}[payload.mode]
    job = job_manager.create("download", fmt=fmt)
    try:
        job_manager.submit(job.id, run_download_job, normalized)
    except Exception:
        job_manager.discard(job.id)
        raise
    return {"job_id": job.id, "status": "queued"}


@app.post(
    "/api/extract/thumbnail",
    status_code=status.HTTP_202_ACCEPTED,
    tags=["extract"],
    dependencies=[Depends(rate_limit("jobs", settings.rate_limit_jobs))],
)
def create_thumbnail(payload: ThumbnailRequest) -> dict[str, Any]:
    url = validate_public_url(payload.url)
    job = job_manager.create("thumbnail", fmt="JPG")
    try:
        job_manager.submit(job.id, run_thumbnail_job, url)
    except Exception:
        job_manager.discard(job.id)
        raise
    return {"job_id": job.id, "status": "queued"}


@app.post(
    "/api/extract/subtitle",
    status_code=status.HTTP_202_ACCEPTED,
    tags=["extract"],
    dependencies=[Depends(rate_limit("jobs", settings.rate_limit_jobs))],
)
def create_subtitle(payload: SubtitleRequest) -> dict[str, Any]:
    url = validate_public_url(payload.url)
    job = job_manager.create("subtitle", fmt="VTT")
    try:
        job_manager.submit(job.id, run_subtitle_job, url, payload.lang, payload.auto)
    except Exception:
        job_manager.discard(job.id)
        raise
    return {"job_id": job.id, "status": "queued"}


@app.get(
    "/api/jobs/{job_id}",
    tags=["jobs"],
    dependencies=[Depends(rate_limit("status", settings.rate_limit_status))],
)
def get_job(job_id: str) -> dict[str, Any]:
    if not job_id or len(job_id) > 64 or not job_id.isalnum():
        raise AppError(404, "JOB_NOT_FOUND", "Tugas tidak ditemukan atau sudah dibersihkan.")
    return job_manager.public(job_id)


@app.get(
    "/api/jobs/{job_id}/download",
    tags=["jobs"],
    dependencies=[Depends(rate_limit("files", 120))],
)
def download_job_file(job_id: str) -> FileResponse:
    if not job_id or len(job_id) > 64 or not job_id.isalnum():
        raise AppError(404, "JOB_NOT_FOUND", "Tugas tidak ditemukan atau sudah dibersihkan.")
    job = job_manager.get(job_id)
    if job.status == "expired":
        raise AppError(
            410,
            "JOB_EXPIRED",
            f"File sudah dibersihkan otomatis (masa simpan {settings.file_ttl_minutes} menit). Silakan proses ulang.",
        )
    if job.status != "completed" or job.output_path is None:
        raise AppError(
            409,
            "JOB_NOT_READY",
            "File belum siap diunduh atau proses sebelumnya gagal.",
        )
    if not job.output_path.exists():
        raise AppError(
            410,
            "JOB_EXPIRED",
            "File sudah tidak tersedia di server. Silakan proses ulang.",
        )
    filename = job.filename or job.output_path.name
    media_type = mimetypes.guess_type(filename)[0] or "application/octet-stream"
    return FileResponse(
        path=str(job.output_path),
        media_type=media_type,
        filename=filename,
        headers={"Cache-Control": "no-store"},
    )


@app.post(
    "/api/convert",
    status_code=status.HTTP_202_ACCEPTED,
    tags=["local"],
    dependencies=[Depends(rate_limit("uploads", settings.rate_limit_uploads))],
)
async def convert_local(
    file: UploadFile = File(...),
    target: str = Form(...),
    audio_bitrate: int = Form(192),
    gif_fps: int = Form(15),
    gif_width: int = Form(480),
) -> dict[str, Any]:
    original_name = _original_filename(file)
    ext = _extension(original_name)

    try:
        opts = ConvertOptions(
            target=target,  # type: ignore[arg-type]
            audio_bitrate=audio_bitrate,  # type: ignore[arg-type]
            gif_fps=gif_fps,  # type: ignore[arg-type]
            gif_width=gif_width,  # type: ignore[arg-type]
        )
    except ValidationError as exc:
        with suppress(Exception):
            await file.close()
        raise AppError(422, "VALIDATION_ERROR", "Pilihan konversi tidak valid.") from exc

    if ext not in TARGET_ACCEPTS[opts.target]:
        with suppress(Exception):
            await file.close()
        raise AppError(
            415,
            "UNSUPPORTED_FORMAT",
            f"Format .{ext or '?'} tidak didukung untuk konversi ke {opts.target.upper()}.",
        )

    job = job_manager.create("convert", fmt=opts.target.upper())
    try:
        input_path = job.work_dir / f"input.{ext}"
        await _save_upload(file, input_path)
        probe = await run_in_threadpool(probe_file, input_path)
        duration = probe.get("duration")

        if opts.target in {"mp3", "wav", "m4a"}:
            if not probe.get("has_audio"):
                raise AppError(422, "NO_AUDIO", "File ini tidak memiliki trek audio untuk dikonversi.")
        elif opts.target in {"mp4", "gif"}:
            if not probe.get("has_video"):
                raise AppError(422, "NO_VIDEO", "File ini tidak memiliki trek video untuk dikonversi.")

        if opts.target == "gif":
            if duration is None:
                raise AppError(422, "INVALID_MEDIA", "Durasi video tidak dapat dibaca. Coba file lain.")
            if duration > settings.max_gif_seconds:
                raise AppError(
                    422,
                    "GIF_TOO_LONG",
                    f"Video untuk GIF maksimal {settings.max_gif_seconds} detik. Pilih video yang lebih pendek.",
                )
        elif opts.target != "png":
            if duration is not None and duration > settings.max_source_seconds:
                raise AppError(
                    422,
                    "SOURCE_TOO_LONG",
                    f"Durasi file melebihi batas {settings.max_source_minutes} menit untuk konversi lokal.",
                )

        job_manager.submit(job.id, run_convert_job, input_path, original_name, opts.target, opts, probe)
    except AppError:
        job_manager.discard(job.id)
        raise
    except Exception:
        job_manager.discard(job.id)
        raise
    return {"job_id": job.id, "status": "queued"}


@app.post(
    "/api/trim",
    status_code=status.HTTP_202_ACCEPTED,
    tags=["local"],
    dependencies=[Depends(rate_limit("uploads", settings.rate_limit_uploads))],
)
async def trim_local(
    file: UploadFile = File(...),
    start: float = Form(...),
    end: float = Form(...),
) -> dict[str, Any]:
    original_name = _original_filename(file)
    ext = _extension(original_name)

    try:
        fields = TrimFields(start=start, end=end)
    except ValidationError as exc:
        with suppress(Exception):
            await file.close()
        raw_msg = "Waktu potong tidak valid."
        errors = exc.errors()
        if errors:
            msg = str(errors[0].get("msg") or "")
            if msg.startswith("Value error, "):
                raw_msg = msg[len("Value error, ") :]
        raise AppError(422, "VALIDATION_ERROR", raw_msg) from exc

    if ext not in VIDEO_EXTS:
        with suppress(Exception):
            await file.close()
        raise AppError(415, "UNSUPPORTED_FORMAT", "Trimmer hanya menerima file video.")

    job = job_manager.create("trim", fmt="MP4")
    try:
        input_path = job.work_dir / f"input.{ext}"
        await _save_upload(file, input_path)
        probe = await run_in_threadpool(probe_file, input_path)
        if not probe.get("has_video"):
            raise AppError(422, "NO_VIDEO", "File ini tidak memiliki trek video untuk dipotong.")
        duration = probe.get("duration")
        if duration is None:
            raise AppError(422, "INVALID_MEDIA", "Durasi video tidak dapat dibaca. Coba file lain.")
        if duration > settings.max_source_seconds:
            raise AppError(
                422,
                "SOURCE_TOO_LONG",
                f"Durasi video melebihi batas {settings.max_source_minutes} menit untuk pemotongan lokal.",
            )
        if fields.start >= duration:
            raise AppError(422, "INVALID_TRIM", "Waktu mulai berada di luar durasi video.")
        if fields.end > duration + 0.5:
            raise AppError(422, "INVALID_TRIM", "Waktu selesai melebihi durasi video.")
        trim_end = min(float(fields.end), float(duration))
        trim_start = float(fields.start)
        clip = trim_end - trim_start
        if clip < 0.5:
            raise AppError(422, "INVALID_TRIM", "Potongan klip minimal 0,5 detik.")
        if clip > settings.max_clip_seconds:
            raise AppError(
                422,
                "CLIP_TOO_LONG",
                f"Potongan klip maksimal {settings.max_clip_minutes} menit.",
            )

        job_manager.submit(job.id, run_trim_job, input_path, original_name, trim_start, trim_end, probe)
    except AppError:
        job_manager.discard(job.id)
        raise
    except Exception:
        job_manager.discard(job.id)
        raise
    return {"job_id": job.id, "status": "queued"}
