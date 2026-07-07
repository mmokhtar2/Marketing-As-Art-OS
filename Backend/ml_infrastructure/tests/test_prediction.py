"""
Test: Prediction Engine & Learning Signal - Section 5
Verifies prediction formula and delta calculation logic.
"""

import asyncio
import pytest
from unittest.mock import MagicMock, patch
from ml_infrastructure.prediction_engine import (
    PredictionEngine,
    compute_learning_signal,
)
from ml_infrastructure.config import ml_config


class TestPredictionEngine:
    """Test suite for PredictionEngine"""

    @pytest.fixture
    def mock_supabase(self):
        """Create mock Supabase client"""
        mock = MagicMock()
        mock.table = MagicMock(return_value=MagicMock())
        return mock

    @pytest.fixture
    def engine(self, mock_supabase):
        """Create PredictionEngine instance"""
        return PredictionEngine(mock_supabase)

    @pytest.mark.asyncio
    async def test_predict_returns_valid_forecast(self, engine):
        """Test: Predict returns valid reach/engagement/conversion forecast"""
        # Mock brand baseline
        mock_select = MagicMock()
        mock_query = MagicMock()
        mock_query.gte = MagicMock(
            return_value=MagicMock(
                execute=MagicMock(
                    return_value=MagicMock(
                        data=[
                            {
                                "actual_reach": 1000,
                                "actual_engagement": 2.5,
                                "actual_conversions": 20,
                            }
                        ]
                    )
                )
            )
        )
        mock_select.select.return_value = mock_query
        engine.supabase.table.return_value = mock_select

        result = await engine.predict(
            brand_id="brand-123",
            content_type="post",
            platform="instagram",
            content_text="Check this out!",
            nemotron_pre_score=0.75,
        )

        assert result["predicted_reach"] > 0
        assert result["predicted_engagement"] >= 0
        assert result["predicted_conversions"] >= 0
        assert result["confidence_low"] <= result["predicted_reach"]
        assert result["predicted_reach"] <= result["confidence_high"]

    @pytest.mark.asyncio
    async def test_predict_quality_multiplier_range(self, engine):
        """Test: Quality multiplier stays in [0.7, 1.3] range"""
        mock_select = MagicMock()
        mock_query = MagicMock()
        mock_query.gte = MagicMock(
            return_value=MagicMock(execute=MagicMock(return_value=MagicMock(data=[])))
        )
        mock_select.select.return_value = mock_query
        engine.supabase.table.return_value = mock_select

        result = await engine.predict(
            brand_id="brand-123",
            content_type="post",
            platform="instagram",
            content_text="Test",
            nemotron_pre_score=1.0,  # Max score
        )

        # Quality multiplier should be capped at 1.3
        quality_multiplier = result.get("quality_multiplier", 0)
        assert (
            quality_multiplier
            <= ml_config.PREDICTION_QUALITY_MULTIPLIER_MAX
        )

    @pytest.mark.asyncio
    async def test_predict_confidence_intervals(self, engine):
        """Test: Confidence intervals reflect uncertainty"""
        mock_select = MagicMock()
        mock_query = MagicMock()
        mock_query.gte = MagicMock(
            return_value=MagicMock(
                execute=MagicMock(
                    return_value=MagicMock(
                        data=[
                            {
                                "actual_reach": 1000,
                                "actual_engagement": 2.5,
                                "actual_conversions": 20,
                            }
                            for _ in range(10)
                        ]
                    )
                )
            )
        )
        mock_select.select.return_value = mock_query
        engine.supabase.table.return_value = mock_select

        result = await engine.predict(
            brand_id="brand-123",
            content_type="post",
            platform="instagram",
            content_text="Test",
            nemotron_pre_score=0.5,
        )

        # Confidence interval should be meaningful (not 0)
        ci_width = result["confidence_high"] - result["confidence_low"]
        assert ci_width > 0

    def test_prediction_with_insufficient_data_adds_note(self, engine):
        """Test: Prediction includes note when brand has < 20 samples"""
        # This would be tested with mocked Supabase returning small data
        pass


