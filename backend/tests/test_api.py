"""HTTP-level tests that do not touch the network or spawn media jobs."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app import main as main_module
from app.config import settings
from app.main import app

client = TestClient(app)


# --------------------------------------------------------------------------- system routes
def test_health_reports_tools_and_limits():
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()

    assert body["status"] in {"ok", "degraded"}
    assert body["version"] == settings.version
    assert set(body["tools"]) == {"ffmpeg", "ffprobe", "yt_dlp"}
    assert isinstance(body["tools"]["ffmpeg"], bool)
    assert isinstance(body["tools"]["ffprobe"], bool)
    assert body["limits"] == {
        "max_upload_bytes": settings.max_upload_bytes,
        "max_media_seconds": settings.max_media_seconds,
        "max_clip_seconds": settings.max_clip_seconds,
        "max_source_seconds": settings.max_source_seconds,
        "max_gif_seconds": settings.max_gif_seconds,
        "file_ttl_minutes": settings.file_ttl_minutes,
    }
    assert body["max_concurrent_jobs"] == settings.max_concurrent_jobs
    assert isinstance(body["active_jobs"], int)


def test_health_is_ok_when_all_tools_exist(monkeypatch):
    monkeypatch.setattr(
        main_module, "check_binaries", lambda: {"ffmpeg": True, "ffprobe": True, "yt_dlp": "2099.01.01"}
    )
    monkeypatch.setitem(main_module._tool_cache, "data", None)
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    monkeypatch.setitem(main_module._tool_cache, "data", None)


def test_api_root():
    response = client.get("/api")
    assert response.status_code == 200
    body = response.json()
    assert body["name"] == settings.app_name
    assert body["docs"] == "/api/docs"
    assert body["health"] == "/api/health"


def test_unknown_endpoint_uses_consistent_error_shape():
    response = client.get("/api/tidak-ada")
    assert response.status_code == 404
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == {
        "detail": {"code": "NOT_FOUND", "message": "Endpoint tidak ditemukan."}
    }


def test_method_not_allowed_uses_consistent_error_shape():
    response = client.get("/api/info")
    assert response.status_code == 405
    assert response.json()["detail"]["code"] == "METHOD_NOT_ALLOWED"


# --------------------------------------------------------------------------- /api/info guards
def test_info_rejects_private_url_before_any_network_access():
    response = client.post("/api/info", json={"url": "http://127.0.0.1:8000/secret"})
    assert response.status_code == 400
    detail = response.json()["detail"]
    assert detail["code"] == "UNSAFE_URL"
    assert detail["message"]


def test_info_rejects_drm_service():
    response = client.post("/api/info", json={"url": "https://www.netflix.com/watch/80057281"})
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "DRM_UNSUPPORTED"


def test_info_validation_error_is_friendly():
    response = client.post("/api/info", json={"url": "abc"})
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["code"] == "VALIDATION_ERROR"
    assert detail["message"]


def test_info_missing_body_field():
    response = client.post("/api/info", json={})
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["code"] == "VALIDATION_ERROR"
    assert detail["message"]


def test_download_rejects_unsafe_values():
    response = client.post(
        "/api/download",
        json={"url": "https://example.com/v", "mode": "video", "video_quality": 9000},
    )
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "VALIDATION_ERROR"


def test_download_rejects_partial_trim():
    response = client.post(
        "/api/download",
        json={"url": "http://localhost/v", "mode": "video", "trim_start": 3},
    )
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "VALIDATION_ERROR"


def test_subtitle_extract_validates_language_before_network():
    response = client.post(
        "/api/extract/subtitle",
        json={"url": "http://localhost/v", "lang": "../secret"},
    )
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "VALIDATION_ERROR"


def test_thumbnail_extract_rejects_local_url():
    response = client.post("/api/extract/thumbnail", json={"url": "http://localhost/v"})
    assert response.status_code == 400
    assert response.json()["detail"]["code"] == "UNSAFE_URL"


# --------------------------------------------------------------------------- job lookup guards
def test_job_lookup_unknown_id():
    response = client.get("/api/jobs/doesnotexist")
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "JOB_NOT_FOUND"


def test_job_lookup_rejects_non_alphanumeric_id():
    response = client.get("/api/jobs/bad-id!")
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "JOB_NOT_FOUND"


def test_job_download_unknown_id():
    response = client.get("/api/jobs/doesnotexist/download")
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "JOB_NOT_FOUND"


# --------------------------------------------------------------------------- upload guards
def test_convert_rejects_unsupported_extension():
    response = client.post(
        "/api/convert",
        files={"file": ("notes.txt", b"hello world", "text/plain")},
        data={"target": "mp3"},
    )
    assert response.status_code == 415
    assert response.json()["detail"]["code"] == "UNSUPPORTED_FORMAT"


def test_convert_rejects_image_to_mp4():
    response = client.post(
        "/api/convert",
        files={"file": ("photo.png", b"\x89PNG\r\n\x1a\n", "image/png")},
        data={"target": "mp4"},
    )
    assert response.status_code == 415
    assert response.json()["detail"]["code"] == "UNSUPPORTED_FORMAT"


def test_convert_rejects_unknown_target():
    response = client.post(
        "/api/convert",
        files={"file": ("clip.mp4", b"not-a-real-video", "video/mp4")},
        data={"target": "exe"},
    )
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "VALIDATION_ERROR"


def test_convert_rejects_empty_upload():
    response = client.post(
        "/api/convert",
        files={"file": ("empty.mp3", b"", "audio/mpeg")},
        data={"target": "mp3"},
    )
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "EMPTY_FILE"


def test_convert_requires_file_field():
    response = client.post("/api/convert", data={"target": "mp3"})
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "VALIDATION_ERROR"


def test_convert_enforces_upload_size_limit_while_streaming(monkeypatch):
    monkeypatch.setattr(main_module, "UPLOAD_OVERHEAD_BYTES", 0)
    original = settings.max_upload_bytes
    object.__setattr__(settings, "max_upload_bytes", 128)
    try:
        response = client.post(
            "/api/convert",
            files={"file": ("big.mp3", b"x" * 4096, "audio/mpeg")},
            data={"target": "mp3"},
        )
    finally:
        object.__setattr__(settings, "max_upload_bytes", original)
    assert response.status_code == 413
    assert response.json()["detail"]["code"] == "FILE_TOO_LARGE"


def test_convert_rejects_oversized_content_length_early(monkeypatch):
    monkeypatch.setattr(main_module, "UPLOAD_OVERHEAD_BYTES", 0)
    original = settings.max_upload_bytes
    object.__setattr__(settings, "max_upload_bytes", 16)
    try:
        response = client.post(
            "/api/convert",
            files={"file": ("big.mp3", b"x" * 2048, "audio/mpeg")},
            data={"target": "mp3"},
        )
    finally:
        object.__setattr__(settings, "max_upload_bytes", original)
    assert response.status_code == 413
    assert response.json()["detail"]["code"] == "FILE_TOO_LARGE"


def test_trim_rejects_non_video_extension():
    response = client.post(
        "/api/trim",
        files={"file": ("song.mp3", b"abc", "audio/mpeg")},
        data={"start": "0", "end": "2"},
    )
    assert response.status_code == 415
    assert response.json()["detail"]["code"] == "UNSUPPORTED_FORMAT"


def test_trim_rejects_end_before_start():
    response = client.post(
        "/api/trim",
        files={"file": ("clip.mp4", b"not-a-real-video", "video/mp4")},
        data={"start": "5", "end": "2"},
    )
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["code"] == "VALIDATION_ERROR"
    assert "lebih besar" in detail["message"]


def test_trim_rejects_missing_time_fields():
    response = client.post(
        "/api/trim",
        files={"file": ("clip.mp4", b"not-a-real-video", "video/mp4")},
        data={"start": "0"},
    )
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "VALIDATION_ERROR"


def test_trim_rejects_empty_upload():
    response = client.post(
        "/api/trim",
        files={"file": ("clip.mp4", b"", "video/mp4")},
        data={"start": "0", "end": "2"},
    )
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "EMPTY_FILE"
