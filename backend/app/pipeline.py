"""Background job pipelines: download, extract, convert and trim."""

from __future__ import annotations

import logging
import re
import shutil
from pathlib import Path
from typing import Any

from .config import settings
from .errors import AppError
from .jobs import job_manager
from .media import (
    MEDIA_EXTS,
    _build_subtitles,
    _to_float,
    classify_ytdlp_error,
    cleanup_intermediates,
    clip_suffix,
    extract_raw_info,
    ffmpeg_base_args,
    gif_filter,
    make_ffmpeg_progress,
    pick_largest_file,
    probe_file,
    run_command,
    safe_filename,
    safe_title,
    scale_to_height_filter,
    ytdlp_extra_args,
)
from .models import ConvertOptions, DownloadRequest
from .security import validate_public_url

logger = logging.getLogger("unduhin.pipeline")

_DL_PROGRESS_RE = re.compile(r"@DL\s+([0-9]+(?:\.[0-9]+)?)%")
_NO_SECTIONS_RETRY_CODES = {
    "PRIVATE_OR_LOGIN",
    "DRM_UNSUPPORTED",
    "LIVE_UNSUPPORTED",
    "UNSUPPORTED_URL",
    "MEDIA_UNAVAILABLE",
    "GEO_BLOCKED",
    "FILE_TOO_LARGE",
    "BOT_CHECK",
}


# --------------------------------------------------------------------------- shared helpers
def _ffmpeg_location_args() -> list[str]:
    parent = Path(settings.ffmpeg_bin).expanduser().parent
    if str(parent) not in {"", "."}:
        return ["--ffmpeg-location", str(parent)]
    return []


def _download_args(
    url: str,
    fmt: str,
    output_template: str,
    *,
    merge_mp4: bool = False,
    sections: tuple[float, float] | None = None,
) -> list[str]:
    args = [
        *settings.ytdlp_command,
        *ytdlp_extra_args(),
        "--no-playlist",
        "--no-warnings",
        "--no-color",
        "--newline",
        "--progress",
        "--progress-template",
        "download:@DL %(progress._percent_str)s",
        "--socket-timeout",
        "20",
        "--retries",
        "3",
        "--fragment-retries",
        "5",
        "--force-overwrites",
        "--max-filesize",
        str(settings.max_download_bytes),
        *_ffmpeg_location_args(),
        "-f",
        fmt,
    ]
    if merge_mp4:
        args += ["--merge-output-format", "mp4"]
    if sections is not None:
        args += [
            "--download-sections",
            f"*{sections[0]:.3f}-{sections[1]:.3f}",
            "--force-keyframes-at-cuts",
        ]
    args += ["-o", output_template, "--", url]
    return args


def _dl_progress(job_id: str, start_pct: int, end_pct: int, stage: str):
    def _callback(line: str) -> None:
        match = _DL_PROGRESS_RE.search(line)
        if not match:
            return
        try:
            pct = max(0.0, min(100.0, float(match.group(1))))
        except ValueError:
            return
        value = start_pct + (end_pct - start_pct) * (pct / 100.0)
        job_manager.progress(job_id, value, stage)

    return _callback


def _clear_directory(directory: Path) -> None:
    for child in directory.iterdir():
        try:
            if child.is_dir():
                shutil.rmtree(child, ignore_errors=True)
            else:
                child.unlink(missing_ok=True)
        except OSError:
            continue


