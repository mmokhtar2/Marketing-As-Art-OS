"""
Brand Memory Manager - Section 2.4
Persistent brand context: what makes MAA outputs feel brand-specific rather than generic.
"""

import json
import logging
from typing import Dict, Optional
from datetime import datetime, timedelta
from supabase import Client
from .config import ml_config

logger = logging.getLogger(__name__)


class BrandMemoryManager:
    """
    Section 2.4: Persistent brand context engine.

    Builds and maintains the brand context object injected into every model call.
    This is what makes MAA outputs feel brand-specific rather than generic.
    """

    def __init__(self, supabase_client: Client):
        """
        Initialize brand memory manager

        Args:
            supabase_client: Supabase client for database operations
        """
        self.supabase = supabase_client

    async def refresh_context(self, brand_id: str) -> Dict:
        """
        Section 2.4: Refresh brand context after every 10 outputs.

        Rebuilds the complete brand context object from recent performance data:
        - Top platforms by engagement
        - Recent winning content themes
        - Brand voice characteristics
        - Competitive landscape
        - Average prediction accuracy

        Args:
            brand_id: Brand UUID

        Returns:
            Updated brand context dict
        """
        try:
            lookback_days = ml_config.BRAND_RECENCY_LOOKBACK_DAYS

            # 1. Get top platforms by engagement
            platforms_result = self.supabase.table("content_performance").select(
                "platform, engagement_rate"
            ).eq("brand_id", brand_id).gte(
                "created_at",
                (datetime.now() - timedelta(days=lookback_days)).isoformat(),
            ).execute()

            platform_stats: Dict = {}
            for record in platforms_result.data:
                platform = record.get("platform", "")
                engagement = record.get("engagement_rate", 0.0)
                if platform not in platform_stats:
                    platform_stats[platform] = []
                platform_stats[platform].append(engagement)

            top_platforms = sorted(
                [(p, sum(e) / len(e)) for p, e in platform_stats.items()],
                key=lambda x: x[1],
                reverse=True,
            )
            top_platforms_list = [p[0] for p in top_platforms[:3]]

            # 2. Get recent winners (themes)
            winners_result = self.supabase.table("content_performance").select(
                "raw_text, nemotron_post_score"
            ).eq("brand_id", brand_id).eq(
                "is_winner", True
            ).gte(
                "created_at",
                (datetime.now() - timedelta(days=30)).isoformat(),
            ).order(
                "nemotron_post_score", desc=True
            ).limit(
                5
            ).execute()

            recent_wins = []
            for record in winners_result.data:
                text = record.get("raw_text", "")
                # Extract theme (first 50 chars)
                theme = text[:50] if text else ""
                recent_wins.append(theme)

            # 3. Calculate average delta score (prediction accuracy)
            predictions_result = self.supabase.table("prediction_outcomes").select(
                "learning_signal"
            ).eq("brand_id", brand_id).gte(
                "created_at",
                (datetime.now() - timedelta(days=30)).isoformat(),
            ).execute()

            avg_delta_score = 0.0
            if predictions_result.data:
                signals = [
                    p.get("learning_signal", 0.0)
                    for p in predictions_result.data
                    if p.get("learning_signal") is not None
                ]
                if signals:
                    avg_delta_score = sum(signals) / len(signals)

            # 4. Count total predictions
            total_predictions = len(predictions_result.data)

            # 5. Build context object (Section 2.4)
            context = {
                "brand_voice": {
                    "tone": "professional",  # Would be set by user
                    "style": "engaging",
                    "vocabulary": ["authentic", "innovative", "strategic"],
                    "avoid": ["generic", "boring", "corporate"],
                },
                "top_platforms": top_platforms_list,
                "best_content_times": {
                    "platform": "instagram",
                    "hour": 19,
                    "day": "Wednesday",
                },
                "persona_summary": "Target audience: marketing professionals aged 25-45",
                "recent_wins": recent_wins,
                "competitor_landscape": "Competing with established SaaS players",
                "industry": "SaaS",
                "total_predictions": total_predictions,
                "avg_delta_score": avg_delta_score,
                "nemo_checkpoint": None,  # Populated after fine-tuning
                "updated_at": datetime.now().isoformat(),
            }

            # 6. Update brands table
            try:
                self.supabase.table("brands").update(
                    {"ai_context": context, "updated_at": datetime.now().isoformat()}
                ).eq("id", brand_id).execute()

                logger.info(f"Refreshed context for brand {brand_id}")

            except Exception as e:
                logger.error(f"Error updating brand context in DB: {e}")

            return context

        except Exception as e:
            logger.error(f"Error refreshing brand context: {e}")
            return {}

    async def get_context_for_prompt(self, brand_id: str) -> str:
        """
        Section 2.4: Get formatted context string for prompt injection.

        Fetches the brand context and formats it as a compact system prompt.
        Keeps under 400 tokens.

        Args:
            brand_id: Brand UUID

        Returns:
            Formatted context string for injection into prompts
        """
        try:
            # Fetch brand and ai_context
            result = self.supabase.table("brands").select("ai_context").eq(
                "id", brand_id
            ).execute()

            if not result.data:
                logger.warning(f"No brand found: {brand_id}")
                return "Generate marketing content appropriate for a professional brand."

            context = result.data[0].get("ai_context", {})

            # Format as compact system prompt (Section 2.4)
            voice = context.get("voice", {})
            tone = voice.get("tone", "professional")
            style = voice.get("style", "engaging")
            avoid = ", ".join(voice.get("avoid", []))

            top_platform = (
                context.get("top_platforms", ["instagram"])[0]
                if context.get("top_platforms")
                else "instagram"
            )
            recent_wins = ", ".join(context.get("recent_wins", [])[:2])

            formatted_context = (
                f"BRAND CONTEXT: "
                f"Voice: {tone}. Style: {style}. Avoid: {avoid}. "
                f"Best platform: {top_platform}. Recent wins: {recent_wins}."
            )

            # Truncate if needed to stay under 400 tokens
            if len(formatted_context.split()) > 100:
                formatted_context = formatted_context[:350] + "..."

            return formatted_context

        except Exception as e:
            logger.error(f"Error getting context for prompt: {e}")
            return "Generate marketing content."

    async def update_brand_voice(
        self, brand_id: str, voice_updates: Dict
    ) -> Dict:
        """
        Update brand voice characteristics manually.

        Args:
            brand_id: Brand UUID
            voice_updates: Dict with tone, style, vocabulary, avoid keys

        Returns:
            Updated context
        """
        try:
            result = self.supabase.table("brands").select("ai_context").eq(
                "id", brand_id
            ).execute()

            if not result.data:
                return {"status": "error", "message": "Brand not found"}

            context = result.data[0].get("ai_context", {})
            context["brand_voice"] = {
                **context.get("brand_voice", {}),
                **voice_updates,
            }
            context["updated_at"] = datetime.now().isoformat()

            self.supabase.table("brands").update(
                {"ai_context": context}
            ).eq("id", brand_id).execute()

            logger.info(f"Updated brand voice for {brand_id}")
            return {"status": "updated", "context": context}

        except Exception as e:
            logger.error(f"Error updating brand voice: {e}")
            return {"status": "error", "error": str(e)}

    async def get_full_context(self, brand_id: str) -> Optional[Dict]:
        """
        Get complete brand context object.

        Args:
            brand_id: Brand UUID

        Returns:
            Full context dict or None if not found
        """
        try:
            result = self.supabase.table("brands").select("ai_context").eq(
                "id", brand_id
            ).execute()

            return (
                result.data[0].get("ai_context")
                if result.data
                else None
            )

        except Exception as e:
            logger.error(f"Error fetching full context: {e}")
            return None
