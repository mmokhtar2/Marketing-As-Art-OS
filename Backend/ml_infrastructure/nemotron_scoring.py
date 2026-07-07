"""
Nemotron Scoring Client - Section 2.1 & 3.2
Core quality gate: every AI output passes through this before reaching the user.
Pre-scores outputs before delivery, re-scores after real results arrive.
"""

import asyncio
import math
import logging
from typing import Dict, Optional, Tuple
from datetime import datetime
import httpx
from supabase import Client
from .config import ml_config

logger = logging.getLogger(__name__)


def sigmoid(x: float) -> float:
    """Convert logit to probability via sigmoid function

    Section 3.2: Nemotron returns logits, not probabilities.
    Always normalize: sigmoid(logit) before storing or comparing scores.
    A logit of 0.0 = score 0.5 (neutral). Higher is better.
    """
    try:
        return 1.0 / (1.0 + math.exp(-x))
    except OverflowError:
        return 0.0 if x < 0 else 1.0


class NemotronScoringClient:
    """
    Section 2.1: Quality control and learning signal generation engine.

    Every single AI output passes through this scoring gate before reaching
    the user. It is the primary mechanism for measuring and improving output quality.
    """

    def __init__(self, nvidia_api_key: str, supabase_client: Client):
        """
        Initialize Nemotron scoring client

        Args:
            nvidia_api_key: NVIDIA API key for Nemotron access
            supabase_client: Supabase client for database operations
        """
        self.nvidia_api_key = nvidia_api_key
        self.supabase = supabase_client
        self.model_id = ml_config.NEMOTRON_MODEL
        self.base_url = ml_config.NEMOTRON_BASE_URL
        self.timeout = ml_config.NEMOTRON_TIMEOUT_SECONDS
        self.semaphore = asyncio.Semaphore(ml_config.NEMOTRON_MAX_BATCH_SIZE)

    async def score_pre_delivery(
        self,
        output_id: str,
        brand_id: str,
        content_type: str,
        generated_text: str,
        brand_context: str,
        task_type: str = "content",
    ) -> Dict:
        """
        Section 2.1: Score AI output BEFORE delivery to user.

        This is the pre-delivery quality gate. Outputs below threshold are
        either regenerated or delivered with a warning.

        Args:
            output_id: UUID of the generated content
            brand_id: UUID of the brand
            content_type: Type of content (post, story, ad, email, etc.)
            generated_text: The actual generated text to score
            brand_context: Brand context string (tone, style, etc.)
            task_type: Type of task (content, strategy, etc.)

        Returns:
            {
                "score": float (0.0-1.0),
                "output_id": str,
                "logit": float (raw Nemotron output),
                "status": str (high_quality, acceptable, low_quality, reject),
                "latency_ms": float,
                "tokens_used": int
            }
        """
        try:
            # Build messages: [user: task prompt, assistant: generated_text]
            user_message = f"""Task: Generate {content_type} content for a brand.
Brand context: {brand_context}
Content type: {content_type}
Brief: Create {content_type} that aligns with the brand voice and objectives."""

            assistant_message = generated_text

            messages = [
                {"role": "user", "content": user_message},
                {"role": "assistant", "content": assistant_message},
            ]

            # Call Nemotron reward endpoint
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                start_time = datetime.now()
                response = await client.post(
                    f"{self.base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {self.nvidia_api_key}"},
                    json={
                        "model": self.model_id,
                        "messages": messages,
                        "temperature": 0.0,
                        "max_tokens": 1,
                    },
                )
                latency_ms = (datetime.now() - start_time).total_seconds() * 1000

            if response.status_code != 200:
                logger.error(
                    f"Nemotron API error: {response.status_code} - {response.text}"
                )
                return {
                    "score": 0.5,
                    "output_id": output_id,
                    "logit": 0.0,
                    "status": "error",
                    "latency_ms": latency_ms,
                    "tokens_used": 0,
                }

            response_json = response.json()
            logit = float(response_json["choices"][0]["message"]["content"])
            score = sigmoid(logit)

            # Determine quality status
            quality_threshold = ml_config.QUALITY_THRESHOLDS.get(
                content_type, ml_config.SCORE_ACCEPTABLE
            )
            if score >= ml_config.SCORE_HIGH_QUALITY:
                status = "high_quality"
            elif score >= ml_config.SCORE_ACCEPTABLE:
                status = "acceptable"
            elif score >= ml_config.SCORE_LOW_QUALITY:
                status = "low_quality"
            else:
                status = "reject"

            tokens_used = response_json["usage"]["total_tokens"]

            # Store in prediction_outcomes
            try:
                await self._store_pre_score(
                    output_id=output_id,
                    brand_id=brand_id,
                    content_type=content_type,
                    predicted_score=score,
                    model_used=self.model_id,
                    latency_ms=latency_ms,
                    tokens=tokens_used,
                )
            except Exception as e:
                logger.error(f"Failed to store pre-score: {e}")

            return {
                "score": score,
                "output_id": output_id,
                "logit": logit,
                "status": status,
                "latency_ms": latency_ms,
                "tokens_used": tokens_used,
            }

        except Exception as e:
            logger.error(f"Error in pre-delivery scoring: {e}")
            return {
                "score": 0.5,
                "output_id": output_id,
                "logit": 0.0,
                "status": "error",
                "latency_ms": 0,
                "tokens_used": 0,
            }

    async def score_post_results(
        self,
        output_id: str,
        actual_reach: int,
        actual_engagement: float,
        actual_conversions: int,
    ) -> Dict:
        """
        Section 2.1 & 5.2: Re-score output AFTER real results arrive.

        When webhook data arrives with actual metrics, re-score the output
        in context of real results. This is where prediction accuracy is validated
        and the learning signal is generated.

        Args:
            output_id: UUID of the output
            actual_reach: Actual reach from platform webhooks
            actual_engagement: Actual engagement percentage
            actual_conversions: Actual conversions

        Returns:
            {
                "actual_score": float,
                "output_id": str,
                "learning_signal": float,
                "status": str
            }
        """
        try:
            # Fetch original prediction and output data
            pred_outcomes = await self._fetch_prediction_outcome(output_id)
            if not pred_outcomes:
                logger.warning(f"No prediction outcome found for {output_id}")
                return {
                    "actual_score": 0.5,
                    "output_id": output_id,
                    "learning_signal": 0.0,
                    "status": "not_found",
                }

            brand_id = pred_outcomes["brand_id"]
            generated_text = pred_outcomes.get("generated_text", "")
            brand_context = pred_outcomes.get("brand_context", "")

            # Rebuild messages WITH actual result context injected
            user_message = f"""Task: Score this marketing output based on actual performance.
Actual metrics:
- Reach: {actual_reach}
- Engagement rate: {actual_engagement:.2f}%
- Conversions: {actual_conversions}

Brand context: {brand_context}"""

            assistant_message = generated_text

            messages = [
                {"role": "user", "content": user_message},
                {"role": "assistant", "content": assistant_message},
            ]

            # Re-call Nemotron with actual results
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                start_time = datetime.now()
                response = await client.post(
                    f"{self.base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {self.nvidia_api_key}"},
                    json={
                        "model": self.model_id,
                        "messages": messages,
                        "temperature": 0.0,
                        "max_tokens": 1,
                    },
                )
                latency_ms = (datetime.now() - start_time).total_seconds() * 1000

            if response.status_code != 200:
                logger.error(
                    f"Nemotron post-results API error: {response.status_code}"
                )
                return {
                    "actual_score": 0.5,
                    "output_id": output_id,
                    "learning_signal": 0.0,
                    "status": "error",
                }

            response_json = response.json()
            logit = float(response_json["choices"][0]["message"]["content"])
            actual_score = sigmoid(logit)

            # Update prediction_outcomes with actual results
            try:
                await self._store_post_score(
                    output_id=output_id,
                    actual_score=actual_score,
                    actual_reach=actual_reach,
                    actual_engagement=actual_engagement,
                    actual_conversions=actual_conversions,
                )
            except Exception as e:
                logger.error(f"Failed to store post-score: {e}")

            # Trigger compute_learning_signal (Section 5.2) - imported separately
            from .prediction_engine import compute_learning_signal

            learning_signal = await compute_learning_signal(output_id, self.supabase)

            return {
                "actual_score": actual_score,
                "output_id": output_id,
                "learning_signal": learning_signal,
                "status": "scored",
            }

        except Exception as e:
            logger.error(f"Error in post-results scoring: {e}")
            return {
                "actual_score": 0.5,
                "output_id": output_id,
                "learning_signal": 0.0,
                "status": "error",
            }

    async def batch_score(
        self, output_ids: list, concurrency: int = None
    ) -> list:
        """
        Section 2.1: Score multiple outputs concurrently with rate limiting.

        Uses asyncio semaphore for rate limiting (max 5-8 concurrent calls).

        Args:
            output_ids: List of output IDs to score
            concurrency: Max concurrent requests (uses config default if None)

        Returns:
            List of scoring results
        """
        if concurrency is None:
            concurrency = ml_config.NEMOTRON_MAX_BATCH_SIZE

        self.semaphore = asyncio.Semaphore(concurrency)
        tasks = [self._score_with_semaphore(oid) for oid in output_ids]
        results = await asyncio.gather(*tasks, return_exceptions=True)
        return results

    async def _score_with_semaphore(self, output_id: str) -> Dict:
        """Wrap scoring call with semaphore for rate limiting"""
        async with self.semaphore:
            # Placeholder - would fetch output data and score
            logger.debug(f"Batch scoring output {output_id}")
            return {"output_id": output_id, "status": "queued"}

    async def _store_pre_score(
        self,
        output_id: str,
        brand_id: str,
        content_type: str,
        predicted_score: float,
        model_used: str,
        latency_ms: float,
        tokens: int,
    ):
        """Store pre-delivery score in prediction_outcomes"""
        now = datetime.now().isoformat()
        self.supabase.table("prediction_outcomes").insert(
            {
                "output_id": output_id,
                "brand_id": brand_id,
                "content_type": content_type,
                "predicted_score": predicted_score,
                "model_used": model_used,
                "status": "pending",
                "created_at": now,
            }
        ).execute()

        # Store in model_performance for routing
        self.supabase.table("model_performance").insert(
            {
                "brand_id": brand_id,
                "model_id": model_used,
                "task_type": "scoring",
                "latency_ms": int(latency_ms),
                "input_tokens": tokens // 2,
                "output_tokens": tokens // 2,
                "nemotron_score": predicted_score,
                "created_at": now,
            }
        ).execute()

    async def _store_post_score(
        self,
        output_id: str,
        actual_score: float,
        actual_reach: int,
        actual_engagement: float,
        actual_conversions: int,
    ):
        """Update prediction_outcomes with post-delivery actual results"""
        now = datetime.now().isoformat()
        self.supabase.table("prediction_outcomes").update(
            {
                "actual_score": actual_score,
                "actual_reach": actual_reach,
                "actual_engagement": actual_engagement,
                "actual_conversions": actual_conversions,
                "results_at": now,
                "status": "results_received",
            }
        ).eq("output_id", output_id).execute()

    async def _fetch_prediction_outcome(self, output_id: str) -> Optional[Dict]:
        """Fetch prediction outcome record from Supabase"""
        try:
            result = self.supabase.table("prediction_outcomes").select(
                "*"
            ).eq("output_id", output_id).execute()
            return result.data[0] if result.data else None
        except Exception as e:
            logger.error(f"Error fetching prediction outcome: {e}")
            return None
