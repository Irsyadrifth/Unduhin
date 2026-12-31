"""Low-level media helpers: safe subprocess execution, yt-dlp metadata, FFmpeg.

Every external command is executed with an argument array and ``shell=False``.
User input never reaches a shell and only validated values are interpolated.
"""

from __future__ import annotations

import json
import logging
import os
import re
import subprocess
import threading
import time
from collections import deque
from pathlib import Path
from typing import Any, Callable

from .config import settings
from .errors import AppError

logger = logging.getLogger("unduhin.media")

ANSI_RE = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]")
_CREATE_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)

VIDEO_EXTS = {"mp4", "mov", "mkv", "webm", "avi", "m4v", "mpeg", "mpg", "3gp", "ts", "flv"}
AUDIO_EXTS = {"mp3", "wav", "m4a", "aac", "flac", "ogg", "opus", "wma"}
IMAGE_EXTS = {"webp", "jpg", "jpeg", "png", "bmp", "tif", "tiff"}
MEDIA_EXTS = VIDEO_EXTS | AUDIO_EXTS

TARGET_ACCEPTS: dict[str, set[str]] = {
    "mp3": VIDEO_EXTS | AUDIO_EXTS,
    "wav": VIDEO_EXTS | AUDIO_EXTS,
    "m4a": VIDEO_EXTS | AUDIO_EXTS,
    "mp4": VIDEO_EXTS,
    "gif": VIDEO_EXTS,
    "png": IMAGE_EXTS,
}

PLATFORM_NAMES = {
    "youtube": "YouTube",
    "youtube:tab": "YouTube",
    "youtube:search": "YouTube",
    "tiktok": "TikTok",
    "instagram": "Instagram",
    "twitter": "X (Twitter)",
    "facebook": "Facebook",
    "vimeo": "Vimeo",
    "reddit": "Reddit",
    "soundcloud": "SoundCloud",
    "twitch": "Twitch",
    "dailymotion": "Dailymotion",
    "pinterest": "Pinterest",
    "linkedin": "LinkedIn",
    "snapchat": "Snapchat",
    "tumblr": "Tumblr",
    "bilibili": "Bilibili",
    "bandcamp": "Bandcamp",
    "streamable": "Streamable",
    "imgur": "Imgur",
    "generic": "Media Langsung",
}

LANGUAGE_NAMES = {
    "id": "Bahasa Indonesia",
    "en": "Bahasa Inggris",
    "ms": "Bahasa Melayu",
    "es": "Bahasa Spanyol",
    "pt": "Bahasa Portugis",
    "fr": "Bahasa Prancis",
    "de": "Bahasa Jerman",
    "it": "Bahasa Italia",
    "nl": "Bahasa Belanda",
    "ja": "Bahasa Jepang",
    "ko": "Bahasa Korea",
    "zh": "Bahasa Mandarin",
    "ar": "Bahasa Arab",
    "hi": "Bahasa Hindi",
    "ru": "Bahasa Rusia",
    "tr": "Bahasa Turki",
    "vi": "Bahasa Vietnam",
    "th": "Bahasa Thai",
    "pl": "Bahasa Polandia",
    "sv": "Bahasa Swedia",
    "uk": "Bahasa Ukraina",
    "he": "Bahasa Ibrani",
    "fa": "Bahasa Persia",
    "bn": "Bahasa Bengali",
    "ta": "Bahasa Tamil",
    "te": "Bahasa Telugu",
    "ur": "Bahasa Urdu",
    "fil": "Bahasa Filipina",
    "tl": "Bahasa Tagalog",
    "no": "Bahasa Norwegia",
    "da": "Bahasa Denmark",
    "fi": "Bahasa Finlandia",
    "cs": "Bahasa Ceko",
    "ro": "Bahasa Rumania",
    "hu": "Bahasa Hongaria",
    "el": "Bahasa Yunani",
}

_PREFERRED_AUTO_LANGS = [
    "id",
    "en",
    "en-US",
    "en-GB",
    "ms",
    "es",
    "pt",
    "pt-BR",
    "fr",
    "de",
    "ja",
    "ko",
    "zh-Hans",
    "zh-Hant",
    "ar",
    "hi",
    "ru",
    "tr",
    "vi",
    "th",
]


