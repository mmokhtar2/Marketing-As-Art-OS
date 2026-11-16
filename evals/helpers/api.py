"""API client for the checks: logs in as the pilot through Supabase password
auth (the same call the login page makes) and calls the same backend
endpoints the UI calls. Secrets are read from the environment only and are
never printed, logged or written to disk."""
from __future__ import annotations
import base64, json, os, re, time
from pathlib import Path
import httpx

ROOT = Path(__file__).resolve().parents[2]
PILOT_EMAIL = os.environ.get("PILOT_GYMSHARK_EMAIL", "pilot.gymshark@marketingasart.io")
PILOT_BRAND_ID = "b84f3c7a-91d2-4e89-b210-6c9a3f5a1101"
_KEYLIKE = re.compile(r"(gsk_|nvapi-|sk-|ghp_|eyJ)[A-Za-z0-9_\-\.]{8,}")


def redact(text: str) -> str:
    return _KEYLIKE.sub(lambda m: m.group(1) + "[REDACTED]", str(text))


def _frontend_env(name: str) -> str | None:
    """Public NEXT_PUBLIC_* values from Frontend/.env.local (never secrets)."""
    if os.environ.get(name):
        return os.environ[name]
    f = ROOT / "Frontend" / ".env.local"
    if f.exists():
        for line in f.read_text(encoding="utf-8", errors="ignore").splitlines():
            if line.startswith(name + "="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    return None


def backend_url() -> str | None:
    v = os.environ.get("MAA_BACKEND_URL") or _frontend_env("NEXT_PUBLIC_BACKEND_URL")
    return v.rstrip("/") if v else None


class Blocked(Exception):
    """A check that cannot run because of a hard external constraint."""


def _jwt_exp(token: str) -> float | None:
    """The `exp` claim of an access token (read, not verified: only used to decide when to log in again)."""
    try:
        seg = token.split(".")[1]
        return float(json.loads(base64.urlsafe_b64decode(seg + "=" * (-len(seg) % 4)))["exp"])
    except Exception:  # noqa: BLE001
        return None


# The backend answers these when ITS call to Supabase to verify the session failed or timed out.
# That says nothing about the check being run, so it is a re-run (BLOCKED), never a pass or a fail.
def _supabase_verification_failed(r: httpx.Response) -> bool:
    text = r.text[:400]
    return (r.status_code == 401 and "Invalid or expired session token" in text) or \
           (r.status_code == 503 and "Auth verification timed out" in text)


LOGIN_ATTEMPTS = 3                       # one login per brand per run; retried only if Supabase did not answer
LOGIN_RETRY_STATUS = (502, 503, 504, 520, 521, 522, 523, 524)


class Client:
    def __init__(self, email: str, password_env: str, brand_id: str | None):
        self.email, self.password_env, self.brand_id = email, password_env, brand_id
        self._token: str | None = None
        self.logins = 0                  # password logins made by this client (for the load report)
        self.http = httpx.Client(timeout=httpx.Timeout(420, connect=20))

    def token(self) -> str:
        if self._token:
            return self._token
        # One login per run. A failed login is remembered, so 500+
        # checks do not each retry it and trip the auth provider's rate limit.
        if getattr(self, "_login_failure", None):
            raise Blocked(self._login_failure)
        pw = os.environ.get(self.password_env)
        if not pw:
            raise Blocked(f"env var {self.password_env} is not set")
        url, anon = _frontend_env("NEXT_PUBLIC_SUPABASE_URL"), _frontend_env("NEXT_PUBLIC_SUPABASE_ANON_KEY")
        if not (url and anon):
            raise Blocked("NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY not available")
        r, why = None, ""
        for attempt in range(LOGIN_ATTEMPTS):
            self.logins += 1
            try:
                r = self.http.post(f"{url}/auth/v1/token?grant_type=password", headers={"apikey": anon},
                                   json={"email": self.email, "password": pw},
                                   timeout=httpx.Timeout(30, connect=10))
            except httpx.TransportError as e:                     # Supabase did not answer: try again, briefly
                r, why = None, type(e).__name__
            else:
                why = f"HTTP {r.status_code}"
                if r.status_code not in LOGIN_RETRY_STATUS:
                    break
            if attempt < LOGIN_ATTEMPTS - 1:
                time.sleep(1.5 * 2 ** attempt)                    # 1.5 s, 3 s
        if r is None or r.status_code != 200:
            hint = (" (wrong email or password)" if r is not None and r.status_code == 400
                    else " (auth rate limit: wait a few minutes)" if r is not None and r.status_code == 429 else "")
            self._login_failure = f"pilot login failed with {why}{hint}"
            raise Blocked(self._login_failure)
        self._token = r.json()["access_token"]
        return self._token

    def _token_near_expiry(self) -> bool:
        exp = _jwt_exp(self._token) if self._token else None
        return exp is None or exp - time.time() < 90

    def request(self, method: str, path: str, auth: bool = True, **kw) -> httpx.Response:
        base = backend_url()
        if not base:
            raise Blocked("backend URL not configured (MAA_BACKEND_URL / NEXT_PUBLIC_BACKEND_URL)")
        headers = dict(kw.pop("headers", {}) or {})
        if auth:
            headers["Authorization"] = f"Bearer {self.token()}"
        r = self.http.request(method, base + path, headers=headers, **kw)
        if auth and r.status_code in (401, 503) and self._token:
            if r.status_code == 401 and self._token_near_expiry():
                # A full run lasts longer than the access token (about an hour). Log in once
                # more and repeat the call; a second 401 is then a real failure.
                self._token = None
                headers["Authorization"] = f"Bearer {self.token()}"
                r = self.http.request(method, base + path, headers=headers, **kw)
            elif _supabase_verification_failed(r):
                # The token is still valid, so the backend's own call to Supabase failed. Do NOT
                # log in again (that is one more auth call against the service that just failed):
                # wait briefly, repeat with the same token once, then report a re-run.
                time.sleep(3)
                r = self.http.request(method, base + path, headers=headers, **kw)
                if _supabase_verification_failed(r):
                    raise Blocked(f"backend could not verify the session with Supabase (HTTP {r.status_code}); "
                                  "re-run, this is not a result")
        return r

    def get(self, path, **kw):  return self.request("GET", path, **kw)
    def post(self, path, **kw): return self.request("POST", path, **kw)


PROBE_FILE = ROOT / "evals" / "final" / "image_providers.md"
_image_flag: dict[str, bool] = {}


def image_generation_enabled() -> bool:
    """The backend's IMAGE_GENERATION_ENABLED flag (public GET /api/system/features). A backend without that
    endpoint predates the flag and has the feature, so it counts as enabled."""
    if "v" not in _image_flag:
        base = backend_url()
        if not base:
            raise Blocked("backend URL not configured (MAA_BACKEND_URL / NEXT_PUBLIC_BACKEND_URL)")
        try:
            r = httpx.get(base + "/api/system/features", timeout=15)
            _image_flag["v"] = True if r.status_code != 200 else bool(r.json().get("image_generation"))
        except httpx.HTTPError as e:
            raise Blocked(f"backend not reachable for the image feature check: {type(e).__name__}") from e
    return _image_flag["v"]


def image_disabled_reason() -> str:
    """The exact provider errors from the last `python -m evals.image_probe`, in one line."""
    errs = []
    if PROBE_FILE.exists():
        for line in PROBE_FILE.read_text(encoding="utf-8", errors="ignore").splitlines():
            cells = [c.strip() for c in line.strip().strip("|").split("|")]
            if len(cells) == 5 and "(configured)" in cells[0] and cells[1] == "no":
                errs.append(f"{cells[0].replace(' (configured)', '')}: {cells[2]} {cells[3][:80]} ({cells[4]} s)")
    return ("feature disabled because no image provider is available"
            + (": " + "; ".join(errs) if errs else " (no probe on file: run python -m evals.image_probe)"))


def require_image_generation() -> None:
    """BLOCKED (never a pass) for every check that needs a generated image while the feature is off."""
    if not image_generation_enabled():
        raise Blocked(image_disabled_reason())


_shared: dict[str, Client] = {}


def pilot() -> Client:
    """The Gymshark pilot client. One per process, so every check shares one login."""
    if "pilot" not in _shared:
        _shared["pilot"] = Client(PILOT_EMAIL, "PILOT_GYMSHARK_PASSWORD", PILOT_BRAND_ID)
    return _shared["pilot"]


def second_brand() -> Client:
    """Second synthetic brand in an unrelated industry (isolation, G10). One per process."""
    if "second" not in _shared:
        _shared["second"] = Client(os.environ.get("PILOT_SECOND_EMAIL", "pilot.harbourlaw@marketingasart.io"),
                                   "PILOT_SECOND_PASSWORD", os.environ.get("PILOT_SECOND_BRAND_ID"))
    return _shared["second"]
