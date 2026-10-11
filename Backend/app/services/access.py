"""
MAA OS — server-side access control (launch blocker P0-3, 2026-10-02).

Before this module nothing on the server limited what an account could consume:
`require_feature()` had zero call sites, there was no rate limit, and the trial
never expired. Tier gating existed only in the browser, where it hides buttons
but does not stop API calls.

WHAT THIS ENFORCES, for every model-calling route in ROUTE_FEATURES:
  * early access  — 3 days from signup, ONE generation per output type, no card
  * paid plans    — per-feature limits and a monthly ATU budget (app/services/plans.py)
  * every plan    — a requests-per-minute ceiling

HOW. `authorize()` is called by the HTTP middleware (app/api/access_middleware.py)
before the endpoint runs. It RESERVES one usage row first and counts after, so
parallel requests cannot all slip under a limit; the middleware releases the
reservation if the endpoint fails, so a 500 never burns a user's one attempt.

FAILURE DIRECTION. If the usage store is unreachable:
  * early access is DENIED (503). An unmetered free account is the abuse case
    this module exists to stop, so it must not fail open.
  * paid plans are ALLOWED and the error is logged. A paying customer must not
    lose service because our metering is down.

Identity always comes from the verified bearer token, never from a client-
supplied id.
"""
from __future__ import annotations

import logging
import os
import re
import time
from collections import defaultdict, deque
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from app.services import plans

logger = logging.getLogger("maa.access")

USAGE_TABLE = "usage_events"

# ── Route -> output type ────────────────────────────────────────────────────
# One table, auditable in one place. A model-calling route that is NOT listed
# here is not metered — tests/test_access_control.py asserts every route in
# main.py that calls a model appears below, so a new endpoint cannot ship
# unmetered by omission.
_R = re.compile
ROUTE_FEATURES: list[tuple[str, "re.Pattern[str]", str]] = [
    ("POST", _R(r"^/api/brand/analyze(-parallel)?$"), "brand_dna"),
    ("POST", _R(r"^/api/brand/vision$"), "brand_vision"),
    ("POST", _R(r"^/api/onboarding/build$"), "brand_brain"),
    ("POST", _R(r"^/api/audience/personas$"), "personas"),
    ("POST", _R(r"^/api/(swot|competitor)/analyze$"), "swot"),
    ("POST", _R(r"^/api/strategy/generate$"), "strategy"),
    ("POST", _R(r"^/api/content/generate$"), "content"),
    ("POST", _R(r"^/api/campaigns/[^/]+/launch$"), "campaign"),
    ("POST", _R(r"^/api/intelligence/(analyze|predict)$"), "intelligence"),
    ("POST", _R(r"^/api/market-opportunity/analyze$"), "market_opportunity"),
    ("POST", _R(r"^/api/market-opportunity/simulate$"), "revenue_simulation"),
    ("POST", _R(r"^/api/zone/landing-pages/build$"), "landing_page"),
    ("POST", _R(r"^/api/image/generate$"), "image"),
    ("POST", _R(r"^/api/vision/analyze$"), "vision"),
    ("POST", _R(r"^/api/research/deep$"), "deep_research"),
    ("POST", _R(r"^/api/forecast/(predict|scenario)$"), "forecast"),
    # The GET form runs the same model call as the POST.
    ("GET", _R(r"^/api/forecast/predict$"), "forecast"),
    ("POST", _R(r"^/api/voice/(transcribe|speak|synthesize)$"), "voice"),
    ("POST", _R(r"^/api/(chat/message|quick/task|agent/reason)$"), "chat"),
    ("POST", _R(r"^/api/automation/(rules|run|create-sequence)$"), "automation"),
    ("POST", _R(r"^/api/zone/leads/[^/]+/score$"), "lead_scoring"),
    ("POST", _R(r"^/api/(insights/(generate|briefing)|changes/snapshot)$"), "insights"),
    ("POST", _R(r"^/api/(strategy|intelligence|optimize|metrics|sentiment)/score$"), "scoring"),
    ("POST", _R(r"^/api/safety/check$"), "scoring"),
    ("POST", _R(r"^/api/google/(gemini|nlp|translate)/.+$"), "google_ai"),
    ("POST", _R(r"^/v1/chat/completions$"), "neural_api"),
    ("POST", _R(r"^/api/v1/neural/generate$"), "neural_api"),
]


