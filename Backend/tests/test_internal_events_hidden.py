"""Live 2026-12-19: Live Stream showed SECURITY_TENANT_BLEED rows to the customer.
Row-level security shows a user every log row carrying their id, so operational
events are written without one."""
import main


class _Table:
    rows: list = []

    def insert(self, row):
        self.rows.append(row)
        return self

    def execute(self):
        return None


def test_operational_events_carry_no_customer_id(monkeypatch):
    table = _Table()
    monkeypatch.setattr(main.supabase, "table", lambda name: table)
    main.log_event("security_tenant_bleed", "x", "BLOCKED", "u1")
    main.log_event("crm", "Deal 7 FAILED: supabase 500", "ERROR", "u1")
    main.log_event("strategy", "Generated", "SUCCESS", "u1")
    assert [r["user_id"] for r in table.rows] == [None, "u1", "u1"]
    assert "supabase" not in table.rows[1]["content"]
    assert "u1" in table.rows[0]["content"]        # operators can still trace it
