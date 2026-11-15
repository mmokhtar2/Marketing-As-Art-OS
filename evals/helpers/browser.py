"""Real-browser helpers: log in through the actual login form, keep the session, collect errors, take screenshots.

Credentials come from the same env vars the API clients use; nothing is typed into a file or printed.
The frontend is addressed as http://localhost:<port> (Next dev blocks the 127.0.0.1 origin for its JS chunks).
"""
from __future__ import annotations

import os
from contextlib import contextmanager
from pathlib import Path

from evals.helpers import api

FINAL_DIR = Path(__file__).resolve().parents[1] / "final"


def frontend_url() -> str:
    base = os.environ.get("MAA_FRONTEND_URL") or api._frontend_env("MAA_FRONTEND_URL")
    if not base:
        raise api.Blocked("MAA_FRONTEND_URL not set for the real-browser check")
    return base.rstrip("/")


class Session:
    """One logged-in Chromium context with an error log (console errors + HTTP >= 400)."""

    def __init__(self, ctx, page):
        self.ctx, self.page, self.errors = ctx, page, []
        page.on("console", lambda m: self.errors.append(f"console: {m.text[:140]}") if m.type == "error" else None)
        page.on("response", lambda r: self.errors.append(f"{r.status} {r.request.method} {r.url[:110]}")
                if r.status >= 400 else None)

    def shot(self, name: str, full_page: bool = False) -> Path:
        FINAL_DIR.mkdir(parents=True, exist_ok=True)
        path = FINAL_DIR / f"{name}.png"
        self.page.screenshot(path=str(path), full_page=full_page)
        return path

    def dismiss_cookies(self):
        try:
            self.page.get_by_role("button", name="Essential only").click(timeout=2500)
        except Exception:
            pass


@contextmanager
def logged_in(client: "api.Client", width: int = 1440, height: int = 900):
    """Log in through the real form as `client` (pilot or second brand). Yields a Session."""
    try:
        from playwright.sync_api import sync_playwright
    except ImportError as e:
        raise api.Blocked("playwright not installed: pip install playwright && playwright install chromium") from e
    base = frontend_url()
    password = os.environ.get(client.password_env)
    if not password:
        raise api.Blocked(f"env var {client.password_env} is not set")
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(viewport={"width": width, "height": height})
        page = ctx.new_page()
        page.goto(f"{base}/login/", wait_until="networkidle", timeout=180000)
        s = Session(ctx, page)
        s.dismiss_cookies()
        page.locator("input[type=email]").first.fill(client.email)
        page.locator("input[type=password]").first.fill(password)
        page.locator("button[type=submit]").first.click()
        try:
            page.wait_for_url(lambda u: "/login" not in u, timeout=180000)
        except Exception as e:
            s.shot(f"login-failed-{getattr(client, 'label', 'brand')}")
            raise AssertionError("login through the form did not leave /login") from e
        s.errors.clear()
        try:
            yield s
        finally:
            browser.close()