def feature_for_route(method: str, path: str) -> Optional[str]:
    m = (method or "").upper()
    p = path.rstrip("/") or "/"
    for meth, pattern, feature in ROUTE_FEATURES:
        if meth == m and pattern.match(p):
            return feature
    return None


# ── Access state ────────────────────────────────────────────────────────────
@dataclass
class AccessState:
    user_id: str
    email: str = ""
    plan: str = "early_access"
    db_tier: str = "free_trial"
    active: bool = True
    reason: str = ""                       # why access is not active
    started_at: Optional[datetime] = None  # early access start
    expires_at: Optional[datetime] = None  # early access end
    is_admin: bool = False

    def window_start(self, window: str, now: datetime) -> datetime:
        """Start of the counting window for this plan + feature window."""
        if self.plan == "early_access":
            # one-per-output-type is over the WHOLE early-access period
            return self.started_at or (now - timedelta(days=plans.EARLY_ACCESS_DAYS))
        if window == "day":
            return now.replace(hour=0, minute=0, second=0, microsecond=0)
        return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    def public(self, now: Optional[datetime] = None) -> dict:
        now = now or _utcnow()
        seconds_left = None
        if self.plan == "early_access" and self.expires_at:
            seconds_left = max(int((self.expires_at - now).total_seconds()), 0)
        return {
            "plan": self.plan,
            "plan_label": plans.PLAN_LABELS.get(self.plan, self.plan),
            "active": self.active,
            "reason": self.reason or None,
            "expires_at": self.expires_at.isoformat() if self.expires_at else None,
            "seconds_left": seconds_left,
            "is_admin": self.is_admin,
        }


@dataclass
class Decision:
    allowed: bool
    status: int = 200
    body: dict = field(default_factory=dict)
    user_id: str = ""
    feature: str = ""
    reservation_id: Optional[str] = None
    plan: str = ""


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _parse_ts(value: Any) -> Optional[datetime]:
    if not value:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def admin_emails() -> set[str]:
    raw = os.getenv("MAA_ADMIN_EMAILS", "") or ""
    return {e.strip().lower() for e in raw.split(",") if e.strip()}


def is_admin_email(email: Optional[str]) -> bool:
    return bool(email) and email.strip().lower() in admin_emails()


# ── Profile (service-role) ──────────────────────────────────────────────────
_profile_cache: dict[str, tuple[float, dict]] = {}
PROFILE_TTL = 30.0
# Marker on a profile dict that could be neither read nor created (T39).
PROFILE_UNSAVED = "_unsaved"


def invalidate_profile(user_id: str) -> None:
    _profile_cache.pop(user_id, None)


async def _sb(method: str, path: str, **kw):
    from app.services.supabase_rest import sb_rest  # late import: test seam
    return await sb_rest(method, path, **kw)


