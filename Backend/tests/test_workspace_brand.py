"""One brand record: what is saved is what comes back, and nothing is invented."""
import main


def test_unfilled_fields_are_empty_not_defaults():
    view = main._workspace_brand_view("b", "My brand", {})
    assert view["name"] == view["industry"] == "" and view["markets"] == view["competitors"] == []


def test_interview_answers_fill_gaps_and_saved_fields_win():
    ctx = {"interview": {"target_markets": {"value": ["UK"]}, "competitors": {"value": ["https://a.com", "Beta"]}}}
    view = main._workspace_brand_view("b", "Acme", ctx)
    assert view["name"] == "Acme" and view["markets"] == ["UK"]
    assert view["competitors"] == [{"name": "", "url": "https://a.com"}, {"name": "Beta", "url": ""}]
    assert main._workspace_brand_view("b", "Acme", {**ctx, "target_market": "UAE, KSA"})["markets"] == ["UAE", "KSA"]
