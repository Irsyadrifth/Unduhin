from __future__ import annotations

from dataclasses import replace

import pytest

from app import media, pipeline
from app.config import Settings, settings
from app.errors import AppError


def test_youtube_bot_check_maps_to_bot_check_not_login():
    output = (
        "ERROR: [youtube] jNQXAC9IVRw: Sign in to confirm you\u2019re not a bot. "
        "Use --cookies-from-browser or --cookies for the authentication."
    )
    error = media.classify_ytdlp_error(output)
    assert error.code == "BOT_CHECK"
    assert "anti-bot" in error.message


def test_plain_sign_in_message_still_maps_to_private_or_login():
    output = "ERROR: Private video. Sign in if you've been granted access to this video"
    error = media.classify_ytdlp_error(output)
    assert error.code == "PRIVATE_OR_LOGIN"


def test_age_restricted_with_cookies_hint_is_not_bot_check():
    output = (
        "ERROR: [youtube] abc: Sign in to confirm your age. This video may be inappropriate "
        "for some users. Use --cookies-from-browser or --cookies for the authentication."
    )
    error = media.classify_ytdlp_error(output)
    assert error.code == "PRIVATE_OR_LOGIN"


def test_ytdlp_extra_args_empty_without_proxy(monkeypatch):
    monkeypatch.setattr(media, "settings", replace(settings, ytdlp_proxy=None))
    assert media.ytdlp_extra_args() == []


def test_ytdlp_extra_args_includes_proxy(monkeypatch):
    monkeypatch.setattr(
        media, "settings", replace(settings, ytdlp_proxy="http://user:pass@proxy.local:8080")
    )
    assert media.ytdlp_extra_args() == ["--proxy", "http://user:pass@proxy.local:8080"]


def test_download_args_forward_proxy(monkeypatch):
    monkeypatch.setattr(
        media, "settings", replace(settings, ytdlp_proxy="http://proxy.local:8080")
    )
    args = pipeline._download_args(
        "https://example.com/video", "best", "source.%(ext)s", merge_mp4=True
    )
    index = args.index("--proxy")
    assert args[index + 1] == "http://proxy.local:8080"


def test_default_limits_allow_multi_hour_downloads(monkeypatch):
    monkeypatch.delenv("MAX_MEDIA_MINUTES", raising=False)
    monkeypatch.delenv("MAX_DOWNLOAD_MB", raising=False)
    cfg = Settings()
    assert cfg.max_media_minutes == 180
    assert cfg.max_media_seconds == 3 * 60 * 60
    assert cfg.max_download_bytes == 2048 * 1024 * 1024


def test_enforce_full_limit_accepts_over_one_hour_and_rejects_above_cap(monkeypatch):
    monkeypatch.setattr(pipeline, "settings", replace(settings, max_media_minutes=180))
    pipeline._enforce_full_limit(95 * 60)
    pipeline._enforce_full_limit(180 * 60)
    with pytest.raises(AppError) as excinfo:
        pipeline._enforce_full_limit(180 * 60 + 1)
    assert excinfo.value.code == "MEDIA_TOO_LONG"
    assert "180 menit" in excinfo.value.message


def test_timeouts_extend_for_long_media_and_respect_cap():
    cfg = replace(
        settings,
        max_media_minutes=180,
        download_timeout_seconds=600,
        ffmpeg_timeout_seconds=600,
    )
    assert cfg.download_timeout_for(None) == 600
    assert cfg.download_timeout_for(0) == 600
    assert cfg.download_timeout_for(60) == 600
    assert cfg.download_timeout_for(90 * 60) == 90 * 60 + 300
    assert cfg.ffmpeg_timeout_for(90 * 60) == 90 * 60 * 3 + 300
    # A bogus duration cannot push the timeout past the configured media cap.
    assert cfg.download_timeout_for(100 * 3600) == 180 * 60 + 300
    assert cfg.ffmpeg_timeout_for(100 * 3600) == 180 * 60 * 3 + 300


def _probe(**overrides):
    base = {
        "duration": 5400.0,
        "has_video": True,
        "has_audio": True,
        "width": 1280,
        "height": 720,
        "video_codec": "h264",
        "audio_codec": "aac",
        "pix_fmt": "yuv420p",
    }
    base.update(overrides)
    return base


def test_can_remux_h264_aac_within_requested_quality():
    assert pipeline._can_remux_video(_probe(), 720) is True
    assert pipeline._can_remux_video(_probe(), 1080) is True
    assert pipeline._can_remux_video(_probe(has_audio=False, audio_codec=None), 720) is True


def test_cannot_remux_when_downscale_or_reencode_is_needed():
    assert pipeline._can_remux_video(_probe(), 480) is False
    assert pipeline._can_remux_video(_probe(video_codec="vp9"), 720) is False
    assert pipeline._can_remux_video(_probe(audio_codec="opus"), 720) is False
    assert pipeline._can_remux_video(_probe(pix_fmt="yuv420p10le"), 720) is False
    assert pipeline._can_remux_video(_probe(height=None), 720) is False


def test_video_remux_args_copy_streams_into_faststart_mp4(tmp_path):
    source = tmp_path / "source.mp4"
    output = tmp_path / "output.mp4"
    args = pipeline._video_remux_args(source, output)
    assert "copy" in args
    assert "libx264" not in args
    assert args[args.index("-movflags") + 1] == "+faststart"
    assert args[-1] == str(output)


def test_video_encode_args_only_apply_trim_when_requested(tmp_path):
    source = tmp_path / "source.mp4"
    output = tmp_path / "output.mp4"
    plain = pipeline._video_encode_args(source, output, 720)
    assert "-ss" not in plain and "-t" not in plain
    assert "libx264" in plain
    trimmed = pipeline._video_encode_args(
        source, output, 720, trim_start=12.5, clip_duration=30.0
    )
    assert trimmed[trimmed.index("-ss") + 1] == "12.500"
    assert trimmed[trimmed.index("-t") + 1] == "30.000"