# --------------------------------------------------------------------------- subprocess
def _subprocess_env() -> dict[str, str]:
    env = os.environ.copy()
    env.setdefault("PYTHONUTF8", "1")
    env.setdefault("PYTHONIOENCODING", "utf-8")
    return env


def strip_ansi(text: str) -> str:
    return ANSI_RE.sub("", text).replace("\r", "")


def run_command(
    args: list[str],
    *,
    timeout: int,
    on_line: Callable[[str], None] | None = None,
    cwd: Path | None = None,
) -> tuple[int, str]:
    """Run a command with an argument list (never a shell) and stream output lines."""

    try:
        proc = subprocess.Popen(
            args,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
            cwd=str(cwd) if cwd else None,
            env=_subprocess_env(),
            shell=False,
            creationflags=_CREATE_NO_WINDOW,
        )
    except FileNotFoundError as exc:
        raise AppError(
            503,
            "MEDIA_ENGINE_MISSING",
            "Media engine belum terpasang di server. Pastikan yt-dlp dan FFmpeg tersedia.",
        ) from exc

    lines: deque[str] = deque(maxlen=4000)

    def _reader() -> None:
        assert proc.stdout is not None
        try:
            for raw_line in proc.stdout:
                line = strip_ansi(raw_line).rstrip()
                lines.append(line)
                if on_line is not None:
                    try:
                        on_line(line)
                    except Exception:  # pragma: no cover - progress parsing must never kill a job
                        logger.exception("Progress callback failed")
        finally:
            try:
                proc.stdout.close()
            except OSError:
                pass

    thread = threading.Thread(target=_reader, daemon=True, name="unduhin-output-reader")
    thread.start()
    try:
        return_code = proc.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        try:
            proc.kill()
        except OSError:
            pass
        proc.wait()
        thread.join(timeout=3)
        raise AppError(
            504,
            "PROCESS_TIMEOUT",
            "Proses memakan waktu terlalu lama dan dihentikan. Coba durasi atau kualitas yang lebih kecil.",
        ) from None
    thread.join(timeout=10)
    return return_code, "\n".join(lines)


# --------------------------------------------------------------------------- yt-dlp
def ytdlp_extra_args() -> list[str]:
    """Optional flags shared by every yt-dlp invocation (metadata, download, extract)."""

    if settings.ytdlp_proxy:
        return ["--proxy", settings.ytdlp_proxy]
    return []


def _run_ytdlp_json(url: str) -> dict[str, Any]:
    args = [
        *settings.ytdlp_command,
        *ytdlp_extra_args(),
        "--dump-single-json",
        "--no-playlist",
        "--no-warnings",
        "--no-color",
        "--skip-download",
        "--socket-timeout",
        "20",
        "--retries",
        "2",
        "--",
        url,
    ]
    try:
        result = subprocess.run(
            args,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=settings.info_timeout_seconds,
            env=_subprocess_env(),
            shell=False,
            creationflags=_CREATE_NO_WINDOW,
        )
    except FileNotFoundError as exc:
        raise AppError(
            503,
            "MEDIA_ENGINE_MISSING",
            "yt-dlp belum terpasang di server.",
        ) from exc
    except subprocess.TimeoutExpired as exc:
        raise AppError(
            504,
            "SOURCE_TIMEOUT",
            "Sumber terlalu lama merespons. Coba lagi beberapa saat lagi.",
        ) from exc

    if result.returncode != 0:
        error_output = strip_ansi((result.stderr or "") + "\n" + (result.stdout or ""))
        logger.warning("yt-dlp metadata failed (%s): %s", result.returncode, error_output[-800:])
        raise classify_ytdlp_error(error_output)

    stdout = strip_ansi(result.stdout or "").strip()
    if not stdout:
        raise AppError(
            502,
            "EXTRACTION_FAILED",
            "Tidak ada informasi yang bisa diambil dari link tersebut.",
        )
    try:
        data = json.loads(stdout)
    except json.JSONDecodeError as exc:
        logger.warning("yt-dlp returned non-JSON output: %s", stdout[:300])
        raise AppError(
            502,
            "EXTRACTION_FAILED",
            "Gagal membaca informasi media dari link tersebut. Coba lagi.",
        ) from exc
    if not isinstance(data, dict):
        raise AppError(502, "EXTRACTION_FAILED", "Format informasi media tidak dikenali.")
    return data


