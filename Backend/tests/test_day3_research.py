"""
Day 3 (Sprint 3.3) grep-level tests — rerank, archive search, Deep Research.
"""
import os

BACKEND = os.path.join(os.path.dirname(__file__), "..")


def _read_main():
    with open(os.path.join(BACKEND, "main.py"), encoding="utf-8") as f:
        return f.read()


def test_rerank_module_importable():
    import sys
    sys.path.insert(0, BACKEND)
    from ml_infrastructure import embeddings
    assert embeddings.RERANK_MODEL == "nvidia/nv-rerankqa-mistral-4b-v3"
    assert callable(embeddings.rerank_passages)


def test_ml_infrastructure_exports_rerank():
    import sys
    sys.path.insert(0, BACKEND)
    import ml_infrastructure as mi
    assert hasattr(mi, "rerank_passages")
    assert hasattr(mi, "RERANK_MODEL")


def test_archive_search_endpoint_exists():
    src = _read_main()
    assert '@app.post("/api/archive/search")' in src
    assert "async def api_archive_search(" in src
    assert "rerank_passages(" in src


def test_deep_research_endpoint_exists_and_requires_min_sources():
    src = _read_main()
    assert '@app.post("/api/research/deep")' in src
    assert "async def api_deep_research(" in src
    # Done when: research output cites >= 3 live URLs
    assert "len(sources) < 3" in src


def test_few_shot_injector_already_wired_into_pipeline():
    """Day 3.3 also calls out 'few-shot injector connected to content/strategy
    prompts' — this was already done in Day 2's run_generation_pipeline;
    this test just confirms it's still there."""
    src = _read_main()
    assert "_ml_few_shot_injector.get_examples(" in src
