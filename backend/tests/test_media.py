from __future__ import annotations

from dataclasses import replace

from app import media, pipeline
from app.config import settings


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
