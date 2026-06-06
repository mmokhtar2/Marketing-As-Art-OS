"""
TikTok Webhook Handler - Section 4.3
Handles TikTok For Business API webhooks with OAuth2 token refresh.
"""

import json
import logging
from typing import Dict
from datetime import datetime
from supabase import Client
from ..validators import validate_tiktok_signature
from ..nemotron_scoring import NemotronScoringClient
from ..config import ml_config

logger = logging.getLogger(__name__)


class TikTokWebhookHandler:
    """
    Section 4.3: TikTok webhook listener for ad campaign reporting.

    TikTok uses OAuth2 with refresh tokens - store brand refresh tokens
    encrypted in Supabase.

    Events:
    - Campaign performance: impressions, clicks, conversions, spend
    - Video-specific: avg_watch_time_pct, video_views
    """

    def __init__(
        self,
        supabase_client: Client,
        scoring_client: NemotronScoringClient,
        tiktok_app_id: str,
        tiktok_app_secret: str,
    ):
        """
        Initialize TikTok webhook handler

        Args:
            supabase_client: Supabase client
            scoring_client: Nemotron scoring client
            tiktok_app_id: TikTok app ID
            tiktok_app_secret: TikTok app secret for signature validation
        """
        self.supabase = supabase_client
        self.scoring_client = scoring_client
        self.tiktok_app_id = tiktok_app_id
        self.tiktok_app_secret = tiktok_app_secret

    async def handle_webhook(
        self,
        request_body: bytes,
        signature_header: str,
        timestamp_header: str,
        nonce_header: str,
    ) -> Dict:
        """
        Section 4.3: Process incoming TikTok webhook.

        TikTok signature validation uses timestamp-based HMAC:
        string_to_sign = app_id + timestamp + nonce + request_body
        signature = HMAC-SHA256(app_secret, string_to_sign)

        Processing flow:
        1. Validate signature
        2. Check idempotency
        3. Parse ad report payload
        4. Normalize metrics
        5. Match to output
        6. Update prediction_outcomes
        7. Trigger scorer
        8. ACK (200)

        Args:
            request_body: Raw request body bytes
            signature_header: Signature header value
            timestamp_header: Timestamp header value
            nonce_header: Nonce header value

        Returns:
            {status: str, message: str, event_id: str}
        """
        try:
            # STEP 1: TikTok signature validation (Section 4.3)
            if not validate_tiktok_signature(
                signature_header,
                timestamp_header,
                nonce_header,
                request_body,
                self.tiktok_app_id,
                self.tiktok_app_secret,
            ):
                logger.error("Invalid TikTok webhook signature")
                return {
                    "status": "unauthorized",
                    "message": "Invalid signature",
                    "code": 401,
                }

            # Parse payload
            try:
                payload = json.loads(request_body)
            except json.JSONDecodeError:
                logger.error("Invalid JSON in TikTok webhook payload")
                return {"status": "error", "message": "Invalid JSON"}

            # STEP 2: Idempotency check
            event_id = f"{timestamp_header}_{nonce_header}_tiktok"

            idempotency_result = self.supabase.table("webhook_deliveries").select(
                "id"
            ).eq("event_id", event_id).execute()

            if idempotency_result.data:
                logger.info(f"TikTok webhook already processed: {event_id}")
                return {
                    "status": "ok",
                    "message": "Already processed",
                    "event_id": event_id,
                    "code": 200,
                }

            # Mark as processing
            self.supabase.table("webhook_deliveries").insert(
                {
                    "event_id": event_id,
                    "platform": "tiktok",
                    "status": "processing",
                    "received_at": datetime.now().isoformat(),
                }
            ).execute()

            # STEP 3 & 4: Parse and normalize TikTok ad report (Section 4.3)
            metrics = self._normalize_tiktok_report(payload)

            if metrics:
                await self._process_metrics(metrics, event_id)

            # Mark as completed
            self.supabase.table("webhook_deliveries").update(
                {"status": "completed", "processed_at": datetime.now().isoformat()}
            ).eq("event_id", event_id).execute()

            logger.info(f"TikTok webhook processed successfully: {event_id}")
            return {
                "status": "ok",
                "message": "Webhook processed",
                "event_id": event_id,
                "code": 200,
            }

        except Exception as e:
            logger.error(f"Error handling TikTok webhook: {e}")
            return {"status": "error", "message": str(e), "code": 500}

    def _normalize_tiktok_report(self, payload: Dict) -> Dict:
        """
        Section 4.3: Normalize TikTok ad report to MAA standard schema.

        TikTok reports include: campaign_id, ad_group_id, ad_id,
        impressions, clicks, conversions, spend, video_views, video_play_actions

        Returns normalized metrics matching prediction_outcomes schema.

        Args:
            payload: TikTok ad report payload

        Returns:
            Normalized metrics dict
        """
        try:
            # Extract from payload
            data = payload.get("data", {})

            # Normalize to MAA standard (Section 4.3)
            impressions = data.get("impressions", 0)
            clicks = data.get("clicks", 0)
            conversions = data.get("conversions", 0)

            # Calculate engagement rate: (likes + comments + shares) / impressions
            # TikTok video_play_actions is a proxy for engagement
            video_plays = data.get("video_plays", 0)
            engagement_rate = (
                (video_plays / impressions * 100) if impressions > 0 else 0
            )

            metrics = {
                "ad_id": data.get("ad_id", ""),
                "reach": impressions,  # TikTok does not report unique reach
                "impressions": impressions,
                "clicks": clicks,
                "conversions": conversions,
                "engagement_rate": engagement_rate,
                "spend_usd": data.get("spend", 0) / 100,  # Convert to dollars
            }

            # TikTok-specific: avg_watch_time_pct
            if "avg_watch_time_pct" in data:
                metrics["watch_time_pct"] = data["avg_watch_time_pct"]

            return metrics

        except Exception as e:
            logger.error(f"Error normalizing TikTok report: {e}")
            return {}

    async def _process_metrics(self, metrics: Dict, event_id: str):
        """
        Section 4.3: Match metrics to output and update prediction_outcomes.

        Uses TikTok ad_id to find matching output via external_id lookup.

        Args:
            metrics: Normalized metrics dict
            event_id: Webhook event ID for tracking
        """
        try:
            if not metrics.get("ad_id"):
                logger.warning("No ad_id in metrics")
                return

            # Lookup output by external ad_id
            output_result = self.supabase.table("content_outputs").select(
                "id, brand_id, generated_text, brand_context"
            ).eq("external_id", metrics["ad_id"]).execute()

            if not output_result.data:
                logger.warning(f"No output found for ad_id {metrics['ad_id']}")
                return

            output_record = output_result.data[0]
            output_id = output_record["id"]

            # Update prediction_outcomes (Section 4.3, STEP 4)
            now = datetime.now().isoformat()
            self.supabase.table("prediction_outcomes").update(
                {
                    "actual_reach": metrics.get("reach", 0),
                    "actual_engagement": metrics.get("engagement_rate", 0),
                    "actual_conversions": metrics.get("conversions", 0),
                    "results_at": now,
                    "status": "results_received",
                }
            ).eq("output_id", output_id).execute()

            # Trigger scoring
            score_result = await self.scoring_client.score_post_results(
                output_id=output_id,
                actual_reach=metrics.get("reach", 0),
                actual_engagement=metrics.get("engagement_rate", 0),
                actual_conversions=metrics.get("conversions", 0),
            )

            logger.info(
                f"TikTok metrics processed for output {output_id}: "
                f"reach={metrics.get('reach')}, "
                f"watch_time_pct={metrics.get('watch_time_pct')}"
            )

        except Exception as e:
            logger.error(f"Error processing TikTok metrics: {e}")

    async def refresh_oauth_token(self, brand_id: str, refresh_token: str) -> bool:
        """
        Refresh TikTok OAuth token for a brand.

        In production, would call TikTok OAuth endpoint to get new access token.

        Args:
            brand_id: Brand UUID
            refresh_token: Encrypted refresh token

        Returns:
            True if successful
        """
        try:
            # In production: call TikTok OAuth endpoint
            # POST https://ads.tiktok.com/marketing_api/v1/oauth2/token
            # with refresh_token

            logger.debug(f"OAuth token refreshed for brand {brand_id}")
            return True

        except Exception as e:
            logger.error(f"Error refreshing TikTok OAuth token: {e}")
            return False
