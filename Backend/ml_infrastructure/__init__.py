"""
MAA ML Infrastructure - Core Learning System
Exports all ML components for use in main application
"""

from .nemotron_scoring import NemotronScoringClient
from .model_router import ModelRouter
from .few_shot_injector import FewShotInjector
from .brand_memory import BrandMemoryManager
from .prediction_engine import PredictionEngine, compute_learning_signal
from .config import MLConfig
from .resilience import (
    call_with_fallback,
    AllModelsFailedError,
    ModelRateLimiter,
    TokenBucket,
    PromptCache,
    rate_limiter,
    prompt_cache,
)
from .complexity_classifier import classify_complexity, ComplexityClassifier
from .embeddings import (
    embed_text,
    embed_and_store,
    semantic_search,
    extract_backfill_text,
    backfill_embeddings,
    EMBED_MODEL,
    EMBED_DIM,
    BACKFILL_SOURCES,
    rerank_passages,
    RERANK_MODEL,
)

__all__ = [
    "NemotronScoringClient",
    "ModelRouter",
    "FewShotInjector",
    "BrandMemoryManager",
    "PredictionEngine",
    "compute_learning_signal",
    "MLConfig",
    "call_with_fallback",
    "AllModelsFailedError",
    "ModelRateLimiter",
    "TokenBucket",
    "PromptCache",
    "rate_limiter",
    "prompt_cache",
    "classify_complexity",
    "ComplexityClassifier",
    "embed_text",
    "embed_and_store",
    "semantic_search",
    "extract_backfill_text",
    "backfill_embeddings",
    "EMBED_MODEL",
    "EMBED_DIM",
    "BACKFILL_SOURCES",
    "rerank_passages",
    "RERANK_MODEL",
]
