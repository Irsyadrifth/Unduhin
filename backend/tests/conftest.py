"""Shared pytest fixtures for the Unduhin backend test-suite."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.security import rate_limiter  # noqa: E402


@pytest.fixture(autouse=True)
def reset_rate_limiter():
    """Every test starts with empty per-IP buckets."""

    rate_limiter.reset()
    yield
    rate_limiter.reset()