def _fetch_source(
    job_id: str,
    url: str,
    fmt: str,
    work_dir: Path,
    *,
    duration: float | None,
    stage: str,
    p_start: int,
    p_end: int,
    sections: tuple[float, float] | None,
    merge_mp4: bool,
) -> tuple[Path, bool]:
    """Download a source file with yt-dlp.

    When trimming is requested we ask yt-dlp to download only that section.
    If the extractor does not support sections we transparently retry the full
    source and let FFmpeg do the cut. Returns ``(source_path, sections_applied)``.
    """

    template = str(work_dir / "source.%(ext)s")
    callback = _dl_progress(job_id, p_start, p_end, stage)
    timeout = settings.download_timeout_for(duration)
    sections_applied = False

    if sections is not None:
        job_manager.set_stage(job_id, stage)
        args = _download_args(url, fmt, template, merge_mp4=merge_mp4, sections=sections)
        rc, output = run_command(
            args, timeout=timeout, on_line=callback, cwd=work_dir
        )
        if rc == 0:
            source = pick_largest_file(work_dir, MEDIA_EXTS)
            if source is not None:
                return source, True
            # Nothing usable was produced; fall through to a normal attempt.
        else:
            error = classify_ytdlp_error(output)
            if error.code in _NO_SECTIONS_RETRY_CODES:
                raise error
            logger.info("Job %s: section download failed, retrying full source (%s)", job_id, output[-300:])
        _clear_directory(work_dir)

    job_manager.set_stage(job_id, stage)
    args = _download_args(url, fmt, template, merge_mp4=merge_mp4)
    rc, output = run_command(
        args, timeout=timeout, on_line=callback, cwd=work_dir
    )
    if rc != 0:
        logger.warning("Job %s: yt-dlp download failed: %s", job_id, output[-800:])
        raise classify_ytdlp_error(output)
    source = pick_largest_file(work_dir, MEDIA_EXTS)
    if source is None:
        raise AppError(
            502,
            "EXTRACTION_FAILED",
            "File media tidak ditemukan setelah diunduh. Coba lagi dengan link lain.",
        )
    return source, sections_applied


# --------------------------------------------------------------------------- video output
_REMUX_PIX_FMTS = {"yuv420p", "yuvj420p"}


def _can_remux_video(probe: dict[str, Any], quality: int) -> bool:
    """True when FFmpeg can copy the source streams into MP4 without re-encoding.

    The source must already be H.264 (8-bit 4:2:0) + AAC, no taller than the
    requested quality. Stream copy keeps long videos (1+ hours) fast instead of
    spending tens of minutes on a libx264 re-encode.
    """

    if str(probe.get("video_codec") or "").lower() != "h264":
        return False
    if str(probe.get("pix_fmt") or "").lower() not in _REMUX_PIX_FMTS:
        return False
    if probe.get("has_audio") and str(probe.get("audio_codec") or "").lower() != "aac":
        return False
    height = probe.get("height")
    if height is None or int(height) > int(quality):
        return False
    return True


def _video_remux_args(source: Path, output: Path) -> list[str]:
    return [
        *ffmpeg_base_args(),
        "-i",
        str(source),
        "-map",
        "0:v:0",
        "-map",
        "0:a:0?",
        "-c",
        "copy",
        "-sn",
        "-dn",
        "-movflags",
        "+faststart",
        str(output),
    ]


def _video_encode_args(
    source: Path,
    output: Path,
    quality: int,
    *,
    trim_start: float | None = None,
    clip_duration: float | None = None,
) -> list[str]:
    args = ffmpeg_base_args()
    if trim_start is not None:
        args += ["-ss", f"{trim_start:.3f}"]
    args += ["-i", str(source)]
    if clip_duration is not None:
        args += ["-t", f"{clip_duration:.3f}"]
    args += [
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "22",
        "-pix_fmt",
        "yuv420p",
        "-vf",
        scale_to_height_filter(quality),
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-movflags",
        "+faststart",
        str(output),
    ]
    return args


def _resolve_trim(
    req: DownloadRequest, duration: float | None
) -> tuple[bool, float | None, float | None, float | None]:
    """Return ``(has_trim, start, end, clip_duration)``.

    Without trimming, ``clip_duration`` equals the full media duration (which
    may be unknown for some direct-file sources).
    """

    if req.trim_start is None or req.trim_end is None:
        return False, None, None, duration
    start = float(req.trim_start)
    end = float(req.trim_end)
    if duration is not None:
        if start >= duration:
            raise AppError(
                422, "INVALID_TRIM", "Waktu mulai berada di luar durasi media."
            )
        if end > duration + 0.5:
            raise AppError(
                422, "INVALID_TRIM", "Waktu selesai melebihi durasi media."
            )
        end = min(end, duration)
    clip = end - start
    if clip < 0.5:
        raise AppError(422, "INVALID_TRIM", "Potongan klip minimal 0,5 detik.")
    return True, start, end, clip


