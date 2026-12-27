"""Pydantic request models.

All user-controlled values that eventually reach yt-dlp / FFmpeg are validated
against strict allow-lists here and in ``media.py``.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator


class InfoRequest(BaseModel):
    url: str = Field(min_length=8, max_length=2048)


class DownloadRequest(InfoRequest):
    mode: Literal["video", "audio", "gif"] = "video"

    video_quality: Literal[360, 480, 720, 1080] = 720

    audio_format: Literal["mp3", "wav", "m4a"] = "mp3"
    audio_bitrate: Literal[128, 192, 320] = 192

    gif_fps: Literal[10, 15, 20] = 15
    gif_width: Literal[320, 480, 640] = 480

    trim_start: float | None = Field(default=None, ge=0, le=86_400)
    trim_end: float | None = Field(default=None, ge=0, le=86_400)

    @model_validator(mode="after")
    def _validate_trim_pair(self) -> "DownloadRequest":
        start_set = self.trim_start is not None
        end_set = self.trim_end is not None
        if start_set != end_set:
            raise ValueError("Waktu mulai dan waktu selesai harus diisi bersamaan.")
        if start_set and end_set:
            if self.trim_end <= self.trim_start:  # type: ignore[operator]
                raise ValueError("Waktu selesai harus lebih besar dari waktu mulai.")
            if self.trim_end - self.trim_start < 0.5:  # type: ignore[operator]
                raise ValueError("Potongan klip minimal 0,5 detik.")
        return self


class ThumbnailRequest(InfoRequest):
    pass


class SubtitleRequest(InfoRequest):
    # Must start with an alphanumeric character so a language code can never be
    # mistaken for a command-line flag (e.g. "--write-thumbnail").
    lang: str = Field(min_length=2, max_length=24, pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]{1,23}$")
    auto: bool = False


class ConvertOptions(BaseModel):
    """Form fields accepted alongside the uploaded file at /api/convert."""

    target: Literal["mp3", "mp4", "gif", "png", "wav", "m4a"] = "mp3"
    audio_bitrate: Literal[128, 192, 320] = 192
    gif_fps: Literal[10, 15, 20] = 15
    gif_width: Literal[320, 480, 640] = 480


class TrimFields(BaseModel):
    """Numeric form fields accepted alongside the uploaded file at /api/trim."""

    start: float = Field(ge=0, le=86_400)
    end: float = Field(gt=0, le=86_400)

    @field_validator("end")
    @classmethod
    def _end_after_start(cls, value: float, info: object) -> float:
        start = getattr(info, "data", {}).get("start")
        if start is not None and value <= float(start):
            raise ValueError("Waktu selesai harus lebih besar dari waktu mulai.")
        return value
