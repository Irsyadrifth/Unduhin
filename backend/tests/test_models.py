"""Request-model validation (strict allow-lists for anything reaching yt-dlp/FFmpeg)."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.models import (
    ConvertOptions,
    DownloadRequest,
    InfoRequest,
    SubtitleRequest,
    ThumbnailRequest,
    TrimFields,
)

URL = "https://example.com/watch?v=abc"


def test_download_request_defaults():
    req = DownloadRequest(url=URL)
    assert req.mode == "video"
    assert req.video_quality == 720
    assert req.audio_format == "mp3"
    assert req.audio_bitrate == 192
    assert req.gif_fps == 15
    assert req.gif_width == 480
    assert req.trim_start is None and req.trim_end is None


@pytest.mark.parametrize(
    "field,value",
    [
        ("mode", "flv"),
        ("mode", "video+audio"),
        ("video_quality", 999),
        ("video_quality", "720p"),
        ("audio_format", "ogg"),
        ("audio_format", "mp3; rm -rf /"),
        ("audio_bitrate", 96),
        ("audio_bitrate", 256),
        ("gif_fps", 12),
        ("gif_fps", 60),
        ("gif_width", 1920),
        ("gif_width", 100),
    ],
)
def test_download_request_rejects_values_outside_allow_list(field, value):
    with pytest.raises(ValidationError):
        DownloadRequest(url=URL, **{field: value})


@pytest.mark.parametrize(
    "payload",
    [
        {"trim_start": 5},
        {"trim_end": 10},
        {"trim_start": 10, "trim_end": 10},
        {"trim_start": 10, "trim_end": 5},
        {"trim_start": 0, "trim_end": 0.4},
        {"trim_start": -1, "trim_end": 5},
        {"trim_start": 0, "trim_end": 86_401},
    ],
)
def test_download_request_rejects_invalid_trim_pairs(payload):
    with pytest.raises(ValidationError):
        DownloadRequest(url=URL, **payload)


def test_download_request_accepts_valid_trim_pair():
    req = DownloadRequest(url=URL, mode="gif", trim_start=1.5, trim_end=13.0, gif_fps=10, gif_width=640)
    assert req.trim_start == 1.5
    assert req.trim_end == 13.0
    assert req.mode == "gif"


def test_info_request_length_bounds():
    with pytest.raises(ValidationError):
        InfoRequest(url="short")
    with pytest.raises(ValidationError):
        InfoRequest(url="https://example.com/" + "a" * 4000)
    with pytest.raises(ValidationError):
        InfoRequest(url=None)  # type: ignore[arg-type]


def test_thumbnail_request_requires_url():
    with pytest.raises(ValidationError):
        ThumbnailRequest()


@pytest.mark.parametrize(
    "lang",
    ["en", "id", "pt-BR", "zh_Hans", "en-orig", "a" * 24],
)
def test_subtitle_request_accepts_safe_language_codes(lang):
    assert SubtitleRequest(url=URL, lang=lang).lang == lang


@pytest.mark.parametrize(
    "lang",
    ["", "e", "../etc/passwd", "en; rm -rf /", "en us", "en/us", "a" * 25, "--write-thumbnail", "en\n"],
)
def test_subtitle_request_rejects_unsafe_language_codes(lang):
    with pytest.raises(ValidationError):
        SubtitleRequest(url=URL, lang=lang)


def test_convert_options_defaults_and_allow_list():
    opts = ConvertOptions()
    assert (opts.target, opts.audio_bitrate, opts.gif_fps, opts.gif_width) == ("mp3", 192, 15, 480)

    for target in ("mp3", "mp4", "gif", "png", "wav", "m4a"):
        assert ConvertOptions(target=target).target == target  # type: ignore[arg-type]

    with pytest.raises(ValidationError):
        ConvertOptions(target="exe")  # type: ignore[arg-type]
    with pytest.raises(ValidationError):
        ConvertOptions(audio_bitrate=64)  # type: ignore[arg-type]
    with pytest.raises(ValidationError):
        ConvertOptions(gif_fps=24)  # type: ignore[arg-type]
    with pytest.raises(ValidationError):
        ConvertOptions(gif_width=1280)  # type: ignore[arg-type]


def test_trim_fields_validation():
    fields = TrimFields(start=1.25, end=3.5)
    assert (fields.start, fields.end) == (1.25, 3.5)

    with pytest.raises(ValidationError):
        TrimFields(start=3, end=3)
    with pytest.raises(ValidationError):
        TrimFields(start=4, end=2)
    with pytest.raises(ValidationError):
        TrimFields(start=-0.1, end=2)
    with pytest.raises(ValidationError):
        TrimFields(start=0, end=0)
    with pytest.raises(ValidationError):
        TrimFields(start=0, end=86_401)