async def ensure_profile(user_id: str, email: str = "") -> dict:
    """Return the caller's user_profiles row, creating it if it does not exist.

    The profile row used to be created only by the Brand DNA page — i.e. AFTER
    checkout — so the payment webhook, which looks the payer up in this table,
    could not find a customer who had just paid. The row now exists from the
    first authenticated request (and from signup, once the database trigger in
    migrations/017 is applied).
    """
    now = time.time()
    cached = _profile_cache.get(user_id)
    if cached and now - cached[0] < PROFILE_TTL:
        return cached[1]
    rows = await _sb("GET", "user_profiles",
                     params={"user_id": f"eq.{user_id}", "select": "*"})
    if rows:
        row = rows[0]
        if email and not row.get("email"):
            try:
                await _sb("PATCH", "user_profiles", params={"user_id": f"eq.{user_id}"},
                          json={"email": email}, prefer="return=minimal")
                row["email"] = email
            except Exception as e:  # noqa: BLE001
                logger.warning("[access] could not backfill profile email: %s", e)
    else:
        row = {"user_id": user_id, "email": email or None, "plan_tier": "free_trial"}
        try:
            created = await _sb("POST", "user_profiles", json=row,
                                params={"on_conflict": "user_id"},
                                prefer="resolution=ignore-duplicates,return=representation")
            if created:
                row = created[0]
            logger.info("[access] created profile for user=%s", user_id)
        except Exception as e:  # noqa: BLE001
            # Do not cache a row we failed to write: the next call retries.
            logger.error("[access] profile bootstrap failed for %s: %s", user_id, e)
            # T39: this row was never read from or written to the database, so
            # its account_status is unknown. The review gate must not treat it
            # as an approved account.
            return {**row, PROFILE_UNSAVED: True}
    _profile_cache[user_id] = (now, row)
    return row


def resolve_state(user: dict, profile: Optional[dict], now: Optional[datetime] = None) -> AccessState:
    """Pure: (verified user, profile row) -> access state. No I/O."""
    now = now or _utcnow()
    profile = profile or {}
    # Identity comes from the verified session only. The profile row's email is
    # writable by its owner, and an API key carries no verified email, so
    # neither may confer admin.
    email = (user.get("email") or "").strip().lower() if not user.get("api_key_id") else ""
    db_tier = (profile.get("plan_tier") or "free_trial").strip().lower()
    plan = plans.plan_for_db_tier(db_tier)
    state = AccessState(user_id=str(user.get("id")), email=email, plan=plan, db_tier=db_tier)

    if is_admin_email(email):
        state.is_admin = True
        state.plan = "enterprise"
        return state

    if plan != "early_access":
        return state

    # T03: an account held in review has not been given its workspace yet, so
    # its early-access clock has not started. The review gate (review_refusal)
    # keeps it on its account, onboarding and connection routes meanwhile.
    approved = _parse_ts(profile.get("approved_at"))
    if account_status(profile) in REVIEW_STATUSES and not approved:
        granted = _parse_ts(profile.get("access_expires_at"))
        state.expires_at = granted
        if granted and now >= granted:
            state.active, state.reason = False, "early_access_expired"
        elif not plans.early_access_enabled() and not granted:
            state.active, state.reason = False, "early_access_closed"
        return state

    # Early access runs from APPROVAL for an account that went through review
    # (T03), otherwise from SIGNUP. approved_at is a server-only column (the
    # migration 018 guard stops the browser writing it). The auth user's own
    # created_at is the source of truth for signup because nothing a client
    # can do changes it: a user is allowed to delete and re-create their own
    # profile row, and a clock read from that row could be reset that way.
    # Recreating the row clears approved_at, which can only move the clock
    # back to signup, never later. Accounts that were already active when
    # review mode arrived have no approved_at and keep their signup clock.
    started = (approved
               or _parse_ts(user.get("created_at"))
               or _parse_ts(profile.get("access_started_at"))
               or _parse_ts(profile.get("created_at")))
    if started is None:
        # No trustworthy start time: treat as expired rather than open-ended.
        state.active, state.reason = False, "early_access_expired"
        return state
    expires = _parse_ts(profile.get("access_expires_at")) or (
        started + timedelta(days=plans.EARLY_ACCESS_DAYS))
    state.started_at, state.expires_at = started, expires
    if now >= expires:
        state.active, state.reason = False, "early_access_expired"
    elif not plans.early_access_enabled() and not _parse_ts(profile.get("access_expires_at")):
        # The offer is closed; only accounts explicitly granted a window
        # (access_expires_at, a server-only column) keep it.
        state.active, state.reason = False, "early_access_closed"
    return state


