"""Security helpers: URL/SSRF validation, DRM block-list and rate limiting."""

from __future__ import annotations

import ipaddress
import re
import socket
import threading
import time
from collections import defaultdict, deque
from urllib.parse import urlsplit, urlunsplit

from .config import settings
from .errors import AppError

# Hostnames that must never be reached (local / cloud metadata endpoints).
BLOCKED_HOSTNAMES = {
    "localhost",
    "localhost.localdomain",
    "metadata.google.internal",
    "metadata.goog",
    "instance-data",
    "instance-data.ec2.internal",
    "host.docker.internal",
    "gateway.docker.internal",
    "kubernetes.default",
}
BLOCKED_HOST_SUFFIXES = (".localhost", ".local", ".internal", ".home.arpa", ".lan", ".localdomain")

# Subscription / DRM services that this tool intentionally does not support.
DRM_DOMAINS = (
    "netflix.com",
    "disneyplus.com",
    "disney-plus.net",
    "hotstar.com",
    "hulu.com",
    "hbomax.com",
    "max.com",
    "primevideo.com",
    "peacocktv.com",
    "paramountplus.com",
    "crunchyroll.com",
    "spotify.com",
    "deezer.com",
    "tidal.com",
    "audible.com",
    "tv.apple.com",
    "music.apple.com",
    "audible.co.uk",
    "udemy.com",
    "skillshare.com",
    "coursera.org",
    "masterclass.com",
    "scribd.com",
)

_BLOCKED_NETWORKS = (
    ipaddress.ip_network("0.0.0.0/8"),
    ipaddress.ip_network("10.0.0.0/8"),
    ipaddress.ip_network("100.64.0.0/10"),
    ipaddress.ip_network("127.0.0.0/8"),
    ipaddress.ip_network("169.254.0.0/16"),
    ipaddress.ip_network("172.16.0.0/12"),
    ipaddress.ip_network("192.0.0.0/24"),
    ipaddress.ip_network("192.0.2.0/24"),
    ipaddress.ip_network("192.168.0.0/16"),
    ipaddress.ip_network("198.18.0.0/15"),
    ipaddress.ip_network("198.51.100.0/24"),
    ipaddress.ip_network("203.0.113.0/24"),
    ipaddress.ip_network("224.0.0.0/4"),
    ipaddress.ip_network("240.0.0.0/4"),
    ipaddress.ip_network("255.255.255.255/32"),
    ipaddress.ip_network("::/128"),
    ipaddress.ip_network("::1/128"),
    ipaddress.ip_network("fc00::/7"),
    ipaddress.ip_network("fe80::/10"),
    ipaddress.ip_network("ff00::/8"),
    ipaddress.ip_network("2001:db8::/32"),
    ipaddress.ip_network("::ffff:0:0/96"),
)

_CONTROL_OR_SPACE = re.compile(r"[\x00-\x20\x7f]")
_ALLOWED_PORTS = {None, 80, 443}


def _host_matches(host: str, domains: tuple[str, ...]) -> bool:
    return any(host == domain or host.endswith("." + domain) for domain in domains)


