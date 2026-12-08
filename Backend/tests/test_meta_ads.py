"""Listing Meta ad accounts (App Review screencast readiness).

Only ads_read / ads_management matter for listing. Page, Instagram, Catalog,
Leads and WhatsApp scopes must never be required, and Meta's own error must come
through with the ad-related permissions the connection really holds.
"""
import asyncio

import httpx
import pytest

from app.services import meta_ads as m

OTHER_SCOPES = ["catalog_management", "instagram_basic", "instagram_content_publish",
                "leads_retrieval", "pages_manage_ads", "pages_manage_posts",
                "pages_read_engagement", "pages_show_list", "public_profile"]
ACCT = {"id": "act_111", "account_id": "111", "name": "As Art AI Ads", "account_status": 1}
PERM_ERR = {"error": {"message": "(#200) Missing Permissions", "code": 200, "type": "OAuthException"}}


def run(coro):
    return asyncio.run(coro)


def transport(routes, seen=None):
    """routes: {path_suffix: (status, body)}. Unknown paths answer a Graph #100."""
    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path.split("/", 2)[2]  # drop /v19.0
        if seen is not None:
            seen.append(path)
        status, body = routes.get(path, (400, {"error": {"message": "Unknown path", "code": 100}}))
        return httpx.Response(status, json=body)
    return httpx.MockTransport(handler)


def call(routes, seen=None):
    return run(m.list_ad_accounts("tok", version="v19.0", app_id="1", app_secret="s",
                                  transport=transport(routes, seen)))


def test_listing_works_when_only_ad_access_is_present_and_other_scopes_are_not():
    seen = []
    accounts = call({"me/adaccounts": (200, {"data": [ACCT]})}, seen)
    assert accounts == [ACCT]
    # nothing about Pages, Instagram, Catalogs, Leads or WhatsApp was asked
    assert seen == ["me/adaccounts"]


def test_system_user_token_lists_through_assigned_accounts():
    seen = []
    accounts = call({"me/adaccounts": (400, PERM_ERR),
                     "me/assigned_ad_accounts": (200, {"data": [ACCT]})}, seen)
    assert accounts == [ACCT]
    assert seen == ["me/adaccounts", "me/assigned_ad_accounts"]


def test_system_user_token_lists_through_client_business_edge():
    accounts = call({"me/adaccounts": (400, PERM_ERR),
                     "me/assigned_ad_accounts": (400, PERM_ERR),
                     "me": (200, {"client_business_id": "999", "id": "1"}),
                     "999/owned_ad_accounts": (200, {"data": [ACCT]})})
    assert accounts == [ACCT]


def test_falls_back_to_ad_accounts_named_in_the_token_grant():
    routes = {
        "me/adaccounts": (400, PERM_ERR), "me/assigned_ad_accounts": (400, PERM_ERR),
        "me": (200, {"id": "1"}),
        "debug_token": (200, {"data": {"scopes": OTHER_SCOPES + ["ads_read"],
                                       "granular_scopes": [{"scope": "ads_read", "target_ids": ["111"]}]}}),
        "act_111": (200, ACCT),
    }
    assert call(routes) == [ACCT]


def test_genuinely_empty_answer_is_not_an_error():
    assert call({"me/adaccounts": (200, {"data": []})}) == []


def test_missing_ad_permission_surfaces_metas_error_and_only_ad_diagnostics():
    routes = {
        "me/adaccounts": (400, PERM_ERR), "me/assigned_ad_accounts": (400, PERM_ERR),
        "me": (200, {"id": "1"}),
        "debug_token": (200, {"data": {"scopes": OTHER_SCOPES, "granular_scopes": []}}),
    }
    with pytest.raises(m.MetaAdAccountsError) as exc:
        call(routes)
    e = exc.value
    assert (e.code, e.http_status) == (200, 400)
    assert e.missing == ["ads_read"]
    text = e.user_message
    assert "(#200) Missing Permissions" in text and "code 200" in text
    assert "Ad permissions on this connection: none." in text
    assert "Missing: ads_read" in text
    # unrelated permissions are not dumped into the message
    for unrelated in OTHER_SCOPES:
        assert unrelated not in text


def test_error_does_not_claim_a_missing_permission_when_the_grant_is_unknown():
    routes = {"me/adaccounts": (400, PERM_ERR), "me/assigned_ad_accounts": (400, PERM_ERR),
              "me": (200, {"id": "1"}), "debug_token": (400, {"error": {"message": "x", "code": 190}})}
    with pytest.raises(m.MetaAdAccountsError) as exc:
        call(routes)
    assert exc.value.granted is None and exc.value.missing == []
    assert "Missing: ads_read" not in exc.value.user_message


def test_ads_permission_present_but_no_account_assigned_is_not_reported_as_missing_scope():
    routes = {
        "me/adaccounts": (400, {"error": {"message": "(#200) Not allowed", "code": 200, "error_subcode": 1}}),
        "me/assigned_ad_accounts": (400, PERM_ERR), "me": (200, {"id": "1"}),
        "debug_token": (200, {"data": {"scopes": ["ads_read", "ads_management"], "granular_scopes": []}}),
    }
    with pytest.raises(m.MetaAdAccountsError) as exc:
        call(routes)
    assert exc.value.missing == []
    assert "subcode 1" in exc.value.user_message
    assert "Ad permissions on this connection: ads_read, ads_management." in exc.value.user_message


def test_server_side_graph_failure_is_not_blamed_on_the_connection():
    err = {"error": {"message": "Service unavailable", "code": 2}}
    with pytest.raises(m.MetaAdAccountsError) as exc:
        call({"me/adaccounts": (500, err), "me/assigned_ad_accounts": (500, err), "me": (500, err)})
    assert exc.value.http_status == 502


def test_other_features_errors_are_returned_unchanged_not_rewritten_as_ad_errors():
    """Feature endpoints (catalogs, leads, publishing) keep Meta's own message."""
    err = m.graph_error({"error": {"message": "(#200) requires catalog_management", "code": 200}})
    assert err["message"] == "(#200) requires catalog_management"
    assert m.graph_error({"data": []}) is None