# ── Usage store ─────────────────────────────────────────────────────────────
class UsageStoreUnavailable(Exception):
    pass


async def reserve_usage(user_id: str, feature: str, units: float, plan: str) -> str:
    try:
        rows = await _sb("POST", USAGE_TABLE,
                         json={"user_id": user_id, "feature_key": feature,
                               "units": units, "plan": plan},
                         prefer="return=representation")
        return str(rows[0]["id"])
    except Exception as e:  # noqa: BLE001
        raise UsageStoreUnavailable(str(e)) from e


async def release_usage(reservation_id: Optional[str]) -> None:
    """Give a reservation back (the endpoint failed, or the limit was hit)."""
    if not reservation_id:
        return
    try:
        await _sb("DELETE", USAGE_TABLE, params={"id": f"eq.{reservation_id}"},
                  prefer="return=minimal")
    except Exception as e:  # noqa: BLE001
        logger.warning("[access] could not release reservation %s: %s", reservation_id, e)


USAGE_PAGE = 1000
USAGE_MAX_PAGES = 100


async def usage_since(user_id: str, since: datetime) -> list[dict]:
    """Every usage row in the window, read page by page.

    The API server caps how many rows one request returns (1000 by default).
    A single request with a large `limit` silently returned only the first
    page, so a heavy account stopped being counted and never hit its budget.
    """
    rows: list[dict] = []
    try:
        for page in range(USAGE_MAX_PAGES):
            batch = await _sb("GET", USAGE_TABLE, params={
                "user_id": f"eq.{user_id}",
                "created_at": f"gte.{since.isoformat()}",
                "select": "id,feature_key,units,created_at",
                "order": "created_at.desc,id.desc",
                "limit": str(USAGE_PAGE),
                "offset": str(page * USAGE_PAGE),
            }) or []
            rows.extend(batch)
            if len(batch) < USAGE_PAGE:
                break
    except Exception as e:  # noqa: BLE001
        raise UsageStoreUnavailable(str(e)) from e
    return rows


def _sum(rows: list[dict], feature: Optional[str] = None, since: Optional[datetime] = None) -> tuple[int, float]:
    n, units = 0, 0.0
    for r in rows:
        if feature and r.get("feature_key") != feature:
            continue
        if since:
            ts = _parse_ts(r.get("created_at"))
            if ts and ts < since:
                continue
        n += 1
        units += float(r.get("units") or 0)
    return n, units


# ── Rate limiting (in-process sliding window) ───────────────────────────────
# One web process serves the API today. If that changes this must move to the
# shared cache (app/services/cache.py) — a per-process window would then allow
# N times the limit.
_rate: dict[str, deque] = defaultdict(deque)
RATE_WINDOW_SECS = 60.0


def rate_check(key: str, limit: int, now: Optional[float] = None) -> tuple[bool, int]:
    """Returns (allowed, retry_after_seconds)."""
    now = time.monotonic() if now is None else now
    if len(_rate) > 20000:
        # Idle keys are dropped so the table cannot grow without bound.
        for k in [k for k, v in _rate.items() if not v or now - v[-1] >= RATE_WINDOW_SECS]:
            del _rate[k]
    q = _rate[key]
    while q and now - q[0] >= RATE_WINDOW_SECS:
        q.popleft()
    if len(q) >= limit:
        return False, max(int(RATE_WINDOW_SECS - (now - q[0])) + 1, 1)
    q.append(now)
    return True, 0


def _rate_reset() -> None:   # test seam
    _rate.clear()


# ── The gate ────────────────────────────────────────────────────────────────
def _deny(status: int, error: str, state: AccessState, feature: str, **extra) -> Decision:
    body = {"error": error, "feature": feature,
            "feature_label": plans.FEATURES.get(feature, {}).get("label", feature),
            "current_plan": state.plan, "upgrade_url": "/upgrade", **extra}
    return Decision(False, status, {"detail": body}, user_id=state.user_id,
                    feature=feature, plan=state.plan)


