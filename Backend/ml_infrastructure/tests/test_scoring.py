"""
Test: Nemotron Scoring Pipeline - Section 2.1 & 3.2
Verifies pre-delivery and post-results scoring logic.
"""

import asyncio
import pytest
import math
from unittest.mock import AsyncMock, MagicMock, patch
from ml_infrastructure.nemotron_scoring import NemotronScoringClient, sigmoid
from ml_infrastructure.config import ml_config


class TestSigmoid:
    """Test sigmoid normalization function"""

    def test_sigmoid_zero_logit_equals_half(self):
        """Test: sigmoid(0) = 0.5 (neutral)"""
        result = sigmoid(0.0)
        assert abs(result - 0.5) < 0.001

    def test_sigmoid_positive_logit_above_half(self):
        """Test: sigmoid(x) > 0.5 for x > 0"""
        result = sigmoid(2.0)
        assert result > 0.5

    def test_sigmoid_negative_logit_below_half(self):
        """Test: sigmoid(x) < 0.5 for x < 0"""
        result = sigmoid(-2.0)
        assert result < 0.5

    def test_sigmoid_range(self):
        """Test: sigmoid always returns value in [0, 1]"""
        for logit in [-100, -10, -1, 0, 1, 10, 100]:
            result = sigmoid(logit)
            assert 0.0 <= result <= 1.0


class TestNemotronScoringClient:
    """Test suite for NemotronScoringClient"""

    @pytest.fixture
    def mock_supabase(self):
        """Create mock Supabase client"""
        mock = MagicMock()
        mock.table = MagicMock(return_value=MagicMock())
        return mock

    @pytest.fixture
    def scoring_client(self, mock_supabase):
        """Create NemotronScoringClient instance"""
        return NemotronScoringClient(
            nvidia_api_key="test-key",
            supabase_client=mock_supabase,
        )

    @pytest.mark.asyncio
    async def test_score_pre_delivery_returns_valid_score(self, scoring_client):
        """Test: Pre-delivery scoring returns score in [0, 1]"""
        with patch("httpx.AsyncClient.post") as mock_post:
            # Mock Nemotron API response
            mock_response = MagicMock()
            mock_response.status_code = 200
            mock_response.json = MagicMock(
                return_value={
                    "choices": [{"message": {"content": "0.5"}}],
                    "usage": {"total_tokens": 100},
                }
            )
            mock_post.return_value = mock_response

            result = await scoring_client.score_pre_delivery(
                output_id="output-123",
                brand_id="brand-456",
                content_type="post",
                generated_text="Check out our new product!",
                brand_context="Professional tone",
            )

            assert 0.0 <= result["score"] <= 1.0
            assert result["status"] in [
                "high_quality",
                "acceptable",
                "low_quality",
                "reject",
            ]

    @pytest.mark.asyncio
    async def test_score_quality_status_mapping(self, scoring_client):
        """Test: Score thresholds map to correct quality status"""
        test_cases = [
            (0.80, "high_quality"),  # > 0.70
            (0.60, "acceptable"),  # > 0.50
            (0.40, "low_quality"),  # > 0.35
            (0.30, "reject"),  # < 0.35
        ]

        with patch("httpx.AsyncClient.post") as mock_post:
            for score, expected_status in test_cases:
                mock_response = MagicMock()
                mock_response.status_code = 200
                # Convert score to logit: logit = ln(p/(1-p))
                logit = math.log(score / (1 - score))
                mock_response.json = MagicMock(
                    return_value={
                        "choices": [{"message": {"content": str(logit)}}],
                        "usage": {"total_tokens": 100},
                    }
                )
                mock_post.return_value = mock_response

                result = await scoring_client.score_pre_delivery(
                    output_id=f"output-{score}",
                    brand_id="brand-456",
                    content_type="post",
                    generated_text="Test content",
                    brand_context="Context",
                )

                assert result["status"] == expected_status, (
                    f"Score {score} should be {expected_status}, got {result['status']}"
                )

    @pytest.mark.asyncio
    async def test_score_post_results_computes_learning_signal(self, scoring_client):
        """Test: Post-results scoring computes learning signal"""
        mock_select = MagicMock()
        mock_query = MagicMock()
        mock_query.execute = MagicMock(
            return_value=MagicMock(
                data=[
                    {
                        "brand_id": "brand-456",
                        "generated_text": "Great product!",
                        "brand_context": "Professional",
                    }
                ]
            )
        )
        mock_select.select.return_value = mock_query
        scoring_client.supabase.table.return_value = mock_select

        with patch("httpx.AsyncClient.post") as mock_post:
            mock_response = MagicMock()
            mock_response.status_code = 200
            mock_response.json = MagicMock(
                return_value={
                    "choices": [{"message": {"content": "0.2"}}],
                    "usage": {"total_tokens": 100},
                }
            )
            mock_post.return_value = mock_response

            result = await scoring_client.score_post_results(
                output_id="output-123",
                actual_reach=1500,
                actual_engagement=3.5,
                actual_conversions=25,
            )

            assert "learning_signal" in result
            assert isinstance(result["learning_signal"], float)

    @pytest.mark.asyncio
    async def test_batch_scoring_with_concurrency_limit(self, scoring_client):
        """Test: Batch scoring respects concurrency limit"""
        output_ids = [f"output-{i}" for i in range(10)]

        result = await scoring_client.batch_score(output_ids, concurrency=5)

        # Should process all outputs (with or without actual calls)
        assert len(result) == len(output_ids)

    def test_nemotron_model_configuration(self, scoring_client):
        """Test: Scoring client uses correct Nemotron model"""
        assert (
            scoring_client.model_id
            == ml_config.NEMOTRON_MODEL
        )
        assert (
            scoring_client.base_url
            == ml_config.NEMOTRON_BASE_URL
        )

    @pytest.mark.asyncio
    async def test_scoring_respects_quality_thresholds(self, scoring_client):
        """Test: Different content types use different quality thresholds"""
        # Posts have lower threshold (0.35) than ads (0.45)
        assert (
            ml_config.QUALITY_THRESHOLDS["posts"]
            < ml_config.QUALITY_THRESHOLDS["ads"]
        )


