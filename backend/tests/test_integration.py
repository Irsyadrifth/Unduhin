"""Opt-in end-to-end smoke tests that use the real network and media engines.

Run with:

    set UNDUHIN_RUN_NETWORK_TESTS=1        (Windows cmd)
    $env:UNDUHIN_RUN_NETWORK_TESTS = "1"   (PowerShell)
    UNDUHIN_RUN_NETWORK_TESTS=1 pytest tests/test_integration.py

These tests download a tiny public sample clip and therefore need internet
access plus working yt-dlp / FFmpeg binaries.
"""

from __future__ import annotations

import os
import time

import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import app

pytestmark = pytest.mark.skipif(
    os.getenv("UNDUHIN_RUN_NETWORK_TESTS") != "1",
    reason="Set UNDUHIN_RUN_NETWORK_TESTS=1 to run live network smoke tests.",
)

SAMPLE_MP4 = "https://samplelib.com/lib/preview/mp4/sample-5s.mp4"


def _wait_for_job(client: TestClient, job_id: str, timeout: float = 120.0) -> dict:
    deadline = time.time() + timeout
    last: dict = {}
    while time.time() < deadline:
        response = client.get(f"/api/jobs/{job_id}")
        assert response.status_code == 200
        last = response.json()
        if last["status"] in {"completed", "failed", "expired"}:
            return last
        time.sleep(0.5)
    pytest.fail(f"Job {job_id} did not finish in {timeout}s (last state: {last})")


@pytest.fixture(scope="module")
def live_client():
    with TestClient(app) as client:
        yield client


def test_live_health_is_ready(live_client):
    body = live_client.get("/api/health").json()
    assert body["status"] == "ok", body
    assert body["tools"]["ffmpeg"] and body["tools"]["ffprobe"] and body["tools"]["yt_dlp"]


def test_live_info_and_audio_download(live_client):
    info_response = live_client.post("/api/info", json={"url": SAMPLE_MP4})
    assert info_response.status_code == 200, info_response.text
    info = info_response.json()
    assert info["title"]
    assert info["duration"] is None or info["duration"] > 0
    assert info["limits"]["max_gif_seconds"] == 30

    create = live_client.post(
        "/api/download",
        json={"url": SAMPLE_MP4, "mode": "audio", "audio_format": "mp3", "audio_bitrate": 128},
    )
    assert create.status_code == 202, create.text
    job = _wait_for_job(live_client, create.json()["job_id"])
    assert job["status"] == "completed", job
    assert job["format"] == "MP3"
    assert job["size"] and job["size"] > 0
    assert job["download_url"] == f"/api/jobs/{job['id']}/download"

    file_response = live_client.get(job["download_url"])
    assert file_response.status_code == 200
    assert len(file_response.content) == job["size"]
    assert "attachment" in file_response.headers.get("content-disposition", "")


def test_live_video_trim(live_client):
    create = live_client.post(
        "/api/download",
        json={
            "url": SAMPLE_MP4,
            "mode": "video",
            "video_quality": 360,
            "trim_start": 1,
            "trim_end": 3,
        },
    )
    assert create.status_code == 202, create.text
    job = _wait_for_job(live_client, create.json()["job_id"])
    assert job["status"] == "completed", job
    assert job["format"] == "MP4"
    assert job["duration"] is not None and 1.5 <= job["duration"] <= 3.5


def test_live_local_convert_mp4_to_mp3(live_client):
    sample = httpx.get(SAMPLE_MP4, follow_redirects=True, timeout=60.0)
    assert sample.status_code == 200
    create = live_client.post(
        "/api/convert",
        files={"file": ("sample-5s.mp4", sample.content, "video/mp4")},
        data={"target": "mp3", "audio_bitrate": "128"},
    )
    assert create.status_code == 202, create.text
    job = _wait_for_job(live_client, create.json()["job_id"])
    assert job["status"] == "completed", job
    assert job["format"] == "MP3"
    assert job["size"] and job["size"] > 0