async def authorize(user: dict, feature: str, now: Optional[datetime] = None) -> Decision:
    """Decide whether `user` may make one call to `feature`, and reserve it.

    Order matters: cheapest and most final checks first, the usage store last.
    """
    now = now or _utcnow()
    user_id = str(user.get("id"))
    try:
        profile = await ensure_profile(user_id, user.get("email") or "")
    except Exception as e:  # noqa: BLE001
        logger.error("[access] profile read failed for %s: %s", user_id, e)
        profile = None
    state = resolve_state(user, profile, now)

    if state.is_admin:
        return Decision(True, user_id=user_id, feature=feature, plan=state.plan)

    if not state.active:
        return _deny(402, state.reason or "access_expired", state, feature,
                     message=("Your 3-day early access has ended. Choose a plan to continue."
                              if state.reason == "early_access_expired"
                              else "Early access is closed. Choose a plan to continue."),
                     expires_at=state.expires_at.isoformat() if state.expires_at else None)

    limit = plans.feature_limit(state.plan, feature)
    if limit == 0:
        return _deny(403, "feature_not_in_plan", state, feature,
                     required_plan=plans.required_plan_for(feature),
                     message="This capability is not part of your plan.")

    ok, retry_after = rate_check(f"u:{user_id}", plans.RATE_PER_MINUTE.get(state.plan, 10))
    if not ok:
        return _deny(429, "rate_limited", state, feature, retry_after=retry_after,
                     message="Too many requests. Please retry shortly.")

    spec = plans.FEATURES[feature]
    units = float(spec["atu"])
    feature_since = state.window_start(spec["window"], now)
    budget_since = state.window_start("month", now)

    reservation_id = None
    try:
        reservation_id = await reserve_usage(user_id, feature, units, state.plan)
        rows = await usage_since(user_id, min(feature_since, budget_since))
    except UsageStoreUnavailable as e:
        # The call is not going ahead as a counted one: give the reservation
        # back, or an early-access account loses its single allowance to an outage.
        await release_usage(reservation_id)
        if state.plan == "early_access":
            logger.error("[access] usage store unavailable — DENYING early access "
                         "call (%s) for %s: %s", feature, user_id, e)
            return _deny(503, "metering_unavailable", state, feature,
                         message="Usage metering is temporarily unavailable. Please retry.")
        logger.error("[access] usage store unavailable — ALLOWING paid call (%s) "
                     "for %s unmetered: %s", feature, user_id, e)
        return Decision(True, user_id=user_id, feature=feature, plan=state.plan)

    used_calls, _ = _sum(rows, feature=feature, since=feature_since)
    if limit is not None and used_calls > limit:      # our own reservation is included
        await release_usage(reservation_id)
        early = state.plan == "early_access"
        return _deny(402, "early_access_limit" if early else "quota_exceeded",
                     state, feature, limit=limit, used=used_calls - 1,
                     window="early_access" if early else spec["window"],
                     required_plan=("growth" if early else _next_plan(state.plan)),
                     message=(f"Early access includes {limit} "
                              f"{spec['label'].lower()} generation"
                              f"{'' if limit == 1 else 's'}. Choose a plan to generate more."
                              if early else
                              f"You have used all {limit} {spec['label'].lower()} "
                              f"calls for this {spec['window']}."))

    budget = plans.ATU_BUDGET.get(state.plan)
    _, used_units = _sum(rows, since=budget_since)
    if budget is not None and used_units > budget:
        await release_usage(reservation_id)
        return _deny(402, "atu_budget_exceeded", state, feature, limit=budget,
                     used=round(used_units - units, 2),
                     required_plan=_next_plan(state.plan),
                     message="Your monthly AI budget is used up.")

    return Decision(True, user_id=user_id, feature=feature,
                    reservation_id=reservation_id, plan=state.plan)


def _next_plan(plan: str) -> Optional[str]:
    i = plans.plan_rank(plan)
    return plans.PLAN_ORDER[i + 1] if i + 1 < len(plans.PLAN_ORDER) else None


