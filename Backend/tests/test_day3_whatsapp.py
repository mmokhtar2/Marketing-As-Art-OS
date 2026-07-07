"""
Day 3 (Sprint 3.5) grep-level tests — WhatsApp layer schema fixes.

whatsapp_messages production schema (verified via information_schema this
sprint): id, user_id, conversation_id, direction, body, phone, status,
sent_at, created_at — matches what main.py's endpoints already assumed
(phone, body, direction, sent_at, status, id), so no fix was needed there.
The real bugs this sprint were leads/activities column mismatches.
"""
import os

BACKEND = os.path.join(os.path.dirname(__file__), "..")


def _read_main():
    with open(os.path.join(BACKEND, "main.py"), encoding="utf-8") as f:
        return f.read()


def _read(path):
    with open(os.path.join(BACKEND, path), encoding="utf-8") as f:
        return f.read()


def test_list_wa_conversations_uses_real_leads_columns():
    """leads has no `phone`/`name` columns for this lookup path — real
    columns are `whatsapp`/`name_en`/`name_ar`."""
    src = _read_main()
    start = src.index('async def list_wa_conversations():')
    end = src.index("\n@app.", start + 10)
    body = src[start:end]
    assert 'select("whatsapp,name_en,name_ar")' in body
    assert '.in_("whatsapp", list(convs.keys()))' in body
    assert 'lead.get("name_en") or lead.get("name_ar") or wa' in body


def test_wa_webhook_lead_lookup_prefers_whatsapp_column():
    """Inbound WA webhook lead lookup should match on leads.whatsapp first
    (falling back to leads.phone), not just leads.phone."""
    src = _read_main()
    assert 'select("id").eq("whatsapp", from_number)' in src
    assert 'select("id").eq("phone", from_number)' in src  # fallback retained


def test_whatsapp_messages_endpoints_use_real_columns():
    """whatsapp_messages real schema: id, user_id, conversation_id,
    direction, body, phone, status, sent_at, created_at. Confirms the
    endpoints only rely on columns that actually exist."""
    src = _read_main()
    assert 'select("phone,body,direction,sent_at")' in src
    assert 'select("id,body,direction,sent_at,status")' in src
    assert 'select("phone,direction,sent_at")' in src


def test_whatsapp_service_activities_insert_uses_real_columns():
    """activities has no lead_id column — Day 3.5 fix moved lead_id into
    ai_extracted and mapped to real columns (content, content_ar,
    direction, channel, outcome)."""
    src = _read("app/services/whatsapp_service.py")
    insert_block = src.split("db.table(\"activities\").insert({")[1].split("}).execute()")[0]
    ai_extracted_block = insert_block.split('"ai_extracted": {')[1]
    # lead_id must live inside ai_extracted (jsonb), not as a top-level
    # insert key — activities has no lead_id column.
    before_ai_extracted = insert_block.split('"ai_extracted": {')[0]
    assert '"lead_id"' not in before_ai_extracted
    assert '"lead_id": lead_id,' in ai_extracted_block
    assert '"content_ar": message_text' in insert_block
    assert '"direction": "inbound"' in insert_block
    assert '"channel": "whatsapp"' in insert_block
    assert "logging.getLogger(__name__).warning" in src or "_logging.getLogger(__name__).warning" in src or "logger.warning" in src


def test_landing_page_wa_prefill_exists():
    """Day 1 already wired wa.me prefill on the landing page — quick
    confirmation only, not a rebuild."""
    found = False
    for root, _, files in os.walk(os.path.join(BACKEND, "..", "Frontend")):
        if "node_modules" in root or ".next" in root:
            continue
        for fn in files:
            if fn.endswith((".tsx", ".ts")):
                fp = os.path.join(root, fn)
                try:
                    with open(fp, encoding="utf-8") as f:
                        content = f.read()
                except Exception:
                    continue
                if "wa.me/" in content:
                    found = True
                    break
        if found:
            break
    assert found, "expected at least one wa.me/ prefill link in Frontend"
