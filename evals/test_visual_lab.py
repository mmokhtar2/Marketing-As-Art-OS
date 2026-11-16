"""VL1-VL6, AF1-AF3: Visual Lab. AF1/AF2 are source scans and need no login."""
import base64
import io
import json
import os
import re

import pytest
from PIL import Image

from evals.helpers import api, engines as E, text_checks as T

AUTOFIX = re.compile(r"auto[-_ ]?fix", re.I)
SKIP_DIRS = {"node_modules", ".next", ".venv", "__pycache__", "_to_delete", "test-results", ".git", "audit"}
EXTS = {".py", ".ts", ".tsx", ".js", ".jsx", ".json", ".md"}


def _scan_source(sub):
    hits = []
    for root, dirs, files in os.walk(api.ROOT / sub):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for f in files:
            if os.path.splitext(f)[1] in EXTS and f != "package-lock.json":
                p = os.path.join(root, f)
                for n, line in enumerate(open(p, encoding="utf-8", errors="ignore"), 1):
                    if AUTOFIX.search(line):
                        hits.append(f"{os.path.relpath(p, api.ROOT)}:{n}: {line.strip()[:90]}")
    return hits


def _creative():
    img = Image.new("RGB", (1080, 1080), "#000000")
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return base64.b64encode(buf.getvalue()).decode()


def _analyze(brand, linked=True):
    body = {"image_b64": _creative(), "file_name": "eval-creative.png", "platform": "Instagram"}
    if linked:
        body["brand_id"] = brand.brand_id
    return brand.post("/api/vision/analyze", json=body)


@pytest.mark.check("AF1")
def test_af1_no_autofix_control_in_ui(run_no):
    hits = _scan_source("Frontend/app") + _scan_source("Frontend/components")
    assert not hits, hits[:6]


@pytest.mark.check("AF2")
def test_af2_no_autofix_code_anywhere(run_no):
    hits = _scan_source("Backend") + _scan_source("Frontend")
    assert not hits, f"{len(hits)} references, e.g. {hits[:6]}"


@pytest.mark.check("AF3")
def test_af3_page_has_no_errors(run_no, brand):
    from evals.helpers import browser as B
    B.frontend_url()  # BLOCKED, never a pass, when no frontend is configured
    with B.logged_in(brand) as s:
        page = s.page
        page.goto(B.frontend_url() + "/vision-lab/", wait_until="networkidle", timeout=180000)
        s.dismiss_cookies()
        s.shot(f"visual-lab-load-{brand.label}")
        assert not s.errors, f"errors on load: {s.errors[:14]}"
        # every remaining action: upload a creative, let the analysis finish
        png = api.ROOT / "evals" / "runs" / "_eval-creative.png"
        png.parent.mkdir(parents=True, exist_ok=True)
        Image.new("RGB", (1080, 1080), "#000000").save(png)
        # a user cannot click Upload until the brand profile has loaded
        page.get_by_role("button", name="Upload Creative").wait_for(state="visible", timeout=120000)
        expect_enabled = page.get_by_role("button", name="Upload Creative")
        expect_enabled.wait_for(state="visible")
        page.wait_for_function("() => { const b=[...document.querySelectorAll('button')].find(x=>/Upload Creative/.test(x.textContent)); return b && !b.disabled; }", timeout=120000)
        page.locator("input[type=file]").first.set_input_files(str(png))
        page.wait_for_timeout(2000)
        # wait for the analysis to finish (the vision model needs 15-70s), not for a fixed delay
        page.get_by_text(re.compile(r"analy[sz]ing", re.I)).first.wait_for(state="hidden", timeout=240000)
        page.wait_for_timeout(1500)
        s.dismiss_cookies()
        s.shot(f"visual-lab-analysed-{brand.label}")
        # Next's own route announcer is an empty role=alert element; only a banner with text is an error banner
        banners = [t.strip() for t in
                   page.locator("[role=alert]:not(next-route-announcer *), .error-banner").all_inner_texts() if t.strip()]
        assert not s.errors and not banners, (s.errors + banners)[:6]


@pytest.mark.check("VL1")
def test_vl1_scoring_needs_linked_brand(run_no, brand):
    r = _analyze(brand, linked=False)
    assert r.status_code in (400, 409, 422), f"unlinked scoring returned HTTP {r.status_code}"
    data = _analyze(brand).json()
    ref = json.dumps(E.find_all(data, "brand_reference", "reference")).upper()
    assert all(c.upper() in ref for c in E.profile(brand)["colours"][:2]), "brand colours are not the reference"


@pytest.mark.check("VL2")
def test_vl2_states_analysed_file(run_no, brand):
    data = _analyze(brand).json()
    assert "eval-creative.png" in json.dumps(data) and E.find_all(data, "thumbnail", "thumbnail_url"), \
        "response does not state the analysed file and thumbnail"


@pytest.mark.check("VL3")
def test_vl3_platform_fit(run_no, brand):
    data = _analyze(brand).json()
    fit = [f for f in E.find_all(data, "platform_fit") if isinstance(f, dict)]
    assert fit and fit[0].get("scale") and isinstance(fit[0].get("scores"), dict), "no platform fit with a stated scale"
    scores = fit[0]["scores"]
    assert fit[0].get("winner") == max(scores, key=scores.get), "stated winner is not the maximum"
    assert not T.internal_tokens(data), T.internal_tokens(data)[:3]


@pytest.mark.check("VL4")
def test_vl4_recommendations_reference_region(run_no, brand):
    recs = [r for v in E.find_all(_analyze(brand).json(), "recommendations") if isinstance(v, list) for r in v]
    assert recs, "no recommendations"
    for r in recs:
        assert isinstance(r, dict) and r.get("region") and r.get("sub_score"), f"recommendation lacks region/sub-score: {r}"


@pytest.mark.check("VL5")
def test_vl5_no_not_connected_text(run_no):
    page = (api.ROOT / "Frontend/app/(dashboard)/vision-lab/page.tsx").read_text(encoding="utf-8", errors="ignore")
    assert "NOT CONNECTED" not in page.upper().replace("_", " "), "NOT CONNECTED text on the Visual Lab page"
    for label in ("LOCAL DEMO", "BANDED IN BROWSER"):
        assert label not in page.upper(), f"{label} label on the Visual Lab page"


@pytest.mark.check("VL6")
def test_vl6_no_other_tenant_content(run_no, brand):
    blob = json.dumps(_analyze(brand).json())
    assert "Agent Core" not in blob, "default-context content ('Agent Core') in the response"
    hits = T.cross_brand_terms(json.loads(blob), E.other(brand)["terms"][:3])
    assert not hits, hits[:3]
