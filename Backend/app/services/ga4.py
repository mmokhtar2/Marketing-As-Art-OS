"""
Google Analytics 4, per customer.

The report endpoint used to serve one server-configured GA4 property to every
account: each customer saw the platform's own website traffic, labelled as
theirs. When no service-account key was installed it returned zeros under a
`mock_kpis` key.

Reports now come from the customer's own Google connection (the
analytics.readonly scope they granted) and one of their own GA4 properties.
With no connection the answer is NOT_CONNECTED and carries no numbers.
"""
from __future__ import annotations

import re
from typing import Optional

import httpx

ADMIN = "https://analyticsadmin.googleapis.com/v1beta"
DATA = "https://analyticsdata.googleapis.com/v1beta"
_PROPERTY_RE = re.compile(r"^\d{4,20}$")


class GA4Error(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def parse_properties(account_summaries: dict) -> list[dict]:
    out = []
    for acct in account_summaries.get("accountSummaries") or []:
        for prop in acct.get("propertySummaries") or []:
            pid = str(prop.get("property") or "").split("/")[-1]
            if _PROPERTY_RE.match(pid):
                out.append({"property_id": pid,
                            "name": prop.get("displayName") or pid,
                            "account": acct.get("displayName") or ""})
    return out


def parse_report(data: dict) -> list[dict]:
    dims = [h["name"] for h in data.get("dimensionHeaders", [])]
    mets = [h["name"] for h in data.get("metricHeaders", [])]
    rows = []
    for row in data.get("rows", []):
        d = {dims[i]: v.get("value") for i, v in enumerate(row.get("dimensionValues", []))}
        d.update({mets[i]: v.get("value") for i, v in enumerate(row.get("metricValues", []))})
        rows.append(d)
    return rows


async def list_properties(access_token: str, client: Optional[httpx.AsyncClient] = None) -> list[dict]:
    own = client is None
    client = client or httpx.AsyncClient(timeout=20)
    try:
        r = await client.get(f"{ADMIN}/accountSummaries", params={"pageSize": 200},
                             headers={"Authorization": f"Bearer {access_token}"})
    finally:
        if own:
            await client.aclose()
    if r.status_code in (401, 403):
        raise GA4Error(409, "Google Analytics access was not granted or has expired. Reconnect Google.")
    if r.status_code != 200:
        raise GA4Error(502, f"Google Analytics could not list properties (HTTP {r.status_code}).")
    return parse_properties(r.json())


async def run_report(access_token: str, property_id: str, start_date: str, end_date: str,
                     metrics: list[str], dimensions: list[str],
                     client: Optional[httpx.AsyncClient] = None) -> dict:
    if not _PROPERTY_RE.match(str(property_id)):
        raise GA4Error(400, "property_id must be a numeric GA4 property id.")
    own = client is None
    client = client or httpx.AsyncClient(timeout=30)
    try:
        r = await client.post(
            f"{DATA}/properties/{property_id}:runReport",
            json={"dateRanges": [{"startDate": start_date, "endDate": end_date}],
                  "metrics": [{"name": m} for m in metrics],
                  "dimensions": [{"name": d} for d in dimensions],
                  "limit": 100},
            headers={"Authorization": f"Bearer {access_token}"})
    finally:
        if own:
            await client.aclose()
    if r.status_code in (401, 403):
        raise GA4Error(403, "Your Google account cannot read this GA4 property.")
    if r.status_code != 200:
        raise GA4Error(502, f"Google Analytics report failed (HTTP {r.status_code}).")
    data = r.json()
    return {"row_count": data.get("rowCount", 0), "rows": parse_report(data)}
