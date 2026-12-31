# AgriMart Backend - In-memory rate limiter middleware
#
# NOTE: this limiter is per-process only. Counters live in a plain dict inside
# this worker process, so limits reset on restart and are NOT shared across
# multiple uvicorn workers or replicas. It is a lightweight abuse guard for
# provider-backed AI routes, not a distributed quota system.
import time
from collections import deque
from typing import Dict, Tuple

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

from app.core.config import get_settings


class InMemoryRateLimiter:
    """Sliding-window counter keyed by (client ip, route prefix)."""

    def __init__(self, window_seconds: int = 60):
        self.window_seconds = window_seconds
        self._hits: Dict[Tuple[str, str], deque] = {}

    def check(self, key: Tuple[str, str], limit: int) -> Tuple[bool, int]:
        """Return (allowed, retry_after_seconds)."""
        now = time.time()
        bucket = self._hits.setdefault(key, deque())
        while bucket and now - bucket[0] >= self.window_seconds:
            bucket.popleft()
        if len(bucket) >= limit:
            retry_after = max(1, int(self.window_seconds - (now - bucket[0])) + 1)
            return False, retry_after
        bucket.append(now)
        if len(self._hits) > 10000:  # crude memory guard
            self._hits.clear()
        return True, 0

    def reset(self) -> None:
        self._hits.clear()


_limiter = InMemoryRateLimiter()


def reset_rate_limiter() -> None:
    """Test/demo helper: clear all per-process counters."""
    _limiter.reset()


def rate_limiter() -> InMemoryRateLimiter:
    return _limiter


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Apply per-IP limits to configurable path prefixes (voice/vision/chatbot)."""

    def __init__(self, app, prefixes):
        super().__init__(app)
        self.prefixes = [p.rstrip("/") for p in prefixes if p]

    async def dispatch(self, request: Request, call_next):
        path = request.url.path
        matched = next((p for p in self.prefixes if path == p or path.startswith(p + "/")), None)
        if matched:
            limit = get_settings().RATE_LIMIT_REQUESTS_PER_MINUTE
            ip = request.client.host if request.client else "unknown"
            allowed, retry_after = _limiter.check((ip, matched), limit)
            if not allowed:
                return JSONResponse(
                    status_code=429,
                    content={
                        "detail": "Rate limit exceeded. Please retry shortly.",
                        "retry_after_seconds": retry_after,
                    },
                    headers={"Retry-After": str(retry_after)},
                )
        return await call_next(request)
