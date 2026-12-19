"""Live 2026-12-19: a Pro account hit 10/10 forecasts with 970/9,000 ATU used.
Opening the page and dragging a slider each counted, although the scenario is
arithmetic on the caller's own revenue and calls no model."""
from app.services import access, plans


def test_scenario_arithmetic_is_not_metered():
    assert access.feature_for_route("POST", "/api/forecast/scenario") is None
    assert access.feature_for_route("POST", "/api/forecast/predict") == "forecast"


def test_scenario_stays_plan_gated_to_the_plans_that_include_forecast():
    assert access.route_requirements("POST", "/api/forecast/scenario") == ("forecast_scenario", True)
    for plan in plans.PLAN_ORDER:
        assert plans.CAPABILITIES["forecast_scenario"][plan] == (plans.feature_limit(plan, "forecast") != 0)
