"""
Round 3 audit (Part G.4) — regression tests for wiring GROQ_API_KEY_2,
OPENROUTER_API_KEY_2 and NVIDIA_API_KEY_2 into the shared generation
candidate pool as genuine additional rotation capacity.

Background (confirmed live, not assumed): `_gateway_candidates()` /
`_alt_providers()` / `chat_with_fallback()` were fed by exactly ONE Groq key
and ONE OpenRouter key (plus the single NVIDIA key), so one rate-limited or
saturated free-tier key took down the whole race for every endpoint that
depends on it (Brand DNA, SWOT, Market Opportunity, Campaigns, the Revenue
Impact Simulator). The user created three brand-new free-tier accounts and
handed Claude their keys specifically to add as additional candidates, not
to replace the primary ones.

These tests prove:
  1. With only the primary keys set, behavior is byte-for-byte unchanged
     (no "-2" candidates appear, nvidia_client_2 stays None).
  2. With the second keys set, `_alt_providers()` / `_alt_vision_providers()`
     each gain distinctly-named "-2" candidates alongside the primary ones
     (never replacing them).
  3. `_gateway_candidates()` / `_gateway_vision_candidates()` race the
     second NVIDIA key as a separate, distinctly-labeled candidate per
     model when NVIDIA_API_KEY_2 is configured.
  4. The three new keys are never referenced by `app/api/connector.py` (the
     MCP connector's hard isolation must stay untouched by this change).
"""
import importlib
import os

import pytest

os.environ.setdefault("SUPABASE_URL", "https://stub.supabase.co")
os.environ.setdefault("SUPABASE_SECRET_KEY", "stub")
os.environ.setdefault("NVIDIA_API_KEY", "stub-primary-nvidia-key")
os.environ.setdefault("NEXT_PUBLIC_SUPABASE_URL", "https://stub.supabase.co")
os.environ.setdefault("NEXT_PUBLIC_SUPABASE_ANON_KEY", "stub")
os.environ.setdefault("DODO_PAYMENTS_API_KEY", "stub")
os.environ.setdefault("DODO_PAYMENTS_WEBHOOK_SECRET", "stub")

main = pytest.importorskip(
    "main", reason="main.py runtime deps (fastapi/openai/supabase) not installed here")


_SECOND_KEY_ENV_VARS = ("GROQ_API_KEY_2", "OPENROUTER_API_KEY_2", "NVIDIA_API_KEY_2")


@pytest.fixture(autouse=True)
def _clean_second_key_env():
    """Every test starts with none of the three second-key vars set, and
    whatever a test sets is removed afterwards so tests never leak into
    each other via process-global os.environ."""
    saved = {k: os.environ.get(k) for k in _SECOND_KEY_ENV_VARS}
    for k in _SECOND_KEY_ENV_VARS:
        os.environ.pop(k, None)
    yield
    for k, v in saved.items():
        if v is None:
            os.environ.pop(k, None)
        else:
            os.environ[k] = v


def test_no_second_keys_configured_means_no_dash2_candidates():
    """Baseline: with none of the three second keys set (the current prod
    state before this fix is deployed), the candidate pool must be
    unchanged — no "-2"-suffixed providers anywhere, and the module-level
    nvidia_client_2 must be None."""
    assert main.nvidia_client_2 is None
    names = [p[0] for p in main._alt_providers()]
    assert not any(n.endswith("-2") or n.endswith("-2-backup") for n in names)
    vision_names = [p[0] for p in main._alt_vision_providers()]
    assert not any(n.startswith("groq-2") or n.startswith("openrouter-2") for n in vision_names)


def test_groq_key_2_adds_a_distinctly_named_extra_candidate_without_removing_the_primary():
    os.environ["GROQ_API_KEY"] = "stub-groq-key-1"
    os.environ["GROQ_API_KEY_2"] = "stub-groq-key-2"
    try:
        names = [p[0] for p in main._alt_providers()]
        assert "groq" in names, "primary groq candidate must still be present"
        assert "groq-2" in names, "second groq key must add a new, separately-named candidate"
        # Must be an independent credential, not a copy of the primary key.
        by_name = {p[0]: p for p in main._alt_providers()}
        assert by_name["groq-2"][2] == "stub-groq-key-2"
        assert by_name["groq"][2] != by_name["groq-2"][2]
    finally:
        os.environ.pop("GROQ_API_KEY", None)
        os.environ.pop("GROQ_API_KEY_2", None)


