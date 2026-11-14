"""
Model Router - Section 2.2
Intelligent model selection based on live performance data.
Routes tasks to optimal models balancing speed, cost, and quality.
"""

import asyncio
import logging
from typing import Dict, List, Tuple, Optional
from datetime import datetime, timedelta
from supabase import Client
from .config import ml_config

import os as _os
# meta/llama-3.3-70b-instruct was retired upstream on 2026-08-26 (HTTP 410).
# Model ids are environment-driven so the next retirement needs no deploy.
_MODEL_MAIN = _os.getenv("MODEL_MAIN", "nvidia/nemotron-3-ultra-550b-a55b")


logger = logging.getLogger(__name__)


class ModelRouter:
    """
    Section 2.2: Intelligent model selection engine.

    The router selects the optimal model for each task using real performance
    history from model_performance table. It balances speed, cost, and quality.
    """

    def __init__(self, supabase_client: Client):
        """
        Initialize router with Supabase client

        Args:
            supabase_client: Supabase client for fetching performance data
        """
        self.supabase = supabase_client
        self.routing_table: Dict[str, List[Tuple[str, float]]] = (
            ml_config.DEFAULT_ROUTING_TABLE.copy()
        )
        self.last_refresh = None
        self.refresh_interval_minutes = ml_config.MODEL_ROUTE_REFRESH_MINUTES

    async def select_model(
        self,
        task_type: str,
        brand_id: Optional[str] = None,
        quality_threshold: Optional[float] = None,
        max_latency_ms: Optional[int] = None,
    ) -> str:
        """
        Section 2.2: Select best model for a task.

        Selection logic:
        1. If brand-specific data exists (>= 10 calls): use top brand-specific model
        2. Else: use global best from routing_table
        3. Filter by latency and quality constraints
        4. Rank by composite score: (quality * 0.6 + acceptance_rate * 0.4)

        Args:
            task_type: Task type (strategy, content, scoring, vision, etc.)
            brand_id: Brand UUID (if None, uses global best)
            quality_threshold: Minimum quality threshold (0.0-1.0)
            max_latency_ms: Maximum latency constraint in milliseconds

        Returns:
            Selected model ID string
        """
        if quality_threshold is None:
            quality_threshold = ml_config.MODEL_DEFAULT_QUALITY_THRESHOLD
        if max_latency_ms is None:
            max_latency_ms = ml_config.MODEL_DEFAULT_MAX_LATENCY_MS

        # Refresh routing table if needed
        await self._refresh_routing_table_if_needed()

        try:
            # Check if brand-specific data exists
            if brand_id:
                brand_model = await self._get_brand_specific_model(
                    task_type=task_type,
                    brand_id=brand_id,
                    quality_threshold=quality_threshold,
                    max_latency_ms=max_latency_ms,
                )
                if brand_model:
                    logger.info(
                        f"Selected brand-specific model {brand_model} for {task_type}"
                    )
                    return brand_model

            # Fall back to global best
            global_models = self.routing_table.get(task_type, [])
            if global_models:
                selected = global_models[0][0]
                logger.info(f"Selected global model {selected} for {task_type}")
                return selected

            # Ultimate fallback (env-overridable; llama-3.3-70b retired 2026-08-26)
            logger.warning(f"No model found for {task_type}, using fallback")
            return _MODEL_MAIN

        except Exception as e:
            logger.error(f"Error in model selection: {e}")
            return _MODEL_MAIN

    async def _get_brand_specific_model(
        self,
        task_type: str,
        brand_id: str,
        quality_threshold: float,
        max_latency_ms: int,
    ) -> Optional[str]:
        """
        Find best model for a specific brand based on historical performance.

        Requires minimum sample size: if brand has >= 10 calls of this task_type,
        use brand-specific ranking. Otherwise return None to use global ranking.
        """
        try:
            # Query model_performance for brand-specific data
            lookback_days = 7
            cutoff_date = (datetime.now() - timedelta(days=lookback_days)).isoformat()

            result = self.supabase.table("model_performance").select(
                "model_id, nemotron_score, latency_ms, user_accepted"
            ).eq("brand_id", brand_id).eq("task_type", task_type).gte(
                "created_at", cutoff_date
            ).execute()

            if not result.data or len(result.data) < ml_config.MODEL_MIN_BRAND_SAMPLES:
                return None

            # Rank models by composite score
            model_scores: Dict[str, Dict] = {}
            for record in result.data:
                model_id = record["model_id"]
                if model_id not in model_scores:
                    model_scores[model_id] = {
                        "quality_sum": 0,
                        "latency_sum": 0,
                        "accepted_count": 0,
                        "total_count": 0,
                    }

                stats = model_scores[model_id]
                stats["quality_sum"] += record.get("nemotron_score", 0.5)
                stats["latency_sum"] += record.get("latency_ms", max_latency_ms)
                if record.get("user_accepted"):
                    stats["accepted_count"] += 1
                stats["total_count"] += 1

            # Calculate averages and composite scores
            ranked_models = []
            for model_id, stats in model_scores.items():
                avg_quality = stats["quality_sum"] / stats["total_count"]
                avg_latency = stats["latency_sum"] / stats["total_count"]
                acceptance_rate = stats["accepted_count"] / stats["total_count"]

                # Apply constraints
                if avg_latency > max_latency_ms or avg_quality < quality_threshold:
                    continue

                # Composite score: quality * 0.6 + acceptance * 0.4
                composite_score = (
                    avg_quality * ml_config.MODEL_QUALITY_WEIGHT
                    + acceptance_rate * ml_config.MODEL_ACCEPTANCE_WEIGHT
                )
                ranked_models.append((model_id, composite_score))

            if ranked_models:
                ranked_models.sort(key=lambda x: x[1], reverse=True)
                return ranked_models[0][0]

            return None

        except Exception as e:
            logger.error(f"Error in brand-specific model selection: {e}")
            return None

    async def update_routing_table(self) -> Dict:
        """
        Section 2.2: Refresh routing table from performance data.

        Runs every 30 minutes: recalculate composite scores per model per task_type.
        Updates in-memory routing_table.

        Returns:
            Updated routing table and summary stats
        """
        try:
            lookback_days = 7
            cutoff_date = (datetime.now() - timedelta(days=lookback_days)).isoformat()

            result = self.supabase.table("model_performance").select(
                "model_id, task_type, nemotron_score, latency_ms, user_accepted, total_cost_usd"
            ).gte("created_at", cutoff_date).execute()

            if not result.data:
                logger.warning("No model performance data in last 7 days")
                return {"status": "no_data", "routing_table": self.routing_table}

            # Group by model_id and task_type
            model_tasks: Dict[str, Dict[str, Dict]] = {}
            for record in result.data:
                model_id = record["model_id"]
                task_type = record["task_type"]

                if model_id not in model_tasks:
                    model_tasks[model_id] = {}
                if task_type not in model_tasks[model_id]:
                    model_tasks[model_id][task_type] = {
                        "quality_sum": 0,
                        "latency_sum": 0,
                        "cost_sum": 0,
                        "accepted_count": 0,
                        "total_count": 0,
                    }

                stats = model_tasks[model_id][task_type]
                stats["quality_sum"] += record.get("nemotron_score", 0.5)
                stats["latency_sum"] += record.get("latency_ms", 5000)
                stats["cost_sum"] += record.get("total_cost_usd", 0.001)
                if record.get("user_accepted"):
                    stats["accepted_count"] += 1
                stats["total_count"] += 1

            # Rebuild routing table per task_type
            new_routing_table: Dict[str, List[Tuple[str, float]]] = {}

            for model_id, tasks in model_tasks.items():
                for task_type, stats in tasks.items():
                    if task_type not in new_routing_table:
                        new_routing_table[task_type] = []

                    avg_quality = stats["quality_sum"] / stats["total_count"]
                    avg_latency = stats["latency_sum"] / stats["total_count"]
                    acceptance_rate = (
                        stats["accepted_count"] / stats["total_count"]
                        if stats["total_count"] > 0
                        else 0.5
                    )

                    composite_score = (
                        avg_quality * ml_config.MODEL_QUALITY_WEIGHT
                        + acceptance_rate * ml_config.MODEL_ACCEPTANCE_WEIGHT
                    )

                    new_routing_table[task_type].append((model_id, composite_score))

            # Sort by composite score descending
            for task_type in new_routing_table:
                new_routing_table[task_type].sort(key=lambda x: x[1], reverse=True)

            self.routing_table = new_routing_table
            self.last_refresh = datetime.now()

            logger.info(f"Routing table updated with {len(self.routing_table)} task types")
            return {
                "status": "updated",
                "routing_table": self.routing_table,
                "timestamp": self.last_refresh.isoformat(),
            }

        except Exception as e:
            logger.error(f"Error updating routing table: {e}")
            return {"status": "error", "error": str(e)}

    async def _refresh_routing_table_if_needed(self):
        """Check if routing table needs refresh (> 30 minutes old)"""
        if self.last_refresh is None:
            await self.update_routing_table()
        else:
            age_minutes = (datetime.now() - self.last_refresh).total_seconds() / 60
            if age_minutes > self.refresh_interval_minutes:
                await self.update_routing_table()

    def get_routing_table(self) -> Dict:
        """Return current routing table"""
        return self.routing_table.copy()

    async def champion_challenger_split(
        self, task_type: str, brand_id: Optional[str] = None
    ) -> str:
        """
        Section 2.2: Champion-challenger pattern for continuous improvement.

        95% of calls go to champion (best model), 5% to challenger.
        After 50 calls, promote challenger if it outperforms champion.

        This keeps routing improving without full retraining.

        Args:
            task_type: Task type
            brand_id: Optional brand ID

        Returns:
            Selected model (champion 95%, challenger 5%)
        """
        import random

        # Get champion
        champion = await self.select_model(task_type, brand_id)

        # Decide if we route to challenger (5% probability, per ml_config.CHAMPION_CHALLENGER_SPLIT)
        if random.random() >= ml_config.CHAMPION_CHALLENGER_SPLIT:
            challenger = self._next_best_model(task_type, exclude=champion)
            if challenger:
                logger.info(f"[champion/challenger] routing {task_type} to CHALLENGER {challenger} (champion={champion})")
                return challenger

        return champion

    def _next_best_model(self, task_type: str, exclude: str) -> Optional[str]:
        """Return the second-best model in the routing table for task_type (the challenger)."""
        ranked = self.routing_table.get(task_type, [])
        for model_id, _score in ranked:
            if model_id != exclude:
                return model_id
        return None
