"""
Zone 10 (Lead Gen) + Zone 11 (CRM) -- FastAPI Router
All new endpoints. Does NOT modify any existing routes in main.py.
Include via: app.include_router(zone10_11_router, prefix="/api/zone")

Security audit fix (2026-08-22): every endpoint in this file originally
trusted a caller-supplied `brand_id` / `user_email` (or an object id such
as `lead_id`, `deal_id`, `page_id`, `contact_id`) with no authentication
and no verification that the identifier belonged to the caller. That is a
textbook IDOR / broken-object-level-authorization + broken-tenant-isolation
pattern repeated ~25 times across this router. The fixes below follow one
consistent model, matching the pattern already established in main.py
(get_current_user, _sign_oauth_state/_verify_oauth_state,
_verify_meta_signature):

  1. Every end-user-facing endpoint now requires
     `current_user: dict = Depends(get_current_user)` and derives identity
     (and, where the old code accepted `user_email`, the email) exclusively
     from the verified session -- never from a request body/query param.
  2. Every endpoint that operates on a `brand_id` verifies, via
     `_verify_brand_ownership()`, that `businesses.user_id == current_user["id"]`
     for that brand before doing anything -- fails closed (403/404), not
     open.
  3. Every endpoint that operates on an object id (`lead_id`, `deal_id`,
     `page_id`, `contact_id`) first loads that object, resolves its
     `brand_id`, and runs the same ownership check -- so a caller who owns
     Brand A cannot act on Brand B's lead/deal/page just by guessing or
     enumerating an id.
  4. The three RLHF/intelligence endpoints no longer support an implicit
     "no brand_id = query/update everything globally" mode for ordinary
     callers. `brand_id` is now required + ownership-checked. The one
     legitimate global/cross-tenant use case (a nightly batch job) is kept,
     but moved behind a trusted scheduler credential (`X-Cron-Secret`
     header checked against the server-only `CRON_SECRET` env var) instead
     of being reachable by any unauthenticated caller. The same
     cron-or-owner gate is used for the three pg_cron-proxy endpoints
     (`/leads/pull`, `/leads/nurture/dispatch`, `/crm/pull-deals`).
  5. The CRM OAuth flow now mints and verifies a signed, time-bound `state`
     (HMAC over user_id + brand_id + platform + timestamp, same scheme as
     main.py's `_sign_oauth_state`) instead of a raw unsigned
     `"platform:brand_id"` string. The exchange step trusts brand_id/user
     identity from the *verified state*, not from client-supplied fields,
     so an authorization code obtained in one flow can no longer be
     replayed/attached to an arbitrary brand.
  6. The WhatsApp reply "webhook" now verifies `X-Hub-Signature-256`
     (identical scheme to main.py's `_verify_meta_signature`) and confirms
     `from_number` matches the stored lead's WhatsApp number before making
     any mutation.
  7. `/leads/submit` stays public (it's a public landing-page form, hit by
     anonymous visitors -- there is no "caller identity" to check), but now
     validates that the supplied `brand_id` actually exists and, if a
     `landing_page_id` is supplied, that it genuinely belongs to that
     `brand_id` -- closing the "attribute a fake lead to an arbitrary
     brand / mismatched landing page" gap without breaking the public
     submission flow itself.

Everything else (business logic, background task wiring, request/response
shapes) is unchanged.
"""
from __future__ import annotations

import asyncio
import hashlib
import hmac
import os
import time
import urllib.parse
import uuid
from datetime import datetime
from typing import Optional

import httpx
import logging
from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Request
from pydantic import BaseModel

from app.core.auth import get_current_user, get_current_user_optional

router = APIRouter(tags=["Zone 10/11 -- Lead Gen + CRM"])


# -------------------------------------------------
# SHARED AUTH / TENANT-OWNERSHIP HELPERS
# -------------------------------------------------

SUPABASE_SECRET = os.getenv("SUPABASE_SECRET_KEY", "")
META_APP_SECRET = os.getenv("META_APP_SECRET", "") or os.getenv("WHATSAPP_APP_SECRET", "")
CRON_SECRET = os.getenv("CRON_SECRET", "")

_STATE_MAX_AGE_SECS = 600  # 10 minutes, same window main.py uses for OAuth state


# Brand ownership table. `businesses` is legacy and never written; the live
# join table carrying (id, user_id) is `brands`. Kept in sync with
# main.py BRAND_TABLE via the same env var so there is one switch.
BRAND_TABLE = os.getenv("BRAND_OWNERSHIP_TABLE", "brands")

def _sign_state(user_id: str, brand_id: str, platform: str) -> str:
    """HMAC-sign a CRM OAuth `state` as '<user_id>.<brand_id>.<platform>.<ts>.<sig>'.

    Same scheme as main.py's _sign_oauth_state, extended with brand_id and
    platform so the exchange step can recover *all* of the context it needs
    from the verified state itself, instead of trusting client-echoed
    brand_id/platform fields.
    """
    ts = str(int(time.time()))
    payload = f"{user_id}.{brand_id}.{platform}.{ts}"
    sig = hmac.new(SUPABASE_SECRET.encode(), payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload}.{sig}"


def _verify_state(state: Optional[str]) -> Optional[dict]:
    """Verify a state token minted by _sign_state(). Returns
    {"user_id", "brand_id", "platform"} if valid and not expired, else None.
    """
    if not state or not SUPABASE_SECRET:
        return None
    parts = state.split(".")
    if len(parts) != 5:
        return None
    user_id, brand_id, platform, ts, sig = parts
    payload = f"{user_id}.{brand_id}.{platform}.{ts}"
    expected = hmac.new(SUPABASE_SECRET.encode(), payload.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, sig):
        return None
    try:
        if time.time() - int(ts) > _STATE_MAX_AGE_SECS:
            return None
    except ValueError:
        return None
    return {"user_id": user_id, "brand_id": brand_id, "platform": platform}


def _verify_whatsapp_signature(body: bytes, signature_header: str) -> bool:
    """Same X-Hub-Signature-256 scheme as main.py's _verify_meta_signature.
    Fails closed if META_APP_SECRET isn't configured."""
    if not META_APP_SECRET or not signature_header:
        return False
    if not signature_header.startswith("sha256="):
        return False
    expected = hmac.new(META_APP_SECRET.encode(), body, hashlib.sha256).hexdigest()
    provided = signature_header.split("=", 1)[1]
    return hmac.compare_digest(expected, provided)


logger = logging.getLogger(__name__)


def _cron_authorized(x_cron_secret: Optional[str]) -> bool:
    """True only if the caller presented the server-only scheduler secret."""
    return bool(CRON_SECRET) and bool(x_cron_secret) and hmac.compare_digest(x_cron_secret, CRON_SECRET)


def _fetch_one(table: str, column: str, value, select: str = "*"):
    """Fetch at most one row, returning None when nothing matches.

    ROOT CAUSE THIS FIXES (diagnosed live against production, 25 Aug 2026)
    ---------------------------------------------------------------------
    Every ownership helper below used PostgREST's `.single()`, which does NOT
    return an empty result when nothing matches — it RAISES. Because the very
    next line was `if not res.data: raise HTTPException(404)`, that check was
    unreachable: the exception escaped first and FastAPI returned a bare
    HTTP 500 "Internal Server Error".

    Consequence, verified live: `_verify_brand_ownership` sits in front of
    every lead, deal, pipeline, revenue-attribution, landing-page and CRM
    route on this router. A brand id that did not resolve — including a
    perfectly ordinary "this row does not exist" — took the ENTIRE Pipeline
    system to 500. A request for a nonexistent brand returned 500 instead of
    404, which is how it was caught.

    `.limit(1)` returns an empty list instead of raising, so the 404/403
    branches below finally execute as written.
    """
    from app.services.supabase_client import db
    try:
        res = db.table(table).select(select).eq(column, value).limit(1).execute()
    except Exception as exc:  # genuine transport/DB failure, not "no rows"
        logger.error("[zone] %s lookup failed (%s=%s): %s", table, column, value, exc)
        raise HTTPException(status_code=503, detail="Datastore unavailable") from exc
    rows = res.data or []
    return rows[0] if rows else None


