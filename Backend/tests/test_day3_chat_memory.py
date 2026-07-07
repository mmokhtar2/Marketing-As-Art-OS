"""
Day 3 (Sprint 3.2) grep-level tests — chat cross-session memory wiring.
Grep-based (not live-network) for the same reason as test_day3_embeddings.py:
these functions need a live Supabase/NVIDIA connection to execute, which the
sandbox test environment doesn't have. These checks confirm the code landed.
"""
import os

BACKEND = os.path.join(os.path.dirname(__file__), "..")


def _read_main():
    with open(os.path.join(BACKEND, "main.py"), encoding="utf-8") as f:
        return f.read()


def test_chat_request_has_session_id():
    src = _read_main()
    assert "session_id: Optional[str] = None" in src


def test_chat_memory_helpers_exist():
    src = _read_main()
    for fn in ("async def save_chat_turn(", "async def get_chat_history(",
               "async def maybe_roll_up_chat_summary("):
        assert fn in src, f"missing: {fn}"


def test_chat_history_endpoint_exists():
    src = _read_main()
    assert '@app.get("/api/chat/history")' in src
    assert "async def api_get_chat_history(" in src


def test_chat_message_persists_turns_and_rolls_up():
    src = _read_main()
    # scoped to the chat_message function body
    start = src.index("async def chat_message(req: ChatRequest):")
    end = src.index("\n@app.", start + 10)
    body = src[start:end]
    assert "await save_chat_turn(req.session_id, req.user_id, \"user\", req.message)" in body
    assert "await save_chat_turn(req.session_id, req.user_id, \"assistant\", content)" in body
    assert "await maybe_roll_up_chat_summary(req.session_id, req.user_id)" in body


def test_rolling_summary_thresholds_defined():
    src = _read_main()
    assert "CHAT_ROLLING_SUMMARY_THRESHOLD = 30" in src
    assert "CHAT_ROLLING_SUMMARY_KEEP = 10" in src