def classify_ytdlp_error(output: str) -> AppError:
    """Map yt-dlp stderr into safe, friendly error codes."""

    low = (output or "").lower()
    if any(token in low for token in ("drm", "widevine", "playready", "fairplay")):
        return AppError(
            422,
            "DRM_UNSUPPORTED",
            "Media ini dilindungi DRM dan tidak dapat diproses. Kami hanya mendukung media publik non-DRM.",
        )
    # Must run before the private/login rule: YouTube's "Sign in to confirm you're
    # not a bot" message contains "sign in" and "cookies" but the video is public;
    # the source is challenging the server's IP address (common on cloud hosts).
    if any(token in low for token in ("not a bot", "anti-bot", "bot check")):
        return AppError(
            503,
            "BOT_CHECK",
            "Platform sumber meminta verifikasi anti-bot untuk server ini. Coba lagi beberapa saat lagi atau gunakan link dari sumber lain.",
        )
    if any(
        token in low
        for token in (
            "private video",
            "login required",
            "sign in",
            "please log in",
            "cookies",
            "members-only",
            "members only",
            "join this channel",
            "registered users",
            "age-restricted",
            "age restricted",
            "confirm your age",
            "this video is only available",
            "requires authentication",
            "account is required",
            "subscription",
        )
    ):
        return AppError(
            422,
            "PRIVATE_OR_LOGIN",
            "Media ini privat atau membutuhkan login. Gunakan media publik yang bisa diakses tanpa akun.",
        )
    if any(
        token in low
        for token in (
            "live event",
            "is live",
            "live_status",
            "premieres in",
            "will begin",
            "upcoming",
            "not currently live",
        )
    ):
        return AppError(
            422,
            "LIVE_UNSUPPORTED",
            "Siaran langsung atau premiere belum didukung. Coba setelah medianya selesai dan bisa diputar ulang.",
        )
    if any(token in low for token in ("unsupported url", "no suitable extractor", "is not a valid url")):
        return AppError(
            422,
            "UNSUPPORTED_URL",
            "Link ini belum didukung. Coba link video publik dari platform lain.",
        )
    if any(
        token in low
        for token in ("larger than max-filesize", "file is larger than", "exceeds the maximum file size")
    ):
        return AppError(
            413,
            "FILE_TOO_LARGE",
            "Ukuran media melebihi batas yang diizinkan server.",
        )
    if any(
        token in low
        for token in (
            "geo restrict",
            "not available in your country",
            "blocked it in your country",
            "blocked in your country",
            "http error 451",
        )
    ):
        return AppError(
            422,
            "GEO_BLOCKED",
            "Media ini dibatasi untuk wilayah tertentu dan tidak dapat diakses dari server kami.",
        )
    if any(
        token in low
        for token in (
            "video unavailable",
            "not available",
            "has been removed",
            "does not exist",
            "404",
            "not found",
            "no video formats found",
            "unable to download webpage",
            "incomplete youtube id",
            "http error 410",
        )
    ):
        return AppError(
            404,
            "MEDIA_UNAVAILABLE",
            "Media tidak ditemukan, sudah dihapus, atau sedang tidak bisa diakses.",
        )
    if any(
        token in low
        for token in (
            "timed out",
            "timeout",
            "temporary failure",
            "connection refused",
            "connection reset",
            "unable to connect",
            "network is unreachable",
            "remote end closed",
            "http error 5",
            "unable to download api page",
        )
    ):
        return AppError(
            504,
            "NETWORK_ERROR",
            "Server sumber sedang tidak bisa dihubungi. Coba lagi beberapa saat lagi.",
        )
    return AppError(
        502,
        "EXTRACTION_FAILED",
        "Gagal mengambil media dari link tersebut. Pastikan medianya publik, bukan DRM, lalu coba lagi.",
    )


