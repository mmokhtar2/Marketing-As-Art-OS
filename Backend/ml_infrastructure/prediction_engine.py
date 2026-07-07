"""
Prediction Engine - Section 5
Core learning signal generation: forecasts before campaigns launch,
validates against reality, computes delta (learning signal).
"""

import logging
import math
from typing import Dict, Optional, Tuple
from datetime import datetime, timedelta
from supabase import Client
from .config import ml_config

logger = logging.getLogger(__name__)


class PredictionEngine:
    """
    Section 5.1: Generate numerical forecasts before campaigns launch.

    The prediction engine balances multiple data sources:
    1. Brand baseline: historical performance for this brand/platform/content_type
    2. Industry benchmark: aggregated patterns from industry_insights
    3. Nemotron pre-score: quality signal before delivery
    4. Calibration bias: systematic over/under-prediction correction
    """

    def __init__(self, supabase_client: Client):
        """
        Initialize prediction engine

        Args:
            supabase_client: Supabase client for database operations
        """
        self.supabase = supabase_client

    async def predict(
        self,
        brand_id: str,
        content_type: str,
        platform: str,
        content_text: str,
        nemotron_pre_score: float,
        budget_usd: Optional[float] = None,
    ) -> Dict:
        """
        Section 5.1: Generate reach/engagement/conversion predictions.

        Input sources:
        1. brand_baseline: AVG(actual_reach), STDDEV from recent 90 days
        2. industry_benchmark: patterns from industry_insights
        3. nemotron_pre_score: quality signal (0.0-1.0)
        4. calibration_bias: systematic over/under-prediction correction

        Returns comprehensive prediction with confidence intervals.

        Args:
            brand_id: Brand UUID
            content_type: Type (post, story, ad, etc.)
            platform: Platform (meta, tiktok, google, etc.)
            content_text: Generated content text
            nemotron_pre_score: Pre-delivery quality score
            budget_usd: Optional ad spend budget

        Returns:
            {
                "predicted_reach": int,
                "predicted_engagement": float (percentage),
                "predicted_conversions": int,
                "predicted_score": float (0.0-1.0),
                "confidence_low": int,
                "confidence_high": int,
                "data_age_days": int,
                "note": str (if insufficient data)
            }
        """
        try:
            lookback_days = ml_config.BRAND_RECENCY_LOOKBACK_DAYS
            cutoff_date = (
                datetime.now() - timedelta(days=lookback_days)
            ).isoformat()

            # 1. Fetch brand baseline (Section 5.1)
            brand_baseline = await self._get_brand_baseline(
                brand_id, content_type, platform, lookback_days
            )

            # 2. Fetch industry benchmark
            industry_baseline = await self._get_industry_baseline(
                brand_id, content_type, platform
            )

            # 3. Get calibration bias
            calibration_bias = await self._get_calibration_bias(
                brand_id, content_type, platform
            )

            # 4. Choose baseline (brand if available, else industry)
            if brand_baseline and brand_baseline["sample_size"] >= ml_config.PREDICTION_MIN_BASELINE_SAMPLES:
                base_reach = brand_baseline["avg_reach"]
                base_engagement = brand_baseline["avg_engagement"]
                base_cvr = brand_baseline["conversion_rate"]
                stddev_reach = brand_baseline.get("stddev_reach", base_reach * 0.3)
                data_age = 0
            elif brand_baseline and brand_baseline["sample_size"] >= ml_config.PREDICTION_FALLBACK_SAMPLES:
                base_reach = brand_baseline["avg_reach"]
                base_engagement = brand_baseline["avg_engagement"]
                base_cvr = brand_baseline["conversion_rate"]
                stddev_reach = brand_baseline.get("stddev_reach", base_reach * 0.3)
                data_age = brand_baseline.get("data_age_days", 90)
            else:
                # Use industry benchmark
                base_reach = industry_baseline.get("avg_reach", 1000)
                base_engagement = industry_baseline.get("avg_engagement", 2.5)
                base_cvr = industry_baseline.get("conversion_rate", 0.02)
                stddev_reach = base_reach * 0.4
                data_age = 90

            # 5. Apply quality multiplier (Section 5.1)
            # Nemotron pre-score + base 0.7 → range [0.7, 1.3]
            quality_multiplier = (
                ml_config.PREDICTION_QUALITY_MULTIPLIER_MIN
                + nemotron_pre_score
                * ml_config.PREDICTION_QUALITY_SCORE_WEIGHT
            )
            quality_multiplier = min(
                quality_multiplier, ml_config.PREDICTION_QUALITY_MULTIPLIER_MAX
            )

            # 6. Apply bias correction (Section 5.1)
            bias_correction = 1.0 - calibration_bias.get("delta_reach", 0.0)
            bias_correction = max(bias_correction, 0.5)  # Floor at 0.5x

            # 7. Calculate predictions (Section 5.1)
            predicted_reach = int(base_reach * quality_multiplier * bias_correction)
            predicted_engagement = (
                base_engagement * quality_multiplier * bias_correction
            )
            predicted_conversions = int(
                predicted_reach * base_cvr * quality_multiplier
            )

            # 8. Confidence interval (Section 5.1)
            if stddev_reach > 0 and base_reach > 0:
                ci_ratio = (
                    ml_config.PREDICTION_CONFIDENCE_STDDEV_MULTIPLIER
                    * stddev_reach
                    / base_reach
                )
            else:
                ci_ratio = 0.3

            confidence_low = int(predicted_reach * (1 - ci_ratio))
            confidence_high = int(predicted_reach * (1 + ci_ratio))

            note = None
            if brand_baseline and brand_baseline["sample_size"] < ml_config.PREDICTION_MIN_BASELINE_SAMPLES:
                note = (
                    f"Estimate based on industry data — improves with use. "
                    f"Need {ml_config.PREDICTION_MIN_BASELINE_SAMPLES - brand_baseline['sample_size']} more brand examples."
                )

            result = {
                "predicted_reach": predicted_reach,
                "predicted_engagement": round(predicted_engagement, 2),
                "predicted_conversions": predicted_conversions,
                "predicted_score": round(nemotron_pre_score, 4),
                "confidence_low": confidence_low,
                "confidence_high": confidence_high,
                "data_age_days": data_age,
                "quality_multiplier": round(quality_multiplier, 3),
                "bias_correction": round(bias_correction, 3),
            }

            if note:
                result["note"] = note

            logger.info(f"Prediction generated for {brand_id}: reach={predicted_reach}")
            return result

        except Exception as e:
            logger.error(f"Error in prediction engine: {e}")
            return {
                "predicted_reach": 1000,
                "predicted_engagement": 2.5,
                "predicted_conversions": 20,
                "predicted_score": 0.5,
                "confidence_low": 500,
                "confidence_high": 1500,
                "data_age_days": 90,
                "error": str(e),
            }

    async def _get_brand_baseline(
        self, brand_id: str, content_type: str, platform: str, lookback_days: int
    ) -> Optional[Dict]:
        """Fetch brand's historical performance baseline"""
        try:
            cutoff_date = (
                datetime.now() - timedelta(days=lookback_days)
            ).isoformat()

            result = self.supabase.table("prediction_outcomes").select(
                "actual_reach, actual_engagement, actual_conversions"
            ).eq("brand_id", brand_id).eq(
                "content_type", content_type
            ).eq(
                "platform", platform
            ).gte(
                "created_at", cutoff_date
            ).execute()

            if not result.data:
                return None

            reaches = [r.get("actual_reach", 0) for r in result.data if r.get("actual_reach")]
            engagements = [
                r.get("actual_engagement", 0) for r in result.data if r.get("actual_engagement")
            ]
            conversions = [
                r.get("actual_conversions", 0) for r in result.data if r.get("actual_conversions")
            ]

            if not reaches or not conversions:
                return None

            avg_reach = sum(reaches) / len(reaches)
            avg_engagement = sum(engagements) / len(engagements) if engagements else 0
            total_conversions = sum(conversions)
            conversion_rate = total_conversions / len(reaches) if reaches else 0

            # Calculate stddev
            variance = sum((x - avg_reach) ** 2 for x in reaches) / len(reaches)
            stddev = math.sqrt(variance)

            return {
                "sample_size": len(result.data),
                "avg_reach": avg_reach,
                "stddev_reach": stddev,
                "avg_engagement": avg_engagement,
                "conversion_rate": conversion_rate,
                "data_age_days": 0,
            }

        except Exception as e:
            logger.error(f"Error fetching brand baseline: {e}")
            return None

    async def _get_industry_baseline(
        self, brand_id: str, content_type: str, platform: str
    ) -> Dict:
        """Fetch industry average from industry_insights"""
        try:
            result = self.supabase.table("industry_insights").select(
                "pattern_value"
            ).eq(
                "pattern_type", "content_win"
            ).execute()

            # Simple defaults - in production would parse industry_insights
            return {
                "avg_reach": 1500,
                "avg_engagement": 3.2,
                "conversion_rate": 0.025,
            }

        except Exception as e:
            logger.error(f"Error fetching industry baseline: {e}")
            return {"avg_reach": 1000, "avg_engagement": 2.5, "conversion_rate": 0.02}

    async def _get_calibration_bias(
        self, brand_id: str, content_type: str, platform: str
    ) -> Dict:
        """Get systematic prediction bias from last 30 days"""
        try:
            cutoff_date = (
                datetime.now() - timedelta(days=ml_config.PREDICTION_CALIBRATION_LOOKBACK_DAYS)
            ).isoformat()

            result = self.supabase.table("prediction_outcomes").select(
                "delta_reach, delta_engagement"
            ).eq("brand_id", brand_id).eq(
                "content_type", content_type
            ).eq(
                "platform", platform
            ).gte(
                "created_at", cutoff_date
            ).execute()

            if not result.data:
                return {"delta_reach": 0.0, "delta_engagement": 0.0}

            deltas_reach = [
                d.get("delta_reach", 0) for d in result.data if d.get("delta_reach")
            ]
            deltas_engagement = [
                d.get("delta_engagement", 0) for d in result.data if d.get("delta_engagement")
            ]

            avg_delta_reach = sum(deltas_reach) / len(deltas_reach) if deltas_reach else 0
            avg_delta_engagement = (
                sum(deltas_engagement) / len(deltas_engagement)
                if deltas_engagement
                else 0
            )

            return {
                "delta_reach": avg_delta_reach,
                "delta_engagement": avg_delta_engagement,
            }

        except Exception as e:
            logger.error(f"Error fetching calibration bias: {e}")
            return {"delta_reach": 0.0, "delta_engagement": 0.0}


