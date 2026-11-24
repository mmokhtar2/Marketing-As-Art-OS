"""Reading and policing provider API keys.

Keys come from the environment (or a .env file) and are often pasted with quotes, trailing spaces, a line break, or a
leading "Bearer ". Sent as they are, such a key is rejected with a 401 on every call. `sanitize_key` removes those
wrappers. `check_startup` validates the shape of each configured key once at startup and logs a warning that names the
VARIABLE only (never a value). `REGISTRY` remembers which accounts were rejected (a bad shape at startup, or an HTTP 401
from the provider) so that account is skipped for the rest of the process instead of being retried on every call.

Nothing here calls a provider and nothing prints or returns a key.
"""
from __future__ import annotations

import logging
import os
import re
import threading
from typing import Dict, List, Optional, Tuple

logger = logging.getLogger("maa.providers")

_QUOTES = "\"'`“”‘’"
_BEARER = re.compile(r"^\s*bearer\s+", re.I)

# account -> (environment variable, required prefix or None). The account names are the ones the fallback uses.
ACCOUNTS: Dict[str, Tuple[str, Optional[str]]] = {
    "nvidia": ("NVIDIA_API_KEY", "nvapi-"),
    "nvidia-2": ("NVIDIA_API_KEY_2", "nvapi-"),
    "groq": ("GROQ_API_KEY", None),
    "groq-2": ("GROQ_API_KEY_2", None),
    "openrouter": ("OPENROUTER_API_KEY", None),
    "openrouter-2": ("OPENROUTER_API_KEY_2", None),
}


def sanitize_key(raw: object) -> str:
    """Strip surrounding quotes, whitespace and a leading 'Bearer ' from a key; any whitespace inside is removed
    (a key never contains any, and a pasted line break would make the header invalid)."""
    s = str(raw or "").strip()
    for _ in range(4):
        before = s
        s = s.strip().strip(_QUOTES).strip()
        s = _BEARER.sub("", s)
        if s == before:
            break
    return re.sub(r"\s+", "", s)


def read_env(name: str) -> str:
    """The sanitised value of an environment variable ('' when unset)."""
    return sanitize_key(os.getenv(name))


def key_problem(name: str, value: str, prefix: Optional[str]) -> Optional[str]:
    """Why a key cannot be valid, or None. The reason never contains the key."""
    if not value:
        return None   # not configured: nothing to validate
    if prefix and not value.startswith(prefix):
        return f"does not start with '{prefix}'"
    if len(value) < 20:
        return "is too short to be a real key"
    return None


class KeyRegistry:
    """Accounts whose key was rejected; they are not called again until the process restarts."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._rejected: Dict[str, str] = {}

    def reject(self, account: str, reason: str) -> bool:
        """Mark an account as rejected. True the first time (so the caller logs once)."""
        with self._lock:
            new = account not in self._rejected
            self._rejected.setdefault(account, reason)
            return new

    def rejected(self, account: str) -> Optional[str]:
        with self._lock:
            return self._rejected.get(account)

    def reset(self) -> None:
        with self._lock:
            self._rejected.clear()

    def snapshot(self) -> List[dict]:
        with self._lock:
            return [{"account": a, "reason": r} for a, r in sorted(self._rejected.items())]


REGISTRY = KeyRegistry()


def is_auth_error(exc: BaseException) -> bool:
    """HTTP 401 (or 403 on a key) from a provider: the key itself is refused."""
    code = getattr(exc, "status_code", None)
    if code in (401, 403) and type(exc).__name__ != "RateLimitError":
        return True
    head = str(exc)[:160]
    return "Error code: 401" in head or "Error code: 403" in head or type(exc).__name__ == "AuthenticationError"


def check_startup(environ=None) -> List[dict]:
    """Validate the shape of every configured key; reject (and warn, naming the variable only) the ones that cannot
    work. Returns one row per configured account: {'account', 'variable', 'ok', 'reason'}."""
    rows: List[dict] = []
    for account, (var, prefix) in ACCOUNTS.items():
        raw = (environ if environ is not None else os.environ).get(var)
        if not raw:
            continue
        value = sanitize_key(raw)
        problem = key_problem(var, value, prefix)
        if problem:
            REGISTRY.reject(account, problem)
            logger.warning("[providers] %s is not a usable key (%s); the %s account is skipped until this is fixed",
                           var, problem, account)
        rows.append({"account": account, "variable": var, "ok": problem is None, "reason": problem})
    return rows


def reject_after_401(account: str) -> None:
    if REGISTRY.reject(account, "the provider answered 401 (key refused)"):
        logger.warning("[providers] the %s key was refused with HTTP 401; it is skipped for the rest of this process",
                       account)