# ── What the UI renders from ────────────────────────────────────────────────
async def entitlements_for(user: dict, now: Optional[datetime] = None) -> dict:
    """Plan, access window, and per-feature limit/usage for GET /api/entitlements/me."""
    now = now or _utcnow()
    user_id = str(user.get("id"))
    profile = await ensure_profile(user_id, user.get("email") or "")
    state = resolve_state(user, profile, now)
    plan = state.plan

    rows: list[dict] = []
    metering_ok = True
    try:
        earliest = min(state.window_start("month", now), state.window_start("day", now))
        rows = await usage_since(user_id, earliest)
    except UsageStoreUnavailable:
        metering_ok = False

    features: dict[str, dict] = {}
    for key, spec in plans.FEATURES.items():
        limit = plans.feature_limit(plan, key)
        used, _ = _sum(rows, feature=key, since=state.window_start(spec["window"], now))
        enabled = state.active and limit != 0
        features[key] = {
            "enabled": enabled,
            "limit": limit,
            "used": used,
            "remaining": None if limit is None else max(limit - used, 0),
            "window": "early_access" if plan == "early_access" else spec["window"],
            "mode": "unlimited" if limit is None else "metered",
            "required_plan": None if enabled else plans.required_plan_for(key),
        }
    for cap, by_plan in plans.CAPABILITIES.items():
        on = bool(by_plan.get(plan)) and state.active
        features[cap] = {"enabled": on, "limit": None, "mode": "standard",
                         "required_plan": None if on else next(
                             (p for p in plans.PAID_PLANS if by_plan.get(p)), None)}
    for alias, target in plans.FEATURE_ALIASES.items():
        if target and target in features:
            features[alias] = features[target]

    budget = plans.ATU_BUDGET.get(plan)
    _, used_units = _sum(rows, since=state.window_start("month", now))
    features["atu_quota"] = {"enabled": state.active, "limit": budget, "mode": "metered"}

    return {
        "user_id": user_id,
        "tier": plan,                       # the frontend's existing field name
        "plan": plan,
        "access": state.public(now),
        "features": features,
        "resources": {k: v.get(plan) for k, v in plans.RESOURCE_LIMITS.items()},
        "atu": {"used_this_month": round(used_units, 2), "limit": budget},
        "metering_available": metering_ok,
        "is_admin": state.is_admin,
    }


async def require_resource(user: dict, resource: str, current: int) -> None:
    """Refuse to create one more of a counted resource (brands, active
    automations, integrations, ...) when the plan's limit is already reached.

    The limits were published on the pricing page and returned by the
    entitlements endpoint, but nothing enforced them.
    """
    from fastapi import HTTPException

    profile = await ensure_profile(str(user["id"]), user.get("email") or "")
    state = resolve_state(user, profile)
    limit = plans.RESOURCE_LIMITS.get(resource, {}).get(state.plan)
    if limit is None or current < limit:      # None = unlimited
        return
    raise HTTPException(status_code=403, detail={
        "error": "resource_limit", "resource": resource, "limit": limit,
        "current": current, "current_plan": state.plan,
        "required_plan": _next_plan(state.plan),
        "message": (f"Your plan includes {limit} {resource.replace('_', ' ')}. "
                    "Upgrade to add more."),
    })


# Routes that start connecting a third-party account.
_CONNECT_ROUTES = (
    ("GET", re.compile(r"^/api/oauth/([a-z0-9_-]+)/auth-url$")),
    ("POST", re.compile(r"^/api/integrations/api-key$")),
)


def connect_provider_for_route(method: str, path: str) -> Optional[str]:
    """The provider being connected, "" when it is in the request body, or
    None when this route does not connect anything."""
    for m, rx in _CONNECT_ROUTES:
        if m == method:
            hit = rx.match(path.rstrip("/") or "/")
            if hit:
                return hit.group(1) if hit.groups() else ""
    return None