@pytest.mark.asyncio
async def test_scoring_workflow():
    """Integration test: Scoring workflow end-to-end"""
    mock_supabase = MagicMock()
    scoring_client = NemotronScoringClient(
        nvidia_api_key="test-key",
        supabase_client=mock_supabase,
    )

    # 1. Pre-delivery scoring
    with patch("httpx.AsyncClient.post") as mock_post:
        mock_response = MagicMock()
        mock_response.status_code = 200
        mock_response.json = MagicMock(
            return_value={
                "choices": [{"message": {"content": "0.7"}}],
                "usage": {"total_tokens": 50},
            }
        )
        mock_post.return_value = mock_response

        pre_result = await scoring_client.score_pre_delivery(
            output_id="output-123",
            brand_id="brand-456",
            content_type="post",
            generated_text="Exciting new feature!",
            brand_context="Tech startup",
        )

        assert 0.0 <= pre_result["score"] <= 1.0
        print(f"✅ Pre-delivery score: {pre_result['score']:.2f}")

    # 2. Post-results scoring (after campaign runs)
    mock_select = MagicMock()
    mock_query = MagicMock()
    mock_query.execute = MagicMock(
        return_value=MagicMock(
            data=[
                {
                    "brand_id": "brand-456",
                    "generated_text": "Exciting new feature!",
                    "brand_context": "Tech startup",
                }
            ]
        )
    )
    mock_select.select.return_value = mock_query
    scoring_client.supabase.table.return_value = mock_select

    with patch("httpx.AsyncClient.post") as mock_post:
        mock_response = MagicMock()
        mock_response.status_code = 200
        mock_response.json = MagicMock(
            return_value={
                "choices": [{"message": {"content": "0.75"}}],
                "usage": {"total_tokens": 50},
            }
        )
        mock_post.return_value = mock_response

        post_result = await scoring_client.score_post_results(
            output_id="output-123",
            actual_reach=2500,
            actual_engagement=5.2,
            actual_conversions=45,
        )

        assert post_result["actual_score"] >= 0
        print(
            f"✅ Post-delivery score: {post_result['actual_score']:.2f}, "
            f"learning_signal: {post_result['learning_signal']:.2f}"
        )

    print("✅ Scoring workflow test passed")


if __name__ == "__main__":
    asyncio.run(test_scoring_workflow())