def _enforce_clip_limit(clip_duration: float | None, what: str = "Potongan klip") -> None:
    if clip_duration is not None and clip_duration > settings.max_clip_seconds:
        raise AppError(
            422,
            "CLIP_TOO_LONG",
            f"{what} maksimal {settings.max_clip_minutes} menit. Perpendek durasi klipnya, ya.",
        )


def _enforce_full_limit(duration: float | None) -> None:
    if duration is not None and duration > settings.max_media_seconds:
        raise AppError(
            422,
            "MEDIA_TOO_LONG",
            f"Durasi media melebihi batas unduhan penuh {settings.max_media_minutes} menit. "
            f"Aktifkan potong klip untuk mengambil bagian maksimal {settings.max_clip_minutes} menit.",
        )


def _failed_processing(media_label: str, log: str) -> AppError:
    logger.warning("FFmpeg failed while processing %s: %s", media_label, log[-800:])
    return AppError(
        500,
        "PROCESSING_FAILED",
        f"Gagal mengolah {media_label}. Coba kualitas atau format lain.",
    )


def _finalize(
    job_id: str,
    work_dir: Path,
    output_path: Path,
    *,
    filename: str,
    fmt: str,
    title: str,
    duration: float | None,
) -> None:
    if not output_path.exists():
        raise AppError(500, "PROCESSING_FAILED", "File hasil tidak ditemukan setelah diproses.")
    size = output_path.stat().st_size
    if size <= 0:
        raise AppError(500, "PROCESSING_FAILED", "File hasil kosong. Coba lagi dengan pilihan lain.")
    cleanup_intermediates(work_dir, output_path)
    job_manager.complete(
        job_id,
        output_path=output_path,
        filename=filename,
        fmt=fmt,
        title=title,
        size=size,
        duration=duration,
    )


# --------------------------------------------------------------------------- remote download
def run_download_job(job_id: str, req: DownloadRequest) -> None:
    # Re-validate in the worker as defence in depth (the API layer already did).
    validate_public_url(req.url)

    job = job_manager.get(job_id)
    work_dir = job.work_dir

    job_manager.progress(job_id, 2, "Mengambil informasi media...")
    raw = extract_raw_info(req.url)
    title = safe_title(str(raw.get("title") or "media"))
    uploader = str(raw.get("uploader") or raw.get("channel") or "").strip()
    duration = _to_float(raw.get("duration"))

    has_trim, trim_start, trim_end, clip_duration = _resolve_trim(req, duration)

    if req.mode == "video":
        _run_video_download(
            job_id, req, raw, work_dir, title, duration, has_trim, trim_start, trim_end, clip_duration
        )
    elif req.mode == "audio":
        _run_audio_download(
            job_id, req, uploader, work_dir, title, duration, has_trim, trim_start, trim_end, clip_duration
        )
    elif req.mode == "gif":
        _run_gif_download(
            job_id, req, work_dir, title, duration, has_trim, trim_start, trim_end, clip_duration
        )
    else:  # pragma: no cover - Pydantic already guarantees this
        raise AppError(422, "VALIDATION_ERROR", "Mode unduhan tidak dikenal.")


