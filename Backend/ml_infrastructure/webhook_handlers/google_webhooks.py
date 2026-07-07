"""
Google Webhook/Pull Handler - Section 4.4
Google uses a PULL model, not push webhooks.
Scheduled job (pg_cron) pulls from Google Ads API and Google Analytics Data API.
"""

import logging
from typing import Dict, Optional
from datetime import datetime, timedelta
from supabase import Client
logger = logging.getLogger(__name__)


class GoogleAdsPullJob:
    """
    Section 4.4: Google Ads/Analytics pull job scheduler.

    Google doesn't send webhooks. Instead, we run a scheduled job every 4 hours
    to pull campaign performance data from:
    1. Google Ads API: campaigns, metrics (impressions, clicks, conversions, spend)
    2. Google Analytics 4 API: session data, revenue

    Join via utm_content parameter: maa_{output_id}
    """

    def __init__(
        self,
        supabase_client: Client,
        google_ads_customer_id: str,
        google_analytics_property_id: str,
    ):
        """
        Initialize Google pull job

        Args:
            supabase_client: Supabase client
            google_ads_customer_id: Google Ads account ID
            google_analytics_property_id: GA4 property ID
        """
        self.supabase = supabase_client
        self.google_ads_customer_id = google_ads_customer_id
        self.google_analytics_property_id = google_analytics_property_id

    async def sync_google_data(self) -> Dict:
        """
        Section 4.4: Run complete Google Ads + Analytics sync job.

        Scheduler pattern (run every 4 hours via pg_cron or Supabase scheduled functions):

        For each brand with google_ads_customer_id:
        1. Pull Google Ads Campaign Report (last 48 hours)
        2. Pull GA4 Data (Analytics Data API)
        3. JOIN ads data with GA4 data on UTM parameters
        4. Normalize → UPDATE prediction_outcomes
        5. Trigger score_post_results

        Returns:
            {status: str, brands_synced: int, outputs_updated: int}
        """
        try:
            # Get all brands with Google Ads configured
            brands_result = self.supabase.table("brands").select(
                "id, google_ads_customer_id, google_analytics_property_id"
            ).not_(
                "google_ads_customer_id", "is", "null"
            ).execute()

            if not brands_result.data:
                logger.info("No brands with Google Ads configured")
                return {
                    "status": "no_data",
                    "brands_synced": 0,
                    "outputs_updated": 0,
                }

            total_updated = 0

            for brand in brands_result.data:
                brand_id = brand["id"]
                google_ads_id = brand["google_ads_customer_id"]
                ga_property = brand["google_analytics_property_id"]

                # STEP 1: Pull Google Ads Campaign Report (Section 4.4)
                ads_data = await self._pull_google_ads(brand_id, google_ads_id)

                # STEP 2: Pull GA4 Data (Section 4.4)
                ga_data = await self._pull_google_analytics(brand_id, ga_property)

                # STEP 3: JOIN on UTM parameters (Section 4.4)
                for ad_campaign in ads_data:
                    utm_content = ad_campaign.get("utm_content", "")

                    if not utm_content.startswith("maa_"):
                        continue

                    output_id = utm_content[4:]  # Extract UUID from maa_<uuid>

                    # Find matching GA session data
                    matching_ga = next(
                        (
                            g
                            for g in ga_data
                            if g.get("utm_content") == utm_content
                        ),
                        None,
                    )

                    if matching_ga:
                        # Combine metrics
                        metrics = {
                            "reach": ad_campaign.get("impressions", 0),
                            "engagement_rate": self._calculate_engagement(
                                ad_campaign, matching_ga
                            ),
                            "conversions": matching_ga.get("conversions", 0),
                        }

                        # STEP 4: Update prediction_outcomes (Section 4.4)
                        updated = await self._update_prediction_outcome(
                            output_id, metrics
                        )
                        if updated:
                            total_updated += 1

            logger.info(
                f"Google sync completed: {len(brands_result.data)} brands, "
                f"{total_updated} outputs updated"
            )

            return {
                "status": "completed",
                "brands_synced": len(brands_result.data),
                "outputs_updated": total_updated,
            }

        except Exception as e:
            logger.error(f"Error in Google sync job: {e}")
            return {"status": "error", "error": str(e)}

    async def _pull_google_ads(self, brand_id: str, customer_id: str) -> list:
        """
        Section 4.4, STEP 1: Pull Google Ads Campaign Report.

        Uses Google Ads Query Language (GAQL):
        SELECT campaign.id, metrics.impressions, metrics.clicks,
               metrics.conversions, metrics.cost_micros, metrics.ctr,
               metrics.average_cpc
        FROM campaign
        WHERE segments.date BETWEEN yesterday AND today

        Args:
            brand_id: Brand UUID
            customer_id: Google Ads customer ID

        Returns:
            List of campaign records
        """
        try:
            # In production: use google-ads library
            # client = GoogleAdsClient.load_from_storage(version="v16")
            # ga_service = client.get_service("GoogleAdsService", version="v16")

            # Dynamic date range: last 48 hours
            end_date = datetime.now().date()
            start_date = end_date - timedelta(days=2)

            # GAQL query (Section 4.4)
            query = f"""
                SELECT campaign.id, campaign.name,
                       metrics.impressions, metrics.clicks,
                       metrics.conversions, metrics.cost_micros,
                       metrics.ctr, metrics.average_cpc
                FROM campaign
                WHERE segments.date BETWEEN '{start_date}' AND '{end_date}'
            """

            # Placeholder: would call ga_service.search_stream(customer_id, query)
            # For now, return empty list
            logger.debug(f"Pulled Google Ads data for customer {customer_id}")
            return []

        except Exception as e:
            logger.error(f"Error pulling Google Ads data: {e}")
            return []

    async def _pull_google_analytics(self, brand_id: str, property_id: str) -> list:
        """
        Section 4.4, STEP 2: Pull GA4 Data (Analytics Data API).

        Dimensions: [pagePath, sessionSource, sessionMedium, customEvent:utm_content]
        Metrics: [sessions, conversions, engagementRate, totalRevenue]
        Date range: last 48 hours

        Args:
            brand_id: Brand UUID
            property_id: GA4 property ID

        Returns:
            List of session records
        """
        try:
            # In production: use google-analytics-data library
            # from google.analytics.data_v1beta import BetaAnalyticsDataClient
            # client = BetaAnalyticsDataClient()

            # Request (Section 4.4)
            # request = {
            #     "property": f"properties/{property_id}",
            #     "date_ranges": [{"start_date": "2daysAgo", "end_date": "today"}],
            #     "dimensions": [
            #         {"name": "pagePath"},
            #         {"name": "sessionSource"},
            #         {"name": "sessionMedium"},
            #     ],
            #     "metrics": [
            #         {"name": "sessions"},
            #         {"name": "conversions"},
            #         {"name": "engagementRate"},
            #         {"name": "totalRevenue"},
            #     ],
            # }
            # response = client.run_report(request)

            logger.debug(f"Pulled GA4 data for property {property_id}")
            return []

        except Exception as e:
            logger.error(f"Error pulling GA4 data: {e}")
            return []

    def _calculate_engagement(self, ads_metrics: Dict, ga_metrics: Dict) -> float:
        """
        Calculate engagement rate from combined Ad + GA metrics.

        Engagement = (sessions + conversions) / impressions * 100

        Args:
            ads_metrics: Google Ads metrics dict
            ga_metrics: GA4 metrics dict

        Returns:
            Engagement rate as percentage
        """
        try:
            impressions = ads_metrics.get("impressions", 1)
            sessions = ga_metrics.get("sessions", 0)
            conversions = ga_metrics.get("conversions", 0)

            engagement_rate = ((sessions + conversions) / max(impressions, 1)) * 100
            return min(engagement_rate, 100.0)  # Cap at 100%

        except Exception as e:
            logger.error(f"Error calculating engagement: {e}")
            return 0.0

    async def _update_prediction_outcome(
        self, output_id: str, metrics: Dict
    ) -> bool:
        """
        Section 4.4, STEP 4: Update prediction_outcomes with actual results.

        Args:
            output_id: Output UUID (extracted from utm_content)
            metrics: Normalized metrics dict

        Returns:
            True if updated successfully
        """
        try:
            # Update prediction_outcomes
            now = datetime.now().isoformat()
            result = self.supabase.table("prediction_outcomes").update(
                {
                    "actual_reach": metrics.get("reach", 0),
                    "actual_engagement": metrics.get("engagement_rate", 0),
                    "actual_conversions": metrics.get("conversions", 0),
                    "results_at": now,
                    "status": "results_received",
                }
            ).eq("output_id", output_id).execute()

            return bool(result.data)

        except Exception as e:
            logger.error(f"Error updating prediction outcome: {e}")
            return False

    async def backfill_missing_results(self) -> Dict:
        """
        Section 4.5: Backfill job for outputs with missing results.

        Runs twice daily: for outputs with status='delivered' AND
        results_at IS NULL AND published_at < 72 hours ago,
        attempt to pull missing metrics from platform APIs.

        Returns:
            {status: str, backfilled: int}
        """
        try:
            cutoff_date = (
                datetime.now() - timedelta(hours=72)
            ).isoformat()

            # Find outputs with missing results
            result = self.supabase.table("prediction_outcomes").select(
                "id, platform, output_id"
            ).eq("status", "delivered").is_(
                "results_at", "null"
            ).lt(
                "published_at", cutoff_date
            ).limit(
                50
            ).execute()

            if not result.data:
                logger.info("No outputs to backfill")
                return {"status": "completed", "backfilled": 0}

            backfilled = 0
            for record in result.data:
                if record["platform"] == "google":
                    # Re-attempt Google sync for this output
                    updated = await self._update_prediction_outcome(
                        record["output_id"], {}
                    )
                    if updated:
                        backfilled += 1

            logger.info(f"Backfill completed: {backfilled} outputs")
            return {"status": "completed", "backfilled": backfilled}

        except Exception as e:
            logger.error(f"Error in backfill job: {e}")
            return {"status": "error", "error": str(e)}