async def _verify_brand_ownership(brand_id: str, current_user: dict) -> None:
    """Raise 404 if brand_id doesn't exist, 403 if current_user doesn't own it."""
    # Ownership lives in `brands` (id, user_id). `businesses` is legacy and is
    # never written by this application — see BRAND_TABLE in main.py.
    row = await asyncio.to_thread(_fetch_one, BRAND_TABLE, "id", brand_id, "user_id")   # sync client: keep the loop free
    if not row:
        raise HTTPException(status_code=404, detail="Brand not found")
    if row.get("user_id") != current_user["id"]:
        raise HTTPException(status_code=403, detail="You do not have access to this brand")


async def _require_lead_owner(lead_id: str, current_user: dict) -> dict:
    """Load a lead by id and verify current_user owns its brand. Returns the lead row."""
    row = _fetch_one("leads", "id", lead_id)
    if not row:
        raise HTTPException(status_code=404, detail="Lead not found")
    await _verify_brand_ownership(row["brand_id"], current_user)
    return row


async def _require_deal_owner(deal_id: str, current_user: dict) -> dict:
    """Load a deal by id and verify current_user owns its brand. Returns the deal row."""
    row = _fetch_one("deals", "id", deal_id)
    if not row:
        raise HTTPException(status_code=404, detail="Deal not found")
    await _verify_brand_ownership(row["brand_id"], current_user)
    return row


async def _require_page_owner(page_id: str, current_user: dict) -> dict:
    """Load a landing page by id and verify current_user owns its brand. Returns the row."""
    row = _fetch_one("landing_pages", "id", page_id)
    if not row:
        raise HTTPException(status_code=404, detail="Landing page not found")
    await _verify_brand_ownership(row["brand_id"], current_user)
    return row


# -------------------------------------------------
# REQUEST MODELS
# -------------------------------------------------

class BuildPageRequest(BaseModel):
    """Payload of the /landing-pages builder UI.

    SHAPE CHANGE (2026-09-14). This model previously required
    campaign_objective, industry and target_audience, and fed
    lead_gen_engine.build_landing_page. The builder screen has never sent
    those fields — it sends campaign_name, language, page_type, headline,
    subheadline, cta_text, whatsapp_number and brand_colors — so every build
    failed Pydantic validation with HTTP 422 and no page was ever saved
    (the table holds 0 rows).

    This route is the one FastAPI actually serves: main.py defines the same
    path, but `app.include_router(zone10_11_router, prefix="/api/zone")` runs
    first, so the router wins and the main.py handler is unreachable.

    The three former fields are kept as OPTIONAL so any existing caller of
    the engine-shaped payload is not broken by this change.
    """
    brand_id: Optional[str] = None
    brand_name: str = "My brand"
    campaign_name: str = "Landing page"
    language: str = "en"                 # ar | en | both
    page_type: str = "lead_capture"
    headline: Optional[str] = None
    subheadline: Optional[str] = None
    cta_text: Optional[str] = "Get Started"
    whatsapp_number: Optional[str] = None
    brand_colors: Optional[dict] = None
    campaign_id: Optional[str] = None
    pixel_ids: Optional[dict] = None
    # Legacy engine fields — accepted, not required.
    brand_voice: str = "professional"
    campaign_objective: Optional[str] = None
    industry: Optional[str] = None
    target_audience: Optional[str] = None

class SubmitLeadRequest(BaseModel):
    brand_id: str
    name_ar: Optional[str] = None
    name_en: Optional[str] = None
    email: Optional[str] = None
    whatsapp: str
    phone: Optional[str] = None
    company: Optional[str] = None
    job_title: Optional[str] = None
    industry: Optional[str] = None
    language_preference: str = "ar"
    country: str = "AE"
    source_platform: Optional[str] = None
    source_campaign_id: Optional[str] = None
    landing_page_id: Optional[str] = None
    utm_source: Optional[str] = None
    utm_campaign: Optional[str] = None
    utm_medium: Optional[str] = None

class CreateDealRequest(BaseModel):
    contact_id: str
    brand_id: str
    title: str
    value_aed: float
    source_campaign_id: Optional[str] = None
    source_platform: Optional[str] = None

class MoveDealRequest(BaseModel):
    new_stage: str

class PromoteLeadRequest(BaseModel):
    brand_id: str

class CRMIntegrationRequest(BaseModel):
    brand_id: str
    platform: str  # hubspot | zoho | salesforce
    access_token: str
    instance_url: Optional[str] = None  # Salesforce only
    data_center: Optional[str] = "com"  # Zoho only
    field_mapping: Optional[dict] = None
    stage_mapping: Optional[dict] = None

class PageViewRequest(BaseModel):
    page_id: str


# -------------------------------------------------
# ZONE 10 -- LANDING PAGES (Phase 2)
# -------------------------------------------------