def _is_public_ip(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    if any(ip in network for network in _BLOCKED_NETWORKS if network.version == ip.version):
        return False
    return bool(ip.is_global)


def _resolve_host(host: str, port: int) -> list[str]:
    try:
        results = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise AppError(
            400,
            "INVALID_URL",
            "Domain tidak ditemukan. Periksa kembali alamat link-nya.",
        ) from exc
    except OSError as exc:
        raise AppError(
            400,
            "INVALID_URL",
            "Alamat link tidak dapat diperiksa saat ini. Coba lagi sebentar.",
        ) from exc
    addresses: list[str] = []
    for result in results:
        sockaddr = result[4]
        if sockaddr and sockaddr[0] not in addresses:
            addresses.append(sockaddr[0])
    return addresses


def validate_public_url(raw_url: str) -> str:
    """Validate and normalize a user supplied URL.

    Raises ``AppError`` when the URL is malformed, uses a non-HTTP scheme,
    targets a local/private network (SSRF), or belongs to a known DRM service.
    """

    if not isinstance(raw_url, str):
        raise AppError(400, "INVALID_URL", "Link tidak valid.")
    candidate = raw_url.strip()
    if not candidate or len(candidate) > 2048:
        raise AppError(400, "INVALID_URL", "Link tidak valid atau terlalu panjang.")
    if _CONTROL_OR_SPACE.search(candidate) or "\\" in candidate:
        raise AppError(400, "INVALID_URL", "Link mengandung karakter yang tidak diizinkan.")

    try:
        parsed = urlsplit(candidate)
        scheme = parsed.scheme.lower()
        hostname = parsed.hostname
        port = parsed.port
    except ValueError as exc:
        raise AppError(400, "INVALID_URL", "Format link tidak valid.") from exc

    if scheme not in {"http", "https"}:
        raise AppError(400, "INVALID_URL", "Hanya link dengan http:// atau https:// yang didukung.")
    if not parsed.netloc or not hostname:
        raise AppError(400, "INVALID_URL", "Link harus menyertakan alamat domain.")
    if parsed.username is not None or parsed.password is not None:
        raise AppError(400, "INVALID_URL", "Link dengan username atau password tidak diizinkan.")
    if port not in _ALLOWED_PORTS:
        raise AppError(400, "UNSAFE_URL", "Port pada link ini tidak diizinkan.")

    host = hostname.lower().rstrip(".")
    if not host or any(ch in host for ch in "%?#@/\\"):
        raise AppError(400, "INVALID_URL", "Nama domain pada link tidak valid.")
    try:
        host_ascii = host.encode("idna").decode("ascii")
    except UnicodeError as exc:
        raise AppError(400, "INVALID_URL", "Nama domain pada link tidak valid.") from exc

    # Literal IP address? Check it directly.
    literal_ip = None
    try:
        literal_ip = ipaddress.ip_address(host_ascii)
    except ValueError:
        literal_ip = None

    if literal_ip is None:
        if (
            host_ascii in BLOCKED_HOSTNAMES
            or any(host_ascii.endswith(suffix) for suffix in BLOCKED_HOST_SUFFIXES)
        ):
            raise AppError(
                400,
                "UNSAFE_URL",
                "Alamat lokal atau internal tidak boleh diakses lewat fitur ini.",
            )
        if _host_matches(host_ascii, DRM_DOMAINS):
            raise AppError(
                422,
                "DRM_UNSUPPORTED",
                "Layanan berlangganan/DRM tidak didukung. Gunakan media publik non-DRM saja, ya.",
            )
        effective_port = port or (443 if scheme == "https" else 80)
        for address in _resolve_host(host_ascii, effective_port):
            try:
                ip = ipaddress.ip_address(address.split("%")[0])
            except ValueError as exc:
                raise AppError(400, "UNSAFE_URL", "Alamat IP pada link tidak valid.") from exc
            if not _is_public_ip(ip):
                raise AppError(
                    400,
                    "UNSAFE_URL",
                    "Alamat lokal atau internal tidak boleh diakses lewat fitur ini.",
                )
    else:
        if not _is_public_ip(literal_ip):
            raise AppError(
                400,
                "UNSAFE_URL",
                "Alamat lokal atau internal tidak boleh diakses lewat fitur ini.",
            )

    host_for_url = f"[{host_ascii}]" if ":" in host_ascii else host_ascii
    # Omit default ports so equivalent URLs normalize to the same canonical form.
    default_port = (scheme == "http" and port == 80) or (scheme == "https" and port == 443)
    netloc = f"{host_for_url}:{port}" if port and not default_port else host_for_url
    normalized = urlunsplit((scheme, netloc, parsed.path or "/", parsed.query, ""))
    return normalized


def client_ip(request) -> str:  # type: ignore[no-untyped-def]
    """Return the client address. X-Forwarded-For is only honoured when trusted."""

    if settings.trust_proxy:
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            first = forwarded.split(",")[0].strip()
            if first:
                return first
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


class SlidingWindowRateLimiter:
    """Small in-memory, per-IP sliding-window rate limiter."""

    WINDOW_SECONDS = 60.0

    def __init__(self) -> None:
        self._hits: dict[tuple[str, str], deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()
        self._last_sweep = time.monotonic()

    def check(self, bucket: str, key: str, limit: int) -> tuple[bool, int]:
        """Return ``(allowed, retry_after_seconds)`` and record the hit if allowed."""

        now = time.monotonic()
        with self._lock:
            self._sweep(now)
            hits = self._hits[(bucket, key)]
            cutoff = now - self.WINDOW_SECONDS
            while hits and hits[0] <= cutoff:
                hits.popleft()
            if len(hits) >= limit:
                retry_after = max(1, int(self.WINDOW_SECONDS - (now - hits[0])) + 1)
                return False, retry_after
            hits.append(now)
            return True, 0

    def _sweep(self, now: float) -> None:
        if now - self._last_sweep < 120:
            return
        self._last_sweep = now
        cutoff = now - self.WINDOW_SECONDS
        stale = [
            key for key, hits in self._hits.items() if not hits or hits[-1] <= cutoff
        ]
        for key in stale:
            del self._hits[key]

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


rate_limiter = SlidingWindowRateLimiter()
