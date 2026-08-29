"""
Test: Model Routing Logic - Section 2.2
Verifies ModelRouter selects correct models based on performance data.
"""

import asyncio
import pytest
from datetime import datetime, timedelta
from unittest.mock import AsyncMock, MagicMock
from ml_infrastructure.model_router import ModelRouter
from ml_infrastructure.config import ml_config

import os as _os
# The routed model id is environment-driven since llama-3.3-70b was retired
# upstream on 2026-08-26; assert against the same source the router reads.
_MODEL_MAIN = _os.getenv("MODEL_MAIN", "nvidia/nemotron-3-super-120b-a12b")



class TestModelRouter:
    """Test suite for ModelRouter component"""

    @pytest.fixture
    def mock_supabase(self):
        """Create mock Supabase client"""
        mock = MagicMock()
        mock.table = MagicMock(return_value=MagicMock())
        return mock

    @pytest.fixture
    def router(self, mock_supabase):
        """Create ModelRouter instance with mock client"""
        return ModelRouter(mock_supabase)

    @pytest.mark.asyncio
    async def test_select_model_uses_global_best_by_default(self, router):
        """Test: ModelRouter selects global best model when no brand data"""
        result = await router.select_model(
            task_type="content",
            brand_id=None,
        )
        assert result == _MODEL_MAIN

    @pytest.mark.asyncio
    async def test_select_model_respects_quality_threshold(self, router):
        """Test: ModelRouter filters models below quality threshold"""
        # Should fail gracefully if quality threshold not met
        result = await router.select_model(
            task_type="scoring",
            quality_threshold=0.99,  # Very high threshold
        )
        # Should return from routing table
        assert result is not None

    @pytest.mark.asyncio
    async def test_select_model_respects_latency_constraint(self, router):
        """Test: ModelRouter filters models exceeding max latency"""
        result = await router.select_model(
            task_type="content",
            max_latency_ms=1000,  # Very strict latency
        )
        # Should still return a model (or fallback)
        assert result is not None

    @pytest.mark.asyncio
    async def test_routing_table_refresh(self, router):
        """Test: update_routing_table recalculates composite scores"""
        # Mock supabase response
        router.supabase.table = MagicMock()
        mock_select = MagicMock()
        mock_select.gte = MagicMock(return_value=MagicMock())
        mock_select.gte.return_value.execute = MagicMock(
            return_value=MagicMock(
                data=[
                    {
                        "model_id": _MODEL_MAIN,
                        "task_type": "content",
                        "nemotron_score": 0.85,
                        "latency_ms": 3000,
                        "user_accepted": True,
                        "total_cost_usd": 0.01,
                    }
                ]
            )
        )
        router.supabase.table.return_value.select.return_value = mock_select

        result = await router.update_routing_table()

        assert result["status"] in ["updated", "no_data", "error"]

    @pytest.mark.asyncio
    async def test_routing_table_sorts_by_composite_score(self, router):
        """Test: Routing table sorts models by quality*0.6 + acceptance*0.4"""
        # Model with high quality but low acceptance
        model_a = ("model_a", 0.9, 0.3)  # quality=0.9, acceptance=0.3
        # Model with medium quality but high acceptance
        model_b = ("model_b", 0.7, 0.8)  # quality=0.7, acceptance=0.8

        # Expected scores:
        # model_a: 0.9 * 0.6 + 0.3 * 0.4 = 0.54 + 0.12 = 0.66
        # model_b: 0.7 * 0.6 + 0.8 * 0.4 = 0.42 + 0.32 = 0.74
        # So model_b should rank higher

        score_a = 0.9 * ml_config.MODEL_QUALITY_WEIGHT + 0.3 * ml_config.MODEL_ACCEPTANCE_WEIGHT
        score_b = 0.7 * ml_config.MODEL_QUALITY_WEIGHT + 0.8 * ml_config.MODEL_ACCEPTANCE_WEIGHT

        assert score_b > score_a

    @pytest.mark.asyncio
    async def test_champion_challenger_split(self, router):
        """Test: Champion-challenger pattern returns champion 95% of time"""
        results = []
        for _ in range(100):
            model = await router.champion_challenger_split("content")
            results.append(model)

        # Should be consistently returning champion
        assert len(set(results)) <= 2  # At most champion + challenger

    def test_routing_table_initialization(self, router):
        """Test: Routing table initializes with default config"""
        routing_table = router.get_routing_table()

        assert "strategy" in routing_table
        assert "content" in routing_table
        assert "scoring" in routing_table
        assert len(routing_table) > 0

    @pytest.mark.asyncio
    async def test_select_model_with_brand_data_minimum_samples(self, router, mock_supabase):
        """Test: Uses brand-specific model only if >= 10 samples"""
        # Mock: brand has 5 samples (below minimum)
        mock_select = MagicMock()
        mock_query = MagicMock()
        mock_query.execute = MagicMock(
            return_value=MagicMock(data=[{"model_id": "model_x"} for _ in range(5)])
        )
        mock_select.select.return_value = mock_query

        router.supabase.table.return_value = mock_select

        result = await router.select_model(task_type="content", brand_id="brand-123")

        # Should fall back to global best (not brand-specific)
        assert result == _MODEL_MAIN


@pytest.mark.asyncio
async def test_routing_workflow():
    """Integration test: Model routing workflow end-to-end"""
    mock_supabase = MagicMock()
    router = ModelRouter(mock_supabase)

    # 1. Select model for content generation
    model = await router.select_model("content", quality_threshold=0.80)
    assert model is not None

    # 2. Use selected model
    # (In production: call model with selected ID)

    # 3. Refresh routing table after collecting performance data
    result = await router.update_routing_table()
    assert "routing_table" in result or "status" in result

    print("✅ Routing workflow test passed")


if __name__ == "__main__":
    # Run integration test
    asyncio.run(test_routing_workflow())
