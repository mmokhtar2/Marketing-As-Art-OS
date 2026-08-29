"""
Canonical NVIDIA model ids for the whole backend.

WHY THIS FILE EXISTS
meta/llama-3.3-70b-instruct reached end of life on NVIDIA's hosted endpoint on
2026-08-26 and began returning HTTP 410 Gone. That one id was hardcoded in
twelve files — main.py, both engines, the strategy API, the ML model router's
"ultimate fallback", the orchestrator, the scraper, the automation runner — so a
single upstream retirement broke strategy generation, content generation, chat
and the cache pre-warm simultaneously, and fixing it meant editing twelve files.

Model ids belong in one place, and that place has to be overridable without a
deploy. Every id below reads from the environment first, so the next retirement
is a Render environment change made in minutes rather than a code release.
"""
import os

# Primary text generation — strategy, content, competitor analysis, chat.
MODEL_MAIN = os.getenv("MODEL_MAIN", "nvidia/nemotron-3-super-120b-a12b")

# Low-latency path for short, cheap completions.
# Proven by live probe on 2026-08-28: 3/3 attempts, median 0.3s — by far the
# fastest model this account can actually call.
MODEL_FAST = os.getenv("MODEL_FAST", "openai/gpt-oss-20b")

# Deep research and scoring.
MODEL_RESEARCH = os.getenv("MODEL_RESEARCH", "nvidia/nemotron-3-super-120b-a12b")

# Image understanding.
MODEL_VISION = os.getenv("MODEL_VISION", "meta/llama-3.2-11b-vision-instruct")

# Ordered fallback chain used when a model is retired upstream. Every entry is a
# model this codebase already calls elsewhere — none of these is a guess about
# the catalogue.
MODEL_CHAIN = [
    m for m in (
        os.getenv("MODEL_FALLBACK_1", "nvidia/nemotron-3-super-120b-a12b"),
        os.getenv("MODEL_FALLBACK_2", "openai/gpt-oss-120b"),
        os.getenv("MODEL_FALLBACK_3", ""),
        os.getenv("MODEL_FALLBACK_4", ""),
    ) if m
]

# Retired ids, kept so a stale reference is recognisable rather than mysterious.
# Status verified against build.nvidia.com on 2026-08-28.
RETIRED = {
    # Hard failure: the API returns 410 Gone.
    "meta/llama-3.3-70b-instruct":          "retired 2026-08-26",
    # Free endpoint marked Deprecated — works until it does not.
    "meta/llama-3.1-70b-instruct":          "deprecated",
    "meta/llama3-8b-instruct":              "deprecated",
    "deepseek-ai/deepseek-v3.2":            "deprecated (partner endpoint still available)",
    # Powers the SKB Nemotron gate. Deprecated with no announced sunset —
    # when it goes, the 0.35 Decision Validation floor stops being enforced.
    "nvidia/llama-3.1-nemotron-70b-reward": "deprecated — NEEDS A SUCCESSOR",
    # Live today, but announced for discontinuation.
    "nvidia/nemotron-3-nano-30b-a3b":       "discontinued 2026-08-31",
}

# Verified available on the free hosted endpoint with no announced sunset.
# Confirmed by a live call against the production key on 2026-08-28.
VERIFIED_LIVE = (
    "nvidia/nemotron-3-super-120b-a12b",    # primary text — answered
    "openai/gpt-oss-120b",                  # fallback text — answered
    "nvidia/nemotron-3.5-content-safety",   # safety         — answered
    "deepseek-ai/deepseek-v4-pro-0813",     # deep reasoning — answered
    "openai/gpt-oss-20b",                   # fast path      — 3/3, median 0.3s
    "meta/llama-3.2-11b-vision-instruct",   # vision         — 3/3, median 0.4s
)

# Probed 2026-08-28 and NOT usable on this account:
#   meta/llama-3.2-90b-vision-instruct           0/3 timeout at 120s
#   nvidia/nemotron-3-nano-omni-30b-a3b-...      0/3 503 ResourceExhausted
#   nvidia/nemotron-4-340b-reward                0/3 404 not found for account
#   nvidia/llama-3.1-nemotron-70b-instruct       0/3 404 not found for account
# There is NO reward model available. The SKB Decision Validation score comes
# from an LLM-as-judge, which is NOT calibrated to the reward model the 0.35
# floor was set against — re-validate that threshold before trusting it.

# THE IMPORTANT LESSON FROM 2026-08-28:
# The /v1/models catalogue lists 83 ids, but most of them return
#   404 "Function '<uuid>': Not found for account"
# when actually called. The catalogue is the PUBLIC list, not this account's
# entitlements. Being listed proves nothing. Only a live call proves a model
# works — always run probe_candidates.py before trusting a new id.
NOT_ENTITLED = {
    "nvidia/nemotron-3.5-lightning-30b-a3b":       "404 not found for account",
    "nvidia/mistral-nemo-minitron-8b-8k-instruct": "404 not found for account",
    "nvidia/llama-3.1-nemotron-51b-instruct":      "404 not found for account",
    "nvidia/nemotron-nano-3-30b-a3b":              "404 not found for account",
    "mistralai/mistral-7b-instruct-v0.3":          "404 not found for account",
    "google/gemma-3-4b-it":                        "404 not found for account",
}

# In the catalogue and therefore valid ids, but did NOT answer reliably on
# 2026-08-28. Not dead — nemotron-3.5-lightning timed out and the omni vision
# model returned 503 ResourceExhausted (16/16 workers). Re-probe with
# probe_candidates.py before trusting either on a latency-sensitive path.
UNRELIABLE = {
    "nvidia/nemotron-3.5-lightning-30b-a3b":         "read timeout",
    "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning": "503 ResourceExhausted",
    "deepseek-ai/deepseek-v4-flash-0731":            "read timeout",
}

# No hosted reward endpoint survives: both llama-3.1-nemotron-70b-reward and
# nemotron-4-340b-reward answer "This NIM Endpoint has been deprecated".
# _nemotron_score() falls back to an LLM-as-judge on MODEL_JUDGE. That score is
# NOT calibrated to the reward model's, so the SKB 0.35 Decision Validation
# floor must be re-validated against it before it means what it used to.
MODEL_JUDGE = os.getenv("MODEL_JUDGE", "nvidia/nemotron-3-super-120b-a12b")
