"""Real-browser run of the full flow, with screenshots in evals/final/ (PLAN.md section 8.2).

    MAA_FRONTEND_URL=http://localhost:3000 python -m evals.browser_flow [step ...]

Steps: signup, pages. Credentials come from the same env vars as the pytest harness; nothing is printed or saved.
The signup step NEVER submits a business-email signup: that would create a real account in the shared auth project.
Each step prints `STEP name: PASS|FAIL|BLOCKED <evidence>` and writes screenshots next to the other evidence.
"""
from __future__ import annotations

import sys

from evals.helpers import api, browser as B

REJECT = "Please use your work email"


def _step(name, fn):
    try:
        out = fn()
        print(f"STEP {name}: PASS {out or ''}".rstrip())
        return True
    except api.Blocked as e:
        print(f"STEP {name}: BLOCKED {api.redact(str(e))[:300]}")
    except Exception as e:  # noqa: BLE001 - every failure is reported with its evidence
        print(f"STEP {name}: FAIL {api.redact(str(e))[:400]}")
    return False


def signup():
    """A personal address is rejected in the UI and by the server; a business address passes the form check."""
    from playwright.sync_api import sync_playwright
    base = B.frontend_url()
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_context(viewport={"width": 1440, "height": 900}).new_page()
        s = B.Session(page.context, page)
        page.goto(f"{base}/login/", wait_until="networkidle", timeout=180000)
        s.dismiss_cookies()
        email = page.locator("form").nth(1).locator("input[type=email]")
        pw_field = page.locator("form").nth(1).locator("input[type=password]")
        # 1. personal address: rejected, message shown, nothing created
        email.fill("someone@gmail.com")
        pw_field.fill("Not-A-Real-Password-1!")
        email.blur()
        page.wait_for_timeout(1500)
        page.locator("form").nth(1).locator("button[type=submit]").click()
        page.wait_for_timeout(5000)
        s.shot("signup-personal-email-rejected")
        body = page.locator("body").inner_text()
        assert REJECT in body or "work email" in body.lower() and "aren't accepted" in body.lower(), \
            "no rejection message for a personal address"
        assert "/login" in page.url, "a personal-address signup left the login page"
        # 2. business address: the form raises no rejection
        email.fill("founder@harbour-finch-legal.co.uk")
        email.blur()
        page.wait_for_timeout(2500)
        s.shot("signup-business-email-accepted-by-form")
        form_text = page.locator("form").nth(1).inner_text()
        assert REJECT not in form_text, "a business address was rejected by the form"
        browser.close()
    # 3. the server decides, whatever the form says
    c = api.pilot()
    bad = c.post("/api/auth/signup", auth=False, json={"email": "someone@gmail.com", "password": "Not-A-Real-Password-1!"})
    assert 400 <= bad.status_code < 500, f"server accepted a personal address: HTTP {bad.status_code}"
    ok = c.post("/api/auth/email-policy/check", auth=False, json={"email": "founder@harbour-finch-legal.co.uk"})
    return f"(server rejects personal: HTTP {bad.status_code}; policy check on business address: HTTP {ok.status_code})"


PAGES = [  # (screenshot name, route) - every engine page the plan names, as the logged-in pilot
    ("dashboard", "/dashboard/"), ("brand-dna", "/brand-dna/"), ("audience", "/audience/"), ("swot", "/swot/"),
    ("intelligence", "/intelligence/"), ("strategy", "/strategy-engine/"), ("market-opportunity", "/market-opportunity/"),
    ("campaigns", "/campaigns/"), ("competitor-radar", "/competitor-radar/"), ("visual-lab", "/vision-lab/"),
]


def pages():
    """Load every engine page as the pilot: screenshot, and list the console errors / failed calls seen."""
    c = api.pilot()
    c.label = "gymshark"
    report, bad = [], 0
    with B.logged_in(c) as s:
        base = B.frontend_url()
        for name, route in PAGES:
            s.errors.clear()
            s.page.goto(base + route, wait_until="networkidle", timeout=180000)
            s.page.wait_for_timeout(5000)
            s.dismiss_cookies()
            s.shot(f"page-{name}")
            errs = [e for e in s.errors if "Permissions-Policy" not in e]
            bad += bool(errs)
            report.append(f"{route} errors={len(errs)}" + (f" first={errs[0][:110]}" if errs else ""))
    for line in report:
        print("   ", line)
    assert not bad, f"{bad} of {len(PAGES)} pages logged errors"
    return f"({len(PAGES)} pages, no console errors or failed calls)"


STEPS = {"signup": signup, "pages": pages}

if __name__ == "__main__":
    wanted = sys.argv[1:] or list(STEPS)
    results = [_step(n, STEPS[n]) for n in wanted]
    sys.exit(0 if all(results) else 1)
