"""W6 (VL1-VL6, AF2): Visual Lab route, in-process with the vision model
stubbed. Applies the assertions of evals/test_visual_lab.py."""
import base64
import io
import json
import re
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from PIL import Image

from tests._route_harness import E, Fakes, T, USERS, main, run

PLATFORMS = list(main.VISUAL_LAB_PLATFORMS)


def _creative():
    buf = io.BytesIO()
    Image.new("RGB", (1080, 1080), "#000000").save(buf, "PNG")
    return base64.b64encode(buf.getvalue()).decode()


def _analysis(brand="Gymshark", **over):
    out = {"design_quality_score": 7, "engagement_prediction": "High", "brand_alignment": f"On brand for {brand}.",
           "visual_hierarchy": "clear", "color_effectiveness": "strong", "text_readability": "good",
           "cta_effectiveness": "weak",
           "improvements": [{"text": "Add a CTA", "location": "bottom-right corner", "sub_score": "cta_effectiveness",
                             "expected_impact": "clearer next step"},
                            {"text": "Generic tip with no region"}],
           "platform_fit": {p: {"score": 40 + i * 7, "reason": "r"} for i, p in enumerate(PLATFORMS)},
           "overall_verdict": f"A clean {brand} creative that needs a call to action."}
    out.update(over)
    return out


@pytest.fixture
def lab(monkeypatch):
    fakes = Fakes(monkeypatch)
    state = {"replies": [_analysis()]}

    async def _gw(messages, candidates, **kw):
        fakes.prompts.append(messages[-1]["content"][-1]["text"])
        reply = state["replies"].pop(0) if len(state["replies"]) > 1 else state["replies"][0]
        return SimpleNamespace(success=True, parsed=reply, text=json.dumps(reply), provider="p", model="m",
                               correlation_id="cid")

    monkeypatch.setattr(main.generation_gateway, "run", _gw)
    monkeypatch.setattr(main, "_gateway_vision_candidates", lambda models: [])

    def go(who="gymshark", linked=True, **body):
        req = main.VisionRequest(image_b64=_creative(), file_name="eval-creative.png", platform="Instagram",
                                 brand_id=("brand-gym" if who == "gymshark" else "brand-law") if linked else None,
                                 **body)
        return run(main.analyze_vision(req, current_user=USERS[who]))

    return SimpleNamespace(go=go, state=state, fakes=fakes)


def test_vl1_scoring_is_blocked_without_a_linked_brand_and_uses_brand_colours(lab):
    with pytest.raises(HTTPException) as e:
        lab.go(linked=False)
    assert e.value.status_code in (400, 409, 422) and not lab.fakes.prompts, "no model call without a brand"
    data = lab.go()
    ref = json.dumps(E.find_all(data, "brand_reference", "reference")).upper()
    assert "#000000" in ref and "#FFFFFF" in ref


def test_vl2_states_the_analysed_file_with_a_thumbnail(lab):
    data = lab.go()
    assert "eval-creative.png" in json.dumps(data)
    thumb = E.find_all(data, "thumbnail", "thumbnail_url")[0]
    img = Image.open(io.BytesIO(base64.b64decode(thumb.split(",", 1)[1])))
    assert max(img.size) <= 160


def test_vl3_one_scale_and_the_winner_is_the_maximum(lab):
    data = lab.go()
    fit = [f for f in E.find_all(data, "platform_fit") if isinstance(f, dict)][0]
    assert fit["scale"] and isinstance(fit["scores"], dict)
    assert fit["winner"] == max(fit["scores"], key=fit["scores"].get)
    assert not T.internal_tokens(data)


def test_vl3_truncated_verdict_is_retried_then_blocked(lab):
    lab.state["replies"] = [_analysis(overall_verdict="A clean Gymshark creative that...")]
    with pytest.raises(HTTPException) as e:
        lab.go()
    assert e.value.status_code == 502 and len(lab.fakes.prompts) == 3


def test_vl4_recommendations_name_a_region_and_a_sub_score(lab):
    recs = [r for v in E.find_all(lab.go(), "recommendations") if isinstance(v, list) for r in v]
    assert len(recs) == 1, "the tip without a region and sub-score is dropped"
    assert recs[0]["region"] == "bottom-right corner" and recs[0]["sub_score"] == "cta_effectiveness"


def test_vl6_no_default_context_or_other_tenant_content(lab):
    lab.state["replies"] = [_analysis(brand="Harbour & Finch Legal")]
    blob = json.dumps(lab.go(who="second"))
    assert "Agent Core" not in blob
    assert not T.cross_brand_terms(json.loads(blob), ["Gymshark", "Lululemon", "Alphalete"])


def test_af2_removed_control_leaves_no_code_and_no_status_labels_on_the_page():
    root = Path(main.__file__).resolve().parents[1]
    pattern = re.compile(r"auto[-_ ]?fix", re.I)
    hits = []
    for sub in ("Backend", "Frontend/app", "Frontend/components", "Frontend/lib"):
        for path in (root / sub).rglob("*"):
            if path.suffix in {".py", ".ts", ".tsx"} and not ({"node_modules", ".next", "__pycache__", ".venv"} & set(path.parts)):
                if path.name == Path(__file__).name:
                    continue
                if pattern.search(path.read_text(encoding="utf-8", errors="ignore")):
                    hits.append(str(path.relative_to(root)))
    assert not hits, hits
    page = (root / "Frontend/app/(dashboard)/vision-lab/page.tsx").read_text(encoding="utf-8").upper()
    assert "NOT CONNECTED" not in page.replace("_", " ") and "LOCAL DEMO" not in page and "BANDED IN BROWSER" not in page
    assert "/API/IMAGE/GENERATE" not in page, "the Visual Lab no longer starts a follow-up image generation"
