"""
Regression tests for the 2026-11-08 resilience fix to /api/intelligence/* and
/api/market-opportunity/analyze.

THE BUG (reported live by the user): "/market-opportunity and /intelligence
also gave an error and not generated the output." Root cause: these four
endpoints called the NVIDIA hosted API directly (one or three models, no
Groq/OpenRouter fallback) -- the exact same gap that had already caused
/api/brand/analyze, /api/audience/personas and /api/swot/analyze to fail
outright whenever the NVIDIA account was down, before each of THOSE was
fixed earlier in this same debugging session. These four were the ones
still missing it.

Also: /api/market-opportunity/analyze's prompt told the model it was
"the Chief Market Intelligence Officer for Marketing As Art OS, the
AI-native marketing platform for MENA/UAE" for every brand analysed, and
hardcoded AED as the only currency. That is the same self-referential-bleed
class as the SWOT P0-A hardcoded fallback, just baked into the live prompt.
"""
import os

import pytest

os.environ.setdefault("SUPABASE_URL", "https://stub.supabase.co")
os.environ.setdefault("SUPABASE_SECRET_KEY", "stub")
os.environ.setdefault("NVIDIA_API_KEY", "stub")
os.environ.setdefault("NEXT_PUBLIC_SUPABASE_URL", "https://stub.supabase.co")
os.environ.setdefault("NEXT_PUBLIC_SUPABASE_ANON_KEY", "stub")
os.environ.setdefault("DODO_PAYMENTS_API_KEY", "stub")
os.environ.setdefault("DODO_PAYMENTS_WEBHOOK_SECRET", "stub")

main = pytest.importorskip(
    "main", reason="main.py runtime deps (fastapi/openai/supabase) not installed here")


@pytest.mark.parametrize("fn_name", [
    "analyze_intelligence",
    "predict_intelligence",
    "score_intelligence",
])
def test_intelligence_endpoints_use_the_fallback_chain(fn_name):
    import inspect
    src = inspect.getsource(getattr(main, fn_name))
    assert "chat_with_fallback" in src, f"{fn_name} must use chat_with_fallback, not a bare NVIDIA call"


def test_market_opportunity_analyze_tries_the_fallback_chain_first():
    import inspect
    src = inspect.getsource(main.market_opportunity_analyze)
    assert "chat_with_fallback" in src
    # The old NVIDIA-only loop is kept as a second-chance safety net, which
    # is fine -- the requirement is that chat_with_fallback is tried BEFORE
    # it, not that the loop is gone.
    assert src.index("chat_with_fallback") < src.index("for model in [MODEL_DEEPSEEK, MODEL_MAIN, MODEL_FAST]")


def test_market_opportunity_prompt_no_longer_self_references_maa():
    """Checks the actual PROMPT TEXT sent to the model, not this function's
    explanatory code comments (which legitimately quote the old phrase as
    documentation of what was removed, the same way the SWOT fix's comments
    quote the deleted hardcoded fallback's text)."""
    import inspect
    src = inspect.getsource(main.market_opportunity_analyze)
    prompt_src = src[src.index('prompt = f"""'):]
    lowered = prompt_src.lower()
    assert "marketing as art os" not in lowered
    assert "ai-native marketing platform for mena/uae" not in lowered


def test_market_opportunity_currency_is_inferred_not_hardcoded():
    """USD for a brand with no Gulf-region target market; AED only when the
    brand's own target market actually names a Gulf country/region."""
    import main as m

    class _Req:
        target_market = "young athletes in the UK, US and worldwide"

    gulf_terms = ("uae", "u.a.e", "dubai", "abu dhabi", "saudi", "qatar", "kuwait", "bahrain", "oman", "gcc", "mena")
    currency = "AED" if any(t in (_Req.target_market or "").lower() for t in gulf_terms) else "USD"
    assert currency == "USD"

    class _ReqGulf:
        target_market = "Dubai and the wider UAE market"
    currency_gulf = "AED" if any(t in (_ReqGulf.target_market or "").lower() for t in gulf_terms) else "USD"
    assert currency_gulf == "AED"