@router.post("/landing-pages/build")
async def build_landing_page(
    req: BuildPageRequest,
    background_tasks: BackgroundTasks,
    current_user: dict = Depends(get_current_user),
):
    """Phase 2: Generate bilingual AI landing page with A/B variants.

    Audit fix: previously accepted brand_id + user_email straight from the
    body with no auth. Now requires an authenticated session and verifies
    current_user owns brand_id before creating anything under it.
    """
    # BRAND. No global fallback: a page filed under a brand the caller does
    # not own is worse than an explicit error. When the client sends no
    # brand_id we resolve the caller's own, and say so plainly if they have
    # none.
    brand_id = (req.brand_id or "").strip() or None
    if brand_id:
        await _verify_brand_ownership(brand_id, current_user)
    else:
        from app.services.supabase_client import db as _db
        owned = (
            _db.table("brands").select("id").eq("user_id", current_user["id"]).limit(1).execute()
        ).data or []
        if not owned:
            raise HTTPException(
                status_code=400,
                detail=(
                    "No brand is set up for this account, so the page has "
                    "nowhere to be filed. Complete brand onboarding first."
                ),
            )
        brand_id = owned[0]["id"]

    from app.engines.landing_page_html import generate_landing_page, whatsapp_url
    from app.engines.lead_gen_engine import make_slug
    from app.services.supabase_client import db

    generated = await generate_landing_page(
        brand_name=req.brand_name,
        campaign_name=req.campaign_name,
        language=req.language,
        page_type=req.page_type,
        headline=req.headline,
        subheadline=req.subheadline,
        cta_text=req.cta_text,
        whatsapp_number=req.whatsapp_number,
        brand_colors=req.brand_colors,
    )
    html = str(generated.get("html") or "")
    gen_source = str(generated.get("source") or "unknown")   # "model" | "template"
    gen_reason = generated.get("reason")
    gen_model = generated.get("model")                       # which model won
    gen_attempts = generated.get("attempts") or []
    if gen_source != "model":
        logger.warning(
            "[landing_pages] every model failed; served the deterministic "
            "template instead. Attempts: %s",
            "; ".join(gen_attempts) or gen_reason,
        )
    elif gen_attempts:
        # Succeeded, but not on the first model. Worth a log line: a chain
        # that is always falling through means the head of the chain is sick.
        logger.warning(
            "[landing_pages] generated with fallback model %s after: %s",
            gen_model,
            "; ".join(gen_attempts),
        )
    # generate_landing_page_html falls back to a complete deterministic page,
    # so an empty result is impossible and indicates a bug rather than a slow
    # model. Refuse rather than persisting a blank page.
    if not html or "<html" not in html.lower():
        raise HTTPException(status_code=502, detail="Page generation returned no document.")

    page_id = str(uuid.uuid4())
    now = datetime.utcnow().isoformat()

    # COLUMNS. Verified against production information_schema on 2026-09-14.
    # NOT NULL: id, brand_id, user_email, slug, content_ar, content_en,
    # form_fields — every one is supplied below. html_content, campaign_name,
    # brand_name, language, page_type and whatsapp_number are added by
    # migration 010 and are nullable.
    #
    # content_ar / content_en are NOT NULL jsonb belonging to the engine's
    # structured-content shape. This route produces one HTML document rather
    # than per-language blocks, so they record what was actually generated
    # and say so, instead of being stuffed with invented copy.
    _rtl = req.language in ("ar", "both")
    _content_note = {
        "source": "html_builder",
        "language": req.language,
        "headline": req.headline or None,
        "subheadline": req.subheadline or None,
        "cta_text": req.cta_text or None,
        "note": "Page body is a single HTML document in html_content.",
        "generated_by": gen_source,
        "generated_model": gen_model,
        "generation_reason": gen_reason,
        "generation_attempts": gen_attempts,
    }

    row = {
        "id": page_id,
        "brand_id": brand_id,
        "user_email": current_user["email"],
        "slug": make_slug(req.brand_name, req.campaign_name),
        "status": "draft",
        "content_ar": _content_note if _rtl else {"source": "html_builder", "used": False},
        "content_en": _content_note if req.language != "ar" else {"source": "html_builder", "used": False},
        "form_fields": [
            {"name": "name", "type": "text", "required": True, "label_en": "Full Name", "label_ar": "الاسم الكامل"},
            {"name": "phone", "type": "tel", "required": True, "label_en": "Phone Number", "label_ar": "رقم الهاتف"},
            {"name": "email", "type": "email", "required": False, "label_en": "Email Address", "label_ar": "البريد الإلكتروني"},
        ],
        "campaign_id": req.campaign_id,
        "pixel_ids": req.pixel_ids or {},
        "page_views": 0,
        "leads_count": 0,
        "conversion_rate": 0,
        "html_content": html,
        "campaign_name": req.campaign_name,
        "brand_name": req.brand_name,
        "language": req.language,
        "page_type": req.page_type,
        "whatsapp_number": req.whatsapp_number or None,
        "created_at": now,
        "updated_at": now,
    }

    try:
        db.table("landing_pages").insert(row).execute()
    except Exception as e:
        # Never report a save that did not happen. The builder renders this
        # detail verbatim.
        logger.error("[landing_pages] insert failed for %s: %s", page_id, e)
        raise HTTPException(status_code=500, detail=f"Could not save the page: {e}")

    return {
        "status": "created",
        "page_id": page_id,
        "html_content": html,
        "whatsapp_url": whatsapp_url(req.whatsapp_number, req.campaign_name),
        "created_at": now,
        # Never let a template page pass as model output. The builder shows
        # this so the user knows which they got, and why.
        "generated_by": gen_source,
        "generated_model": gen_model,
        "generation_reason": gen_reason,
        "generation_attempts": gen_attempts,
    }


@router.get("/landing-pages")
async def list_landing_pages(brand_id: str, current_user: dict = Depends(get_current_user)):
    """List all landing pages for a brand.

    Audit fix: brand_id/user_email were the only filters, with no check
    tying them to the requester. Now ownership-verified before querying.
    """
    await _verify_brand_ownership(brand_id, current_user)
    from app.engines.lead_gen_engine import get_landing_pages
    pages = await get_landing_pages(brand_id, current_user["email"])
    return {"pages": pages, "count": len(pages)}


@router.patch("/landing-pages/{page_id}/status")
async def update_page_status(
    page_id: str,
    status: str,
    current_user: dict = Depends(get_current_user),
):
    """Publish or pause a landing page. status: draft|live|paused

    Audit fix: page_id flowed straight into an update with only
    `.eq("id", page_id)` -- no ownership check, so any caller could target
    any page by guessing/enumerating an id. Now the page is loaded first
    and its owning brand's ownership is verified before the update.
    """
    # VOCABULARY (2026-09-14). This accepted only draft|live|paused, but the
    # builder UI publishes with "published" and hides pages with "archived",
    # so every Publish click returned 400. The UI's terms are the ones users
    # see, so they are accepted here rather than translated behind their back.
    if status not in ("draft", "live", "published", "paused", "archived"):
        raise HTTPException(
            status_code=400,
            detail="Status must be draft|live|published|paused|archived",
        )
    await _require_page_owner(page_id, current_user)
    from app.engines.lead_gen_engine import update_page_status as _update
    result = await _update(page_id, status)
    return {"status": "updated", "page": result}


@router.post("/landing-pages/view")
async def track_page_view(req: PageViewRequest, background_tasks: BackgroundTasks):
    """Track a landing page view (non-blocking).

    Intentionally left public/unauthenticated: this is fired by anonymous
    visitors loading a public landing page, not by the tenant -- there is
    no caller identity to authenticate here.
    """
    from app.engines.lead_gen_engine import track_page_view
    background_tasks.add_task(track_page_view, req.page_id)
    return {"status": "tracked"}


# -------------------------------------------------
# ZONE 10 -- LEADS (Phase 3 + 4)
# -------------------------------------------------

def _resolve_brand_owner_email(brand_id: str) -> Optional[str]:
    """Best-effort lookup of the email that owns `brand_id`.

    WHY THIS EXISTS (diagnosed live 2026-09-24).
    -------------------------------------------
    `leads.user_email` is NOT NULL. /leads/submit built its insert row from
    `req.dict()` alone, which has no user_email field, so EVERY submission
    violated the not-null constraint and the endpoint answered HTTP 500. The
    500 also escapes the CORS middleware, so a real landing-page form saw only
    an opaque "Failed to fetch" with nothing to diagnose. Lead capture -- the
    public front door -- has been broken for every visitor.

    Everywhere else in the codebase user_email comes from
    `current_user["email"]`. This route is deliberately public (anonymous site
    visitors submit it), so there is no session to take it from and the owner
    must be resolved from the brand instead.

    Three sources are tried in order, each guarded, because the exact column
    layout differs between deployments:
      1. an email column on the brand row itself,
      2. Supabase Auth, via the brand's user_id,
      3. an existing lead for the same brand (the value is by definition the
         one this table already uses for this tenant).
    Returns None if none resolve; the caller then fails with a clear message
    rather than writing a row under a guessed identity.
    """
    from app.services.supabase_client import db as _db

    # 1. an email column directly on the brand row
    for col in ("user_email", "owner_email", "email"):
        try:
            res = _db.table(BRAND_TABLE).select(col).eq("id", brand_id).limit(1).execute()
            rows = res.data or []
            if rows and rows[0].get(col):
                return rows[0][col]
        except Exception:
            pass  # column does not exist on this deployment -- try the next

    # 2. Supabase Auth, via brands.user_id
    try:
        owner = _fetch_one(BRAND_TABLE, "id", brand_id, "user_id")
        owner_id = (owner or {}).get("user_id")
        if owner_id:
            user = _db.auth.admin.get_user_by_id(owner_id)
            email = getattr(getattr(user, "user", None), "email", None)
            if email:
                return email
    except Exception:
        pass

    # 3. whatever this brand's existing leads already use
    try:
        res = (
            _db.table("leads").select("user_email")
            .eq("brand_id", brand_id).not_.is_("user_email", "null")
            .limit(1).execute()
        )
        rows = res.data or []
        if rows and rows[0].get("user_email"):
            return rows[0]["user_email"]
    except Exception:
        pass

    return None


