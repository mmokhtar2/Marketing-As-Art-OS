from datetime import datetime, timezone

from app.services.whatsapp_stats import summarise

NOW = datetime(2026, 10, 2, 12, 0, tzinfo=timezone.utc)


def _m(phone, direction, hhmm, day="2026-10-02"):
    return {"phone": phone, "direction": direction, "sent_at": f"{day}T{hhmm}:00+00:00"}


def test_empty_inbox_has_no_invented_response_time():
    s = summarise([], NOW)
    assert s["total_conversations"] == 0
    assert s["avg_response_time_min"] is None
    assert s["resolved"] == 0


def test_response_time_runs_from_first_unanswered_message():
    s = summarise([
        _m("1", "inbound", "10:00"), _m("1", "inbound", "10:04"), _m("1", "outbound", "10:10"),
        _m("2", "inbound", "11:00"), _m("2", "outbound", "11:30"),
    ], NOW)
    assert s["avg_response_time_min"] == 20.0   # (10 + 30) / 2
    assert s["responses_measured"] == 2
    assert s["open"] == 0 and s["resolved"] == 2


def test_conversation_awaiting_reply_counts_unread():
    s = summarise([
        _m("1", "outbound", "09:00"), _m("1", "inbound", "09:30"), _m("1", "inbound", "09:31"),
        _m("2", "inbound", "08:00", day="2026-10-01"), _m("2", "outbound", "08:05", day="2026-10-01"),
    ], NOW)
    assert s["open"] == 1 and s["resolved"] == 1
    assert s["conversations"]["1"] == {"status": "awaiting_reply", "unread": 2}
    assert s["conversations"]["2"] == {"status": "answered", "unread": 0}
    assert s["messages_today"] == 3


def test_rows_without_phone_or_time_are_ignored():
    s = summarise([{"phone": "", "direction": "inbound", "sent_at": "2026-10-02T10:00:00Z"},
                   {"phone": "1", "direction": "inbound", "sent_at": None}], NOW)
    assert s["total_conversations"] == 0