def _to_float(value: Any) -> float | None:
    try:
        if value is None or value == "":
            return None
        number = float(value)
        if number != number or number <= 0:  # NaN or non-positive
            return None
        return number
    except (TypeError, ValueError):
        return None


def _to_int(value: Any) -> int | None:
    try:
        if value is None or value == "":
            return None
        return int(float(value))
    except (TypeError, ValueError):
        return None


def extract_raw_info(url: str) -> dict[str, Any]:
    """Run yt-dlp metadata extraction and apply compliance checks."""

    info = _run_ytdlp_json(url)

    # Defensive: even with --no-playlist some extractors may return a playlist wrapper.
    entries = info.get("entries")
    if isinstance(entries, list):
        first = next((entry for entry in entries if isinstance(entry, dict)), None)
        if first is None:
            raise AppError(404, "MEDIA_UNAVAILABLE", "Tidak ada media yang bisa diambil dari link ini.")
        info = first

    if info.get("is_live") or str(info.get("live_status") or "").lower() in {"is_live", "is_upcoming"}:
        raise AppError(
            422,
            "LIVE_UNSUPPORTED",
            "Siaran langsung atau premiere belum didukung. Coba setelah medianya selesai dan bisa diputar ulang.",
        )
    if info.get("_has_drm") or info.get("has_drm"):
        raise AppError(
            422,
            "DRM_UNSUPPORTED",
            "Media ini dilindungi DRM dan tidak dapat diproses. Kami hanya mendukung media publik non-DRM.",
        )
    return info


def subtitle_lang_label(code: str) -> str:
    if code in LANGUAGE_NAMES:
        return LANGUAGE_NAMES[code]
    base = code.split("-")[0].lower()
    name = LANGUAGE_NAMES.get(base)
    if name:
        region = code[len(base) + 1 :] if len(code) > len(base) + 1 else ""
        return f"{name} ({region})" if region else name
    return code.upper()


def _build_subtitles(info: dict[str, Any]) -> list[dict[str, Any]]:
    manual = info.get("subtitles") or {}
    automatic = info.get("automatic_captions") or {}
    tracks: list[dict[str, Any]] = []
    seen: set[str] = set()

    def _supports_text_track(formats: Any) -> bool:
        if not isinstance(formats, list):
            return False
        for fmt in formats:
            if not isinstance(fmt, dict):
                continue
            ext = str(fmt.get("ext") or "").lower()
            if ext in {"vtt", "srt", "ttml", "json3"} or fmt.get("url"):
                return True
        return False

    if isinstance(manual, dict):
        ordered_manual = sorted(
            manual.keys(),
            key=lambda c: (
                _PREFERRED_AUTO_LANGS.index(c) if c in _PREFERRED_AUTO_LANGS else 100,
                c.lower(),
            ),
        )
        for code in ordered_manual:
            if not re.fullmatch(r"[A-Za-z0-9_-]{2,24}", code):
                continue
            if not _supports_text_track(manual.get(code)):
                continue
            tracks.append({"code": code, "label": subtitle_lang_label(code), "auto": False})
            seen.add(code)
            if len(tracks) >= 12:
                break

    if isinstance(automatic, dict):
        auto_codes: list[str] = []
        for code in _PREFERRED_AUTO_LANGS:
            if code in automatic and code not in seen and re.fullmatch(r"[A-Za-z0-9_-]{2,24}", code):
                auto_codes.append(code)
        if not auto_codes:
            for code in sorted(automatic.keys()):
                if (
                    code not in seen
                    and code not in {"live_chat", "rechat"}
                    and re.fullmatch(r"[A-Za-z0-9_-]{2,24}", code)
                ):
                    auto_codes.append(code)
                if len(auto_codes) >= 3:
                    break
        for code in auto_codes:
            if not _supports_text_track(automatic.get(code)):
                continue
            tracks.append({"code": code, "label": subtitle_lang_label(code), "auto": True})
            if len(tracks) >= 20:
                break
    return tracks