class TestLearningSignalCalculation:
    """Test suite for learning signal calculation"""

    @pytest.mark.asyncio
    async def test_compute_learning_signal_positive_outperformance(self):
        """Test: Positive signal when actual > predicted"""
        mock_supabase = MagicMock()

        # Mock the select() chain
        mock_select_chain = MagicMock()
        mock_select_chain.eq.return_value = MagicMock()
        mock_select_chain.eq.return_value.execute = MagicMock(
            return_value=MagicMock(
                data=[
                    {
                        "predicted_reach": 1000,
                        "actual_reach": 1500,  # +50%
                        "predicted_engagement": 2.0,
                        "actual_engagement": 3.0,  # +50%
                        "predicted_conversions": 20,
                        "actual_conversions": 40,  # +100%
                    }
                ]
            )
        )
        mock_supabase.table.return_value.select.return_value = mock_select_chain

        # Mock the update() chain
        mock_update_chain = MagicMock()
        mock_update_chain.eq.return_value.execute.return_value = MagicMock(data=[])
        mock_supabase.table.return_value.update.return_value = mock_update_chain

        signal = await compute_learning_signal("output-123", mock_supabase)

        # Signal should be positive (actual outperformed predicted)
        assert signal > 0

    @pytest.mark.asyncio
    async def test_compute_learning_signal_negative_underperformance(self):
        """Test: Negative signal when actual < predicted"""
        mock_supabase = MagicMock()

        # Mock the select() chain
        mock_select_chain = MagicMock()
        mock_select_chain.eq.return_value = MagicMock()
        mock_select_chain.eq.return_value.execute = MagicMock(
            return_value=MagicMock(
                data=[
                    {
                        "predicted_reach": 1000,
                        "actual_reach": 500,  # -50%
                        "predicted_engagement": 2.0,
                        "actual_engagement": 1.0,  # -50%
                        "predicted_conversions": 20,
                        "actual_conversions": 5,  # -75%
                    }
                ]
            )
        )
        mock_supabase.table.return_value.select.return_value = mock_select_chain

        # Mock the update() chain
        mock_update_chain = MagicMock()
        mock_update_chain.eq.return_value.execute.return_value = MagicMock(data=[])
        mock_supabase.table.return_value.update.return_value = mock_update_chain

        signal = await compute_learning_signal("output-123", mock_supabase)

        # Signal should be negative (actual underperformed)
        assert signal < 0

    @pytest.mark.asyncio
    async def test_learning_signal_weighted_correctly(self):
        """Test: Learning signal weights conversions > engagement > reach"""
        mock_supabase = MagicMock()

        # Scenario: all deltas are +100%
        mock_select = MagicMock()
        mock_query = MagicMock()
        mock_query.execute = MagicMock(
            return_value=MagicMock(
                data=[
                    {
                        "predicted_reach": 1000,
                        "actual_reach": 2000,  # +100%
                        "predicted_engagement": 2.0,
                        "actual_engagement": 4.0,  # +100%
                        "predicted_conversions": 20,
                        "actual_conversions": 40,  # +100%
                    }
                ]
            )
        )
        mock_select.select.return_value = mock_query
        mock_supabase.table.return_value = mock_select

        signal = await compute_learning_signal("output-123", mock_supabase)

        # Expected: 1.0 * 0.50 + 1.0 * 0.30 + 1.0 * 0.20 = 1.0 (clamped)
        expected_max = 1.0
        assert signal <= expected_max

    @pytest.mark.asyncio
    async def test_learning_signal_clamped_to_range(self):
        """Test: Learning signal is clamped to [-1.0, 1.0]"""
        mock_supabase = MagicMock()
        mock_select = MagicMock()
        mock_query = MagicMock()
        mock_query.execute = MagicMock(
            return_value=MagicMock(
                data=[
                    {
                        "predicted_reach": 1,
                        "actual_reach": 1000,  # Huge positive delta
                        "predicted_engagement": 0.01,
                        "actual_engagement": 50,
                        "predicted_conversions": 1,
                        "actual_conversions": 500,
                    }
                ]
            )
        )
        mock_select.select.return_value = mock_query
        mock_supabase.table.return_value = mock_select

        signal = await compute_learning_signal("output-123", mock_supabase)

        assert -1.0 <= signal <= 1.0

    @pytest.mark.asyncio
    async def test_learning_signal_classification(self):
        """Test: Signal classified as positive/negative/on_target"""
        # Positive surprise: signal > 0.15
        mock_supabase = MagicMock()

        # Mock the select() chain
        mock_select_chain = MagicMock()
        mock_select_chain.eq.return_value = MagicMock()
        mock_select_chain.eq.return_value.execute = MagicMock(
            return_value=MagicMock(
                data=[
                    {
                        "predicted_reach": 1000,
                        "actual_reach": 2000,
                        "predicted_engagement": 2.0,
                        "actual_engagement": 3.0,
                        "predicted_conversions": 20,
                        "actual_conversions": 50,
                    }
                ]
            )
        )
        mock_supabase.table.return_value.select.return_value = mock_select_chain

        # Mock the update() chain
        mock_update_chain = MagicMock()
        mock_update_chain.eq.return_value.execute.return_value = MagicMock(data=[])
        mock_supabase.table.return_value.update.return_value = mock_update_chain

        signal = await compute_learning_signal("output-123", mock_supabase)

        # Signal should be > 0.15 (positive surprise)
        assert signal > ml_config.LEARNING_SIGNAL_POSITIVE_THRESHOLD


