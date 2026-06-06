"""
Zone 10 — Phase 7: LinkedIn Lead Gen Forms + Google Ads Lead Forms Pull
Extends existing Zone 6 API connections. pg_cron calls /api/leads/pull every 15 min.
"""
from __future__ import annotations
import os
import httpx
from datetime import datetime, timedelta
from typing import Optional

from app.services.supabase_client import db


LINKEDIN_ACCESS_TOKEN = os.getenv("LINKEDIN_ACCESS_TOKEN", "")
GOOGLE_ADS_DEVELOPER_TOKEN = os.getenv("GOOGLE_ADS_DEVELOPER_TOKEN", "")
GOOGLE_ADS_CUSTOMER_ID = os.getenv("GOOGLE_ADS_CUSTOMER_ID", "")


# ─────────────────────────────────────────────
# LinkedIn Lead Gen Form Pull
# ─────────────────────────────────────────────

async def pull_linkedin_leads(brand_id: str, user_email: str, since_hours: int = 24) -> dict:
    """
    Pull lead form responses from LinkedIn Marketing API.
    Maps to leads table with source_platform='linkedin'.
    """
    token = LINKEDIN_ACCESS_TOKEN
    if not token:
        return {"error": "LINKEDIN_ACCESS_TOKEN not configured", "pulled": 0}

    since_ts = int((datetime.utcnow() - timedelta(hours=since_hours)).timestamp() * 1000)

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            # Get all lead gen forms for the account
            forms_resp = await client.get(
                "https://api.linkedin.com/v2/adFormsV2",
                headers={
                    "Authorization": f"Bearer {token}",
                    "LinkedIn-Version": "202401",
                },
                params={"q": "account", "account": "urn:li:sponsoredAccount:~"},
            )

            if forms_resp.status_code != 200:
                return {"error": f"LinkedIn API error: {forms_resp.status_code}", "pulled": 0}

            forms = forms_resp.json().get("elements", [])
            pulled_count = 0

            for form in forms:
                form_urn = form.get("id")
                if not form_urn:
                    continue

                # Pull responses for this form
                responses_resp = await client.get(
                    f"https://api.linkedin.com/v2/adLeadGenerationForms/{form_urn}/responses",
                    headers={
                        "Authorization": f"Bearer {token}",
                        "LinkedIn-Version": "202401",
                    },
                    params={
                        "q": "form",
                        "submittedAtRange.start": since_ts,
                    },
                )

                if responses_resp.status_code != 200:
                    continue

                responses = responses_resp.json().get("elements", [])
                for r in responses:
                    fields = {f["key"]: f["value"] for f in r.get("formFieldValues", [])}
                    lead_row = _map_linkedin_response(fields, brand_id, user_email, form_urn)
                    if lead_row:
                        _upsert_lead(lead_row)
                        pulled_count += 1

            return {"pulled": pulled_count, "platform": "linkedin"}

    except Exception as e:
        return {"error": str(e), "pulled": 0}


def _map_linkedin_response(fields: dict, brand_id: str, user_email: str, form_urn: str) -> Optional[dict]:
    """Map LinkedIn form response fields to MAA OS leads table schema."""
    email = fields.get("email") or fields.get("emailAddress")
    if not email:
        return None

    first = fields.get("firstName", "")
    last = fields.get("lastName", "")
    name_en = f"{first} {last}".strip() or fields.get("fullName", "")

    return {
        "brand_id": brand_id,
        "user_email": user_email,
        "name_en": name_en,
        "email": email,
        "phone": fields.get("phoneNumber"),
        "company": fields.get("company") or fields.get("companyName"),
        "job_title": fields.get("title") or fields.get("jobTitle"),
        "industry": fields.get("industry"),
        "language_preference": "en",
        "country": fields.get("country", "AE"),
        "source_platform": "linkedin",
        "utm_source": "linkedin",
        "utm_medium": "lead_gen_form",
        "utm_campaign": form_urn,
        "score": 0,
        "segment": "unscored",
        "nurture_status": "pending",
        "nurture_step": 0,
        "created_at": datetime.utcnow().isoformat(),
        "updated_at": datetime.utcnow().isoformat(),
    }


# ─────────────────────────────────────────────
# Google Ads Lead Form Extensions Pull
# ─────────────────────────────────────────────

