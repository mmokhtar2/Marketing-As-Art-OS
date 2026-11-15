"""Brand with '18-34' in its target market: leaked captions are stripped, regenerated once, never quoted back."""
import json
from tests._route_harness import Fakes, USERS, main, run
from tests.test_w11_w12_audience_brand_dna import DNA, _dna


LEAK = {**DNA, "voice_guide": {**DNA["voice_guide"],
        "sample_captions": ["Built for the 18-34 demographic", "Gymshark two 18-34 generation", "Gymshark three"]}}


def test_stripped_captions_are_regenerated_and_not_quoted(monkeypatch):
    fakes = Fakes(monkeypatch)
    fakes.reply(LEAK)
    calls = []
    orig = main._regenerate_brand_captions

    async def fake(req, slogan, parsed):
        calls.append(1)
        return {"sample_captions": ["Gymshark one", "Gymshark two", "Gymshark three"], "dos": [], "donts": []}
    monkeypatch.setattr(main, "_regenerate_brand_captions", fake)
    body = dict(brand_name="Gymshark", industry="E-Commerce & Retail", tone="Energetic",
                colors=["#000000", "#FFFFFF", "#4A5568", "#E2E8F0"], product_service="gym wear",
                target_market="18-34 worldwide", slogan="Be a visionary.")
    out = run(main.analyze_brand(main.BrandDNARequest(**body), current_user=USERS["gymshark"]))
    caps = out["brand_dna"]["voice_guide"]["sample_captions"]
    assert calls and len(caps) == 3 and "18-34" not in json.dumps(out["brand_dna"])