def _run_video_download(
    job_id: str,
    req: DownloadRequest,
    raw: dict[str, Any],
    work_dir: Path,
    title: str,
    duration: float | None,
    has_trim: bool,
    trim_start: float | None,
    trim_end: float | None,
    clip_duration: float | None,
) -> None:
    if has_trim:
        _enforce_clip_limit(clip_duration)
    else:
        _enforce_full_limit(duration)

    quality = req.video_quality
    job_manager.update(job_id, title=title, format="MP4", duration=clip_duration)
    selector = (
        f"bv*[height<={quality}][ext=mp4]+ba[ext=m4a]/"
        f"b[height<={quality}][ext=mp4]/"
        f"bv*[height<={quality}]+ba/b[height<={quality}]/b"
    )
    sections = (trim_start, trim_end) if has_trim and trim_start is not None and trim_end is not None else None
    source, sections_applied = _fetch_source(
        job_id,
        req.url,
        selector,
        work_dir,
        duration=duration,
        stage="Mengunduh video...",
        p_start=6,
        p_end=62,
        sections=sections,
        merge_mp4=True,
    )

    probe = probe_file(source)
    if not probe["has_video"]:
        raise AppError(
            422,
            "NO_VIDEO",
            "Media ini tidak memiliki trek video. Coba mode Audio untuk mengunduh suaranya.",
        )

    output = work_dir / "output.mp4"
    output_duration = clip_duration if clip_duration is not None else probe.get("duration")
    timeout = settings.ffmpeg_timeout_for(output_duration)
    stage = "Mengolah video ke MP4..."
    callback = make_ffmpeg_progress(job_id, output_duration, 64, 96, stage)
    # FFmpeg only cuts when yt-dlp could not download just the requested section.
    ffmpeg_cuts = has_trim and not sections_applied
    trim_args = {
        "trim_start": trim_start if ffmpeg_cuts else None,
        "clip_duration": clip_duration if ffmpeg_cuts else None,
    }
    use_remux = not ffmpeg_cuts and _can_remux_video(probe, quality)

    job_manager.set_stage(job_id, stage)
    rc, log = (1, "")
    if use_remux:
        rc, log = run_command(
            _video_remux_args(source, output), timeout=timeout, on_line=callback
        )
        if rc != 0:
            logger.info(
                "Job %s: stream copy failed, re-encoding instead (%s)", job_id, log[-300:]
            )
    if rc != 0:
        rc, log = run_command(
            _video_encode_args(source, output, quality, **trim_args),
            timeout=timeout,
            on_line=callback,
        )
    if rc != 0:
        raise _failed_processing("video", log)

    suffix = f"{quality}p"
    if has_trim and trim_start is not None and trim_end is not None:
        suffix = f"{clip_suffix(trim_start, trim_end)} - {suffix}"
    filename = safe_filename(title, suffix, "mp4")
    _finalize(
        job_id,
        work_dir,
        output,
        filename=filename,
        fmt="MP4",
        title=title,
        duration=output_duration,
    )


def _run_audio_download(
    job_id: str,
    req: DownloadRequest,
    uploader: str,
    work_dir: Path,
    title: str,
    duration: float | None,
    has_trim: bool,
    trim_start: float | None,
    trim_end: float | None,
    clip_duration: float | None,
) -> None:
    if has_trim:
        _enforce_clip_limit(clip_duration)
    else:
        _enforce_full_limit(duration)

    audio_format = req.audio_format
    ext = {"mp3": "mp3", "wav": "wav", "m4a": "m4a"}[audio_format]
    bitrate = req.audio_bitrate
    job_manager.update(job_id, title=title, format=ext.upper(), duration=clip_duration)

    # Audio files are small; fetch the best audio stream and trim during conversion.
    source, _ = _fetch_source(
        job_id,
        req.url,
        "bestaudio/best",
        work_dir,
        duration=duration,
        stage="Mengunduh audio...",
        p_start=6,
        p_end=72,
        sections=None,
        merge_mp4=False,
    )
    probe = probe_file(source)
    if not probe["has_audio"]:
        raise AppError(
            422,
            "NO_AUDIO",
            "Media ini tidak memiliki trek audio. Coba mode Video atau GIF.",
        )

    output = work_dir / f"output.{ext}"
    output_duration = clip_duration if clip_duration is not None else probe.get("duration")
    args = ffmpeg_base_args()
    if has_trim and trim_start is not None:
        args += ["-ss", f"{trim_start:.3f}"]
    args += ["-i", str(source)]
    if has_trim and clip_duration is not None:
        args += ["-t", f"{clip_duration:.3f}"]

    if ext == "mp3":
        args += ["-vn", "-c:a", "libmp3lame", "-b:a", f"{bitrate}k", "-ar", "44100", "-ac", "2", "-id3v2_version", "3"]
    elif ext == "wav":
        args += ["-vn", "-c:a", "pcm_s16le", "-ar", "44100", "-ac", "2"]
    else:
        args += ["-vn", "-c:a", "aac", "-b:a", f"{bitrate}k", "-movflags", "+faststart"]
    args += ["-metadata", f"title={title}"]
    if uploader:
        args += ["-metadata", f"artist={uploader}"]
    args += [str(output)]

    stage = f"Mengonversi audio ke {ext.upper()}..."
    job_manager.set_stage(job_id, stage)
    callback = make_ffmpeg_progress(job_id, output_duration, 74, 96, stage)
    rc, log = run_command(
        args, timeout=settings.ffmpeg_timeout_for(output_duration), on_line=callback
    )
    if rc != 0:
        raise _failed_processing("audio", log)

    if ext == "wav":
        suffix = "WAV"
    else:
        suffix = f"{bitrate}kbps"
    if has_trim and trim_start is not None and trim_end is not None:
        suffix = f"{clip_suffix(trim_start, trim_end)} - {suffix}"
    filename = safe_filename(title, suffix, ext)
    _finalize(
        job_id,
        work_dir,
        output,
        filename=filename,
        fmt=ext.upper(),
        title=title,
        duration=output_duration,
    )


