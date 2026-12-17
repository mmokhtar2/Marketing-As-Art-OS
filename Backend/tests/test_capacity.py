from app.services.provider_cooldown import ProviderState


def test_capacity_follows_recent_call_outcomes():
    now = [1000.0]
    state = ProviderState(clock=lambda: now[0])
    assert state.capacity()["level"] == "unknown"
    for _ in range(5):
        state.succeeded("a", "m")
    assert state.capacity() == {"level": "good", "calls": 5, "success_rate": 1.0}
    for _ in range(10):
        state.failed()
    assert state.capacity()["level"] == "low"
    now[0] += 3600
    assert state.capacity()["level"] == "unknown"
