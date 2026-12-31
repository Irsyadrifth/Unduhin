"""Application configuration loaded from environment variables."""

from __future__ import annotations

import os
import shutil
import sys
from dataclasses import dataclass, field
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def _load_env_file(path: Path) -> None:
    """Load a simple KEY=VALUE .env file without overriding existing variables."""

    if not path.is_file():
        return
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return
    for raw in lines:
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        if line.startswith("export "):
            line = line[len("export ") :].lstrip()
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
            value = value[1:-1]
        # Empty values mean "use the built-in default".
        if key and value and key not in os.environ:
            os.environ[key] = value


_load_env_file(BASE_DIR / ".env")


def _env_int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, str(default)))
    except ValueError:
        return default


def _env_bool(name: str, default: bool) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _env_list(name: str, default: list[str]) -> list[str]:
    value = os.getenv(name)
    if not value:
        return default
    return [item.strip() for item in value.split(",") if item.strip()]


@dataclass(frozen=True)
class Settings:
    app_name: str = "Unduhin API"
    version: str = "1.0.0"
    debug: bool = field(default_factory=lambda: _env_bool("UNDUHIN_DEBUG", False))

    frontend_origins: tuple[str, ...] = field(
        default_factory=lambda: tuple(
            _env_list(
                "FRONTEND_ORIGINS",
                ["http://localhost:3000", "http://127.0.0.1:3000"],
            )
        )
    )

    # Storage
    tmp_dir: Path = field(
        default_factory=lambda: Path(os.getenv("UNDUHIN_TMP_DIR") or str(BASE_DIR / "tmp")).resolve()
    )
    file_ttl_minutes: int = field(default_factory=lambda: _env_int("FILE_TTL_MINUTES", 30))
    cleanup_interval_seconds: int = field(
        default_factory=lambda: _env_int("CLEANUP_INTERVAL_SECONDS", 300)
    )

    # Binaries / tools (always invoked as argument arrays, never through a shell)
    ffmpeg_bin: str = field(
        default_factory=lambda: os.getenv("FFMPEG_BIN") or shutil.which("ffmpeg") or "ffmpeg"
    )
    ffprobe_bin: str = field(
        default_factory=lambda: os.getenv("FFPROBE_BIN") or shutil.which("ffprobe") or "ffprobe"
    )
    ytdlp_bin: str | None = field(default_factory=lambda: os.getenv("YTDLP_BIN") or None)
    # Optional proxy for all yt-dlp traffic (helpful on cloud/datacenter hosts).
    ytdlp_proxy: str | None = field(
        default_factory=lambda: (os.getenv("YTDLP_PROXY") or "").strip() or None
    )

    # Limits
    max_upload_bytes: int = field(
        default_factory=lambda: _env_int("MAX_UPLOAD_MB", 100) * 1024 * 1024
    )
    max_media_minutes: int = field(default_factory=lambda: _env_int("MAX_MEDIA_MINUTES", 180))
    max_clip_minutes: int = field(default_factory=lambda: _env_int("MAX_CLIP_MINUTES", 15))
    max_source_minutes: int = field(default_factory=lambda: _env_int("MAX_SOURCE_MINUTES", 15))
    max_gif_seconds: int = field(default_factory=lambda: _env_int("MAX_GIF_SECONDS", 30))
    max_download_bytes: int = field(
        default_factory=lambda: _env_int("MAX_DOWNLOAD_MB", 2048) * 1024 * 1024
    )

    # Timeouts
    info_timeout_seconds: int = field(default_factory=lambda: _env_int("INFO_TIMEOUT_SECONDS", 60))
    download_timeout_seconds: int = field(
        default_factory=lambda: _env_int("DOWNLOAD_TIMEOUT_SECONDS", 600)
    )
    ffmpeg_timeout_seconds: int = field(
        default_factory=lambda: _env_int("FFMPEG_TIMEOUT_SECONDS", 600)
    )

    # Jobs / queue
    max_concurrent_jobs: int = field(default_factory=lambda: _env_int("MAX_CONCURRENT_JOBS", 2))

    # Networking / rate limits
    trust_proxy: bool = field(default_factory=lambda: _env_bool("TRUST_PROXY", False))
    rate_limit_default: int = field(default_factory=lambda: _env_int("RATE_LIMIT_DEFAULT", 90))
    rate_limit_info: int = field(default_factory=lambda: _env_int("RATE_LIMIT_INFO", 20))
    rate_limit_jobs: int = field(default_factory=lambda: _env_int("RATE_LIMIT_JOBS", 15))
    rate_limit_status: int = field(default_factory=lambda: _env_int("RATE_LIMIT_STATUS", 300))
    rate_limit_uploads: int = field(default_factory=lambda: _env_int("RATE_LIMIT_UPLOADS", 8))

    @property
    def jobs_dir(self) -> Path:
        return self.tmp_dir / "jobs"

    @property
    def max_media_seconds(self) -> int:
        return self.max_media_minutes * 60

    @property
    def max_clip_seconds(self) -> int:
        return self.max_clip_minutes * 60

    @property
    def max_source_seconds(self) -> int:
        return self.max_source_minutes * 60

    def _long_media_budget(self, duration: float | None) -> float:
        """Duration used to extend timeouts; capped so a bogus value cannot hang a worker."""

        ceiling = float(max(self.max_media_seconds, 3600))
        return min(float(duration), ceiling) if duration and duration > 0 else 0.0

    def download_timeout_for(self, duration: float | None) -> int:
        """Download timeout, extended for long media (about 1x realtime + 5 minutes)."""

        budget = self._long_media_budget(duration)
        if budget <= 0:
            return self.download_timeout_seconds
        return max(self.download_timeout_seconds, int(budget) + 300)

    def ffmpeg_timeout_for(self, duration: float | None) -> int:
        """FFmpeg timeout, extended for long media (about 3x realtime + 5 minutes)."""

        budget = self._long_media_budget(duration)
        if budget <= 0:
            return self.ffmpeg_timeout_seconds
        return max(self.ffmpeg_timeout_seconds, int(budget * 3) + 300)

    @property
    def ytdlp_command(self) -> list[str]:
        if self.ytdlp_bin:
            return [self.ytdlp_bin]
        return [sys.executable, "-m", "yt_dlp"]


settings = Settings()
settings.jobs_dir.mkdir(parents=True, exist_ok=True)
