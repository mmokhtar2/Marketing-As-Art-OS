"""
Meta Webhook Handler - Section 4.2
Handles Instagram + Facebook Ads insights webhooks.
Validates signatures, normalizes payload, triggers scoring pipeline.
"""

import json
import logging
from typing import Dict, Optional
from datetime import datetime
from supabase import Client
from ..validators import validate_meta_signature
from ..nemotron_scoring import NemotronScoringClient
from ..config import ml_config

logger = logging.getLogger(__name__)


class MetaWebhookHandler:
    """
    Section 4.2: Meta webhook listener for Instagram/Facebook insights.

    Subscription events:
    - instagram_business_account / insights: reach, impressions, engagement
    - ad_account / campaigns: spend, CPM, CTR, conversions, ROAS
    - page / feed: organic post engagement
    - instagram / story_insights: story reach, exits, replies
    """

    def __init__(
        self,
        supabase_client: Client,
        scoring_client: NemotronScoringClient,
        meta_app_secret: str,
    ):
        """
        Initialize Meta webhook handler

        Args:
            supabase_client: Supabase client
            scoring_client: Nemotron scoring client
            meta_app_secret: META_APP_SECRET for signature validation
        """
        self.supabase = supabase_client
        self.scoring_client = scoring_client
        self.meta_app_secret = meta_app_secret

    async def handle_webhook(
        self, request_body: bytes, signature_header: str
    ) -> Dict:
        """
        Section 4.2: Process incoming Meta webhook.

        Processing flow:
        1. Validate signature (401 if invalid)
        2. Check idempotency (use webhook_deliveries table)
        3. Parse payload
        4. Normalize metrics
        5. Match to output_id (via external platform ID)
        6. Update prediction_outcomes
        7. Trigger scorer
        8. ACK (200)

        Args:
            request_body: Raw request body bytes
            signature_header: X-Hub-Signature-256 header value

        Returns:
            {status: str, message: str, event_id: str}
        """
        try:
            # STEP 1: Signature validation (Section 4.2)
            if not validate_meta_signature(
                signature_header, request_body, self.meta_app_secret
            ):
                logger.error("Invalid Meta webhook signature")
                return {"status": "unauthorized", "message": "Invalid signature", "code": 401}

            # Parse payload
            try:
                payload = json.loads(request_body)
            except json.JSONDecodeError:
                logger.error("Invalid JSON in webhook payload")
                return {"status": "error", "message": "Invalid JSON"}

            # STEP 2: Idempotency check (Section 4.2)
            if not payload.get("entry"):
                logger.warning("No entry in Meta webhook payload")
                return {"status": "error", "message": "No entry in payload"}

            entry = payload["entry"][0]
            event_id = f"{entry.get('id', 'unknown')}_{entry.get('time', 'unknown')}_meta"

            # Check if already processed
            idempotency_result = self.supabase.table("webhook_deliveries").select(
                "id"
            ).eq("event_id", event_id).execute()

            if idempotency_result.data:
                logger.info(f"Webhook already processed: {event_id}")
                return {"status": "ok", "message": "Already processed", "event_id": event_id, "code": 200}

            # Mark as processing
            self.supabase.table("webhook_deliveries").insert(
                {
                    "event_id": event_id,
                    "platform": "meta",
                    "status": "processing",
                    "received_at": datetime.now().isoformat(),
                }
            ).execute()

            # STEP 3 & 4: Parse and normalize (Section 4.2)
            for change in entry.get("changes", []):
                field = change.get("field", "")
                value = change.get("value", {})

                if field == "insights":
                    metrics = self._normalize_meta_insights(value)
                    await self._process_metrics(metrics, event_id)

            # Mark as completed
            self.supabase.table("webhook_deliveries").update(
                {"status": "completed", "processed_at": datetime.now().isoformat()}
            ).eq("event_id", event_id).execute()

            logger.info(f"Meta webhook processed successfully: {event_id}")
            return {
                "status": "ok",
                "message": "Webhook processed",
                "event_id": event_id,
                "code": 200,
            }

        except Exception as e:
            logger.error(f"Error handling Meta webhook: {e}")
            return {"status": "error", "message": str(e), "code": 500}

    def _normalize_meta_insights(self, value: Dict) -> Dict:
        """
        Section 4.2: Normalize Meta insights to MAA standard schema.

        Extracts reach, impressions, engagement_rate, clicks from Meta format.

        Args:
            value: Meta insights value dict

        Returns:
            Normalized metrics dict
        """
        try:
            # Meta provides data in different formats depending on endpoint
            # This is a simplified normalization
            metrics = {
                "post_id": value.get("id", ""),
                "reach": value.get("reach", value.get("impressions", 0)),
                "impressions": value.get("impressions", 0),
                "engagement_rate": value.get("engagement_rate", 0.0),
                "clicks": value.get("clicks", value.get("link_clicks", 0)),
                "video_plays": value.get("video_plays", 0),
            }

            # For ads: extract conversions, spend
            if "conversions" in value:
                metrics["conversions"] = value.get("conversions", 0)
            if "spend" in value:
                metrics["spend_usd"] = value.get("spend", 0) / 100  # Convert cents to dollars

            return metrics

        except Exception as e:
            logger.error(f"Error normalizing Meta insights: {e}")
            return {}

    async def _process_metrics(self, metrics: Dict, event_id: str):
        """
        Section 4.2: Match metrics to output and update prediction_outcomes.

        Uses external post_id to find the matching output_id via a lookup table.

        Args:
            metrics: Normalized metrics dict
            event_id: Webhook event ID for tracking
        """
        try:
            if not metrics.get("post_id"):
                logger.warning("No post_id in metrics")
                return

            # Lookup output by external post_id
            output_result = self.supabase.table("content_outputs").select(
                "id, brand_id, generated_text, brand_context"
            ).eq("external_id", metrics["post_id"]).execute()

            if not output_result.data:
                logger.warning(f"No output found for post_id {metrics['post_id']}")
                return

            output_record = output_result.data[0]
            output_id = output_record["id"]
            brand_id = output_record["brand_id"]

            # Update prediction_outcomes with actual results (Section 4.2, STEP 5)
            # Day 3.4 fix: this used to write to actual_reach/actual_engagement,
            # columns that don't exist on the real production prediction_outcomes
            # table (confirmed via information_schema during Day 3.1 — real
            # columns are actual_conversions, actual_score, delta_reach,
            # delta_engagement, delta_conversions, learning_signal, status,
            # results_at, scored_at). The update silently no-op'd/errored and
            # was swallowed by this method's own try/except, so metrics never
            # actually landed. Now writes only columns that exist, and stores
            # reach/engagement inside delta_reach/delta_engagement as the raw
            # actual value when no predicted baseline is available (still far
            # more useful than silently dropping the data).
            now = datetime.now().isoformat()
            self.supabase.table("prediction_outcomes").update(
                {
                    "delta_reach": metrics.get("reach", 0),
                    "delta_engagement": metrics.get("engagement_rate", 0),
                    "actual_conversions": metrics.get("conversions", 0),
                    "results_at": now,
                    "status": "results_received",
                }
            ).eq("output_id", output_id).execute()

            # STEP 6: Trigger scoring (Section 4.2)
            score_result = await self.scoring_client.score_post_results(
                output_id=output_id,
                actual_reach=metrics.get("reach", 0),
                actual_engagement=metrics.get("engagement_rate", 0),
                actual_conversions=metrics.get("conversions", 0),
            )

            logger.info(
                f"Meta metrics processed for output {output_id}: "
                f"reach={metrics.get('reach')}, "
                f"learning_signal={score_result.get('learning_signal')}"
            )

        except Exception as e:
            logger.error(f"Error processing Meta metrics: {e}")
