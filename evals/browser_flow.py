"""Real-browser run of the full flow, with screenshots in evals/final/ (PLAN.md section 8.2).

    MAA_FRONTEND_URL=http://localhost:3000 python -m evals.browser_flow [step ...]

Steps: signup, pages, campaigns, strategy_pdf. Credentials come from the same env vars as the pytest harness; nothing is printed or saved.
The signup step NEVER submits a business-email signup: that would create a real account in the shared auth project.
Each step prints `STEP name: PASS|FAIL|BLOCKED <evidence>` and writes screenshots next to the other evidence.
"""
from __future__ import annotations

import re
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
    """Load every engine page as the pilot: screenshot, and list the console errors / failed calls seen.
    Writes evals/final/pages.md (route, console errors, 4xx/5xx calls, screenshot)."""
    c = api.pilot()
    c.label = "gymshark"
    report, rows, bad = [], [], 0
    with B.logged_in(c) as s:
        base = B.frontend_url()
        for name, route in PAGES:
            s.errors.clear()
            s.page.goto(base + route, wait_until="networkidle", timeout=180000)
            s.page.wait_for_timeout(5000)
            s.dismiss_cookies()
            shot = s.shot(f"page-{name}")
            errs = [e for e in s.errors if "Permissions-Policy" not in e]
            console = [e for e in errs if e.startswith("console:")]
            http = [e for e in errs if not e.startswith("console:")]
            bad += bool(errs)
            report.append(f"{route} errors={len(errs)}" + (f" first={errs[0][:110]}" if errs else ""))
            rows.append(f"| {route} | {len(console)} | {len(http)} | {shot.relative_to(B.FINAL_DIR.parent.parent).as_posix()} |"
                        + (f" {errs[0][:100]} |" if errs else " |"))
    for line in report:
        print("   ", line)
    (B.FINAL_DIR / "pages.md").write_text(
        "# Page sweep (real browser, logged in as the Gymshark pilot)\n\n"
        "| page | console errors | 4xx/5xx calls | screenshot | first error |\n|---|---|---|---|---|\n"
        + "\n".join(rows) + "\n", encoding="utf-8")
    assert not bad, f"{bad} of {len(PAGES)} pages logged errors"
    return f"({len(PAGES)} pages, no console errors or failed calls)"


VISUAL_WORDS = re.compile(r"generate visual|generating visual|regenerat\w* visual|retry|download|could not be generated|"
                          r"image could not|visual could not|no longer available", re.I)


def campaigns():
    """Content Generator with the image feature off: generate Instagram and Facebook posts through the UI and check
    the post cards carry no visual slot, no Generate visual / Regenerate / Download control and no failed-asset
    message, with no console error and no 4xx/5xx call on the way."""
    c = api.pilot()
    c.label = "gymshark"
    from evals.helpers import engines as E
    seen = []
    with B.logged_in(c) as s:
        base = B.frontend_url()
        s.page.goto(base + "/campaigns/", wait_until="networkidle", timeout=180000)
        s.page.wait_for_timeout(3000)
        s.dismiss_cookies()
        s.errors.clear()
        for platform in ("Instagram", "Facebook"):
            s.page.get_by_role("button", name=platform, exact=False).first.click()
            s.page.get_by_placeholder("What are you promoting?").fill(E.GYMSHARK["product"])
            s.page.get_by_role("button", name="Generate Content").click()
            s.page.get_by_text(re.compile(r"\d+ \w+ posts generated")).wait_for(timeout=300000)
            s.page.wait_for_timeout(8000)          # long enough for a background visual to appear if one were created
            cards = s.page.locator("[data-testid=post-visual], img[alt='Generated visual for this post']")
            assert cards.count() == 0, f"{platform}: a visual slot is on the page"
            body = s.page.locator("main").inner_text() if s.page.locator("main").count() else s.page.locator("body").inner_text()
            hits = sorted({m.group(0).lower() for m in VISUAL_WORDS.finditer(body)})
            assert not hits, f"{platform}: visual-related text on the page: {hits}"
            s.shot(f"page-campaigns-{platform.lower()}-no-visual", full_page=True)
            seen.append(platform)
        errs = [e for e in s.errors if "Permissions-Policy" not in e]
        assert not errs, f"{len(errs)} console errors or failed calls: {errs[0][:140]}"
    return f"({', '.join(seen)}: posts generated, no visual slot or control, no console error, no 4xx/5xx call)"


def strategy_pdf():
    """The Strategy page's Export PDF button builds its report in the browser (a popup that calls print()). Capture
    that popup in English and in Arabic (RTL) mode, print it to a PDF with Chromium and run the ST7 checks on it: clean
    text, every page drawn to evals/final/ and, for every page with Arabic, a vision-judge ruling. The Arabic export
    must actually contain Arabic, otherwise the check would pass on nothing."""
    from evals.helpers import pdf_checks
    c = api.pilot()
    c.label = "gymshark"
    out, problems = [], []
    with B.logged_in(c) as s:
        base = B.frontend_url()
        s.page.goto(base + "/strategy-engine/", wait_until="networkidle", timeout=180000)
        s.dismiss_cookies()
        export = s.page.get_by_role("button", name=re.compile(r"^(Export PDF|تصدير PDF)$")).first
        export.wait_for(timeout=180000)        # the saved strategy loads by itself once the brand is known
        for lang, toggle in (("en", "EN"), ("ar", "AR")):
            s.page.get_by_role("button", name=re.compile(toggle)).first.click()
            s.page.wait_for_timeout(1500)
            with s.ctx.expect_page(timeout=60000) as popup:
                s.page.get_by_role("button", name=re.compile(r"^(Export PDF|تصدير PDF)$")).first.click()
            w = popup.value
            w.wait_for_load_state("load")
            w.wait_for_timeout(2000)
            pdf = w.pdf(format="A4", print_background=True)
            w.close()
            res = pdf_checks.analyse(pdf, f"strategy-browser-pdf-{lang}")
            problems += [f"{lang}: {p}" for p in pdf_checks.text_problems(res["text"])]
            problems += [f"{lang}: Arabic does not render: {b}" for b in res["broken"]]
            if lang == "ar" and not res["arabic_pages"]:
                problems.append("ar: the Arabic export contains no Arabic, so nothing was judged")
            out.append(f"{lang}: {res['pages']} pages, {res['arabic_pages']} with Arabic")
    assert not problems, "; ".join(problems)
    return "(" + "; ".join(out) + ", text clean, judge: Arabic renders correctly)"


STEPS = {"signup": signup, "pages": pages, "campaigns": campaigns, "strategy_pdf": strategy_pdf}

if __name__ == "__main__":
    wanted = sys.argv[1:] or list(STEPS)
    results = [_step(n, STEPS[n]) for n in wanted]
    sys.exit(0 if all(results) else 1)
