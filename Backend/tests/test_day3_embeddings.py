"""
Day 3 (Sprint 3.1) grep/import-level tests — confirms embeddings.py is wired
into ml_infrastructure and main.py without needing live NVIDIA/Supabase creds.
"""
import os
import sys

BACKEND = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, BACKEND)


def _read_main():
    with open(os.path.join(BACKEND, "main.py"), encoding="utf-8") as f:
        return f.read()


def test_embeddings_module_importable():
    from ml_infrastructure import embeddings
    assert embeddings.EMBED_MODEL == "nvidia/nv-embedqa-e5-v5"
    assert embeddings.EMBED_DIM == 1024
    assert callable(embeddings.embed_text)
    assert callable(embeddings.embed_and_store)
    assert callable(embeddings.semantic_search)
    assert callable(embeddings.backfill_embeddings)


def test_ml_infrastructure_exports_embeddings():
    import ml_infrastructure as mi
    for name in ("embed_text", "embed_and_store", "semantic_search",
                 "backfill_embeddings", "EMBED_MODEL", "EMBED_DIM", "BACKFILL_SOURCES"):
        assert hasattr(mi, name), f"ml_infrastructure missing export: {name}"


def test_main_imports_embeddings_from_ml_infrastructure():
    src = _read_main()
    assert "embed_text," in src
    assert "embed_and_store," in src
    assert "semantic_search," in src
    assert "backfill_embeddings," in src


def test_main_has_fire_and_forget_helper():
    src = _read_main()
    assert "def embed_fire_and_forget(" in src
    # hooked into all 4 write points
    assert src.count("embed_fire_and_forget(") >= 6  # def + 5 call sites


def test_main_has_semantic_search_endpoint():
    src = _read_main()
    assert '@app.post("/api/search/semantic")' in src
    assert "async def api_semantic_search(" in src


def test_main_has_backfill_endpoint_with_auth_gate():
    src = _read_main()
    assert '@app.post("/api/admin/embeddings/backfill")' in src
    assert "ADMIN_BACKFILL_TOKEN" in src


def test_main_has_sb_select_and_rpc_helpers():
    src = _read_main()
    assert "async def sb_select_async(" in src
    assert "async def sb_rpc_async(" in src

def test_semantic_search_calls_sb_rest_fn_with_matching_signature():
    """Regression test (Day 3.1 bug): semantic_search() used to call
    sb_rest_fn("POST", "rpc/match_embeddings", json=payload) — a 3-arg REST-style
    call — while main.py injects sb_rpc_async(fn_name, params), a 2-arg RPC-style
    call. The mismatch raised a TypeError that was silently swallowed, so
    /api/search/semantic always returned an empty list even with matching rows.
    This asserts the call site now matches the (fn_name, params) convention."""
    import inspect
    from ml_infrastructure import embeddings
    src = inspect.getsource(embeddings.semantic_search)
    assert 'sb_rest_fn("match_embeddings", payload)' in src
    call_lines = [l for l in src.splitlines() if l.strip().startswith("result = await sb_rest_fn")]
    assert len(call_lines) == 1, call_lines
    assert 'sb_rest_fn("match_embeddings", payload)' in call_lines[0]


def test_no_leftover_debug_endpoints_in_main():
    """Day 3.1: three temporary diagnostic endpoints were added and removed
    while root-causing the embedding dimension bug and the sb_rest_fn
    signature bug. None should ship in the committed main.py."""
    src = _read_main()
    for leftover in ("/api/admin/embeddings/debug", "/api/admin/embeddings/rpc-debug",
                     "/api/admin/embeddings/query-debug"):
        assert leftover not in src, f"leftover debug endpoint still present: {leftover}"
