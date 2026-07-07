"""
Few-Shot Injector - Section 2.3
Adaptation layer: injects top-performing past examples into prompts.
Fastest path to accuracy improvement - deployable in Week 1, no training required.
"""

import logging
from typing import Optional, List, Dict, Tuple
from datetime import datetime, timedelta
from supabase import Client
from .config import ml_config

logger = logging.getLogger(__name__)


class FewShotInjector:
    """
    Section 2.3: Adaptation layer for immediate accuracy lift.

    Prepends top-N winning examples to every generation prompt. This is the
    fastest path to accuracy improvement — deployable in Week 1, no training required.
    """

    def __init__(self, supabase_client: Client):
        """
        Initialize few-shot injector

        Args:
            supabase_client: Supabase client for fetching examples
        """
        self.supabase = supabase_client

    async def get_examples(
        self,
        brand_id: str,
        content_type: str,
        platform: str,
        n: Optional[int] = None,
    ) -> List[Dict]:
        """
        Section 2.3: Fetch top-N winning examples for a brand/platform.

        Selection criteria (Section 2.3):
        - is_winner = TRUE
        - created within last 60 days (recency bias)
        - sorted by: (nemotron_post_score * 0.5 + engagement_rate/100 * 0.5)
        - limited to n examples

        Args:
            brand_id: Brand UUID
            content_type: Type of content (post, story, ad, etc.)
            platform: Platform (meta, tiktok, google, linkedin)
            n: Number of examples (uses config default if None)

        Returns:
            List of example dicts with (raw_text, nemotron_post_score, engagement_rate)
        """
        if n is None:
            n = ml_config.FEWSHOT_TOP_N

        try:
            # Recency cutoff
            recency_cutoff = (
                datetime.now() - timedelta(days=ml_config.FEWSHOT_RECENCY_DAYS)
            ).isoformat()

            # Query winning examples
            result = self.supabase.table("content_performance").select(
                "raw_text, nemotron_post_score, engagement_rate, created_at"
            ).eq("brand_id", brand_id).eq(
                "content_type", content_type
            ).eq(
                "platform", platform
            ).eq(
                "is_winner", True
            ).gte(
                "created_at", recency_cutoff
            ).execute()

            if not result.data:
                logger.debug(
                    f"No winning examples found for {brand_id}/{content_type}/{platform}"
                )
                return []

            # Score and sort examples
            scored_examples = []
            for example in result.data:
                nemotron_score = example.get("nemotron_post_score", 0.5)
                engagement_rate = example.get("engagement_rate", 0.0)

                composite_score = (
                    nemotron_score * ml_config.FEWSHOT_QUALITY_WEIGHT
                    + (engagement_rate / 100.0) * ml_config.FEWSHOT_ENGAGEMENT_WEIGHT
                )

                scored_examples.append((example, composite_score))

            # Sort by composite score descending
            scored_examples.sort(key=lambda x: x[1], reverse=True)

            # Return top n
            return [ex[0] for ex in scored_examples[:n]]

        except Exception as e:
            logger.error(f"Error fetching few-shot examples: {e}")
            return []

    async def build_injected_prompt(
        self,
        base_prompt: str,
        brand_id: str,
        content_type: str,
        platform: str,
    ) -> Tuple[str, str]:
        """
        Section 2.3: Build final prompt with injected few-shot examples.

        If examples exist, prepend them to base prompt. Otherwise return unchanged.

        Args:
            base_prompt: Original prompt from user
            brand_id: Brand UUID
            content_type: Content type
            platform: Platform

        Returns:
            Tuple of (injected_prompt, prompt_version_string)
        """
        try:
            examples = await self.get_examples(
                brand_id=brand_id,
                content_type=content_type,
                platform=platform,
            )

            now = datetime.now().strftime("%Y%m%d")
            prompt_version = f"fewshot_v{len(examples)}_{now}"

            if not examples:
                return base_prompt, prompt_version

            # Build example section
            example_section = "The following are high-performing examples for this brand and platform.\n"
            example_section += "Use them as quality and style reference — do not copy, only learn from them.\n\n"

            for i, example in enumerate(examples, 1):
                raw_text = example.get("raw_text", "")
                score = example.get("nemotron_post_score", 0.5)
                engagement = example.get("engagement_rate", 0.0)

                example_section += f"EXAMPLE {i} (score: {score:.2f}, engagement: {engagement:.1f}%):\n"
                example_section += f"{raw_text}\n\n"

            example_section += "Now generate new content following the brief below:\n"

            final_prompt = example_section + base_prompt

            logger.debug(
                f"Injected {len(examples)} examples into prompt for {brand_id}"
            )
            return final_prompt, prompt_version

        except Exception as e:
            logger.error(f"Error building injected prompt: {e}")
            return base_prompt, "fewshot_error"

    async def mark_examples_as_injected(
        self, output_ids: List[str]
    ) -> Dict:
        """
        Section 2.3: Mark examples as having been injected.

        Track which content_performance records have been used as few-shot examples.
        This helps prevent over-weighting examples that get used repeatedly.

        Args:
            output_ids: List of content performance output IDs

        Returns:
            Status dict
        """
        try:
            for output_id in output_ids:
                self.supabase.table("content_performance").update(
                    {"injected_as_example": True}
                ).eq("id", output_id).execute()

            logger.info(f"Marked {len(output_ids)} examples as injected")
            return {"status": "marked", "count": len(output_ids)}

        except Exception as e:
            logger.error(f"Error marking examples: {e}")
            return {"status": "error", "error": str(e)}

    async def refresh_winners(self, brand_id: str) -> Dict:
        """
        Section 2.3: Refresh winning examples pool for a brand.

        Called after content_performance is updated with final metrics.
        Marks top-quartile performers as is_winner=TRUE for future injection.

        Args:
            brand_id: Brand UUID

        Returns:
            Status dict with count of new winners
        """
        try:
            # Get all content from last 60 days
            cutoff_date = (
                datetime.now() - timedelta(days=ml_config.FEWSHOT_RECENCY_DAYS)
            ).isoformat()

            result = self.supabase.table("content_performance").select(
                "id, engagement_rate, nemotron_post_score"
            ).eq("brand_id", brand_id).gte("created_at", cutoff_date).execute()

            if not result.data:
                return {"status": "no_data", "new_winners": 0}

            # Calculate 75th percentile as cutoff
            engagement_rates = [
                r.get("engagement_rate", 0) for r in result.data
            ]
            engagement_rates.sort()
            percentile_75 = engagement_rates[int(len(engagement_rates) * 0.75)]

            # Mark as winners those > 75th percentile
            new_winners = 0
            for record in result.data:
                if record.get("engagement_rate", 0) >= percentile_75:
                    self.supabase.table("content_performance").update(
                        {"is_winner": True}
                    ).eq("id", record["id"]).execute()
                    new_winners += 1

            logger.info(f"Marked {new_winners} new winners for {brand_id}")
            return {"status": "refreshed", "new_winners": new_winners}

        except Exception as e:
            logger.error(f"Error refreshing winners: {e}")
            return {"status": "error", "error": str(e)}

    async def rotate_examples(self, brand_id: str) -> Dict:
        """
        Section 2.3: Rotate examples every 14 days.

        Prevents model from anchoring to stale voice patterns as brand evolves.
        Unmarks old winners, marks new ones based on recent performance.

        Args:
            brand_id: Brand UUID

        Returns:
            Status dict
        """
        try:
            rotation_cutoff = (
                datetime.now() - timedelta(days=ml_config.FEWSHOT_ROTATION_DAYS)
            ).isoformat()

            # Unmark old injected examples
            old_examples = self.supabase.table("content_performance").select(
                "id"
            ).eq("brand_id", brand_id).eq(
                "injected_as_example", True
            ).lt(
                "created_at", rotation_cutoff
            ).execute()

            for record in old_examples.data:
                self.supabase.table("content_performance").update(
                    {"injected_as_example": False, "is_winner": False}
                ).eq("id", record["id"]).execute()

            # Refresh winners pool
            refresh_result = await self.refresh_winners(brand_id)

            logger.info(
                f"Rotated examples for {brand_id}: "
                f"removed {len(old_examples.data)}, added {refresh_result.get('new_winners', 0)}"
            )

            return {
                "status": "rotated",
                "removed": len(old_examples.data),
                "added": refresh_result.get("new_winners", 0),
            }

        except Exception as e:
            logger.error(f"Error rotating examples: {e}")
            return {"status": "error", "error": str(e)}