def _pick_thumbnail(info: dict[str, Any]) -> str | None:
    candidates: list[tuple[int, int, str]] = []
    for thumb in info.get("thumbnails") or []:
        if not isinstance(thumb, dict):
            continue
        url = str(thumb.get("url") or "")
        if not url.startswith(("http://", "https://")) or ".mhtml" in url:
            continue
        width = _to_int(thumb.get("width")) or 0
        height = _to_int(thumb.get("height")) or 0
        # Prefer crisp landscape thumbnails up to 1920px wide.
        score = width * height
        if width > 1920:
            score = int(score * 0.5)
        if width == 0 and height == 0:
            score = 1
        candidates.append((score, width, url))
    if candidates:
        candidates.sort(key=lambda item: (item[0], item[1]), reverse=True)
        return candidates[0][2]
    fallback = info.get("thumbnail")
    if isinstance(fallback, str) and fallback.startswith(("http://", "https://")):
        return fallback
    return None


def _source_heights(info: dict[str, Any]) -> set[int]:
    heights: set[int] = set()
    for fmt in info.get("formats") or []:
        if not isinstance(fmt, dict):
            continue
        if fmt.get("vcodec") == "none":
            continue
        height = _to_int(fmt.get("height"))
        if height and height > 0:
            heights.add(height)
    info_height = _to_int(info.get("height"))
    if info_height:
        heights.add(info_height)
    return heights


def _available_heights(info: dict[str, Any]) -> list[int]:
    heights = _source_heights(info)
    if not heights:
        return []
    return [height for height in (360, 480, 720, 1080) if any(h >= height for h in heights)]


def _max_height(info: dict[str, Any]) -> int | None:
    heights = _source_heights(info)
    return max(heights) if heights else None


def platform_for(info: dict[str, Any]) -> tuple[str, str]:
    key = str(info.get("extractor_key") or info.get("extractor") or "generic").split(":")[0].lower()
    if key in PLATFORM_NAMES:
        return key, PLATFORM_NAMES[key]
    raw_name = str(info.get("extractor") or key).replace("_", " ").strip()
    return key, raw_name[:1].upper() + raw_name[1:] if raw_name else "Media"


def build_public_info(info: dict[str, Any], normalized_url: str) -> dict[str, Any]:
    platform_key, platform_name = platform_for(info)
    upload_date_raw = str(info.get("upload_date") or "")
    upload_date = None
    if re.fullmatch(r"\d{8}", upload_date_raw):
        upload_date = f"{upload_date_raw[0:4]}-{upload_date_raw[4:6]}-{upload_date_raw[6:8]}"
    title = str(info.get("title") or "Media tanpa judul").strip()[:300] or "Media tanpa judul"
    return {
        "url": normalized_url,
        "webpage_url": normalized_url,
        "title": title,
        "uploader": info.get("uploader") or info.get("channel") or info.get("creator") or None,
        "thumbnail": _pick_thumbnail(info),
        "duration": _to_float(info.get("duration")),
        "platform": platform_name,
        "platform_key": platform_key,
        "view_count": _to_int(info.get("view_count")),
        "like_count": _to_int(info.get("like_count")),
        "upload_date": upload_date,
        "subtitles": _build_subtitles(info),
        "available_heights": _available_heights(info),
        "max_height": _max_height(info),
        "limits": {
            "max_full_seconds": settings.max_media_seconds,
            "max_clip_seconds": settings.max_clip_seconds,
            "max_gif_seconds": settings.max_gif_seconds,
            "max_upload_bytes": settings.max_upload_bytes,
        },
    }


# --------------------------------------------------------------------------- filesystem / ffprobe
def safe_title(value: str, *, fallback: str = "media", limit: int = 68) -> str:
    """Make a user-facing title safe to use inside a download filename."""

    text = re.sub(r"[<>:\"/\\|?*\x00-\x1f\x7f]", "", str(value or ""))
    text = re.sub(r"\s+", " ", text).strip(" .")
    if not text:
        text = fallback
    text = text[:limit].rstrip(" .")
    if text.upper() in {
        "CON",
        "PRN",
        "AUX",
        "NUL",
        *(f"COM{i}" for i in range(1, 10)),
        *(f"LPT{i}" for i in range(1, 10)),
    }:
        text = f"_{text}"
    return text or fallback


