"""EM1-EM8: business-email-only accounts. The validator is pure code, so these
run without a login. Server enforcement is exercised against the backend."""
import importlib
import sys

import pytest

from evals.helpers import api

sys.path.insert(0, str(api.ROOT / "Backend"))
FREE = ("gmail.com googlemail.com outlook.com hotmail.com live.com msn.com yahoo.com ymail.com rocketmail.com "
        "icloud.com me.com mac.com aol.com proton.me protonmail.com pm.me gmx.com gmx.net mail.com yandex.com "
        "yandex.ru mail.ru qq.com 163.com 126.com zoho.com zohomail.com hey.com tutanota.com tuta.io "
        "fastmail.com inbox.com yahoo.co.uk hotmail.fr outlook.de live.nl").split()
MESSAGE = ("Please use your work email. Personal addresses such as Gmail or Outlook aren't accepted "
           "for business accounts.")


def _policy():
    try:
        return importlib.import_module("app.services.email_policy")
    except ImportError as e:
        pytest.fail(f"no server-side validator app.services.email_policy: {e}")


def _rejected(email, **kw):
    res = _policy().validate_business_email(email, **kw)
    return (not res.allowed), res


@pytest.mark.check("EM1")
@pytest.mark.parametrize("domain", FREE)
def test_em1_free_domains_rejected(run_no, domain):
    rejected, res = _rejected(f"x@{domain}")
    assert rejected, f"x@{domain} was accepted"


@pytest.mark.check("EM1")
def test_em1_server_rejects_signup(run_no):
    c = api.pilot()
    r = c.post("/api/auth/signup", auth=False, json={"email": "x@gmail.com", "password": "not-a-real-account-1"})
    assert 400 <= r.status_code < 500 and r.status_code != 404, f"signup API returned HTTP {r.status_code}"


@pytest.mark.check("EM2")
def test_em2_clear_message(run_no):
    rejected, res = _rejected("x@outlook.com")
    assert rejected and res.message == MESSAGE, getattr(res, "message", None)


@pytest.mark.check("EM3")
@pytest.mark.parametrize("email", ["pilot.gymshark@marketingasart.io", "a@company.co.uk", "b@mail.company.com"])
def test_em3_business_accepted(run_no, email):
    rejected, res = _rejected(email)
    assert not rejected, f"{email} rejected: {res.message}"


@pytest.mark.check("EM4")
@pytest.mark.parametrize("email", ["X@GMAIL.COM", " x@gmail.com ", "x+1@gmail.com", "x@mail.google.com",
                                   "x@GMAIL.com.", "x@ｇｍａｉｌ.com", "x@gmail。com"])
def test_em4_no_bypass(run_no, email):
    rejected, _ = _rejected(email)
    assert rejected, f"{email!r} bypassed the block"


@pytest.mark.check("EM5")
@pytest.mark.parametrize("domain", ["mailinator.com", "guerrillamail.com", "10minutemail.com", "tempmail.com",
                                    "yopmail.com"])
def test_em5_disposable_rejected(run_no, domain):
    rejected, _ = _rejected(f"x@{domain}")
    assert rejected, f"disposable x@{domain} accepted"


@pytest.mark.check("EM6")
@pytest.mark.parametrize("entry", ["signup", "email_change", "invite", "magic_link", "social_login"])
def test_em6_every_entry_point_enforces(run_no, entry):
    points = getattr(_policy(), "ENFORCED_ENTRY_POINTS", {})
    assert entry in points, f"{entry} not enforced (enforced: {sorted(points)})"


@pytest.mark.check("EM7")
def test_em7_existing_users_grandfathered(run_no):
    res = _policy().validate_business_email("x@gmail.com", existing_user=True)
    assert res.allowed and getattr(res, "banner", False), "existing personal-email user is locked out or has no banner"


@pytest.mark.check("EM8")
def test_em8_admin_override(run_no, monkeypatch, caplog):
    monkeypatch.setenv("ALLOWED_EMAIL_DOMAINS", "gmail.com, partner.example")
    with caplog.at_level("INFO"):
        res = _policy().validate_business_email("x@gmail.com")
    assert res.allowed, "ALLOWED_EMAIL_DOMAINS did not override"
    assert any("override" in r.getMessage().lower() for r in caplog.records), "override not logged"
