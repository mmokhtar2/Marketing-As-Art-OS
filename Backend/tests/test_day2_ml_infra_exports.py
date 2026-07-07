"""
MAA OS — Day 2 test suite: confirms ml_infrastructure/__init__.py exports every
symbol main.py's THE ENDPOINT PASS (Sprint 2.4) depends on, and that the model
config v2 changes (Sprint 2.2) actually landed with no accidental typos/drift.
No network — pure import + attribute checks.
"""
from __future__ import annotations

import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import ml_infrastructure as mli
from ml_infrastructure.config import ml_config


def test_package_exports_day2_symbols():
    for name in [
        "NemotronScoringClient", "ModelRouter", "FewShotInjector", "BrandMemoryManager",
        "PredictionEngine", "compute_learning_signal", "MLConfig",
        "call_with_fallback", "AllModelsFailedError", "ModelRateLimiter", "TokenBucket",
        "PromptCache", "rate_limiter", "prompt_cache",
        "classify_complexity", "ComplexityClassifier",
    ]:
        assert hasattr(mli, name), f"ml_infrastructure is missing expected export: {name}"


def test_classification_routing_slot_dropped_mini_4b():
    """Sprint 2.2: nvidia/nemotron-mini-4b must be gone from the routing table."""
    classification_models = [m for m, _score in ml_config.DEFAULT_ROUTING_TABLE.get("classification", [])]
    assert "nvidia/nemotron-mini-4b" not in classification_models
    assert "nvidia/nemotron-3-nano-30b-a3b" in classification_models


def test_champion_challenger_split_config_unchanged():
    """The 95/5 split ratio itself must not have been touched by the 2.3 fix."""
    assert ml_config.CHAMPION_CHALLENGER_SPLIT == 0.95


def test_main_py_model_constants_present_via_grep():
    """Sprint 2.2: confirm the restored/added model constants actually landed in main.py
    (grep-level check — avoids importing main.py, which needs live Supabase/NVIDIA env)."""
    main_py = os.path.join(os.path.dirname(__file__), "..", "main.py")
    src = open(main_py, encoding="utf-8").read()
    for expected in [
        'MODEL_GLM_ARABIC = "z-ai/glm4.7"',
        'MODEL_GPT_OSS    = "openai/gpt-oss-120b"',
        'MODEL_IMAGE_GEN_DEV     = "black-forest-labs/flux.1-dev"',
        'MODEL_IMAGE_GEN_KONTEXT = "black-forest-labs/flux.1-kontext-dev"',
        "FALLBACK_CHAINS = {",
        "async def run_generation_pipeline(",
    ]:
        assert expected in src, f"main.py is missing expected Day 2 content: {expected!r}"


def test_main_py_endpoint_pass_coverage_via_grep():
    """Sprint 2.4: confirm all 11 endpoints actually call the shared pipeline
    (or, for chat, the lighter routing wire-up) — catches an endpoint being skipped."""
    main_py = os.path.join(os.path.dirname(__file__), "..", "main.py")
    src = open(main_py, encoding="utf-8").read()
    assert src.count("run_generation_pipeline(") >= 11  # 1 def + 10 call sites
    assert "classify_complexity(req.message" in src  # chat's lighter wire-up
