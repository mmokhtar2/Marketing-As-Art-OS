import asyncio

from app.services import automation_engine as eng


def run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


def _c(name, spend, results, metric="leads"):
    return {"id": name, "name": name, "spend": spend, "results": results, "result_metric": metric}


def test_recommends_moving_budget_to_the_cheaper_campaign():
    rec = eng.recommend_budget([_c("A", 500, 50), _c("B", 500, 10)])
    assert rec["status"] == "recommendation"
    shift = rec["shifts"][0]
    assert shift["from"]["name"] == "B" and shift["to"]["name"] == "A"
    assert shift["amount"] == 100.0            # 20% of B's spend, never more
    assert rec["applied"] is False


def test_thin_data_produces_no_recommendation():
    rec = eng.recommend_budget([_c("A", 500, 50), _c("B", 500, 2), _c("C", 5, 9)])
    assert rec["status"] == "insufficient_data" and rec["shifts"] == []


def test_similar_efficiency_is_left_alone():
    assert eng.recommend_budget([_c("A", 100, 10), _c("B", 110, 10)])["status"] == "balanced"


def test_campaigns_with_different_goals_are_not_compared():
    rec = eng.recommend_budget([_c("A", 500, 50, "leads"), _c("B", 500, 10, "purchases")])
    assert rec["status"] == "not_comparable"


def test_meta_results_does_not_double_count_overlapping_actions():
    actions = [{"action_type": "lead", "value": "12"},
               {"action_type": "onsite_conversion.lead_grouped", "value": "12"},
               {"action_type": "link_click", "value": "300"}]
    assert eng.meta_results(actions) == (12.0, "leads")
    assert eng.meta_results([]) == (0.0, None)


async def _no_posts(uid):
    return {"due": 0, "published": 0, "failed": 0}


def test_unimplemented_rule_type_is_not_reported_as_success():
    async def perf(uid): return []
    out = run(eng.run_rule({"rule_type": "sentiment_shield"}, "u",
                           campaign_performance=perf, publish_due=_no_posts))
    assert out["outcome"] == "not_executed"


def test_budget_rule_runs_the_analysis():
    async def perf(uid): return [_c("A", 500, 50), _c("B", 500, 10)]
    out = run(eng.run_rule({"rule_type": "budget_optimization"}, "u",
                           campaign_performance=perf, publish_due=_no_posts))
    assert out["outcome"] == "success" and "Not applied automatically" in out["detail"]


def test_budget_rule_without_an_ad_account_says_so():
    async def perf(uid): raise eng.NotConnected("Connect a Meta ad account to run this rule.")
    out = run(eng.run_rule({"rule_type": "budget_optimization"}, "u",
                           campaign_performance=perf, publish_due=_no_posts))
    assert out["outcome"] == "not_executed" and "Connect" in out["detail"]


def test_content_rule_reports_what_was_published():
    async def perf(uid): return []
    async def due(uid): return {"due": 3, "published": 2, "partial": 0, "failed": 1}
    out = run(eng.run_rule({"rule_type": "content_distribution"}, "u",
                           campaign_performance=perf, publish_due=due))
    assert out["outcome"] == "success" and "2 published" in out["detail"]
    out = run(eng.run_rule({"rule_type": "content_distribution"}, "u",
                           campaign_performance=perf, publish_due=_no_posts))
    assert out["outcome"] == "no_action"


def test_executor_crash_is_a_failure_not_a_success():
    async def perf(uid): raise RuntimeError("graph api down")
    out = run(eng.run_rule({"rule_type": "budget_optimization"}, "u",
                           campaign_performance=perf, publish_due=_no_posts))
    assert out["outcome"] == "failed"