def _run_gif_download(
    job_id: str,
    req: DownloadRequest,
    work_dir: Path,
    title: str,
    duration: float | None,
    has_trim: bool,
    trim_start: float | None,
    trim_end: float | None,
    clip_duration: float | None,
) -> None:
    max_gif = settings.max_gif_seconds
    if has_trim and trim_start is not None and trim_end is not None and clip_duration is not None:
        if clip_duration > max_gif:
            raise AppError(
                422,
                "GIF_TOO_LONG",
                f"GIF maksimal {max_gif} detik. Perpendek potongan klipnya, ya.",
            )
        gif_start, gif_end = trim_start, trim_end
    else:
        if duration is None:
            raise AppError(
                422,
                "TRIM_REQUIRED",
                "Durasi media ini tidak diketahui. Aktifkan potong klip untuk membuat GIF.",
            )
        if duration > max_gif:
            raise AppError(
                422,
                "GIF_TOO_LONG",
                f"GIF maksimal {max_gif} detik. Aktifkan potong klip untuk memilih bagian pendek.",
            )
        gif_start, gif_end = 0.0, duration
    gif_duration = max(0.0, gif_end - gif_start)

    job_manager.update(job_id, title=title, format="GIF", duration=gif_duration)
    selector = (
        "bv*[height<=720][ext=mp4]+ba[ext=m4a]/"
        "b[height<=720][ext=mp4]/"
        "bv*[height<=720]+ba/b[height<=720]/b"
    )
    sections = (gif_start, gif_end) if has_trim else None
    source, sections_applied = _fetch_source(
        job_id,
        req.url,
        selector,
        work_dir,
        duration=duration,
        stage="Mengunduh video sumber...",
        p_start=6,
        p_end=66,
        sections=sections,
        merge_mp4=True,
    )
    probe = probe_file(source)
    if not probe["has_video"]:
        raise AppError(
            422,
            "NO_VIDEO",
            "Media ini tidak memiliki trek video, jadi tidak bisa dijadikan GIF. Coba mode Audio.",
        )

    output = work_dir / "output.gif"
    args = ffmpeg_base_args()
    if has_trim and not sections_applied:
        args += ["-ss", f"{gif_start:.3f}"]
    args += ["-i", str(source), "-t", f"{gif_duration:.3f}"]
    args += ["-vf", gif_filter(req.gif_fps, req.gif_width), "-loop", "0", str(output)]
    stage = "Membuat GIF..."
    job_manager.set_stage(job_id, stage)
    callback = make_ffmpeg_progress(job_id, gif_duration, 68, 96, stage)
    rc, log = run_command(args, timeout=settings.ffmpeg_timeout_seconds, on_line=callback)
    if rc != 0:
        raise _failed_processing("GIF", log)

    suffix = f"{req.gif_fps}fps"
    if has_trim:
        suffix = f"{clip_suffix(gif_start, gif_end)} - {suffix}"
    filename = safe_filename(title, suffix, "gif")
    _finalize(
        job_id,
        work_dir,
        output,
        filename=filename,
        fmt="GIF",
        title=title,
        duration=gif_duration,
    )