def safe_filename(title: str, suffix: str, ext: str, *, limit: int = 68) -> str:
    clean_title = safe_title(title, limit=limit)
    clean_suffix = re.sub(r"[<>:\"/\\|?*\x00-\x1f\x7f]", "", suffix).strip()
    clean_ext = re.sub(r"[^a-z0-9]", "", ext.lower()) or "bin"
    stem = f"{clean_title} - {clean_suffix}" if clean_suffix else clean_title
    # Keep some headroom for browser / filesystem limits.
    if len(stem) > 110:
        stem = stem[:110].rstrip(" .-")
    return f"{stem}.{clean_ext}"


def clip_suffix(start: float, end: float) -> str:
    return f"(klip {int(start // 60):02d}m{int(start % 60):02d}s-{int(end // 60):02d}m{int(end % 60):02d}s)"


def probe_file(path: Path) -> dict[str, Any]:
    """Inspect a local media file using ffprobe."""

    args = [
        settings.ffprobe_bin,
        "-v",
        "error",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        str(path),
    ]
    try:
        result = subprocess.run(
            args,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=30,
            shell=False,
            creationflags=_CREATE_NO_WINDOW,
        )
    except FileNotFoundError as exc:
        raise AppError(503, "MEDIA_ENGINE_MISSING", "FFprobe belum terpasang di server.") from exc
    except subprocess.TimeoutExpired as exc:
        raise AppError(422, "INVALID_MEDIA", "File terlalu lama dibaca. Pastikan file tidak rusak.") from exc

    if result.returncode != 0:
        logger.warning("ffprobe failed for %s: %s", path.name, (result.stderr or "")[-400:])
        raise AppError(
            422,
            "INVALID_MEDIA",
            "File tidak dapat dibaca sebagai media. Pastikan formatnya didukung dan file tidak rusak.",
        )
    try:
        data = json.loads(result.stdout or "{}")
    except json.JSONDecodeError as exc:
        raise AppError(422, "INVALID_MEDIA", "File tidak dapat dibaca sebagai media.") from exc

    streams = data.get("streams") or []
    fmt = data.get("format") or {}

    video_stream = None
    audio_stream = None
    has_audio = False
    for stream in streams:
        codec_type = stream.get("codec_type")
        if codec_type == "video":
            disposition = stream.get("disposition") or {}
            if int(disposition.get("attached_pic") or 0) == 1:
                continue
            if video_stream is None:
                video_stream = stream
        elif codec_type == "audio":
            has_audio = True
            if audio_stream is None:
                audio_stream = stream

    duration = _to_float(fmt.get("duration"))
    if duration is None:
        for stream in streams:
            duration = _to_float(stream.get("duration"))
            if duration is not None:
                break

    return {
        "duration": duration,
        "has_video": video_stream is not None,
        "has_audio": has_audio,
        "width": _to_int(video_stream.get("width")) if video_stream else None,
        "height": _to_int(video_stream.get("height")) if video_stream else None,
        "video_codec": str(video_stream.get("codec_name") or "").lower() if video_stream else None,
        "audio_codec": str(audio_stream.get("codec_name") or "").lower() if audio_stream else None,
        "pix_fmt": str(video_stream.get("pix_fmt") or "").lower() if video_stream else None,
        "format_name": fmt.get("format_name"),
    }


def pick_largest_file(work_dir: Path, suffixes: set[str] | None = None) -> Path | None:
    best: Path | None = None
    best_size = -1
    for child in work_dir.iterdir():
        if not child.is_file():
            continue
        name_low = child.name.lower()
        if name_low.endswith((".part", ".ytdl", ".temp", ".tmp", ".json", ".jpg", ".jpeg", ".png", ".webp", ".vtt", ".srt")):
            continue
        if suffixes is not None and child.suffix.lower().lstrip(".") not in suffixes:
            continue
        size = child.stat().st_size
        if size > best_size:
            best, best_size = child, size
    return best


