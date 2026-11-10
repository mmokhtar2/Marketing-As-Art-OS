# Resilience logs

This session's resilience/provider-failure evidence lives alongside the
code as pytest files, not as separate log transcripts, consistent with
how Round 2's own resilience matrix was delivered:

- `Backend/tests/test_market_opportunity_simulate_reliability.py` — 20
  consecutive mocked runs with a healthy pool; 20 consecutive runs with
  the primary provider disabled; a malformed-then-repaired response.
- `Backend/tests/test_provider_pool_second_keys.py`,
  `Backend/tests/test_llm_router_second_keys.py` — the two separate
  provider pools' handling of the 3 new rotation keys.
- `Backend/tests/test_resilience_matrix.py`,
  `Backend/tests/test_resilience_fallback.py`,
  `Backend/tests/test_generation_gateway_migration_round3.py` — the
  broader per-endpoint provider-down matrix (sentiment, automation,
  content, market-opportunity/simulate+analyze, swot, brand/analyze,
  vision/analyze, and others), largely built in Round 2 and extended here
  for the endpoints this session touched.

**Known gap**, named rather than hidden: an endpoint-by-endpoint audit in
this session found 6 routes still calling NVIDIA directly with no
cross-provider fallback at all (`generate_strategy`'s inline fallback-of-
the-fallback path, `brand_vision`, `chat_completions_legacy` [intentional,
Round 2], `export_user_data`, `analyze_brand_parallel`,
`zone_revenue_attribution`, `score_lead`) — see
`final-scorecard.md` §1 "Part G" for the full list. Not fixed this
session.

A live provider-down matrix against the REAL NVIDIA/Groq/OpenRouter
accounts (rather than the mocked network boundary these tests use) was
not possible from this sandbox — no outbound egress to those providers.