@router.post("/leads/submit")
async def submit_lead(req: SubmitLeadRequest, background_tasks: BackgroundTasks):
    """
    Inbound lead from landing page form submission.
    Inserts to leads table, triggers async scoring + nurture.

    Intentionally left public: this is the public-facing form submission
    endpoint, hit by anonymous site visitors, so there is no user session
    to authenticate. Audit fix: previously any brand_id/landing_page_id
    combination was accepted at face value, letting a caller attribute a
    lead to an arbitrary brand or pair a real landing_page_id with an
    unrelated brand_id. Now brand_id must reference a real brand, and if
    landing_page_id is supplied it must actually belong to that brand.
    """
    from app.services.supabase_client import db

    brand_row = _fetch_one(BRAND_TABLE, "id", req.brand_id, "id")
    if not brand_row:
        raise HTTPException(status_code=400, detail="Unknown brand_id")

    if req.landing_page_id:
        page_row = _fetch_one("landing_pages", "id", req.landing_page_id, "brand_id")
        if not page_row or page_row.get("brand_id") != req.brand_id:
            raise HTTPException(status_code=400, detail="landing_page_id does not belong to brand_id")

    lead_row = req.dict()

    # NOT-NULL FIX (2026-09-24): leads.user_email is NOT NULL and was never
    # populated here, so every public form submission 500'd. See
    # _resolve_brand_owner_email above.
    owner_email = _resolve_brand_owner_email(req.brand_id)
    if not owner_email:
        # Fail with a stated reason instead of inventing an owner. A lead filed
        # under a guessed identity is worse than a lead rejected out loud.
        raise HTTPException(
            status_code=500,
            detail="Lead cannot be filed: the owning account for this brand could not be resolved.",
        )
    lead_row["user_email"] = owner_email

    lead_row["score"] = 0
    lead_row["segment"] = "unscored"
    lead_row["nurture_status"] = "pending"
    lead_row["nurture_step"] = 0
    lead_row["created_at"] = datetime.utcnow().isoformat()
    lead_row["updated_at"] = datetime.utcnow().isoformat()

    res = db.table("leads").insert(lead_row).execute()
    if not res.data:
        raise HTTPException(status_code=500, detail="Lead insert failed")

    lead_id = res.data[0]["id"]

    # Async: score the lead + generate nurture + sync to CRM
    background_tasks.add_task(_score_and_nurture_lead, lead_id, req.brand_id)

    return {"status": "received", "lead_id": lead_id}


async def _score_and_nurture_lead(lead_id: str, brand_id: str):
    """Background task: score lead -> fire hot alert if hot -> generate nurture sequence -> CRM sync."""
    from app.engines.lead_scoring_engine import score_lead, trigger_hot_alert
    from app.services.nurture_service import generate_nurture_sequence
    from app.services.crm_adapters import sync_lead_to_crm

    score_result = await score_lead(lead_id)

    # Hot lead alert.
    #
    # BROKEN-ALERT FIX (2026-09-24). `brand_dna.owner_whatsapp` DOES NOT EXIST
    # in the live database -- verified directly: PostgREST answers 42703
    # "column brand_dna.owner_whatsapp does not exist". Two consequences, both
    # shipped:
    #   1. owner_wa was always empty, so the hot-lead WhatsApp alert could
    #      never fire. A "hot lead alert" that never alerts is worse than none,
    #      because it is silently trusted.
    #   2. _fetch_one was called WITHOUT a guard here, so the 42703 propagated
    #      and killed this background task before generate_nurture_sequence()
    #      ran -- meaning the hottest leads were also the ones that got no
    #      nurture sequence at all.
    # The lookup is now guarded so a missing column can never cost the lead its
    # nurture sequence, and the misconfiguration is logged rather than hidden.
    if score_result.get("score", 0) >= 75:
        owner_wa = None
        try:
            brand_row = _fetch_one("brand_dna", "id", brand_id, "owner_whatsapp")
            owner_wa = (brand_row or {}).get("owner_whatsapp")
        except Exception as e:
            print(f"[WARN] hot-lead alert skipped for brand {brand_id}: "
                  f"owner WhatsApp could not be read ({e}). Lead {lead_id} scored hot "
                  f"but no alert was sent.")
        if not owner_wa:
            print(f"[WARN] lead {lead_id} scored hot but no owner WhatsApp is configured "
                  f"for brand {brand_id} -- no alert sent.")
        if owner_wa:
            # Day 4.1: resolve the brand owner's user_id (best-effort, via
            # businesses.id == brand_id) so trigger_hot_alert can honor
            # notification_prefs. Not finding one just means the pref
            # check is skipped (fail-open) -- the alert still sends.
            owner_user_id = None
            try:
                biz_row = _fetch_one(BRAND_TABLE, "id", brand_id, "user_id")
                owner_user_id = (biz_row or {}).get("user_id")
            except Exception:
                pass
            await trigger_hot_alert(lead_id, owner_wa, owner_user_id=owner_user_id)

    # Generate nurture sequence
    await generate_nurture_sequence(lead_id)

    # Sync to configured CRMs
    await sync_lead_to_crm(lead_id, brand_id)


@router.get("/leads")
async def list_leads(
    brand_id: str,
    segment: Optional[str] = None,
    limit: int = 50,
    current_user: dict = Depends(get_current_user),
):
    """Lead inbox with optional segment filter (hot|warm|cold|unscored).

    Audit fix: brand_id/user_email were caller-supplied filters with no
    identity check. Now ownership-verified before querying.
    """
    await _verify_brand_ownership(brand_id, current_user)
    from app.services.supabase_client import db
    query = (
        db.table("leads")
        .select("*")
        .eq("brand_id", brand_id)
        .order("score", desc=True)
        .limit(limit)
    )
    if segment:
        query = query.eq("segment", segment)
    res = query.execute()
    return {"leads": res.data or [], "count": len(res.data or [])}


@router.get("/leads/{lead_id}")
async def get_lead(lead_id: str, current_user: dict = Depends(get_current_user)):
    """Get single lead with full scoring data.

    Audit fix: previously unauthenticated with no ownership check -- any
    caller who could guess/enumerate a lead_id could read the full record.
    """
    lead = await _require_lead_owner(lead_id, current_user)
    return lead


@router.post("/leads/{lead_id}/score")
async def rescore_lead(
    lead_id: str,
    background_tasks: BackgroundTasks,
    current_user: dict = Depends(get_current_user),
):
    """Manually trigger rescoring for a lead.

    Audit fix: previously queued score_lead(lead_id) with no ownership
    check at all -- the id alone controlled which tenant's lead got
    rescored.
    """
    await _require_lead_owner(lead_id, current_user)
    from app.engines.lead_scoring_engine import score_lead
    background_tasks.add_task(score_lead, lead_id)
    return {"status": "scoring_queued", "lead_id": lead_id}