def cleanup_intermediates(work_dir: Path, output_path: Path) -> None:
    """Remove everything in the job directory except the final output file."""

    try:
        for child in work_dir.iterdir():
            if child.resolve() == output_path.resolve():
                continue
            try:
                if child.is_dir():
                    import shutil

                    shutil.rmtree(child, ignore_errors=True)
                else:
                    child.unlink(missing_ok=True)
            except OSError:
                continue
    except OSError:
        pass


# --------------------------------------------------------------------------- ffmpeg helpers
_OUT_TIME_MS_RE = re.compile(r"out_time_(?:ms|us)=(\d+)")
_TIME_RE = re.compile(r"time=(\d+):(\d+):(\d+(?:\.\d+)?)")


def parse_ffmpeg_progress(line: str) -> float | None:
    match = _OUT_TIME_MS_RE.search(line)
    if match:
        return int(match.group(1)) / 1_000_000
    match = _TIME_RE.search(line)
    if match:
        hours, minutes, seconds = match.groups()
        return int(hours) * 3600 + int(minutes) * 60 + float(seconds)
    return None


def make_ffmpeg_progress(
    job_id: str,
    duration: float | None,
    start_pct: int,
    end_pct: int,
    stage: str,
) -> Callable[[str], None]:
    from .jobs import job_manager

    state = {"last_pct": start_pct, "last_update": 0.0}

    def _callback(line: str) -> None:
        if not duration or duration <= 0:
            return
        seconds = parse_ffmpeg_progress(line)
        if seconds is None:
            return
        ratio = max(0.0, min(1.0, seconds / duration))
        pct = int(start_pct + (end_pct - start_pct) * ratio)
        now = time.monotonic()
        if pct > state["last_pct"] and (now - state["last_update"] >= 0.35 or pct >= end_pct):
            state["last_pct"] = pct
            state["last_update"] = now
            job_manager.progress(job_id, pct, stage)

    return _callback


def scale_to_height_filter(max_height: int) -> str:
    # Quoted expression: downscale to max_height if the source is taller, never upscale.
    return f"scale=-2:'min({int(max_height)},ih)'"


def gif_filter(fps: int, width: int) -> str:
    return (
        f"fps={int(fps)},scale={int(width)}:-1:flags=lanczos,"
        "split[s0][s1];[s0]palettegen=max_colors=128:stats_mode=diff[p];"
        "[s1][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle"
    )


def ffmpeg_base_args() -> list[str]:
    return [
        settings.ffmpeg_bin,
        "-y",
        "-nostdin",
        "-hide_banner",
        "-loglevel",
        "error",
        "-progress",
        "pipe:1",
        "-nostats",
    ]


def check_binaries() -> dict[str, Any]:
    """Return versions/availability for the health endpoint."""

    status: dict[str, Any] = {"ffmpeg": False, "ffprobe": False, "yt_dlp": None}
    try:
        result = subprocess.run(
            [settings.ffmpeg_bin, "-version"],
            capture_output=True,
            text=True,
            timeout=8,
            shell=False,
            creationflags=_CREATE_NO_WINDOW,
        )
        status["ffmpeg"] = result.returncode == 0
    except (OSError, subprocess.SubprocessError):
        status["ffmpeg"] = False
    try:
        result = subprocess.run(
            [settings.ffprobe_bin, "-version"],
            capture_output=True,
            text=True,
            timeout=8,
            shell=False,
            creationflags=_CREATE_NO_WINDOW,
        )
        status["ffprobe"] = result.returncode == 0
    except (OSError, subprocess.SubprocessError):
        status["ffprobe"] = False
    try:
        result = subprocess.run(
            [*settings.ytdlp_command, "--version"],
            capture_output=True,
            text=True,
            timeout=15,
            shell=False,
            creationflags=_CREATE_NO_WINDOW,
        )
        if result.returncode == 0:
            status["yt_dlp"] = (result.stdout or "").strip().splitlines()[0]
    except (OSError, subprocess.SubprocessError):
        status["yt_dlp"] = None
    return status
