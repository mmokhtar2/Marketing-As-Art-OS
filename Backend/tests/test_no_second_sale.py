"""Live 2026-12-19: a Pro account with no subscription row was sold Pro again.
Also: the pages must not promise a trial the checkout in use does not give."""
import asyncio
import pathlib
import re

import pytest
from fastapi import HTTPException

from app.api import account


def test_checkout_refuses_the_plan_the_account_already_has(monkeypatch):
    async def profile(uid, email=""):
        return {"user_id": uid, "plan_tier": "pro"}
    monkeypatch.setattr(account.access, "ensure_profile", profile)
    with pytest.raises(HTTPException) as e:
        asyncio.run(account.create_checkout(account.CheckoutRequest(plan="pro"),
                                            user={"id": "u", "email": "a@example.com"}))
    assert e.value.status_code == 409 and e.value.detail["error"] == "already_on_plan"


def test_public_pages_promise_no_trial():
    front = pathlib.Path(__file__).resolve().parents[2] / "Frontend"
    pages = ["public/landing.html", "public/user-guide.html", "app/about/page.tsx",
             "app/marketing/page.tsx", "app/faq/page.tsx"]
    claim = re.compile(r"free trial|start \d-day trial|start free|تجربة \d|تجربة مجانية", re.I)
    assert [p for p in pages if claim.search((front / p).read_text(encoding="utf-8"))] == []
