"""
ML Infrastructure Configuration - Section 7.1 & Design Patterns
All thresholds, timeouts, and model parameters configurable via Supabase config table.
"""

from dataclasses import dataclass
from typing import Dict, List, Optional

import os as _os
# meta/llama-3.3-70b-instruct was retired upstream on 2026-08-26 (HTTP 410).
# Model ids are environment-driven so the next retirement needs no deploy.
_MODEL_MAIN = _os.getenv("MODEL_MAIN", "nvidia/nemotron-3-super-120b-a12b")



@dataclass
class MLConfig:
    """Central ML configuration - all tuneable parameters in one place"""

    # ─── Nemotron Scoring Thresholds (Section 3.2) ────────────────────────
    SCORE_HIGH_QUALITY = 0.70  # Candidate for few-shot examples
    SCORE_ACCEPTABLE = 0.50  # Deliver to user
    SCORE_LOW_QUALITY = 0.35  # Deliver with regenerate suggestion
    SCORE_REJECT = 0.35  # Auto-regenerate (max 2x)

    # Quality thresholds per content type (Section 3.1)
    QUALITY_THRESHOLDS = {
        "ads": 0.45,
        "strategy": 0.40,
        "posts": 0.35,
        "email": 0.40,
        "blog": 0.38,
        "reel": 0.42,
        "story": 0.35,
    }

    # Auto-regenerate settings
    MAX_REGEN_ATTEMPTS = 2
    REGEN_SCORE_THRESHOLD = 0.35

    # ─── Nemotron API Settings (Section 3.2) ────────────────────────
    NEMOTRON_MODEL = "nvidia/llama-3.1-nemotron-70b-reward"
    NEMOTRON_BASE_URL = "https://integrate.api.nvidia.com/v1"
    NEMOTRON_TIMEOUT_SECONDS = 30
    NEMOTRON_MAX_BATCH_SIZE = 8  # Semaphore concurrency limit
    NEMOTRON_RATE_LIMIT_RPS = 10  # ~10 req/s on NVIDIA NIM

    # ─── Few-Shot Injection (Section 2.3) ────────────────────────
    FEWSHOT_TOP_N = 3  # Number of examples to inject
    FEWSHOT_RECENCY_DAYS = 60  # Only examples from last 60 days
    FEWSHOT_ROTATION_DAYS = 14  # Rotate examples every 14 days
    FEWSHOT_QUALITY_WEIGHT = 0.5  # Score * 0.5 + engagement_rate/100 * 0.5
    FEWSHOT_ENGAGEMENT_WEIGHT = 0.5

    # ─── Model Routing (Section 2.2) ────────────────────────
    MODEL_ROUTE_REFRESH_MINUTES = 30  # Refresh routing table every 30 min
    MODEL_QUALITY_WEIGHT = 0.6  # Quality * 0.6 + acceptance_rate * 0.4
    MODEL_ACCEPTANCE_WEIGHT = 0.4
    MODEL_DEFAULT_QUALITY_THRESHOLD = 0.80
    MODEL_DEFAULT_MAX_LATENCY_MS = 8000
    MODEL_MIN_BRAND_SAMPLES = 10  # Min brand-specific data before routing
    CHAMPION_CHALLENGER_SPLIT = 0.95  # 95% champion, 5% challenger

    # ─── Brand Memory Manager (Section 2.4) ────────────────────────
    BRAND_CONTEXT_REFRESH_INTERVAL = 10  # Refresh after every 10 outputs
    BRAND_CONTEXT_MAX_TOKENS = 400  # Keep under 400 tokens
    BRAND_RECENCY_LOOKBACK_DAYS = 90  # Brand baseline from last 90 days

    # ─── Prediction Engine (Section 5.1) ────────────────────────
    PREDICTION_MIN_BASELINE_SAMPLES = 20  # Min samples for reliable baseline
    PREDICTION_FALLBACK_SAMPLES = 10  # Use industry if < 10 brand samples
    PREDICTION_CALIBRATION_LOOKBACK_DAYS = 30
    PREDICTION_CONFIDENCE_STDDEV_MULTIPLIER = 1.5

    # Quality multiplier range: [0.7, 1.3]
    PREDICTION_QUALITY_MULTIPLIER_MIN = 0.7
    PREDICTION_QUALITY_MULTIPLIER_MAX = 1.3
    PREDICTION_QUALITY_SCORE_WEIGHT = 0.6

    # ─── Delta Calculation (Section 5.2) ────────────────────────
    LEARNING_SIGNAL_CONVERSIONS_WEIGHT = 0.50  # Most important
    LEARNING_SIGNAL_ENGAGEMENT_WEIGHT = 0.30  # Medium importance
    LEARNING_SIGNAL_REACH_WEIGHT = 0.20  # Least important (least controllable)
    LEARNING_SIGNAL_CLAMP = 1.0  # Clamp to [-1.0, 1.0]
    LEARNING_SIGNAL_POSITIVE_THRESHOLD = 0.15  # Positive surprise
    LEARNING_SIGNAL_NEGATIVE_THRESHOLD = -0.15  # Negative surprise

    # Mark as winner threshold
    WINNER_SCORE_THRESHOLD = 0.75
    WINNER_MIN_ENGAGEMENT = "industry_avg"  # Engagement must exceed industry avg

    # ─── Calibration (Section 5.3) ────────────────────────
    CALIBRATION_BIAS_THRESHOLD = 0.10  # Alert if |bias| > 0.10 for 3 weeks
    CALIBRATION_LOOKBACK_DAYS = 30
    CALIBRATION_ALERT_DEGRADATION_WEEKS = 2  # Alert after 2 consecutive bad weeks

    # ─── Webhook Processing (Section 4) ────────────────────────
    WEBHOOK_RETRY_MAX_ATTEMPTS = 3
    WEBHOOK_TIMEOUT_SECONDS = 30
    WEBHOOK_BACKOFF_BASE_SECONDS = 2

    # Webhook data staleness thresholds
    WEBHOOK_RESULTS_TIMEOUT_HOURS = 72  # Alert if no results after 72h
    WEBHOOK_PAID_DELAY_MINUTES = 15  # Meta paid campaigns have 15min delay
    WEBHOOK_ORGANIC_DELAY_HOURS = 24  # Organic posts take 24h

    # ─── Model Pull Jobs (Section 4.4) ────────────────────────
    GOOGLE_SYNC_JOB_INTERVAL_HOURS = 4  # Pull Google Ads every 4 hours
    TIKTOK_WEBHOOK_FIRING_INTERVALS = [1, 6, 24, 72]  # hours after T+0

    # ─── Training Data (Section 6) ────────────────────────
    MIN_TRAINING_SAMPLES_SFT = 200  # Min supervised fine-tuning examples
    MIN_TRAINING_SAMPLES_DPO = 100  # Min DPO preference pairs
    TRAINING_DATA_RECENCY_DAYS = 30  # At least 40% from last 30 days
    TRAINING_DATA_RECENCY_MIN_PERCENT = 0.40
    TRAINING_DATA_DIVERSITY_MAX_PERCENT = 0.40  # No content type > 40%

    # Deduplication
    TRAINING_DEDUP_MIN_EDITS = 5  # Skip if edit_distance < 5
    TRAINING_DEDUP_SIMILARITY_THRESHOLD = 0.85  # Remove if Jaccard > 0.85

    # ─── NeMo Fine-Tuning (Section 9.1) ────────────────────────
    NEMO_BASE_MODEL = _MODEL_MAIN
    NEMO_FINETUNING_METHOD = "lora"  # LoRA (Low-Rank Adaptation)
    NEMO_LORA_RANK_FIRST = 16  # r=16 for first run
    NEMO_LORA_RANK_MAX = 64
    NEMO_LORA_ALPHA_MULTIPLIER = 2  # alpha = 2 * rank
    NEMO_LEARNING_RATE = 2e-4
    NEMO_MAX_EPOCHS_SFT = 3
    NEMO_MAX_EPOCHS_DPO = 2
    NEMO_BATCH_SIZE = 8
    NEMO_GRAD_ACCUM = 4
    NEMO_SEQUENCE_LENGTH = 2048
    NEMO_EVAL_FREQUENCY = 50
    NEMO_TRAIN_VALIDATION_TEST_SPLIT = (0.8, 0.1, 0.1)

    # ─── Learning Signal Validation (Section 8.1) ────────────────────────
    SIGNAL_DISTRIBUTION_AVG_EXPECTED = 0.0
    SIGNAL_DISTRIBUTION_AVG_TOLERANCE = 0.05
    SIGNAL_DISTRIBUTION_STDDEV_MIN = 0.05
    SIGNAL_DISTRIBUTION_STDDEV_MAX = 0.40
    SIGNAL_USER_FEEDBACK_ACCEPT_RATE_MAX = 0.90  # Alert if > 90% acceptance

    # Data quality gates (Section 8.2)
    DATA_GATE_MIN_SAMPLES = 100
    DATA_GATE_NEMOTRON_THRESHOLD = 0.60  # Remove examples < 0.60
    DATA_GATE_PII_DENSITY_MAX = 0.15  # Alert if proper noun density > 15%

    # ─── Recency Weighting (Section 10.2, Rule 3) ────────────────────────
    RECENCY_WEIGHTS = {
        "0-14": 1.0,
        "15-30": 0.8,
        "31-60": 0.5,
        "61-90": 0.3,
        ">90": 0.1,
    }

    # ─── Anti-Patterns Monitoring (Section 10.2) ────────────────────────
    DIVERSITY_PENALTY_SIMILARITY_THRESHOLD = 0.70
    DIVERSITY_PENALTY_WEIGHT = 0.1
    SCORE_INFLATION_WEEKLY_THRESHOLD = 0.05
    SCORE_INFLATION_ACCEPTANCE_MIN_INCREASE = 0.02

    # ─── KPI Targets (Section 11.2) ────────────────────────
    KPI_TARGETS = {
        "week_1": {
            "avg_nemotron_score": 0.52,
            "prediction_accuracy_error": 0.40,
            "user_acceptance_rate": 0.55,
            "few_shot_pool_size": 10,
            "webhook_success_rate": 0.90,
        },
        "month_3": {
            "avg_nemotron_score": 0.68,
            "prediction_accuracy_error": 0.15,
            "user_acceptance_rate": 0.75,
            "few_shot_pool_size": 50,
            "model_route_changes_per_week": 2,
            "webhook_success_rate": 0.99,
            "training_dataset_size_sft": 200,
        },
    }

    # ─── Model Routing Table (Section 2.2) ────────────────────────
    DEFAULT_ROUTING_TABLE = {
        "strategy": [
            (_MODEL_MAIN, 0.94),
        ],
        "content": [
            (_MODEL_MAIN, 0.91),
        ],
        "scoring": [
            ("nvidia/llama-3.1-nemotron-70b-reward", 1.0),
        ],
        "vision": [
            ("meta/llama-3.2-90b-vision-instruct", 0.92),
        ],
        "classification": [
            ("nvidia/nemotron-3-nano-30b-a3b", 0.85),  # Day 2 (2.2/2.3): replaces dropped nemotron-mini-4b
        ],
        "competitor": [
            (_MODEL_MAIN, 0.93),
        ],
    }

    # ─── Webhook Secrets (Section 4 - loaded from env) ────────────────────────
    META_APP_SECRET = None  # Set from environment
    TIKTOK_APP_SECRET = None  # Set from environment
    GOOGLE_OAUTH_SECRET = None  # Set from environment

    @classmethod
    def from_env(cls, env_dict: Dict) -> "MLConfig":
        """Load overrides from environment variables (config table in prod)"""
        instance = cls()
        instance.META_APP_SECRET = env_dict.get("META_APP_SECRET")
        instance.TIKTOK_APP_SECRET = env_dict.get("TIKTOK_APP_SECRET")
        instance.GOOGLE_OAUTH_SECRET = env_dict.get("GOOGLE_OAUTH_SECRET")
        return instance


# Global config instance
ml_config = MLConfig()
