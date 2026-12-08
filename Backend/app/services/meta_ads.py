"""Listing the ad accounts a Meta connection can reach.

Why this is its own module: the same logic is needed by the connect callback and
by GET /api/meta/ads/accounts, and it has to be testable without importing the
whole application.

What is required to LIST ad accounts is only ads_read or ads_management (plus
the ad account being assigned to the token's user or system user). Page,
Instagram, Catalog, Leads and WhatsApp permissions play no part, so they are
never checked here. Each of those features is checked by Meta when its own
endpoint is called, and its own error is returned unchanged.

Tokens issued through Facebook Login for Business are system-user tokens and
refuse ``me/adaccounts``. They list ad accounts through the system user's
assignments or the client business, so those edges are tried in turn.
"""
from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

import httpx

# Any one of these is enough to read ad accounts.
LIST_PERMISSIONS = ("ads_read", "ads_management")
# Ad-related permissions worth naming in a diagnosis. Everything else the token
# holds (Pages, Instagram, Catalogs, Leads, WhatsApp) is irrelevant to this call.
AD_RELATED = ("ads_read", "ads_management", "business_management")
# Graph codes that mean "the connection is the problem", not "the server failed".
CLIENT_CODES = (190, 200, 10, 100)

_ID_OK = re.compile(r"^[0-9]{1,32}$")


class MetaAdAccountsError(Exception):
    """Ad accounts could not be listed. Carries Meta's own error, unaltered."""

    def __init__(self, *, message: str, code: Optional[int] = None,
                 subcode: Optional[int] = None, granted: Optional[List[str]] = None,
                 tried: Optional[List[str]] = None):
        super().__init__(message)
        self.graph_message = message
        self.code = code
        self.subcode = subcode
        self.granted = granted          # None = could not be determined
        self.tried = tried or []

    @property
    def http_status(self) -> int:
        return 400 if self.code in CLIENT_CODES else 502

    @property
    def missing(self) -> List[str]:
        """Permissions to ask for, only when the grant is actually known."""
        if self.granted is None or any(p in self.granted for p in LIST_PERMISSIONS):
            return []
        return ["ads_read"]

    @property
    def user_message(self) -> str:
        text = f"Meta could not list ad accounts: {self.graph_message}"
        if self.code is not None:
            text += f" (code {self.code}" + (f", subcode {self.subcode})" if self.subcode is not None else ")")
        if self.granted is not None:
            have = [p for p in AD_RELATED if p in self.granted]
            text += f" Ad permissions on this connection: {', '.join(have) or 'none'}."
        if self.missing:
            text += (" Missing: ads_read (or ads_management). Reconnect Meta and select an ad "
                     "account in the dialog; if none is offered, share the ad account with the "
                     "business portfolio first.")
        return text


def graph_error(payload: Any) -> Optional[Dict[str, Any]]:
    """The ``error`` object of a Graph response, or None."""
    err = payload.get("error") if isinstance(payload, dict) else None
    return err if isinstance(err, dict) else None


async def _get(client: httpx.AsyncClient, version: str, path: str, token: str,
               **params: str) -> Dict[str, Any]:
    try:
        r = await client.get(f"https://graph.facebook.com/{version}/{path}",
                             params={"access_token": token, **params})
        body = r.json() if r.content else {}
    except (httpx.HTTPError, ValueError) as exc:
        return {"error": {"message": f"request failed: {type(exc).__name__}", "code": None}}
    return body if isinstance(body, dict) else {"error": {"message": "unexpected response shape"}}


async def granted_permissions(client: httpx.AsyncClient, version: str, token: str,
                              app_id: str, app_secret: str):
    """(permission names, ad account ids) from /debug_token, or (None, []) if unavailable."""
    if not app_id or not app_secret:
        return None, []
    body = await _get(client, version, "debug_token", f"{app_id}|{app_secret}",
                      input_token=token)
    data = body.get("data") if isinstance(body, dict) else None
    if not isinstance(data, dict):
        return None, []
    names = {str(s) for s in (data.get("scopes") or [])}
    ids: List[str] = []
    for gs in data.get("granular_scopes") or []:
        scope = gs.get("scope")
        if scope:
            names.add(str(scope))
        if scope in LIST_PERMISSIONS:
            for tid in gs.get("target_ids") or []:
                tid = str(tid)
                acct = f"act_{tid}" if _ID_OK.match(tid) else tid
                if acct not in ids:
                    ids.append(acct)
    return sorted(names), ids


async def list_ad_accounts(access_token: str, *, version: str, app_id: str = "",
                           app_secret: str = "", fields: str = "id,account_id,name,account_status",
                           transport: Optional[httpx.AsyncBaseTransport] = None) -> List[Dict[str, Any]]:
    """Ad accounts reachable with this token. Raises MetaAdAccountsError if every route fails.

    A route that answers without error but returns no rows is a real answer
    ("no ad accounts"), so it ends the search with an empty list.
    """
    tried: List[str] = []
    first_error: Optional[Dict[str, Any]] = None
    answered_empty = False

    async with httpx.AsyncClient(timeout=25, transport=transport) as client:
        async def attempt(path: str):
            nonlocal first_error, answered_empty
            tried.append(path)
            body = await _get(client, version, path, access_token, fields=fields)
            err = graph_error(body)
            if err:
                first_error = first_error or err
                return None
            rows = body.get("data") or []
            if rows:
                return rows
            answered_empty = True
            return None

        for path in ("me/adaccounts", "me/assigned_ad_accounts"):
            rows = await attempt(path)
            if rows:
                return rows

        me = await _get(client, version, "me", access_token, fields="client_business_id")
        cbid = me.get("client_business_id") if not graph_error(me) else None
        if cbid and _ID_OK.match(str(cbid)):
            for edge in ("owned_ad_accounts", "client_ad_accounts"):
                rows = await attempt(f"{cbid}/{edge}")
                if rows:
                    return rows

        granted, ids = await granted_permissions(client, version, access_token, app_id, app_secret)
        accounts: List[Dict[str, Any]] = []
        for acct in ids:
            tried.append(acct)
            body = await _get(client, version, acct, access_token, fields=fields)
            if not graph_error(body) and body.get("id"):
                accounts.append(body)
        if accounts:
            return accounts

        if answered_empty:
            return []
        err = first_error or {}
        raise MetaAdAccountsError(
            message=str(err.get("message") or "no ad account is reachable with this token"),
            code=err.get("code"), subcode=err.get("error_subcode"),
            granted=granted, tried=tried,
        )