# --------------------------------------------------------------------------- extractors
def run_thumbnail_job(job_id: str, raw_url: str) -> None:
    url = validate_public_url(raw_url)
    work_dir = job_manager.get(job_id).work_dir
    job_manager.progress(job_id, 5, "Mengambil informasi media...")
    raw = extract_raw_info(url)
    title = safe_title(str(raw.get("title") or "media"))
    job_manager.update(job_id, title=f"Thumbnail - {title}", format="JPG")
    job_manager.progress(job_id, 25, "Mengunduh thumbnail resolusi tertinggi...")

    args = [
        *settings.ytdlp_command,
        *ytdlp_extra_args(),
        "--no-playlist",
        "--no-warnings",
        "--no-color",
        "--skip-download",
        "--write-thumbnail",
        "--convert-thumbnails",
        "jpg",
        "--socket-timeout",
        "20",
        "-o",
        str(work_dir / "thumb.%(ext)s"),
        "--",
        url,
    ]
    rc, output = run_command(args, timeout=180, cwd=work_dir)
    if rc != 0:
        low = output.lower()
        if "no thumbnail" in low or "there are no thumbnails" in low:
            raise AppError(
                404,
                "THUMBNAIL_UNAVAILABLE",
                "Media ini tidak memiliki thumbnail yang bisa diunduh.",
            )
        raise classify_ytdlp_error(output)

    candidates = [
        child
        for child in work_dir.iterdir()
        if child.is_file()
        and child.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}
        and child.stat().st_size > 0
    ]
    if not candidates:
        raise AppError(
            404,
            "THUMBNAIL_UNAVAILABLE",
            "Thumbnail tidak tersedia untuk media ini.",
        )
    candidates.sort(key=lambda item: item.stat().st_size, reverse=True)
    source = candidates[0]
    ext = source.suffix.lower().lstrip(".")
    if ext == "jpeg":
        ext = "jpg"
    output_path = work_dir / f"output.{ext}"
    if source.resolve() != output_path.resolve():
        source.replace(output_path)
    job_manager.progress(job_id, 92, "Menyimpan thumbnail...")
    filename = safe_filename(title, "thumbnail", ext)
    _finalize(
        job_id,
        work_dir,
        output_path,
        filename=filename,
        fmt=ext.upper(),
        title=f"Thumbnail - {title}",
        duration=None,
    )


def run_subtitle_job(job_id: str, raw_url: str, lang: str, auto: bool) -> None:
    url = validate_public_url(raw_url)
    work_dir = job_manager.get(job_id).work_dir
    job_manager.progress(job_id, 5, "Mengambil informasi media...")
    raw = extract_raw_info(url)
    title = safe_title(str(raw.get("title") or "media"))
    tracks = _build_subtitles(raw)
    track = next((t for t in tracks if t["code"] == lang and bool(t["auto"]) == auto), None)
    if track is None:
        # Accept a code match even if the auto/manual flag differs (some extractors flip it).
        track = next((t for t in tracks if t["code"] == lang), None)
    if track is None:
        raise AppError(
            404,
            "SUBTITLE_UNAVAILABLE",
            "Subtitle untuk bahasa ini tidak tersedia pada media tersebut.",
        )
    label = str(track["label"])
    use_auto = bool(track["auto"])
    job_manager.update(job_id, title=f"Subtitle {label} - {title}", format="VTT")
    job_manager.progress(job_id, 25, f"Mengunduh subtitle {label}...")

    args = [
        *settings.ytdlp_command,
        *ytdlp_extra_args(),
        "--no-playlist",
        "--no-warnings",
        "--no-color",
        "--skip-download",
        "--write-auto-subs" if use_auto else "--write-subs",
        "--sub-langs",
        track["code"],
        "--sub-format",
        "vtt/srt/best",
        "--convert-subs",
        "vtt",
        "--socket-timeout",
        "20",
        "-o",
        str(work_dir / "sub.%(ext)s"),
        "--",
        url,
    ]
    rc, output = run_command(args, timeout=180, cwd=work_dir)
    if rc != 0:
        low = output.lower()
        if "no subtitle" in low or "there are no subtitles" in low:
            raise AppError(
                404,
                "SUBTITLE_UNAVAILABLE",
                "Subtitle untuk bahasa ini tidak tersedia pada media tersebut.",
            )
        raise classify_ytdlp_error(output)

    files = sorted(
        [
            child
            for child in work_dir.iterdir()
            if child.is_file()
            and child.suffix.lower() in {".vtt", ".srt"}
            and child.stat().st_size > 0
        ],
        key=lambda item: item.stat().st_size,
        reverse=True,
    )
    if not files:
        raise AppError(
            404,
            "SUBTITLE_UNAVAILABLE",
            "Subtitle tidak ditemukan untuk media ini. Mungkin situs sumber tidak menyediakannya.",
        )
    source = files[0]
    ext = source.suffix.lower().lstrip(".")
    output_path = work_dir / f"output.{ext}"
    if source.resolve() != output_path.resolve():
        source.replace(output_path)
    job_manager.progress(job_id, 92, "Menyiapkan file subtitle...")
    suffix = f"{label} (auto)" if use_auto else label
    filename = safe_filename(title, f"subtitle {suffix}", ext, limit=56)
    _finalize(
        job_id,
        work_dir,
        output_path,
        filename=filename,
        fmt=ext.upper(),
        title=f"Subtitle {label} - {title}",
        duration=None,
    )


