"""
MAA OS — the ONE seam where a payment provider plugs in.

No provider is connected today (Dodo Payments was removed; Stripe comes next).
Everything that needs a provider goes through get_provider():

    checkout URL for a plan ........ get_provider().create_checkout_url(...)
    change an existing subscription . get_provider().change_plan(...)

Until a provider is registered, the placeholder below raises PaymentsNotConfigured,
which the routes answer with HTTP 503 {"error": "payments_not_configured"}. Plan
selection and the pending-review flow never depend on a checkout succeeding.

To add Stripe:
  1. write StripeProvider implementing PaymentProvider (this file or app/services/stripe_provider.py);
  2. call register(StripeProvider()) at import time from main.py when STRIPE_SECRET_KEY is set;
  3. add its signature-verified webhook router; after verifying, call
     app.services.billing.activate_plan / end_paid_access / schedule_downgrade
     (those are provider-neutral and already tested).
"""
from __future__ import annotations

from typing import Optional, Protocol


class PaymentsNotConfigured(Exception):
    """No payment provider is connected yet."""


class PaymentRefused(Exception):
    """The provider is connected but did not create the checkout. `code` is the provider's error code."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


class PlanChangeError(Exception):
    """The payment provider did not accept the plan change."""


class PaymentProvider(Protocol):
    name: str

    def create_checkout_url(self, *, plan: str, trial: bool, user_id: str, email: str) -> str:
        """Hosted-checkout URL that identifies the payer (user id + email)."""

    async def change_plan(self, subscription_id: str, plan: str, *, at_period_end: bool) -> None:
        """Move an existing subscription to `plan`. Raise PlanChangeError if refused."""


class _Placeholder:
    name = "none"

    def create_checkout_url(self, *, plan: str, trial: bool, user_id: str, email: str) -> str:
        raise PaymentsNotConfigured("Online payments are being set up.")

    async def change_plan(self, subscription_id: str, plan: str, *, at_period_end: bool) -> None:
        raise PaymentsNotConfigured("Online payments are being set up.")


_provider: PaymentProvider = _Placeholder()  # type: ignore[assignment]


def register(provider: PaymentProvider) -> None:
    global _provider
    _provider = provider


def get_provider() -> PaymentProvider:
    return _provider


def is_configured() -> bool:
    return not isinstance(_provider, _Placeholder)
