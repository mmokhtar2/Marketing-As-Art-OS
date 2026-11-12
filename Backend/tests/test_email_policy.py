"""W2 (EM1-EM8): business-email-only accounts, validator and routes.
No network: the calls to the auth provider are replaced by a recorder."""
import base64
import hashlib
import hmac
import json
import time
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api import auth_email
from app.core.auth import get_current_user
from app.services import email_policy as ep

SEED_FREE = ("gmail.com googlemail.com outlook.com hotmail.com live.com msn.com yahoo.com ymail.com "
             "rocketmail.com icloud.com me.com mac.com aol.com proton.me protonmail.com pm.me gmx.com gmx.net "
             "mail.com yandex.com yandex.ru mail.ru qq.com 163.com 126.com zoho.com zohomail.com hey.com "
             "tutanota.com tuta.io fastmail.com inbox.com").split()


@pytest.mark.parametrize("domain", SEED_FREE + ["yahoo.co.uk", "hotmail.fr", "outlook.de", "live.nl", "yahoo.com.ar"])
def test_every_seed_and_family_domain_is_rejected(domain):
    d = ep.validate_business_email(f"x@{domain}")
    assert not d.allowed and d.message == ep.MESSAGE


@pytest.mark.parametrize("email", ["pilot.gymshark@marketingasart.io", "a@company.co.uk", "b@mail.company.com",
                                   "c@google.com", "d@livewire.io", "e@münchen-beispiel.de"])
def test_business_addresses_are_accepted(email):
    assert ep.validate_business_email(email).allowed


@pytest.mark.parametrize("email", ["X@GMAIL.COM", " x@gmail.com ", "x+1@gmail.com", "x@mail.google.com",
                                   "x@GMAIL.com.", "x@ｇｍａｉｌ.com", "x@gmail。com", "x@gmаil.com",
                                   "x@sub.mailinator.com"])
def test_case_whitespace_plus_tag_and_unicode_variants_cannot_bypass(email):
    assert not ep.validate_business_email(email).allowed, email


@pytest.mark.parametrize("email", ["", "no-at-sign", "a@b", "a b@c.com", "a@@c.com", "a@.com", "a@c..com"])
def test_invalid_addresses_are_rejected_with_a_plain_message(email):
    d = ep.validate_business_email(email)
    assert not d.allowed and d.reason == "invalid"


def test_existing_personal_user_is_grandfathered_with_a_dismissible_banner():
    d = ep.validate_business_email("x@gmail.com", existing_user=True)
    assert d.allowed and d.banner and d.banner["dismissible"] is True


def test_admin_override_is_logged(monkeypatch, caplog):
    monkeypatch.setenv("ALLOWED_EMAIL_DOMAINS", "gmail.com, partner.example")
    with caplog.at_level("INFO"):
        d = ep.validate_business_email("x@gmail.com")
    assert d.allowed and d.override
    assert any("override" in r.getMessage().lower() and "gmail.com" in r.getMessage() for r in caplog.records)


def test_lists_are_data_files_not_code():
    for name in ("free_email_domains.json", "disposable_email_domains.json"):
        data = json.loads((ep.DATA_DIR / name).read_text(encoding="utf-8"))
        assert data["count"] == len(data["domains"]) > 100


class _Recorder:
    """Stands in for httpx.AsyncClient; records every call to the auth provider."""
    calls: list = []
    status = 200
    payload: dict = {"user": {"id": "u-1", "identities": [{}]}}

    def __init__(self, *a, **k):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False

    async def _call(self, method, url, **kw):
        type(self).calls.append((method, url, kw.get("json")))

        class R:
            status_code = type(self).status
            headers = {"content-type": "application/json"}

            @staticmethod
            def json():
                return type(self).payload
        return R()

    async def post(self, url, **kw):
        return await self._call("POST", url, **kw)

    async def put(self, url, **kw):
        return await self._call("PUT", url, **kw)

    async def delete(self, url, **kw):
        return await self._call("DELETE", url, **kw)


@pytest.fixture
def client(monkeypatch):
    _Recorder.calls, _Recorder.status = [], 200
    _Recorder.payload = {"user": {"id": "u-1", "identities": [{}]}}
    monkeypatch.setattr(auth_email.httpx, "AsyncClient", _Recorder)
    monkeypatch.setenv("NEXT_PUBLIC_SUPABASE_URL", "https://auth.test")
    monkeypatch.setenv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "service")
    monkeypatch.delenv("ALLOWED_EMAIL_DOMAINS", raising=False)
    app = FastAPI()
    app.include_router(auth_email.router)
    app.state.user = {"id": "u-9", "email": "x@gmail.com",
                      "created_at": (datetime.now(timezone.utc) - timedelta(days=90)).isoformat()}
    app.dependency_overrides[get_current_user] = lambda: app.state.user
    return TestClient(app)


def test_signup_with_a_personal_address_is_4xx_and_creates_nothing(client):
    r = client.post("/api/auth/signup", json={"email": "x@gmail.com", "password": "not-a-real-account-1"})
    assert r.status_code == 422 and r.json()["detail"]["message"] == ep.MESSAGE
    assert _Recorder.calls == [], "no account, user row or confirmation email may be created"


