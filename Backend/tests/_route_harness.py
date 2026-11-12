"""Shared helpers for route-level contract tests.

These call the real route functions in-process with the model, the database
and the governed pipeline stubbed at their boundaries, then apply the SAME
assertions `evals/` applies to the deployed API (the eval helpers are
imported, not copied). They prove the code path; the live checks in `evals/`
prove the deployment.
"""
import asyncio
import json
import sys
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import main  # noqa: E402
from evals.helpers import engines as E, math_checks as M, text_checks as T  # noqa: E402,F401

GYMSHARK_CTX = {
    "brand_name": "Gymshark", "slogan": "Be a visionary.", "industry": "E-Commerce & Retail",
    "tone": "Energetic & Youthful", "colors": ["#000000", "#FFFFFF", "#4A5568", "#E2E8F0"],
    "product_service": ("High-performance seamless workout apparel, activewear, gym clothes, athletic "
                        "accessories for men and women"),
    "target_market": "18-34 worldwide", "business_type": "E-Commerce Store", "primary_platform": "Instagram",
    "audience_geographic": ["UK", "US", "UAE", "global", "urban/metropolitan"],
    "audience_business_type": ["consumer goods/retail brand", "subscription-based service model"],
    "audience_offer": ["sustainability-focused product", "customer experience enhancement service"],
    "audience_channels": ["social media and visual platforms"],
    "competitors": [{"name": "Lululemon", "url": "https://lululemon.com"},
                    {"name": "Alphalete Athletics", "url": "https://alphaleteathletics.com"}],
}
HARBOUR_CTX = {
    "brand_name": "Harbour & Finch Legal", "slogan": "Clarity in every clause.", "industry": "Legal Services",
    "tone": "Calm & Authoritative", "colors": ["#0B3D2E", "#F4F1EA", "#B08D57", "#1C1C1C"],
    "product_service": "Commercial contract review and employment law advice for small businesses",
    "target_market": "Business owners 35-60 in Canada",
    "competitors": [{"name": "Clio", "url": "https://clio.com"}, {"name": "LegalZoom", "url": "https://legalzoom.com"}],
}
USERS = {"gymshark": {"id": "owner-gym", "email": "pilot.gymshark@marketingasart.io"},
         "second": {"id": "owner-law", "email": "pilot.harbourlaw@marketingasart.io"}}
BRAND_IDS = {"owner-gym": "brand-gym", "owner-law": "brand-law"}
CONTEXTS = {"brand-gym": GYMSHARK_CTX, "brand-law": HARBOUR_CTX}


def run(coro):
    return asyncio.get_event_loop_policy().new_event_loop().run_until_complete(coro)


class Fakes:
    """Installs the stubs and records what was persisted and prompted."""

    def __init__(self, monkeypatch, contexts=None):
        self.contexts = {k: dict(v) for k, v in (contexts or CONTEXTS).items()}
        self.prompts: list[str] = []
        self.saved: list[tuple] = []
        self.replies: list = []
        mp = monkeypatch

        async def _load(brand_id, owner_id):
            return dict(self.contexts.get(brand_id, {})) if BRAND_IDS.get(owner_id) == brand_id else {}

        async def _save(brand_id, owner_id, patch):
            if BRAND_IDS.get(owner_id) == brand_id:
                self.contexts.setdefault(brand_id, {}).update({k: v for k, v in patch.items()
                                                               if v not in (None, "", [], {})})
            return self.contexts.get(brand_id, {})

        async def _brand_id(owner_id, name_hint=""):
            return BRAND_IDS[owner_id]

        async def _noop(*a, **k):
            return None

        async def _insert(table, data):
            self.saved.append((table, data))

        async def _chat(messages, **kw):
            self.prompts.append(messages[-1]["content"])
            reply = self._next()
            text = reply if isinstance(reply, str) else json.dumps(reply)
            validate = kw.get("validate")
            if validate:
                validate(text)
            return text

        async def _nvidia(model=None, messages=None, **kw):
            self.prompts.append(messages[-1]["content"])
            reply = self._next()
            text = reply if isinstance(reply, str) else json.dumps(reply)
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=text))])

        async def _governed(*, generate, **kw):
            parsed, _raw = await generate("test/model")
            return SimpleNamespace(output=parsed, blocked=False, judge_score=None, ikp=None, request_id="req-1",
                                   validation_action="pass", escalation_reason=None, selected_model="test/model",
                                   complexity="medium", public=lambda: {"model": "test/model"})

        async def _fetch(url, max_chars=2500):
            return {"fetched": False, "url": url, "reason": "blocked in tests"}

        mp.setattr(main, "_load_brand_profile", _load)
        mp.setattr(main, "_save_brand_profile", _save)
        mp.setattr(main, "_get_or_create_brand_id", _brand_id)
        mp.setattr(main, "_verify_brand_owner", _noop)
        mp.setattr(main, "_enforce_inspection_inference_budget", _noop)
        mp.setattr(main, "db_insert_async", _insert)
        mp.setattr(main, "db_upsert_async", _insert)
        mp.setattr(main, "log_event", lambda *a, **k: None)
        mp.setattr(main, "chat_with_fallback", _chat)
        mp.setattr(main, "call_nvidia_with_timeout", _nvidia)
        mp.setattr(main, "run_governed", _governed)
        mp.setattr(main, "_fetch_public_page_text", _fetch)
        mp.setattr(main, "supabase_request", lambda *a, **k: {"id": "rec-1"})
        mp.setattr(main, "_HAS_STRATEGY_ENGINE", False)
        # No network from tests: the shared cache stays in-process, and visual
        # jobs (W5) are only started by tests that ask for them.
        from app.services import cache as _cache
        mp.setattr(_cache, "enabled", lambda: False)
        self.real_attach_visuals = main._attach_visuals
        mp.setattr(main, "_attach_visuals", _noop)
        main._visual_tasks.clear()

    def reply(self, *items):
        """Queue model replies (dict or str). The last one repeats."""
        self.replies = list(items)
        return self

    def _next(self):
        return self.replies.pop(0) if len(self.replies) > 1 else self.replies[0]
