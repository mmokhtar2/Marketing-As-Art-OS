"""
MAA OS — Stripe implementation of the payment_provider seam.

Env NAMES (values live only on Render):
  STRIPE_SECRET_KEY       server API key
  STRIPE_WEBHOOK_SECRET   signing secret of the /webhooks/stripe endpoint
  STRIPE_PRICE_GROWTH     Stripe price id of the Growth plan
  STRIPE_PRICE_PRO        Stripe price id of the Pro plan
  FRONTEND_URL            used for the success and cancel pages

Checkout is Stripe-hosted. The browser never decides the tier: the signed webhook
(app/api/webhooks/stripe.py) calls billing.activate_plan after Stripe confirms.
Neither this module nor billing ever changes account_status; approval stays manual.
"""
from __future__ import annotations

import hashlib
import hmac
import logging
import os
import time
from typing import Optional

import httpx

from app.services import payment_provider, plans

logger = logging.getLogger("maa.stripe")

API = "https://api.stripe.com/v1"
SIGNATURE_TOLERANCE_SECONDS = 300


def _key() -> str:
    # STRIPE_MODE=test is an explicit switch to the STRIPE_TEST_* key; production
    # never reads it unless that switch is set.
    if os.getenv("STRIPE_MODE", "").strip().lower() == "test":
        return os.getenv("STRIPE_TEST_SECRET_KEY", "").strip()
    for name in ("STRIPE_SECRET_KEY", "STRIPE_API_KEY"):
        value = os.getenv(name, "").strip()
        # Secret (sk_) or restricted (rk_) keys only: a publishable key cannot create a session.
        if value.startswith(("sk_", "rk_")):
            return value
    return ""


def price_ids() -> dict:
    return {"growth": os.getenv("STRIPE_PRICE_GROWTH", "").strip(),
            "pro": os.getenv("STRIPE_PRICE_PRO", "").strip()}


def plan_for_price(price_id: Optional[str]) -> Optional[str]:
    if not price_id:
        return None
    for plan, pid in price_ids().items():
        if pid and pid == price_id:
            return plan
    return None


def configured() -> bool:
    return bool(_key())


def verify_signature(payload: bytes, header: Optional[str], secret: str,
                     *, now: Optional[float] = None) -> bool:
    """Stripe-Signature: t=<unix>,v1=<hex hmac sha256 of "<t>.<payload>">[,v1=...]."""
    if not header or not secret:
        return False
    try:
        parts = [p.split("=", 1) for p in header.split(",") if "=" in p]
        timestamp = next(v for k, v in parts if k.strip() == "t")
        candidates = [v.strip() for k, v in parts if k.strip() == "v1"]
        ts = int(timestamp)
    except (StopIteration, ValueError):
        return False
    if abs((now if now is not None else time.time()) - ts) > SIGNATURE_TOLERANCE_SECONDS:
        return False
    expected = hmac.new(secret.encode(), f"{timestamp}.".encode() + payload, hashlib.sha256).hexdigest()
    return any(hmac.compare_digest(expected, c) for c in candidates)


class StripeProvider:
    name = "stripe"

    def _headers(self) -> dict:
        return {"Authorization": f"Bearer {_key()}"}

    def create_checkout_url(self, *, plan: str, trial: bool, user_id: str, email: str) -> str:
        price = price_ids().get(plan)
        if not price:
            raise payment_provider.PaymentsNotConfigured(f"No Stripe price is set for the {plan} plan.")
        base = (os.getenv("FRONTEND_URL") or "https://www.biaaai.com").rstrip("/")
        form = {
            "mode": "subscription",
            "line_items[0][price]": price,
            "line_items[0][quantity]": "1",
            "client_reference_id": user_id,
            "customer_email": email,
            "payment_method_collection": "always",
            "success_url": f"{base}/payment-confirm?session_id={{CHECKOUT_SESSION_ID}}",
            "cancel_url": f"{base}/plan-selection",
            "metadata[user_id]": user_id,
            "metadata[plan]": plan,
            "subscription_data[metadata][user_id]": user_id,
            "subscription_data[metadata][plan]": plan,
        }
        if trial:
            form["subscription_data[trial_period_days]"] = str(plans.TRIAL_DAYS)
            form["subscription_data[metadata][trial]"] = "1"
        try:
            r = httpx.post(f"{API}/checkout/sessions", data=form, headers=self._headers(), timeout=15)
        except httpx.HTTPError as e:
            logger.error("[stripe] checkout request failed: %s", type(e).__name__)
            raise payment_provider.PaymentRefused("stripe_unreachable") from e
        if r.status_code >= 400:
            try:
                err = r.json().get("error") or {}
            except ValueError:
                err = {}
            code = err.get("code") or err.get("type") or f"http_{r.status_code}"
            # Code and parameter name only: Stripe's message text can echo part of a key.
            logger.error("[stripe] checkout refused: HTTP %s code=%s param=%s",
                         r.status_code, code, err.get("param"))
            raise payment_provider.PaymentRefused(code)
        url = r.json().get("url")
        if not url:
            raise payment_provider.PaymentRefused("no_checkout_url")
        return url

    async def change_plan(self, subscription_id: str, plan: str, *, at_period_end: bool) -> None:
        price = price_ids().get(plan)
        if not price:
            raise payment_provider.PlanChangeError(f"No Stripe price is set for the {plan} plan.")
        try:
            async with httpx.AsyncClient(timeout=15, headers=self._headers()) as c:
                cur = await c.get(f"{API}/subscriptions/{subscription_id}")
                if cur.status_code >= 400:
                    raise payment_provider.PlanChangeError("The subscription could not be found.")
                item_id = cur.json()["items"]["data"][0]["id"]
                # Upgrade: charge the prorated difference now. Downgrade: no proration,
                # so the lower price starts on the next invoice (access runs to period end
                # through scheduled_plan_changes).
                resp = await c.post(f"{API}/subscriptions/{subscription_id}", data={
                    "items[0][id]": item_id,
                    "items[0][price]": price,
                    "proration_behavior": "none" if at_period_end else "create_prorations",
                    "metadata[plan]": plan,
                })
        except payment_provider.PlanChangeError:
            raise
        except (httpx.HTTPError, KeyError, IndexError) as e:
            raise payment_provider.PlanChangeError("Stripe did not accept the plan change.") from e
        if resp.status_code >= 400:
            raise payment_provider.PlanChangeError("Stripe did not accept the plan change.")


def register_if_configured() -> bool:
    """Register StripeProvider when a secret key is set; otherwise keep the
    placeholder (routes answer 503 payments_not_configured)."""
    if not configured():
        logger.warning("[stripe] no secret key (STRIPE_SECRET_KEY or STRIPE_API_KEY): "
                       "payments stay on the placeholder")
        return False
    payment_provider.register(StripeProvider())
    logger.info("[stripe] provider registered (%s mode)",
                "test" if _key().split("_")[1:2] == ["test"] else "live")
    return True