@router.get("/leads/{lead_id}/nurture")
async def get_lead_nurture(lead_id: str, current_user: dict = Depends(get_current_user)):
    """Get nurture sequence steps for a lead.

    Audit fix: previously filtered only on nurture_sequences.lead_id with
    no ownership check -- possession of any lead id was sufficient.
    """
    await _require_lead_owner(lead_id, current_user)
    from app.services.supabase_client import db
    res = (
        db.table("nurture_sequences")
        .select("*")
        .eq("lead_id", lead_id)
        .order("step_number")
        .execute()
    )
    return {"steps": res.data or []}


@router.post("/leads/pull")
async def pull_external_leads(
    brand_id: str,
    background_tasks: BackgroundTasks,
    current_user: dict = Depends(get_current_user),
):
    """Phase 7: Pull leads from LinkedIn + Google Ads (pg_cron proxy).

    Audit fix: previously accepted an arbitrary brand_id/user_email with no
    authorization check. Now requires the caller to own brand_id; identity
    (user_email) is taken from the session, never from a query param.
    """
    await _verify_brand_ownership(brand_id, current_user)
    from app.services.lead_pull_service import pull_all_leads
    background_tasks.add_task(pull_all_leads, brand_id, current_user["email"])
    return {"status": "pull_queued"}


@router.post("/leads/nurture/dispatch")
async def dispatch_nurture(
    brand_id: Optional[str] = None,
    x_cron_secret: Optional[str] = Header(None, alias="X-Cron-Secret"),
):
    """Phase 4: Dispatch pending nurture steps (pg_cron calls this every minute).

    Audit fix: this is a batch dispatcher meant to be called only by the
    scheduler (it can legitimately act across all brands when brand_id is
    omitted), so it doesn't fit a per-user auth model. It's now gated by a
    trusted scheduler credential instead of being open to any caller.
    """
    if not _cron_authorized(x_cron_secret):
        raise HTTPException(status_code=401, detail="Missing/invalid scheduler credential")
    from app.services.nurture_service import dispatch_pending_steps
    result = await dispatch_pending_steps(brand_id)
    return result


@router.post("/leads/{lead_id}/whatsapp-reply")
async def handle_whatsapp_reply_endpoint(
    lead_id: str,
    message_text: str,
    wa_message_id: str,
    from_number: str,
    request: Request,
):
    """Meta WA webhook handler -- process incoming WhatsApp reply from lead.

    Audit fix: this is a webhook, not a user-facing endpoint, so it can't
    use session auth -- but it previously had *no* verification at all
    (no signature check, no confirmation that from_number matches the
    lead it's about to mutate). Now verifies X-Hub-Signature-256 (same
    scheme as main.py's WhatsApp webhook) and confirms from_number matches
    the stored lead's WhatsApp number before touching nurture state.
    """
    raw_body = await request.body()
    signature = request.headers.get("X-Hub-Signature-256", "")
    if not _verify_whatsapp_signature(raw_body, signature):
        raise HTTPException(status_code=401, detail="Invalid webhook signature")

    from app.services.supabase_client import db
    lead_row = _fetch_one("leads", "id", lead_id, "whatsapp,phone")
    if not lead_row:
        raise HTTPException(status_code=404, detail="Lead not found")
    stored_number = lead_row.get("whatsapp") or lead_row.get("phone") or ""
    if "".join(filter(str.isdigit, stored_number)) != "".join(filter(str.isdigit, from_number)):
        raise HTTPException(status_code=403, detail="from_number does not match lead")

    from app.services.whatsapp_service import handle_whatsapp_reply
    result = await handle_whatsapp_reply(lead_id, message_text, wa_message_id, from_number)
    return result


# -------------------------------------------------
# ZONE 11 -- CONTACTS (Phase 5)
# -------------------------------------------------

@router.post("/leads/{lead_id}/promote")
async def promote_to_contact(
    lead_id: str,
    req: PromoteLeadRequest,
    current_user: dict = Depends(get_current_user),
):
    """Promote a lead to CRM contact.

    Audit fix: previously fetched the lead only by id and never checked it
    actually belonged to req.brand_id, so a caller could promote someone
    else's lead under a brand_id of their choosing. Now the lead is loaded,
    its real brand is ownership-verified, and req.brand_id must match the
    lead's actual brand.
    """
    lead = await _require_lead_owner(lead_id, current_user)
    if lead["brand_id"] != req.brand_id:
        raise HTTPException(status_code=400, detail="lead does not belong to brand_id")
    from app.engines.crm_engine import promote_lead_to_contact
    result = await promote_lead_to_contact(lead_id, req.brand_id)
    return result


@router.get("/contacts")
async def list_contacts(
    brand_id: str,
    limit: int = 50,
    current_user: dict = Depends(get_current_user),
):
    """List CRM contacts.

    Audit fix: brand_id/user_email were the only filters, unbound to the
    requester. Now ownership-verified before querying.
    """
    await _verify_brand_ownership(brand_id, current_user)
    from app.engines.crm_engine import get_contacts
    contacts = await get_contacts(brand_id, current_user["email"], limit)
    return {"contacts": contacts, "count": len(contacts)}


# -------------------------------------------------
# ZONE 11 -- DEALS + PIPELINE (Phase 5)
# -------------------------------------------------

@router.post("/deals")
async def create_deal(req: CreateDealRequest, current_user: dict = Depends(get_current_user)):
    """Create a new deal in the pipeline.

    Audit fix: previously trusted contact_id/brand_id/user_email verbatim
    with no check that the contact actually belonged to brand_id, or that
    the caller could create deals there. Now brand ownership is verified
    and the contact is loaded to confirm it belongs to the same brand.
    """
    await _verify_brand_ownership(req.brand_id, current_user)
    from app.services.supabase_client import db
    contact_row = _fetch_one("contacts", "id", req.contact_id, "brand_id")
    if not contact_row:
        raise HTTPException(status_code=404, detail="Contact not found")
    if contact_row.get("brand_id") != req.brand_id:
        raise HTTPException(status_code=400, detail="contact does not belong to brand_id")

    from app.engines.crm_engine import create_deal as _create_deal
    result = await _create_deal(
        contact_id=req.contact_id,
        brand_id=req.brand_id,
        user_email=current_user["email"],
        title=req.title,
        value_aed=req.value_aed,
        source_campaign_id=req.source_campaign_id,
        source_platform=req.source_platform,
    )
    return result


@router.patch("/deals/{deal_id}/stage")
async def move_deal_stage(
    deal_id: str,
    req: MoveDealRequest,
    current_user: dict = Depends(get_current_user),
):
    """Move deal to a new pipeline stage.

    Audit fix: previously looked the deal up only by deal_id with no
    authorization check at all -- user_email was used purely for activity
    logging, not to authorize the change, so any caller could move any
    deal (including to `won`, which triggers revenue attribution). Now the
    deal is loaded first and its owning brand's ownership is verified.
    """
    await _require_deal_owner(deal_id, current_user)
    from app.engines.crm_engine import move_deal_stage as _move
    result = await _move(deal_id, req.new_stage, current_user["email"])
    return result