# --------------------------------------------------------------------------- local converter
def _audio_codec_args(target: str, bitrate: int) -> list[str]:
    if target == "mp3":
        return ["-vn", "-c:a", "libmp3lame", "-b:a", f"{bitrate}k", "-ar", "44100", "-ac", "2", "-id3v2_version", "3"]
    if target == "wav":
        return ["-vn", "-c:a", "pcm_s16le", "-ar", "44100", "-ac", "2"]
    return ["-vn", "-c:a", "aac", "-b:a", f"{bitrate}k", "-movflags", "+faststart"]


def run_convert_job(
    job_id: str,
    input_path: Path,
    original_name: str,
    target: str,
    opts: ConvertOptions,
    probe: dict[str, Any],
) -> None:
    work_dir = job_manager.get(job_id).work_dir
    stem = safe_title(Path(original_name).stem, fallback="file")
    duration = _to_float(probe.get("duration"))
    job_manager.update(job_id, title=stem, format=target.upper(), duration=duration)
    job_manager.progress(job_id, 6, "Menyiapkan konversi...")

    output = work_dir / f"output.{target}"
    bitrate = opts.audio_bitrate
    ffmpeg_timeout = settings.ffmpeg_timeout_seconds

    if target in {"mp3", "wav", "m4a"}:
        if not probe.get("has_audio"):
            raise AppError(
                422,
                "NO_AUDIO",
                "File ini tidak memiliki trek audio untuk dikonversi.",
            )
        args = ffmpeg_base_args() + ["-i", str(input_path)] + _audio_codec_args(target, bitrate)
        args += ["-metadata", f"title={stem}", str(output)]
        stage = f"Mengonversi audio ke {target.upper()}..."
        job_manager.set_stage(job_id, stage)
        callback = make_ffmpeg_progress(job_id, duration, 8, 96, stage)
        rc, log = run_command(args, timeout=ffmpeg_timeout, on_line=callback)
        if rc != 0:
            raise _failed_processing("audio", log)
        if target == "wav":
            suffix = "WAV"
        else:
            suffix = f"{bitrate}kbps"
        filename = safe_filename(stem, suffix, target)
        out_duration = duration

    elif target == "mp4":
        if not probe.get("has_video"):
            raise AppError(
                422,
                "NO_VIDEO",
                "File ini tidak memiliki trek video untuk dikonversi ke MP4.",
            )
        args = ffmpeg_base_args() + [
            "-i",
            str(input_path),
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "23",
            "-pix_fmt",
            "yuv420p",
            "-vf",
            scale_to_height_filter(1080),
            "-c:a",
            "aac",
            "-b:a",
            "160k",
            "-movflags",
            "+faststart",
            str(output),
        ]
        stage = "Mengonversi video ke MP4..."
        job_manager.set_stage(job_id, stage)
        callback = make_ffmpeg_progress(job_id, duration, 8, 96, stage)
        rc, log = run_command(args, timeout=ffmpeg_timeout, on_line=callback)
        if rc != 0:
            raise _failed_processing("video", log)
        filename = safe_filename(stem, "MP4", "mp4")
        out_duration = duration

    elif target == "gif":
        if not probe.get("has_video"):
            raise AppError(
                422,
                "NO_VIDEO",
                "File ini tidak memiliki trek video untuk dijadikan GIF.",
            )
        if duration is None:
            raise AppError(
                422,
                "INVALID_MEDIA",
                "Durasi video tidak dapat dibaca. Coba file video lain.",
            )
        if duration > settings.max_gif_seconds:
            raise AppError(
                422,
                "GIF_TOO_LONG",
                f"Video untuk GIF maksimal {settings.max_gif_seconds} detik. Potong dulu videonya atau pilih file yang lebih pendek.",
            )
        args = ffmpeg_base_args() + [
            "-i",
            str(input_path),
            "-t",
            f"{duration:.3f}",
            "-vf",
            gif_filter(opts.gif_fps, opts.gif_width),
            "-loop",
            "0",
            str(output),
        ]
        stage = "Membuat GIF..."
        job_manager.set_stage(job_id, stage)
        callback = make_ffmpeg_progress(job_id, duration, 8, 96, stage)
        rc, log = run_command(args, timeout=ffmpeg_timeout, on_line=callback)
        if rc != 0:
            raise _failed_processing("GIF", log)
        filename = safe_filename(stem, f"{opts.gif_fps}fps", "gif")
        out_duration = duration

    elif target == "png":
        args = ffmpeg_base_args() + [
            "-i",
            str(input_path),
            "-frames:v",
            "1",
            "-c:v",
            "png",
            str(output),
        ]
        job_manager.set_stage(job_id, "Mengonversi gambar ke PNG...")
        rc, log = run_command(args, timeout=ffmpeg_timeout)
        if rc != 0:
            raise _failed_processing("gambar", log)
        filename = safe_filename(stem, "PNG", "png")
        out_duration = None

    else:  # pragma: no cover - validated by Pydantic
        raise AppError(422, "VALIDATION_ERROR", "Format tujuan tidak didukung.")

    _finalize(
        job_id,
        work_dir,
        output,
        filename=filename,
        fmt=target.upper(),
        title=stem,
        duration=out_duration,
    )