async def compute_learning_signal(
    output_id: str, supabase: Client
) -> float:
    """
    Section 5.2: Core learning signal calculation.

    The gap between prediction and reality is the primary training signal.
    This drives all continuous improvement in MAA's accuracy.

    Composite signal (weighted by business importance):
    - conversions: 50% (highest value)
    - engagement: 30% (medium value)
    - reach: 20% (lowest - least controllable)

    Clamped to [-1.0, 1.0] range.

    Args:
        output_id: UUID of the output
        supabase: Supabase client

    Returns:
        Composite learning signal (-1.0 to 1.0)
    """
    try:
        # Fetch prediction outcome
        result = supabase.table("prediction_outcomes").select(
            "predicted_reach, actual_reach, "
            "predicted_engagement, actual_engagement, "
            "predicted_conversions, actual_conversions"
        ).eq("id", output_id).execute()

        if not result.data:
            logger.warning(f"No prediction outcome found: {output_id}")
            return 0.0

        record = result.data[0]

        # Extract values (Section 5.2)
        predicted_reach = record.get("predicted_reach", 1)
        actual_reach = record.get("actual_reach", 0)
        predicted_engagement = record.get("predicted_engagement", 0.01)
        actual_engagement = record.get("actual_engagement", 0)
        predicted_conversions = record.get("predicted_conversions", 1)
        actual_conversions = record.get("actual_conversions", 0)

        # Compute relative deltas (Section 5.2)
        delta_reach = (actual_reach - predicted_reach) / max(predicted_reach, 1)
        delta_engagement = (
            (actual_engagement - predicted_engagement)
            / max(predicted_engagement, 0.01)
        )
        delta_conversions = (
            (actual_conversions - predicted_conversions)
            / max(predicted_conversions, 1)
        )

        # Composite signal (Section 5.2)
        learning_signal = (
            delta_conversions * ml_config.LEARNING_SIGNAL_CONVERSIONS_WEIGHT
            + delta_engagement * ml_config.LEARNING_SIGNAL_ENGAGEMENT_WEIGHT
            + delta_reach * ml_config.LEARNING_SIGNAL_REACH_WEIGHT
        )

        # Clamp (Section 5.2)
        learning_signal = max(
            -ml_config.LEARNING_SIGNAL_CLAMP,
            min(ml_config.LEARNING_SIGNAL_CLAMP, learning_signal),
        )

        # Classify signal type
        signal_type = "on_target"
        if learning_signal > ml_config.LEARNING_SIGNAL_POSITIVE_THRESHOLD:
            signal_type = "positive_surprise"
        elif learning_signal < ml_config.LEARNING_SIGNAL_NEGATIVE_THRESHOLD:
            signal_type = "negative_surprise"

        # Update prediction_outcomes
        supabase.table("prediction_outcomes").update(
            {
                "delta_reach": delta_reach,
                "delta_engagement": delta_engagement,
                "delta_conversions": delta_conversions,
                "learning_signal": learning_signal,
                "status": "scored",
                "scored_at": datetime.now().isoformat(),
            }
        ).eq("id", output_id).execute()

        logger.info(
            f"Learning signal computed: {learning_signal:.3f} ({signal_type})"
        )

        # Trigger downstream if large delta (Section 5.2)
        if abs(learning_signal) > ml_config.LEARNING_SIGNAL_POSITIVE_THRESHOLD:
            # Would trigger: brand_memory_manager.refresh_context(brand_id)
            pass

        return learning_signal

    except Exception as e:
        logger.error(f"Error computing learning signal: {e}")
        return 0.0