async def connected_providers(user_id: str) -> Optional[set]:
    """Providers this user has connected, or None when that cannot be read."""
    out: set = set()
    try:
        for table in ("oauth_tokens", "integration_keys"):
            rows = await _sb("GET", table, params={"user_id": f"eq.{user_id}", "select": "provider"})
            out.update(r["provider"] for r in rows or [] if r.get("provider"))
    except Exception:  # noqa: BLE001
        return None
    return out


async def integration_gate(user: dict, provider: str) -> None:
    """Enforce the plan's integrations limit when a NEW provider is connected.
    Reconnecting one that is already connected is always allowed, and so is
    connecting when the count cannot be read (a limit must not become an outage)."""
    if not provider:
        # The provider is in the request body; the route calls this again with
        # it. Refusing here would block reconnecting an existing provider.
        return
    have = await connected_providers(str(user["id"]))
    if have is None or provider in have:
        return
    await require_resource(user, "integrations", len(have))


# ── Capabilities and account state on routes that are not metered ───────────
# Plan gating first covered only the model routes. CRM sync and WhatsApp are
# sold on specific plans, and an account whose early access has ended could
# still publish posts, sync a CRM and send WhatsApp messages.
CAPABILITY_ROUTES: tuple = (
    (_R(r"^/api/zone/crm/(connect|connect/initiate|connect/exchange|pull-deals)$"), "crm_sync"),
    (_R(r"^/api/whatsapp/send$"), "whatsapp"),
    (_R(r"^/api/zone/leads/[^/]+/whatsapp-reply$"), "whatsapp"),
)
# Writes that do work on the account's behalf: an active account is required.
ACTIVE_ONLY_ROUTES: tuple = (
    _R(r"^/api/posts(/.*)?$"),
    _R(r"^/api/integrations/commerce/connect$"),
    _R(r"^/api/automation/(rules|run)(/.*)?$"),
    _R(r"^/api/brands(/.*)?$"),
    _R(r"^/api/zone/(leads|deals|crm)(/.*)?$"),
)


def route_requirements(method: str, path: str) -> tuple[Optional[str], bool]:
    """(capability required, active account required) for this request."""
    if method in ("GET", "HEAD", "OPTIONS"):
        return None, False
    path = path.rstrip("/") or "/"
    for rx, cap in CAPABILITY_ROUTES:
        if rx.match(path):
            return cap, True
    # Public lead capture (a visitor submitting a form) is not the account acting.
    if path == "/api/zone/leads/submit":
        return None, False
    return None, any(rx.match(path) for rx in ACTIVE_ONLY_ROUTES)


async def check_requirements(user: dict, capability: Optional[str], need_active: bool) -> Optional[Decision]:
    """None when allowed, otherwise the refusal to return."""
    try:
        profile = await ensure_profile(str(user["id"]), user.get("email") or "")
    except Exception:  # noqa: BLE001
        return None                       # cannot read the plan: do not block a paying account
    state = resolve_state(user, profile)
    if state.is_admin:
        return None
    if need_active and not state.active:
        return _deny(402, state.reason or "access_expired", state, capability or "account",
                     message="Your early access has ended. Choose a plan to continue.")
    if capability and not plans.CAPABILITIES.get(capability, {}).get(state.plan, False):
        required = next((p for p in plans.PLAN_ORDER
                         if plans.CAPABILITIES.get(capability, {}).get(p)), None)
        return _deny(403, "feature_not_in_plan", state, capability, required_plan=required,
                     message="This capability is not part of your plan.")
    return None