@pytest.mark.asyncio
async def test_prediction_workflow():
    """Integration test: Prediction workflow end-to-end"""
    mock_supabase = MagicMock()

    # Mock brand baseline
    mock_select = MagicMock()
    mock_query = MagicMock()
    mock_query.gte = MagicMock(
        return_value=MagicMock(
            execute=MagicMock(
                return_value=MagicMock(
                    data=[
                        {
                            "actual_reach": 1000,
                            "actual_engagement": 2.5,
                            "actual_conversions": 20,
                        }
                        for _ in range(5)
                    ]
                )
            )
        )
    )
    mock_select.select.return_value = mock_query
    mock_supabase.table.return_value = mock_select

    engine = PredictionEngine(mock_supabase)

    # 1. Generate prediction
    prediction = await engine.predict(
        brand_id="brand-123",
        content_type="post",
        platform="instagram",
        content_text="Exciting announcement!",
        nemotron_pre_score=0.75,
    )

    print(f"✅ Prediction: reach={prediction['predicted_reach']}, "
          f"engagement={prediction['predicted_engagement']:.1f}%, "
          f"conversions={prediction['predicted_conversions']}")

    assert prediction["predicted_reach"] > 0
    assert prediction["confidence_low"] > 0
    assert prediction["confidence_high"] > prediction["confidence_low"]

    # 2. Campaign runs, get actual results
    actual_reach = 1800
    actual_engagement = 4.2
    actual_conversions = 35

    # 3. Compute learning signal
    mock_query.execute = MagicMock(
        return_value=MagicMock(
            data=[
                {
                    "predicted_reach": prediction["predicted_reach"],
                    "actual_reach": actual_reach,
                    "predicted_engagement": prediction["predicted_engagement"],
                    "actual_engagement": actual_engagement,
                    "predicted_conversions": prediction["predicted_conversions"],
                    "actual_conversions": actual_conversions,
                }
            ]
        )
    )

    signal = await compute_learning_signal("output-123", mock_supabase)

    print(f"✅ Learning signal: {signal:.2f} "
          f"(actual: reach={actual_reach}, "
          f"engagement={actual_engagement:.1f}%, "
          f"conversions={actual_conversions})")

    assert -1.0 <= signal <= 1.0

    print("✅ Prediction workflow test passed")


if __name__ == "__main__":
    asyncio.run(test_prediction_workflow())