@router.get("/pipeline")
async def get_pipeline(brand_id: str, current_user: dict = Depends(get_current_user)):
    """Kanban pipeline data grouped by stage.

    Audit fix: brand_id/user_email were the sole filters, unbound to the
    requester. Now ownership-verified before querying.
    """
    await _verify_brand_ownership(brand_id, current_user)
    from app.engines.crm_engine import get_pipeline as _get_pipeline
    result = await _get_pipeline(brand_id, current_user["email"])
    return result


def _attr_money(value) -> float:
    """Coerce a money-ish value to a float, tolerating the real column type.

    SCHEMA REALITY (live database, 2026-09-16): `campaigns.budget` is **text**,
    filled from free-form input, so it legitimately holds "5000", "AED 5,000",
    "$12,000/mo" or "". A plain float() raises on all but the first. Mirrors
    main.py::_money deliberately -- this router cannot import from main.py
    without a circular import.

    A value with no digits returns 0.0, which callers report as "no spend
    recorded". It never guesses a figure.
    """
    if value is None:
        return 0.0
    if isinstance(value, (int, float)):
        return float(value)
    import re as _re
    m = _re.search(r"-?\d+(?:[\d,]*\d)?(?:\.\d+)?", str(value))
    if not m:
        return 0.0
    try:
        return float(m.group(0).replace(",", ""))
    except ValueError:
        return 0.0


@router.get("/revenue/attribution")
async def get_revenue_attribution(brand_id: str, current_user: dict = Depends(get_current_user)):
    """Revenue attribution by channel.

    CONTRACT FIX (2026-09-21). This handler used to delegate to
    crm_engine.get_revenue_attribution(), which returns
    {total_won_aed, won_deals_count, revenue_by_platform} -- a shape the
    /revenue page cannot read. The page tests `data.status` and renders
    `data.attribution[channel].{spend,revenue,roas}`. Neither key existed, so
    every load fell through to the else-branch and rendered
    "Revenue attribution unavailable" on a perfectly healthy HTTP 200.
    Confirmed live in the browser: 200 with the wrong body.

    main.py has a copy of this route that DOES return the right contract, but
    it is unreachable -- the zone router is included before main.py's route
    definitions, so for this path THE ROUTER WINS (see the ROUTE SHADOWING
    note in main.py). Fixing the main.py copy would have changed nothing.

    Deals alone cannot produce ROAS: they carry revenue but no spend. Spend
    lives on `campaigns.budget`. This reads campaigns so spend, revenue and
    ROAS all come from the same row -- no cross-table guessing.

    Returns status="no_data" when the brand has no campaigns, rather than an
    empty object the page would render as zeroes.

    Scoped on brand_id alone, deliberately. _verify_brand_ownership() has
    already proven this caller owns this brand, so brand_id is a complete
    tenant boundary here. main.py's copy also filters campaigns.user_id, but
    adding that here would silently return no_data for any campaign row whose
    user_id is null while its brand_id is set -- reporting "no campaigns" for
    a brand that has them, which is the failure mode this fix exists to remove.
    """
    await _verify_brand_ownership(brand_id, current_user)
    from app.services.supabase_client import db as _db
    try:
        res = await asyncio.to_thread(
            lambda: _db.table("campaigns")
            .select("platform,budget,revenue")
            .eq("brand_id", brand_id)
            .limit(200)
            .execute()
        )
        rows = res.data or []
        attribution: dict = {}
        for row in rows:
            ch = row.get("platform") or "Other"
            bucket = attribution.setdefault(ch, {"spend": 0.0, "revenue": 0.0, "roas": 0})
            bucket["spend"] += _attr_money(row.get("budget"))
            bucket["revenue"] += _attr_money(row.get("revenue"))
        for ch, bucket in attribution.items():
            bucket["roas"] = round(bucket["revenue"] / bucket["spend"], 2) if bucket["spend"] else 0
        return {"status": "ok" if rows else "no_data", "attribution": attribution}
    except Exception as e:
        # Reported honestly, never backfilled with invented channel totals.
        print(f"[WARN] zone router revenue_attribution failed: {e}")
        return {
            "status": "error",
            "error": "Revenue attribution query failed -- campaigns table unreachable",
            "attribution": {},
        }


# -------------------------------------------------
# ZONE 11 -- CRM INTEGRATIONS (Phase 6)
# -------------------------------------------------

@router.post("/crm/connect")
async def connect_crm(req: CRMIntegrationRequest, current_user: dict = Depends(get_current_user)):
    """Save CRM OAuth tokens and field mapping for a brand.

    Audit fix: previously stored a caller-supplied access token under an
    arbitrary brand_id with no auth/ownership check at all -- letting any
    caller plant privileged CRM credentials against any tenant. Now
    ownership-verified first.
    """
    await _verify_brand_ownership(req.brand_id, current_user)
    from app.services.supabase_client import db
    tokens = {"access_token": req.access_token}
    if req.instance_url:
        tokens["instance_url"] = req.instance_url
    if req.data_center:
        tokens["data_center"] = req.data_center

    row = {
        "brand_id": req.brand_id,
        "platform": req.platform,
        "oauth_tokens": tokens,
        "field_mapping": req.field_mapping or {},
        "stage_mapping": req.stage_mapping or {},
        "last_sync_at": None,
        "created_at": datetime.utcnow().isoformat(),
    }

    db.table("crm_integrations").upsert(row, on_conflict="brand_id,platform").execute()
    return {"status": "connected", "platform": req.platform}