def test_openrouter_key_2_adds_primary_and_backup_without_removing_the_originals():
    os.environ["OPENROUTER_API_KEY"] = "stub-openrouter-key-1"
    os.environ["OPENROUTER_API_KEY_2"] = "stub-openrouter-key-2"
    try:
        names = [p[0] for p in main._alt_providers()]
        for expected in ("openrouter", "openrouter-backup", "openrouter-2", "openrouter-2-backup"):
            assert expected in names, f"{expected} missing from _alt_providers()"
        by_name = {p[0]: p for p in main._alt_providers()}
        assert by_name["openrouter-2"][2] == "stub-openrouter-key-2"
        assert by_name["openrouter-2"][2] != by_name["openrouter"][2]
    finally:
        os.environ.pop("OPENROUTER_API_KEY", None)
        os.environ.pop("OPENROUTER_API_KEY_2", None)


def test_openrouter_key_2_model_overrides_fall_back_to_primary_model_names():
    """OPENROUTER_MODEL_2 is optional — unset, it must reuse whatever model
    the primary OPENROUTER_MODEL/_BACKUP resolved to, not some hardcoded
    different default, so a brand-new free account on the same catalog just
    works with zero extra configuration."""
    os.environ["OPENROUTER_API_KEY"] = "stub-openrouter-key-1"
    os.environ["OPENROUTER_API_KEY_2"] = "stub-openrouter-key-2"
    try:
        by_name = {p[0]: p for p in main._alt_providers()}
        assert by_name["openrouter-2"][3] == by_name["openrouter"][3]
        assert by_name["openrouter-2-backup"][3] == by_name["openrouter-backup"][3]
    finally:
        os.environ.pop("OPENROUTER_API_KEY", None)
        os.environ.pop("OPENROUTER_API_KEY_2", None)


def test_gateway_candidates_race_second_nvidia_key_as_a_distinct_candidate(monkeypatch):
    """`_gateway_candidates()` must add one "nvidia-2"-labeled Candidate per
    model when the second NVIDIA client is configured, alongside (never
    instead of) the primary "nvidia" candidate."""
    fake_client = object()
    monkeypatch.setattr(main, "nvidia_client_2", fake_client)
    candidates = main._gateway_candidates((main.MODEL_MAIN,))
    providers = [c.provider for c in candidates]
    assert providers.count("nvidia") == 1
    assert providers.count("nvidia-2") == 1


def test_gateway_candidates_omit_second_nvidia_key_when_not_configured():
    assert main.nvidia_client_2 is None
    candidates = main._gateway_candidates((main.MODEL_MAIN,))
    providers = [c.provider for c in candidates]
    assert "nvidia-2" not in providers
    assert providers.count("nvidia") == 1


def test_gateway_vision_candidates_also_race_the_second_nvidia_key(monkeypatch):
    fake_client = object()
    monkeypatch.setattr(main, "nvidia_client_2", fake_client)
    candidates = main._gateway_vision_candidates((main.MODEL_VISION,))
    providers = [c.provider for c in candidates]
    assert "nvidia-2" in providers


def test_call_nvidia_candidate_actually_uses_the_passed_client(monkeypatch):
    """The whole point of `client=` on call_nvidia/_gateway_nvidia_candidate
    is that the second-key candidate calls a DIFFERENT OpenAI client object
    than the primary one — prove it isn't silently ignored and routed back
    to the single global `nvidia_client`."""
    calls = []

    class _FakeClient:
        class chat:
            class completions:
                @staticmethod
                def create(**kwargs):
                    calls.append(kwargs)
                    class _Resp:
                        class _Choice:
                            class _Msg:
                                content = "ok-from-fake-client"
                            message = _Msg()
                        choices = [_Choice()]
                    return _Resp()

    fake = _FakeClient()
    result = main.call_nvidia(main.MODEL_MAIN, [{"role": "user", "content": "hi"}], client=fake)
    assert result.choices[0].message.content == "ok-from-fake-client"
    assert len(calls) == 1


def test_connector_module_never_references_the_three_new_keys():
    """Hard constraint from the task spec: the MCP connector
    (app/api/connector.py) is deliberately isolated on
    GROQ_CONNECTOR_API_KEY / CONNECTOR_MODEL only, with no fallback and no
    llm_router. This change must not have touched it."""
    import inspect
    from app.api import connector as connector_module
    src = inspect.getsource(connector_module)
    for forbidden in ("GROQ_API_KEY_2", "OPENROUTER_API_KEY_2", "NVIDIA_API_KEY_2",
                      "_gateway_candidates", "_alt_providers", "llm_router", "chat_with_fallback"):
        assert forbidden not in src, (
            f"connector.py must stay isolated from the shared provider pool; "
            f"found forbidden reference to {forbidden!r}"
        )
