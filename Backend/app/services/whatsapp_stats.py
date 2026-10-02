"""
WhatsApp inbox statistics, measured from stored messages.

The stats endpoint used to return `resolved: 0` and `avg_response_time_min: 5`
as literals, and every conversation as `status: "open", unread: 0`. Those were
shown to customers as if they were measurements. Everything here is derived
from the message rows; a figure that cannot be measured is None, never a
placeholder number.

Definitions (stated because "open" has no universal meaning):
  awaiting reply  the latest message in the conversation is from the customer
  answered        the latest message is from the business
  response time   minutes from the first unanswered customer message to the
                  next business message in the same conversation
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional


def _ts(value) -> Optional[datetime]:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def summarise(messages: list[dict], now: Optional[datetime] = None) -> dict:
    """`messages`: rows with phone, direction, sent_at (any order)."""
    now = now or datetime.now(timezone.utc)
    today = now.date()
    by_phone: dict[str, list[tuple[datetime, str]]] = {}
    messages_today = 0
    for m in messages:
        phone, when = m.get("phone"), _ts(m.get("sent_at"))
        if not phone or not when:
            continue
        by_phone.setdefault(phone, []).append((when, m.get("direction") or "inbound"))
        if when.date() == today:
            messages_today += 1

    conversations: dict[str, dict] = {}
    gaps: list[float] = []
    for phone, rows in by_phone.items():
        rows.sort(key=lambda r: r[0])
        waiting_since: Optional[datetime] = None
        unanswered = 0
        for when, direction in rows:
            if direction == "inbound":
                unanswered += 1
                if waiting_since is None:
                    waiting_since = when
            else:
                if waiting_since is not None:
                    gaps.append((when - waiting_since).total_seconds() / 60.0)
                waiting_since, unanswered = None, 0
        conversations[phone] = {
            "status": "awaiting_reply" if waiting_since is not None else "answered",
            "unread": unanswered,
        }

    awaiting = sum(1 for c in conversations.values() if c["status"] == "awaiting_reply")
    return {
        "total_conversations": len(conversations),
        "open": awaiting,
        "resolved": len(conversations) - awaiting,
        "avg_response_time_min": round(sum(gaps) / len(gaps), 1) if gaps else None,
        "responses_measured": len(gaps),
        "messages_today": messages_today,
        "conversations": conversations,
    }