def test_signup_with_a_work_address_creates_the_user_once(client):
    r = client.post("/api/auth/signup", json={"email": " A@Company.co.uk ", "password": "long-enough-1"})
    assert r.status_code == 200 and r.json()["needs_email_confirmation"] is True
    assert _Recorder.calls == [("POST", "https://auth.test/auth/v1/signup",
                                {"email": "a@company.co.uk", "password": "long-enough-1"})]


def test_precheck_endpoint_mirrors_the_rule_for_every_entry_point(client):
    for entry in ep.ENFORCED_ENTRY_POINTS:
        assert client.post("/api/auth/email-policy/check",
                           json={"email": "x@outlook.com", "entry_point": entry}).status_code == 422
        assert client.post("/api/auth/email-policy/check",
                           json={"email": "x@company.com", "entry_point": entry}).status_code == 200
    assert client.post("/api/auth/email-policy/check", json={"email": "x@c.com", "entry_point": "nope"}).status_code == 400


def test_magic_link_never_creates_a_personal_account_but_serves_existing_users(client):
    r = client.post("/api/auth/magic-link", json={"email": "x@gmail.com"})
    assert r.status_code == 200 and _Recorder.calls[-1][2] == {"email": "x@gmail.com", "create_user": False}
    _Recorder.status = 422  # the provider says: no such user
    r = client.post("/api/auth/magic-link", json={"email": "new@gmail.com"})
    assert r.status_code == 422 and r.json()["detail"]["message"] == ep.MESSAGE
    _Recorder.status = 200
    client.post("/api/auth/magic-link", json={"email": "x@company.com"})
    assert _Recorder.calls[-1][2] == {"email": "x@company.com", "create_user": True}


def test_email_change_requires_a_work_address_even_for_a_grandfathered_user(client):
    r = client.post("/api/auth/email-change", json={"new_email": "other@yahoo.com"},
                    headers={"Authorization": "Bearer t"})
    assert r.status_code == 422 and _Recorder.calls == []
    r = client.post("/api/auth/email-change", json={"new_email": "me@company.com"},
                    headers={"Authorization": "Bearer t"})
    assert r.status_code == 200 and _Recorder.calls[-1][:2] == ("PUT", "https://auth.test/auth/v1/user")


def test_invite_refuses_personal_addresses(client):
    assert client.post("/api/auth/invite", json={"email": "x@hotmail.com"}).status_code == 422
    assert client.post("/api/auth/invite", json={"email": "x@company.com"}).status_code == 501


def test_social_login_existing_personal_user_keeps_access_with_banner(client):
    r = client.post("/api/auth/social-check")
    assert r.status_code == 200 and r.json()["banner"]["dismissible"] is True and _Recorder.calls == []


def test_social_login_new_personal_account_is_rejected_and_removed(client):
    client.app.state.user = {"id": "u-new", "email": "new@gmail.com",
                             "created_at": datetime.now(timezone.utc).isoformat()}
    r = client.post("/api/auth/social-check")
    assert r.status_code == 403 and r.json()["detail"]["message"] == ep.MESSAGE
    assert _Recorder.calls == [("DELETE", "https://auth.test/auth/v1/admin/users/u-new", None)]


def test_social_login_workspace_account_on_a_company_domain_passes(client):
    client.app.state.user = {"id": "u-ws", "email": "sam@company.com",
                             "created_at": datetime.now(timezone.utc).isoformat()}
    assert client.post("/api/auth/social-check").status_code == 200 and _Recorder.calls == []


def test_email_status_banner_only_for_personal_addresses(client):
    assert client.get("/api/auth/email-status").json()["personal_email"] is True
    client.app.state.user = {"id": "u", "email": "sam@company.com"}
    assert client.get("/api/auth/email-status").json() == {"personal_email": False, "banner": None}


def _signed(secret_b64: str, body: bytes) -> dict:
    wid, ts = "msg_1", str(int(time.time()))
    sig = base64.b64encode(hmac.new(base64.b64decode(secret_b64), f"{wid}.{ts}.".encode() + body,
                                    hashlib.sha256).digest()).decode()
    return {"webhook-id": wid, "webhook-timestamp": ts, "webhook-signature": f"v1,{sig}",
            "content-type": "application/json"}


def test_before_user_created_hook_rejects_personal_and_allows_work(client, monkeypatch):
    secret = base64.b64encode(b"hook-secret-for-tests").decode()
    monkeypatch.setenv("SUPABASE_AUTH_HOOK_SECRET", f"v1,whsec_{secret}")
    for email, status in (("x@gmail.com", 403), ("x@mailinator.com", 403), ("x@company.com", 200)):
        body = json.dumps({"user": {"email": email}}).encode()
        r = client.post("/api/auth/hooks/before-user-created", content=body, headers=_signed(secret, body))
        assert r.status_code == status, email
    assert r.json() == {}


def test_before_user_created_hook_refuses_unsigned_calls(client, monkeypatch):
    body = json.dumps({"user": {"email": "x@company.com"}}).encode()
    assert client.post("/api/auth/hooks/before-user-created", content=body).status_code == 401
    monkeypatch.setenv("SUPABASE_AUTH_HOOK_SECRET", "v1,whsec_" + base64.b64encode(b"k").decode())
    assert client.post("/api/auth/hooks/before-user-created", content=body,
                       headers={"webhook-id": "a", "webhook-timestamp": str(int(time.time())),
                                "webhook-signature": "v1,AAAA"}).status_code == 401