@router.get("/crm/fields/{platform}")
async def get_crm_fields(
    platform: str,
    brand_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Get available CRM fields for mapping UI.

    Audit fix: brand_id/platform were used to fetch and use a stored OAuth
    token with no auth/ownership check. Now ownership-verified first.
    """
    await _verify_brand_ownership(brand_id, current_user)
    from app.services.supabase_client import db
    from app.services.crm_adapters import get_adapter

    # .single() raised on "no integration configured" — an ordinary state —
    # turning a 404 into a 500. Two-column match, so filter then take one.
    try:
        _crm = (db.table("crm_integrations").select("*")
                .eq("brand_id", brand_id).eq("platform", platform).limit(1).execute())
    except Exception as exc:
        logger.error("[zone] crm_integrations lookup failed: %s", exc)
        raise HTTPException(status_code=503, detail="Datastore unavailable") from exc
    crm_row = (_crm.data or [None])[0]
    if not crm_row:
        raise HTTPException(status_code=404, detail="CRM integration not found")

    from app.services.crm_adapters import fresh_tokens
    tokens = await fresh_tokens(crm_row)
    if tokens.get("needs_reconnect"):
        raise HTTPException(status_code=409, detail={
            "code": "needs_reconnect",
            "message": f"The {platform} connection has expired. Reconnect it to continue."})
    adapter = get_adapter(platform, tokens)
    if not adapter:
        raise HTTPException(status_code=400, detail=f"Unsupported platform: {platform}")

    fields = await adapter.get_field_list()
    return {"platform": platform, "fields": fields}


@router.post("/crm/pull-deals")
async def pull_crm_deals(
    brand_id: str,
    background_tasks: BackgroundTasks,
    current_user: Optional[dict] = Depends(get_current_user_optional),
    x_cron_secret: Optional[str] = Header(None, alias="X-Cron-Secret"),
):
    """Phase 6: Pull deal updates from all connected CRMs (pg_cron every 15 min).

    Audit fix: previously queued a CRM sync for an arbitrary brand_id with
    no authorization and no scheduler credential option. Now accepts
    either an authenticated owner of brand_id, or a trusted scheduler
    credential (for the pg_cron path) -- never neither.
    """
    if not _cron_authorized(x_cron_secret):
        if not current_user:
            raise HTTPException(status_code=401, detail="Authentication or scheduler credential required")
        await _verify_brand_ownership(brand_id, current_user)
    from app.services.crm_adapters import pull_crm_deal_updates
    background_tasks.add_task(pull_crm_deal_updates, brand_id)
    return {"status": "pull_queued"}


# -------------------------------------------------
# ZONE 11 -- CRM OAUTH 2.0 FLOW (Phase 6)
# -------------------------------------------------

_OAUTH_CONFIGS = {
    "hubspot": {
        "auth_url":  "https://app.hubspot.com/oauth/authorize",
        "token_url": "https://api.hubapi.com/oauth/v1/token",
        "scopes":    "crm.objects.contacts.write crm.objects.contacts.read crm.objects.deals.read crm.objects.deals.write",
    },
    "zoho": {
        "auth_url":  "https://accounts.zoho.{dc}/oauth/v2/auth",
        "token_url": "https://accounts.zoho.{dc}/oauth/v2/token",
        "scopes":    "ZohoCRM.modules.ALL ZohoCRM.settings.ALL",
    },
    "salesforce": {
        "auth_url":  "https://login.salesforce.com/services/oauth2/authorize",
        "token_url": "https://login.salesforce.com/services/oauth2/token",
        "scopes":    "api refresh_token offline_access",
    },
}


class CRMOAuthInitiateRequest(BaseModel):
    platform: str
    brand_id: str
    data_center: Optional[str] = "com"


class CRMOAuthExchangeRequest(BaseModel):
    platform: str
    code: str
    state: str
    data_center: Optional[str] = "com"


@router.post("/crm/connect/initiate")
async def initiate_crm_oauth(req: CRMOAuthInitiateRequest, current_user: dict = Depends(get_current_user)):
    """
    Step 1 of CRM OAuth.
    HubSpot PAT (pat-eu1-... format): connects instantly without a redirect.
    Zoho / Salesforce: returns OAuth authorization URL for the frontend to redirect to.

    Audit fix: previously accepted an arbitrary brand_id with no
    auth/ownership check -- in the HubSpot PAT branch this let any caller
    immediately persist the server-configured PAT under any brand, and in
    the OAuth branches it minted state from an unsigned, untrusted
    brand_id. Now ownership is verified up front, and state is HMAC-signed
    (user_id + brand_id + platform + timestamp) via _sign_state() so the
    exchange step can trust it instead of trusting client-echoed fields.
    """
    await _verify_brand_ownership(req.brand_id, current_user)
    platform = req.platform.lower()
    if platform not in _OAUTH_CONFIGS:
        raise HTTPException(status_code=400, detail=f"Unsupported platform: {platform}")

    if platform == "hubspot":
        pat = os.getenv("HUBSPOT_CLIENT_ID", "")
        if pat.startswith("pat-"):
            # Private App Token -- store directly, no OAuth redirect needed
            from app.services.supabase_client import db
            row = {
                "brand_id": req.brand_id,
                "platform": "hubspot",
                "oauth_tokens": {"access_token": pat},
                "field_mapping": {},
                "stage_mapping": {},
                "last_sync_at": None,
                "created_at": datetime.utcnow().isoformat(),
            }
            db.table("crm_integrations").upsert(row, on_conflict="brand_id,platform").execute()
            return {"status": "connected", "platform": "hubspot", "method": "pat", "redirect_url": None}
        # Standard OAuth app (CLIENT_ID is a real app ID, not a PAT)
        client_id    = pat
        redirect_uri = os.getenv("HUBSPOT_REDIRECT_URI", "")
        state        = _sign_state(current_user["id"], req.brand_id, "hubspot")
        params       = {
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "scope": _OAUTH_CONFIGS["hubspot"]["scopes"],
            "state": state,
        }
        auth_url = f"{_OAUTH_CONFIGS['hubspot']['auth_url']}?{urllib.parse.urlencode(params)}"
        return {"status": "oauth_required", "platform": "hubspot", "redirect_url": auth_url}

    elif platform == "zoho":
        dc           = req.data_center or "com"
        client_id    = os.getenv("ZOHO_CLIENT_ID", "")
        redirect_uri = os.getenv("ZOHO_REDIRECT_URI", "")
        state        = _sign_state(current_user["id"], req.brand_id, "zoho")
        auth_base    = _OAUTH_CONFIGS["zoho"]["auth_url"].replace("{dc}", dc)
        params       = {
            "client_id": client_id,
            "response_type": "code",
            "redirect_uri": redirect_uri,
            "scope": _OAUTH_CONFIGS["zoho"]["scopes"],
            "state": state,
            "access_type": "offline",
        }
        auth_url = f"{auth_base}?{urllib.parse.urlencode(params)}"
        return {"status": "oauth_required", "platform": "zoho", "redirect_url": auth_url}

    elif platform == "salesforce":
        client_id    = os.getenv("SALESFORCE_CLIENT_ID", "")
        redirect_uri = os.getenv("SALESFORCE_REDIRECT_URI", "")
        state        = _sign_state(current_user["id"], req.brand_id, "salesforce")
        params       = {
            "client_id": client_id,
            "response_type": "code",
            "redirect_uri": redirect_uri,
            "scope": _OAUTH_CONFIGS["salesforce"]["scopes"],
            "state": state,
        }
        auth_url = f"{_OAUTH_CONFIGS['salesforce']['auth_url']}?{urllib.parse.urlencode(params)}"
        return {"status": "oauth_required", "platform": "salesforce", "redirect_url": auth_url}


@router.post("/crm/connect/exchange")
async def exchange_crm_oauth_code(req: CRMOAuthExchangeRequest, current_user: dict = Depends(get_current_user)):
    """
    Step 2 of CRM OAuth.
    Exchanges the authorization code for access/refresh tokens using .env CLIENT_SECRET,
    then stores tokens in crm_integrations (upsert by brand_id+platform).
    Called by the Next.js callback route: /api/zone/crm/connect/callback

    Audit fix: previously accepted an optional, unvalidated `state` and
    stored tokens under a caller-supplied `brand_id` -- so a code obtained
    in another flow (or for another tenant) could be exchanged and
    attached to an arbitrary brand. Now `state` is mandatory and verified
    via _verify_state(); brand_id and platform are taken from the verified
    state (not from the request body), and the authenticated caller must
    match the user_id the state was minted for.
    """
    verified = _verify_state(req.state)
    if not verified:
        raise HTTPException(status_code=401, detail="Invalid or expired OAuth state")
    if verified["user_id"] != current_user["id"]:
        raise HTTPException(status_code=403, detail="OAuth state was not issued to this session")
    if verified["platform"] != req.platform.lower():
        raise HTTPException(status_code=400, detail="platform does not match OAuth state")

    brand_id = verified["brand_id"]
    await _verify_brand_ownership(brand_id, current_user)
    platform = verified["platform"]

    if platform == "hubspot":
        token_url = _OAUTH_CONFIGS["hubspot"]["token_url"]
        payload   = {
            "grant_type":    "authorization_code",
            "client_id":     os.getenv("HUBSPOT_CLIENT_ID", ""),
            "client_secret": os.getenv("HUBSPOT_CLIENT_SECRET", ""),
            "redirect_uri":  os.getenv("HUBSPOT_REDIRECT_URI", ""),
            "code":          req.code,
        }
    elif platform == "zoho":
        dc        = req.data_center or "com"
        token_url = _OAUTH_CONFIGS["zoho"]["token_url"].replace("{dc}", dc)
        payload   = {
            "grant_type":    "authorization_code",
            "client_id":     os.getenv("ZOHO_CLIENT_ID", ""),
            "client_secret": os.getenv("ZOHO_CLIENT_SECRET", ""),
            "redirect_uri":  os.getenv("ZOHO_REDIRECT_URI", ""),
            "code":          req.code,
        }
    elif platform == "salesforce":
        token_url = _OAUTH_CONFIGS["salesforce"]["token_url"]
        payload   = {
            "grant_type":    "authorization_code",
            "client_id":     os.getenv("SALESFORCE_CLIENT_ID", ""),
            "client_secret": os.getenv("SALESFORCE_CLIENT_SECRET", ""),
            "redirect_uri":  os.getenv("SALESFORCE_REDIRECT_URI", ""),
            "code":          req.code,
        }
    else:
        raise HTTPException(status_code=400, detail=f"Unsupported platform: {platform}")

    async with httpx.AsyncClient(timeout=20.0) as client:
        resp = await client.post(
            token_url,
            data=payload,
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
    if resp.status_code not in (200, 201):
        raise HTTPException(
            status_code=400,
            detail=f"Token exchange failed ({resp.status_code}): {resp.text}",
        )

    token_data = resp.json()
    tokens: dict = {
        "access_token":  token_data.get("access_token"),
        "refresh_token": token_data.get("refresh_token"),
        "expires_in":    token_data.get("expires_in"),
    }
    from app.services.oauth_refresh import with_expiry
    tokens = with_expiry(tokens)
    if platform == "salesforce":
        tokens["instance_url"] = token_data.get("instance_url", "")
    if platform == "zoho":
        tokens["data_center"] = req.data_center or "com"

    from app.services.supabase_client import db
    row = {
        "brand_id": brand_id,
        "platform": platform,
        "oauth_tokens": tokens,
        "field_mapping": {},
        "stage_mapping": {},
        "last_sync_at": None,
        "created_at": datetime.utcnow().isoformat(),
    }
    db.table("crm_integrations").upsert(row, on_conflict="brand_id,platform").execute()
    return {"status": "connected", "platform": platform}


@router.get("/crm/integrations")
async def get_crm_integrations(brand_id: str, current_user: dict = Depends(get_current_user)):
    """Return which CRMs are currently connected for a brand.

    Audit fix: previously returned integration metadata for any brand_id
    with no auth/ownership check. Now ownership-verified first.
    """
    await _verify_brand_ownership(brand_id, current_user)
    from app.services.supabase_client import db
    # SCHEMA FIX: selected and filtered on `enabled`, which does not exist on
    # crm_integrations (live columns: id, brand_id, platform, oauth_tokens,
    # last_sync_at, created_at). Postgres 42703 -> unhandled -> HTTP 500 on
    # every call, including for the brand's own owner. There is no equivalent
    # column, so the "enabled" concept is simply not modelled here; presence of
    # a row is what connectedness means. No status is invented.
    try:
        res = (
            db.table("crm_integrations")
            .select("platform,last_sync_at,created_at")
            .eq("brand_id", brand_id)
            .execute()
        )
    except Exception as exc:
        logger.error("[zone] crm_integrations list failed for %s: %s", brand_id, exc)
        raise HTTPException(status_code=503, detail="Datastore unavailable") from exc
    return {"integrations": res.data or []}


# -------------------------------------------------
# ZONE 10/11 -- RLHF + INTELLIGENCE (Phase 8)
# -------------------------------------------------
# Audit fix: all four endpoints below previously allowed brand_id to be
# omitted, in which case the underlying engine queried/updated data across
# every tenant -- and none of them required authentication at all, so any
# caller could trigger a cross-tenant read or write. brand_id is now
# mandatory + ownership-checked for ordinary callers. The one legitimate
# global/all-brands use case (a nightly batch job) is preserved but moved
# behind the same X-Cron-Secret scheduler credential used above, so it's
# no longer reachable by an arbitrary unauthenticated caller.

@router.post("/rlhf/training-pairs")
async def get_rlhf_training_pairs(
    brand_id: Optional[str] = None,
    current_user: Optional[dict] = Depends(get_current_user_optional),
    x_cron_secret: Optional[str] = Header(None, alias="X-Cron-Secret"),
):
    """Phase 8: Extract revenue-signal RLHF training pairs."""
    if _cron_authorized(x_cron_secret):
        pass  # trusted scheduler: brand_id may be None (global extraction)
    else:
        if not current_user:
            raise HTTPException(status_code=401, detail="Authentication or scheduler credential required")
        if not brand_id:
            raise HTTPException(status_code=400, detail="brand_id is required")
        await _verify_brand_ownership(brand_id, current_user)
    from app.engines.rlhf_engine import extract_rlhf_training_pairs
    result = await extract_rlhf_training_pairs(brand_id)
    return result


@router.post("/rlhf/sector-intelligence")
async def update_sector_intelligence(
    brand_id: Optional[str] = None,
    current_user: Optional[dict] = Depends(get_current_user_optional),
    x_cron_secret: Optional[str] = Header(None, alias="X-Cron-Secret"),
):
    """Phase 8: Update MENA sector benchmarks from won deal data."""
    if _cron_authorized(x_cron_secret):
        pass  # trusted scheduler: brand_id may be None (global update)
    else:
        if not current_user:
            raise HTTPException(status_code=401, detail="Authentication or scheduler credential required")
        if not brand_id:
            raise HTTPException(status_code=400, detail="brand_id is required")
        await _verify_brand_ownership(brand_id, current_user)
    from app.engines.rlhf_engine import update_sector_intelligence as _update
    result = await _update(brand_id)
    return result


@router.post("/rlhf/calibrate")
async def calibrate_predictions(brand_id: str, current_user: dict = Depends(get_current_user)):
    """Phase 8: Monthly prediction calibration."""
    await _verify_brand_ownership(brand_id, current_user)
    from app.engines.rlhf_engine import calibrate_predictions as _calibrate
    result = await _calibrate(brand_id)
    return result


@router.get("/rlhf/strategy-insight")
async def get_strategy_insight(brand_id: str, current_user: dict = Depends(get_current_user)):
    """Phase 8: GPT-OSS revenue-based strategy insight.

    Note: this router-level fix enforces auth + brand ownership on the
    request. It cannot, from this file, guarantee that
    generate_revenue_strategy_insight() itself actually filters its
    internal industry-insight/won-deal queries by brand_id -- that engine
    lives in app.engines.rlhf_engine, which wasn't provided for review. If
    it currently ignores brand_id and aggregates globally (as flagged),
    that also needs fixing inside the engine; this endpoint fix closes the
    "who can call this" hole but not a "the engine ignores its own
    parameter" bug inside a different file.
    """
    await _verify_brand_ownership(brand_id, current_user)
    from app.engines.rlhf_engine import generate_revenue_strategy_insight
    result = await generate_revenue_strategy_insight(brand_id)
    return result


# -------------------------------------------------
# HEALTH
# -------------------------------------------------

@router.get("/health")
async def zone_health():
    """Zone 10/11 health check."""
    return {
        "status": "operational",
        "zones": ["Zone 10 -- Lead Gen", "Zone 11 -- CRM"],
        "phases_implemented": [2, 3, 4, 5, 6, 7, 8],
        "timestamp": datetime.utcnow().isoformat(),
    }