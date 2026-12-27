"""Per-IP sliding-window rate limiting."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app import security
from app.config import settings
from app.main import app
from app.security import SlidingWindowRateLimiter


def test_limiter_allows_up_to_limit_then_blocks():
    limiter = SlidingWindowRateLimiter()
    for _ in range(3):
        allowed, retry_after = limiter.check("info", "1.2.3.4", 3)
        assert allowed is True
        assert retry_after == 0

    allowed, retry_after = limiter.check("info", "1.2.3.4", 3)
    assert allowed is False
    assert 1 <= retry_after <= int(limiter.WINDOW_SECONDS) + 1


def test_limiter_isolates_keys_and_buckets():
    limiter = SlidingWindowRateLimiter()
    assert limiter.check("info", "1.1.1.1", 1)[0] is True
    assert limiter.check("info", "1.1.1.1", 1)[0] is False
    # Different IP is unaffected.
    assert limiter.check("info", "2.2.2.2", 1)[0] is True
    # Different bucket for the same IP is unaffected.
    assert limiter.check("jobs", "1.1.1.1", 1)[0] is True


def test_limiter_window_slides(monkeypatch):
    limiter = SlidingWindowRateLimiter()
    now = [10_000.0]
    monkeypatch.setattr(security.time, "monotonic", lambda: now[0])

    assert limiter.check("info", "ip", 2)[0] is True
    now[0] += 10
    assert limiter.check("info", "ip", 2)[0] is True
    assert limiter.check("info", "ip", 2)[0] is False

    # First hit expires after the 60 s window, freeing one slot.
    now[0] += 51
    allowed, retry_after = limiter.check("info", "ip", 2)
    assert allowed is True
    assert retry_after == 0
    # Second hit (at t+10) is still inside the window.
    assert limiter.check("info", "ip", 2)[0] is False

    # Once every hit is older than the window, the bucket is usable again.
    now[0] += 60
    assert limiter.check("info", "ip", 2)[0] is True


def test_limiter_sweep_drops_stale_buckets(monkeypatch):
    limiter = SlidingWindowRateLimiter()
    now = [500.0]
    monkeypatch.setattr(security.time, "monotonic", lambda: now[0])
    limiter._last_sweep = now[0]

    assert limiter.check("info", "old-ip", 1)[0] is True
    now[0] += 121  # past both the window and the sweep interval
    assert limiter.check("info", "new-ip", 1)[0] is True
    assert ("info", "old-ip") not in limiter._hits


def test_limiter_reset_clears_all_buckets():
    limiter = SlidingWindowRateLimiter()
    assert limiter.check("info", "ip", 1)[0] is True
    assert limiter.check("info", "ip", 1)[0] is False
    limiter.reset()
    assert limiter.check("info", "ip", 1)[0] is True


def test_info_endpoint_returns_429_with_retry_after():
    client = TestClient(app)
    limit = settings.rate_limit_info
    assert limit >= 1

    for _ in range(limit):
        response = client.post("/api/info", json={"url": "http://localhost/blocked"})
        assert response.status_code == 400
        assert response.json()["detail"]["code"] == "UNSAFE_URL"

    blocked = client.post("/api/info", json={"url": "http://localhost/blocked"})
    assert blocked.status_code == 429
    body = blocked.json()
    assert body["detail"]["code"] == "RATE_LIMITED"
    assert "Coba lagi" in body["detail"]["message"]
    assert int(body["detail"]["retry_after"]) >= 1
    assert int(blocked.headers["Retry-After"]) >= 1
    assert blocked.headers["Cache-Control"] == "no-store"


def test_forwarded_header_is_ignored_by_default():
    assert settings.trust_proxy is False
    client = TestClient(app)
    limit = settings.rate_limit_info

    for index in range(limit):
        response = client.post(
            "/api/info",
            json={"url": "http://localhost/blocked"},
            headers={"X-Forwarded-For": f"203.0.113.{index}"},
        )
        assert response.status_code == 400

    spoofed = client.post(
        "/api/info",
        json={"url": "http://localhost/blocked"},
        headers={"X-Forwarded-For": "203.0.113.250"},
    )
    assert spoofed.status_code == 429


def test_buckets_are_independent_on_real_endpoints():
    client = TestClient(app)
    for _ in range(settings.rate_limit_info):
        client.post("/api/info", json={"url": "http://localhost/blocked"})
    assert client.post("/api/info", json={"url": "http://localhost/blocked"}).status_code == 429

    # Job status polling uses a separate, much larger bucket.
    status_response = client.get("/api/jobs/doesnotexist")
    assert status_response.status_code == 404
    assert status_response.json()["detail"]["code"] == "JOB_NOT_FOUND"
