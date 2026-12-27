"""URL validation and anti-SSRF protections."""

from __future__ import annotations

import socket

import pytest

from app import security
from app.errors import AppError

PUBLIC_IP = "93.184.216.34"
# Captured before the autouse fixture replaces the resolver.
REAL_RESOLVE_HOST = security._resolve_host


@pytest.fixture(autouse=True)
def public_dns(monkeypatch):
    """Pretend every hostname resolves to a harmless public address."""

    monkeypatch.setattr(security, "_resolve_host", lambda host, port: [PUBLIC_IP])


def expect_error(url: object, code: str, status_code: int | None = None) -> AppError:
    with pytest.raises(AppError) as excinfo:
        security.validate_public_url(url)  # type: ignore[arg-type]
    error = excinfo.value
    assert error.code == code
    if status_code is not None:
        assert error.status_code == status_code
    payload = error.to_dict()
    assert set(payload) == {"detail"}
    assert payload["detail"]["code"] == code
    assert payload["detail"]["message"]
    return error


# --------------------------------------------------------------------------- accepted URLs
def test_accepts_and_normalizes_https_url():
    url = security.validate_public_url("  https://example.com/watch?v=abc123#t=10  ")
    assert url == "https://example.com/watch?v=abc123"


def test_bare_host_gets_root_path_and_keeps_explicit_port():
    assert security.validate_public_url("https://example.com") == "https://example.com/"
    assert (
        security.validate_public_url("https://example.com:443/clip.mp4")
        == "https://example.com/clip.mp4"
    )
    assert (
        security.validate_public_url("http://example.com:80/clip.mp4")
        == "http://example.com/clip.mp4"
    )


def test_public_literal_ips_are_allowed():
    assert (
        security.validate_public_url("https://8.8.8.8/file.mp4")
        == "https://8.8.8.8/file.mp4"
    )
    assert (
        security.validate_public_url("https://[2606:4700:4700::1111]/file.mp4")
        == "https://[2606:4700:4700::1111]/file.mp4"
    )


def test_uppercase_scheme_and_hostname_are_normalized():
    assert (
        security.validate_public_url("HTTPS://Example.COM/Path?x=1")
        == "https://example.com/Path?x=1"
    )


# --------------------------------------------------------------------------- malformed input
@pytest.mark.parametrize(
    "url",
    [
        "",
        "   ",
        "not a url",
        "/relative/path",
        "example.com/watch",  # missing scheme
        "ftp://example.com/file.mp4",
        "file:///etc/passwd",
        "javascript:alert(1)",
        "data:text/html,<script>alert(1)</script>",
        "https://",
        "https:///path",
        "https://user:pass@example.com/video",
        "https://user@example.com/video",
        "https://example.com/a b",
        "https://example.com/\nheader",
        "https://example.com\\@evil.com",
        "https://example.com/" + "a" * 2100,
    ],
)
def test_rejects_malformed_or_unsupported_urls(url):
    expect_error(url, "INVALID_URL", 400)


def test_rejects_non_string_input():
    expect_error(None, "INVALID_URL", 400)
    expect_error(12345, "INVALID_URL", 400)


def test_rejects_non_standard_ports():
    expect_error("https://example.com:8080/video", "UNSAFE_URL", 400)
    expect_error("http://example.com:22/file", "UNSAFE_URL", 400)
    expect_error("https://example.com:0/file", "UNSAFE_URL", 400)


# --------------------------------------------------------------------------- SSRF: literal IPs
@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1/",
        "http://127.0.0.2:80/admin",
        "http://0.0.0.0/",
        "http://10.0.0.1/",
        "http://172.16.0.1/",
        "http://172.31.255.255/",
        "http://192.168.1.1/",
        "http://169.254.169.254/latest/meta-data/",
        "http://100.64.0.1/",
        "http://224.0.0.1/",
        "http://255.255.255.255/",
        "http://[::1]/",
        "http://[::]/",
        "http://[fe80::1]/",
        "http://[fc00::1]/",
        "http://[::ffff:127.0.0.1]/",
        "http://[::ffff:169.254.169.254]/",
        "http://[2001:db8::1]/",
    ],
)
def test_blocks_private_loopback_and_reserved_ip_literals(url):
    expect_error(url, "UNSAFE_URL", 400)


# --------------------------------------------------------------------------- SSRF: hostnames
@pytest.mark.parametrize(
    "url",
    [
        "http://localhost/",
        "http://LOCALHOST./",
        "http://localhost.localdomain/",
        "http://api.localhost/",
        "http://printer.local/",
        "http://router.home.arpa/",
        "http://metadata.google.internal/computeMetadata/v1/",
        "http://metadata.goog/",
        "http://host.docker.internal/",
        "http://kubernetes.default/",
        "http://intranet.lan/",
    ],
)
def test_blocks_local_and_metadata_hostnames(url):
    expect_error(url, "UNSAFE_URL", 400)


def test_blocks_hostname_resolving_to_private_ip(monkeypatch):
    monkeypatch.setattr(security, "_resolve_host", lambda host, port: ["10.0.0.7"])
    expect_error("https://rebind.example.com/video", "UNSAFE_URL", 400)


def test_blocks_when_any_resolved_address_is_private(monkeypatch):
    monkeypatch.setattr(
        security, "_resolve_host", lambda host, port: [PUBLIC_IP, "127.0.0.1"]
    )
    expect_error("https://mixed.example.com/video", "UNSAFE_URL", 400)


def test_blocks_aws_metadata_ip():
    expect_error("http://169.254.169.254/latest/meta-data/", "UNSAFE_URL", 400)


def test_dns_lookup_failure_is_reported_as_invalid_url(monkeypatch):
    def fail(*args, **kwargs):
        raise socket.gaierror("name not known")

    monkeypatch.setattr(security, "_resolve_host", REAL_RESOLVE_HOST)
    monkeypatch.setattr(security.socket, "getaddrinfo", fail)
    expect_error("https://does-not-exist.invalid/video", "INVALID_URL", 400)


def test_resolver_deduplicates_addresses(monkeypatch):
    results = [
        (socket.AF_INET, socket.SOCK_STREAM, 6, "", (PUBLIC_IP, 443)),
        (socket.AF_INET, socket.SOCK_STREAM, 6, "", (PUBLIC_IP, 443)),
        (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.35", 443)),
    ]
    monkeypatch.setattr(security, "_resolve_host", REAL_RESOLVE_HOST)
    monkeypatch.setattr(security.socket, "getaddrinfo", lambda *a, **k: results)
    assert security._resolve_host("example.com", 443) == [PUBLIC_IP, "93.184.216.35"]


# --------------------------------------------------------------------------- DRM block-list
@pytest.mark.parametrize(
    "url",
    [
        "https://www.netflix.com/watch/12345",
        "https://netflix.com/title/80057281",
        "https://open.spotify.com/track/abc",
        "https://music.apple.com/us/album/song/123",
        "https://www.disneyplus.com/series/x",
        "https://www.primevideo.com/detail/x",
        "https://www.crunchyroll.com/watch/x",
        "https://www.udemy.com/course/x",
    ],
)
def test_rejects_known_drm_services(url):
    expect_error(url, "DRM_UNSUPPORTED", 422)


def test_drm_block_list_does_not_match_lookalike_domains():
    assert (
        security.validate_public_url("https://notnetflix.com/video")
        == "https://notnetflix.com/video"
    )
    assert (
        security.validate_public_url("https://netflix.com.example.org/video")
        == "https://netflix.com.example.org/video"
    )
