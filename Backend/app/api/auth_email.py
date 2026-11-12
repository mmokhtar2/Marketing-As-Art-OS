"""Business-email policy routes (PLAN.md W2).

Every place an email can be set on an account is served here and passes
through `email_policy.enforce(<entry point>, ...)`:

  POST /api/auth/email-policy/check        public pre-check (form blur/submit, server actions)
  POST /api/auth/signup                    entry point "signup": creates the user only after the check
  POST /api/auth/magic-link                entry point "magic_link"
  POST /api/auth/email-change              entry point "email_change" (authenticated)
  POST /api/auth/invite                    entry point "invite" (authenticated)
  POST /api/auth/social-check              entry point "social_login" (authenticated, called by the OAuth callback)
  POST /api/auth/hooks/before-user-created Supabase "Before User Created" hook: the provider itself
                                           refuses to create a personal-address user on ANY path
  GET  /api/auth/email-status              grandfathered-user banner (EM7)

Existing users are never locked out: password login is untouched, and a
personal address that already has an account is allowed with a banner.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import logging
import os
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.core.auth import get_current_user
from app.services import email_policy

logger = logging.getLogger("maa.auth_email")
router = APIRouter()
NEW_ACCOUNT_WINDOW = timedelta(minutes=15)


def _supabase() -> tuple[str, str, str]:
    url = (os.getenv("NEXT_PUBLIC_SUPABASE_URL") or os.getenv("SUPABASE_URL") or "").rstrip("/")
    anon = os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY") or ""
    service = os.getenv("SUPABASE_SECRET_KEY") or os.getenv("SUPABASE_SERVICE_ROLE_KEY") or ""
    return url, anon, service


def _reject(e: email_policy.EmailNotAllowed) -> HTTPException:
    return HTTPException(status_code=422, detail={**e.decision.public(), "entry_point": e.entry_point})


def _unavailable(what: str, exc: Optional[Exception] = None) -> HTTPException:
    cid = uuid.uuid4().hex[:12]
    logger.error("[%s] %s failed: %s", cid, what, type(exc).__name__ if exc else "not configured")
    return HTTPException(status_code=503, detail={
        "message": "We couldn't complete that right now. Please try again.", "retry": True, "correlation_id": cid})


class CheckRequest(BaseModel):
    email: str
    entry_point: str = "signup"


@router.post("/api/auth/email-policy/check")
async def email_policy_check(req: CheckRequest):
    if req.entry_point not in email_policy.ENFORCED_ENTRY_POINTS:
        raise HTTPException(status_code=400, detail={"message": "Unknown entry point."})
    try:
        return email_policy.enforce(req.entry_point, req.email).public()
    except email_policy.EmailNotAllowed as e:
        raise _reject(e)


class SignupRequest(BaseModel):
    email: str
    password: str
    redirect_to: Optional[str] = None
    early_access: bool = False


@router.post("/api/auth/signup")
async def signup(req: SignupRequest):
    """EM1/EM2: a personal or disposable address is refused with 422 BEFORE
    anything is created: no account, no user row, no confirmation email."""
    try:
        decision = email_policy.enforce("signup", req.email)
    except email_policy.EmailNotAllowed as e:
        raise _reject(e)
    if len(req.password or "") < 8:
        raise HTTPException(status_code=422, detail={"message": "Password must be at least 8 characters."})
    url, anon, _ = _supabase()
    if not (url and anon):
        raise _unavailable("signup")
    body: dict = {"email": decision.normalized, "password": req.password}
    if req.early_access:
        body["data"] = {"early_access": True}
    params = {"redirect_to": req.redirect_to} if req.redirect_to else None
    try:
        async with httpx.AsyncClient(timeout=20) as c:
            r = await c.post(f"{url}/auth/v1/signup", params=params, json=body,
                             headers={"apikey": anon, "Content-Type": "application/json"})
    except httpx.HTTPError as exc:
        raise _unavailable("signup", exc)
    data = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
    if r.status_code >= 400:
        msg = str(data.get("msg") or data.get("error_description") or data.get("message") or "")
        if "already" in msg.lower() or "registered" in msg.lower():
            raise HTTPException(status_code=409, detail={
                "message": "This email is already registered. Please log in instead."})
        raise HTTPException(status_code=400, detail={"message": msg or "Sign-up could not be completed."})
    user = data.get("user") or data
    if isinstance(user, dict) and user.get("identities") == []:
        raise HTTPException(status_code=409, detail={"message": "This email is already registered. Please log in instead."})
    session = ({"access_token": data.get("access_token"), "refresh_token": data.get("refresh_token"),
                "expires_in": data.get("expires_in")} if data.get("access_token") else None)
    return {"status": "created", "user_id": (user or {}).get("id"), "email": decision.normalized,
            "needs_email_confirmation": session is None, "session": session}


class MagicLinkRequest(BaseModel):
    email: str
    redirect_to: Optional[str] = None


@router.post("/api/auth/magic-link")
async def magic_link(req: MagicLinkRequest):
    """A work address may sign up by link. A personal address is only ever
    sent a link for an account that ALREADY exists (create_user=false), so
    existing users are not locked out and no new personal account is created."""
    decision = email_policy.validate_business_email(req.email)
    if decision.reason == "invalid":
        raise HTTPException(status_code=422, detail=decision.public())
    url, anon, _ = _supabase()
    if not (url and anon):
        raise _unavailable("magic link")
    body = {"email": decision.normalized or req.email.strip().lower(), "create_user": bool(decision.allowed)}
    try:
        async with httpx.AsyncClient(timeout=20) as c:
            r = await c.post(f"{url}/auth/v1/otp", json=body,
                             params={"redirect_to": req.redirect_to} if req.redirect_to else None,
                             headers={"apikey": anon, "Content-Type": "application/json"})
    except httpx.HTTPError as exc:
        raise _unavailable("magic link", exc)
    if not decision.allowed and r.status_code >= 400:
        # no existing account for this personal address: same rule, same message
        raise HTTPException(status_code=422, detail={**decision.public(), "entry_point": "magic_link"})
    if r.status_code >= 400:
        raise HTTPException(status_code=400, detail={"message": "We couldn't send the sign-in link. Please try again."})
    return {"status": "sent"}


class EmailChangeRequest(BaseModel):
    new_email: str


@router.post("/api/auth/email-change")
async def email_change(req: EmailChangeRequest, request: Request, user: dict = Depends(get_current_user)):
    """The new address must be a work address, even for a grandfathered user."""
    try:
        decision = email_policy.enforce("email_change", req.new_email)
    except email_policy.EmailNotAllowed as e:
        raise _reject(e)
    url, anon, _ = _supabase()
    token = (request.headers.get("authorization") or "").split(" ", 1)[-1]
    if not (url and anon and token):
        raise _unavailable("email change")
    try:
        async with httpx.AsyncClient(timeout=20) as c:
            r = await c.put(f"{url}/auth/v1/user", json={"email": decision.normalized},
                            headers={"apikey": anon, "Authorization": f"Bearer {token}"})
    except httpx.HTTPError as exc:
        raise _unavailable("email change", exc)
    if r.status_code >= 400:
        raise HTTPException(status_code=400, detail={"message": "We couldn't change your email. Please try again."})
    return {"status": "confirmation_sent", "email": decision.normalized}


class InviteRequest(BaseModel):
    email: str


@router.post("/api/auth/invite")
async def invite(req: InviteRequest, user: dict = Depends(get_current_user)):
    """Team invitations do not exist in the product yet. The rule is enforced
    here so the first implementation cannot skip it: a personal address is
    refused; a work address gets an honest "not available yet"."""
    try:
        email_policy.enforce("invite", req.email)
    except email_policy.EmailNotAllowed as e:
        raise _reject(e)
    raise HTTPException(status_code=501, detail={"message": "Team invitations aren't available yet."})


def _is_new_account(user: dict) -> bool:
    raw = str(user.get("created_at") or "")
    try:
        created = datetime.fromisoformat(raw.replace("Z", "+00:00").replace(" ", "T", 1))
        if created.tzinfo is None:
            created = created.replace(tzinfo=timezone.utc)
    except ValueError:
        return False  # unknown age: treat as existing, never lock out
    return datetime.now(timezone.utc) - created < NEW_ACCOUNT_WINDOW


@router.post("/api/auth/social-check")
async def social_check(user: dict = Depends(get_current_user)):
    """EM6: called by the OAuth callback right after the code exchange. A
    Google Workspace / Microsoft 365 account on a company domain passes. A
    personal address passes only if the account already existed; a brand-new
    personal-address account is removed and rejected with the same message."""
    email = user.get("email") or ""
    existing = not _is_new_account(user)
    try:
        decision = email_policy.enforce("social_login", email, existing_user=existing)
    except email_policy.EmailNotAllowed as e:
        url, _, service = _supabase()
        removed = False
        if url and service and user.get("id"):
            try:
                async with httpx.AsyncClient(timeout=20) as c:
                    r = await c.delete(f"{url}/auth/v1/admin/users/{user['id']}",
                                       headers={"apikey": service, "Authorization": f"Bearer {service}"})
                removed = r.status_code < 300
            except httpx.HTTPError as exc:
                logger.error("social-check: could not remove rejected new account: %s", type(exc).__name__)
        logger.info("social login rejected for a new personal-address account (removed=%s)", removed)
        raise HTTPException(status_code=403, detail={**e.decision.public(), "entry_point": "social_login",
                                                     "account_removed": removed})
    return decision.public()


@router.get("/api/auth/email-status")
async def email_status(user: dict = Depends(get_current_user)):
    """EM7: an existing user with a personal address keeps full access and is
    shown a dismissible banner asking for a work email."""
    d = email_policy.validate_business_email(user.get("email") or "", existing_user=True)
    return {"personal_email": d.reason == "grandfathered_personal_email", "banner": d.banner}


def _verify_standard_webhook(secret: str, headers, body: bytes) -> bool:
    """Standard Webhooks signature (what Supabase Auth Hooks send)."""
    wid, ts, sig = (headers.get("webhook-id"), headers.get("webhook-timestamp"), headers.get("webhook-signature"))
    if not (wid and ts and sig):
        return False
    try:
        if abs(time.time() - int(ts)) > 300:
            return False
        key = base64.b64decode(secret.split(",")[-1].replace("whsec_", ""))
    except Exception:
        return False
    expected = base64.b64encode(hmac.new(key, f"{wid}.{ts}.".encode() + body, hashlib.sha256).digest()).decode()
    return any(hmac.compare_digest(expected, part.split(",", 1)[-1]) for part in sig.split())


@router.post("/api/auth/hooks/before-user-created")
async def before_user_created(request: Request):
    """Supabase Auth "Before User Created" HTTP hook. When this hook is
    enabled in the Supabase project, the auth provider itself refuses to
    create a user with a personal or disposable address, on every path
    (password signup, magic link, social login, invite, direct API call)."""
    secret = os.getenv("SUPABASE_AUTH_HOOK_SECRET", "")
    body = await request.body()
    if not secret or not _verify_standard_webhook(secret, request.headers, body):
        return JSONResponse(status_code=401, content={"error": {"http_code": 401, "message": "Unauthorized"}})
    try:
        payload = await request.json()
    except Exception:
        return JSONResponse(status_code=400, content={"error": {"http_code": 400, "message": "Bad request"}})
    email = ((payload or {}).get("user") or {}).get("email") or ""
    decision = email_policy.validate_business_email(email)
    if not decision.allowed:
        logger.info("before-user-created hook rejected %s (%s)", decision.domain or "an invalid address", decision.reason)
        return JSONResponse(status_code=403, content={"error": {"http_code": 403, "message": decision.message}})
    return {}
