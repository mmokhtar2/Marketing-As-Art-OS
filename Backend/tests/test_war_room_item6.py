import asyncio

import main
from app.services.offer_guard import offer_note


def test_invented_offers_are_flagged_and_the_users_own_are_not():
    assert "20% off" in offer_note("Run 20% off this week.", "We sell shoes")
    assert offer_note("Lead with your 20% off.", "Spring sale: 20% off everything") == ""
    assert offer_note("Post three times a week.", "") == ""


class _Rules:
    stored: list = []

    def insert(self, row):
        self.stored.append(row)
        return self

    def execute(self):
        return None


def test_a_rule_is_stored_in_the_tables_own_columns(monkeypatch):
    class _Result:
        success = True
        parsed = {"name": "n", "rule_type": "ab_testing", "trigger_condition": "c",
                  "action_logic": "{}", "user_id": "someone-else", "status": "x"}

    async def run(*a, **k):
        return _Result()

    table = _Rules()
    monkeypatch.setattr(main.generation_gateway, "run", run)
    monkeypatch.setattr(main.supabase, "table", lambda name: table)
    out = asyncio.run(main.create_automation_rule(
        main.AutomationRuleCreate(description="d"), current_user={"id": "u1"}))
    row = table.stored[0]
    assert set(row) == {"id", "user_id", "created_at", "name", "description", "trigger_type",
                        "trigger_config", "action_type", "action_config", "is_active", "run_count_today"}
    assert row["user_id"] == "u1" and row["is_active"] is True
    assert out["rule"]["rule_type"] == "ab_testing" and out["rule"]["status"] == "active"
