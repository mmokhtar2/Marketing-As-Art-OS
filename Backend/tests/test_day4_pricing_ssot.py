"""
Day 4 (Sprint 4.3) — Pricing SSOT sweep.

Swept Frontend for stale/mismatched pricing this sprint (plan requires
$399 / $799 / $1,899 / $5,000+ everywhere). Result: pricing was already
consistent everywhere it's surfaced to users (plan-selection, upgrade,
marketing landing page) and in the backend's DODO tier-price map. No code
changes were needed -- these tests exist as a permanent regression guard
so a future price change can't drift between UI and billing again.
"""
import os

BACKEND = os.path.join(os.path.dirname(__file__), "..")
FRONTEND = os.path.join(BACKEND, "..", "Frontend")

CANONICAL = {"creator": "399", "growth": "799", "pro": "1,899"}


def _read(relpath, root=FRONTEND):
    with open(os.path.join(root, relpath), encoding="utf-8") as f:
        return f.read()


def test_dodo_backend_tier_prices_match_ssot():
    src = _read("app/api/webhooks/dodo.py", root=BACKEND)
    assert 'TIER_PRICES_USD = {"creator": 399, "growth": 799, "pro": 1899, "enterprise": 5000}' in src


def test_plan_selection_page_matches_ssot():
    src = _read("app/auth/signup/plan-selection/page.tsx")
    assert "price: '399'" in src
    assert "price: '799'" in src
    assert "price: '1,899'" in src
    assert "5,000" in src


def test_upgrade_page_matches_ssot():
    src = _read("app/(dashboard)/upgrade/page.tsx")
    assert "price: '399'" in src
    assert "price: '799'" in src
    assert "price: '1,899'" in src
    assert "$5,000" in src


def test_marketing_landing_page_matches_ssot():
    src = _read("app/marketing/page.tsx")
    assert "'$399'" in src
    assert "'$799'" in src
    assert "'$1,899'" in src