# ── Review mode (T03) ───────────────────────────────────────────────────────
# A new account is `onboarding` until it finishes onboarding, then
# `pending_review` until the founder approves it. In both states it may call
# only its own account, onboarding and connection routes. Hiding screens in
# the browser is not enough, so this is enforced here, on every API request.
REVIEW_STATUSES = frozenset({"onboarding", "pending_review"})
REVIEW_ALLOWED_ROUTES: tuple = (
    # the account itself
    _R(r"^/api/account(/.*)?$"),
    _R(r"^/api/entitlements/(me|config)$"),
    _R(r"^/api/user/(delete-account|export-data|notification-prefs)$"),
    _R(r"^/api/payments/(checkout|change-plan)$"),
    # the onboarding steps (brand DNA, audience, SWOT, workspace build)
    _R(r"^/api/brand/(upload-logo|vision|analyze|analyze-parallel)$"),
    _R(r"^/api/audience/personas$"),
    _R(r"^/api/(swot|competitor)/analyze$"),
    _R(r"^/api/onboarding/build(/.*)?$"),
    # connecting the ecosystem
    _R(r"^/api/oauth/[a-z0-9_-]+/(auth-url|status|disconnect|assets)$"),
    _R(r"^/api/integrations/(api-key|commerce/connect|commerce/summary|commerce/[a-z0-9_-]+"
       r"|status/[a-z0-9_-]+|shopify/validate|woocommerce/validate)$"),
    _R(r"^/api/posts/platforms$"),
)


def account_status(profile: Optional[dict]) -> str:
    """The profile's review state. A row without the column (migration 018 not
    applied) is treated as active, so applying review mode never depends on it."""
    raw = (profile or {}).get("account_status")
    return str(raw).strip().lower() if raw else "active"


def review_route_allowed(path: str) -> bool:
    p = path.rstrip("/") or "/"
    if not (p.startswith("/api/") or p.startswith("/v1/")):
        return True               # pages, health checks, webhooks: not account API calls
    if p.startswith(("/api/webhooks/", "/api/payments/webhook")):
        return True
    return any(rx.match(p) for rx in REVIEW_ALLOWED_ROUTES)


REVIEW_RETRY_AFTER = 10


def _review_unavailable(user: dict) -> Decision:
    """503 for a product route when the account's review state is unknown."""
    return Decision(False, 503, {"detail": {
        "error": "account_status_unavailable",
        "retry_after": REVIEW_RETRY_AFTER,
        "message": "We could not check your account just now. Please try again in a moment."}},
        user_id=str(user.get("id")), feature="account")


async def review_refusal(user: dict, path: str) -> Optional[Decision]:
    """None when allowed; otherwise the 403 (held) or 503 (cannot check) to return."""
    if review_route_allowed(path):
        return None
    if is_admin_email(user.get("email")):
        return None               # MAA_ADMIN_EMAILS accounts are never held in review
    try:
        profile = await ensure_profile(str(user["id"]), user.get("email") or "")
    except Exception as e:  # noqa: BLE001
        # T39: the account's status could not be read. Refuse rather than let
        # an account that may be waiting for approval reach the product.
        logger.error("[access] review gate: profile read failed for %s: %s",
                     user.get("id"), type(e).__name__)
        return _review_unavailable(user)
    if profile.get(PROFILE_UNSAVED):
        return _review_unavailable(user)
    status = account_status(profile)
    if status not in REVIEW_STATUSES:
        return None
    if resolve_state(user, profile).is_admin:
        return None               # MAA_ADMIN_EMAILS accounts are never held in review
    message = ("We are building your workspace. You will receive an email within 24 hours."
               if status == "pending_review"
               else "Finish setting up your workspace to continue.")
    return Decision(False, 403, {"detail": {"error": "account_in_review",
                                            "account_status": status,
                                            "message": message}},
                    user_id=str(user.get("id")), feature="account")


async def plan_allows(user_id: str, capability: str) -> bool:
    """For background jobs: does this account's plan include the capability?"""
    try:
        rows = await _sb("GET", "user_profiles", params={
            "user_id": f"eq.{user_id}", "select": "plan_tier", "limit": "1"})
    except Exception:  # noqa: BLE001
        return False
    plan = plans.plan_for_db_tier((rows[0].get("plan_tier") if rows else None) or "free_trial")
    return bool(plans.CAPABILITIES.get(capability, {}).get(plan, False))