async def pull_google_leads(brand_id: str, user_email: str, since_hours: int = 24) -> dict:
    """
    Pull lead form submissions from Google Ads API.
    Maps to leads table with source_platform='google'.
    """
    dev_token = GOOGLE_ADS_DEVELOPER_TOKEN
    customer_id = GOOGLE_ADS_CUSTOMER_ID

    if not dev_token or not customer_id:
        return {"error": "GOOGLE_ADS_DEVELOPER_TOKEN or GOOGLE_ADS_CUSTOMER_ID not configured", "pulled": 0}

    # Google Ads API v17 — lead form submission data
    since_date = (datetime.utcnow() - timedelta(hours=since_hours)).strftime("%Y-%m-%d")

    query = f"""
    SELECT
      lead_form_submission_data.id,
      lead_form_submission_data.submission_date_time,
      lead_form_submission_data.gclid,
      lead_form_submission_data.campaign.id,
      lead_form_submission_data.campaign.name,
      lead_form_submission_data.lead_form_submission_fields
    FROM lead_form_submission_data
    WHERE segments.date >= '{since_date}'
    LIMIT 1000
    """

    google_access_token = os.getenv("GOOGLE_ADS_ACCESS_TOKEN", "")
    if not google_access_token:
        return {"error": "GOOGLE_ADS_ACCESS_TOKEN not configured", "pulled": 0}

    try:
        clean_customer_id = customer_id.replace("-", "")
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                f"https://googleads.googleapis.com/v17/customers/{clean_customer_id}/googleAds:searchStream",
                headers={
                    "Authorization": f"Bearer {google_access_token}",
                    "developer-token": dev_token,
                    "Content-Type": "application/json",
                },
                json={"query": query},
            )

            if resp.status_code != 200:
                return {"error": f"Google Ads API error: {resp.status_code}", "pulled": 0}

            pulled_count = 0
            for batch in resp.json():
                for row in batch.get("results", []):
                    lead_row = _map_google_response(row, brand_id, user_email)
                    if lead_row:
                        _upsert_lead(lead_row)
                        pulled_count += 1

            return {"pulled": pulled_count, "platform": "google"}

    except Exception as e:
        return {"error": str(e), "pulled": 0}


def _map_google_response(row: dict, brand_id: str, user_email: str) -> Optional[dict]:
    """Map Google Ads lead form submission to MAA OS leads schema."""
    sub = row.get("leadFormSubmissionData", {})
    fields_list = sub.get("leadFormSubmissionFields", [])
    fields = {f.get("fieldType", "").lower(): f.get("fieldValue", "") for f in fields_list}

    email = fields.get("email")
    if not email:
        return None

    campaign = row.get("campaign", {})

    return {
        "brand_id": brand_id,
        "user_email": user_email,
        "name_en": fields.get("full_name") or f"{fields.get('first_name', '')} {fields.get('last_name', '')}".strip(),
        "email": email,
        "phone": fields.get("phone_number"),
        "company": fields.get("company_name"),
        "job_title": fields.get("job_title"),
        "language_preference": "en",
        "country": fields.get("country", "AE"),
        "source_platform": "google",
        "utm_source": "google",
        "utm_medium": "lead_form",
        "utm_campaign": campaign.get("name"),
        "score": 0,
        "segment": "unscored",
        "nurture_status": "pending",
        "nurture_step": 0,
        "created_at": datetime.utcnow().isoformat(),
        "updated_at": datetime.utcnow().isoformat(),
    }


# ─────────────────────────────────────────────
# Shared upsert (dedup by email + brand_id + platform)
# ─────────────────────────────────────────────

def _upsert_lead(lead_row: dict) -> Optional[str]:
    """Insert lead if not already exists (dedup by email + brand + platform)."""
    email = lead_row.get("email")
    if not email:
        return None

    # Check for existing lead
    existing = (
        db.table("leads")
        .select("id")
        .eq("brand_id", lead_row["brand_id"])
        .eq("email", email)
        .eq("source_platform", lead_row.get("source_platform", ""))
        .execute()
    )
    if existing.data:
        return existing.data[0]["id"]  # Already exists

    res = db.table("leads").insert(lead_row).execute()
    if res.data:
        lead_id = res.data[0]["id"]
        # Trigger async scoring (don't await — fire and forget via background)
        return lead_id
    return None


async def pull_all_leads(brand_id: str, user_email: str) -> dict:
    """Pull from all configured platforms. Called by background scheduler."""
    import asyncio
    linkedin_result, google_result = await asyncio.gather(
        pull_linkedin_leads(brand_id, user_email),
        pull_google_leads(brand_id, user_email),
    )
    total = (linkedin_result.get("pulled") or 0) + (google_result.get("pulled") or 0)
    return {
        "total_pulled": total,
        "linkedin": linkedin_result,
        "google": google_result,
    }