# --------------------------------------------------------------------------- local trimmer
def run_trim_job(
    job_id: str,
    input_path: Path,
    original_name: str,
    start: float,
    end: float,
    probe: dict[str, Any],
) -> None:
    work_dir = job_manager.get(job_id).work_dir
    stem = safe_title(Path(original_name).stem, fallback="video")
    clip = end - start
    if not probe.get("has_video"):
        raise AppError(
            422,
            "NO_VIDEO",
            "File ini tidak memiliki trek video untuk dipotong.",
        )
    job_manager.update(job_id, title=stem, format="MP4", duration=clip)
    job_manager.progress(job_id, 6, "Memotong video...")

    output = work_dir / "output.mp4"
    args = ffmpeg_base_args() + [
        "-ss",
        f"{start:.3f}",
        "-i",
        str(input_path),
        "-t",
        f"{clip:.3f}",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "22",
        "-pix_fmt",
        "yuv420p",
        "-vf",
        scale_to_height_filter(1080),
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-movflags",
        "+faststart",
        str(output),
    ]
    stage = "Memotong dan merender klip..."
    job_manager.set_stage(job_id, stage)
    callback = make_ffmpeg_progress(job_id, clip, 8, 96, stage)
    rc, log = run_command(args, timeout=settings.ffmpeg_timeout_seconds, on_line=callback)
    if rc != 0:
        raise _failed_processing("klip", log)

    range_label = f"{int(start // 60):02d}m{int(start % 60):02d}s-{int(end // 60):02d}m{int(end % 60):02d}s"
    filename = safe_filename(stem, f"potongan {range_label}", "mp4")
    _finalize(
        job_id,
        work_dir,
        output,
        filename=filename,
        fmt="MP4",
        title=stem,
        duration=clip,
    )
