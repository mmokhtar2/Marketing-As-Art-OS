import os
import sys

# Make Backend/ importable regardless of pytest invocation directory
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# Test-environment fix (2026-11-08): `import main` runs app.core.config.
# check_environment() at module load time, which raises RuntimeError if any
# of the 6 REQUIRED_VARS are unset. Only test_judge_budget.py set 3 of the
# NVIDIA/Supabase stubs; NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY,
# (payment-provider keys are not required; none is connected yet)
# test, so `pytest tests/` failed at COLLECTION (not just in one test file),
# which aborted the entire suite before a single test ran. Stubs are set
# with setdefault so a real local/.env value is never overridden, and
# MAA_ENV_STRICT=0 is the documented escape hatch for this exact case
# (see app/core/config.py check_environment docstring) so this does not
# have to be kept in sync with REQUIRED_VARS by hand.
_LIVE = os.getenv("SONY_LIVE") == "1"
if _LIVE:
    # A live run talks to the real providers, so it must use the real keys. The stubs below would otherwise win:
    # `import main` loads .env without overriding what is already set, and a stub NVIDIA key sent as the bearer token
    # is refused with 401 "Invalid JWT serialization: Missing dot delimiter(s)". Values are never printed.
    from dotenv import load_dotenv
    load_dotenv(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env"), override=True)

for _k, _v in {
    "SUPABASE_URL": "https://stub.supabase.co",
    "SUPABASE_SECRET_KEY": "stub",
    "NVIDIA_API_KEY": "stub",
    "NEXT_PUBLIC_SUPABASE_URL": "https://stub.supabase.co",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY": "stub",
    "MAA_ENV_STRICT": "0",
}.items():
    os.environ.setdefault(_k, _v)

# The tests must not depend on the keys of whoever runs them. A second NVIDIA key in the environment adds a
# provider candidate (`nvidia_client_2`) at import time, and the stubs in test_provider_pool_second_keys,
# test_resilience_matrix and test_tenant_isolation are written for the single-key configuration. Tests that need
# a second key set `main.nvidia_client_2` themselves.
if not _LIVE:
    os.environ["NVIDIA_API_KEY_2"] = ""
    os.environ["NVIDIA_API_KEY"] = os.environ.get("NVIDIA_API_KEY") or "stub"

import pytest  # noqa: E402


@pytest.fixture(autouse=True)
def _fresh_provider_cooldowns():
    """Cooldowns, rejected keys and per-minute token budgets are per process and survive between requests (that is
    their purpose), so every test starts and ends with none: one test's 429 or 401 must never skip a provider in the
    next. In a live run the state is kept, so a key refused once stays skipped, as it would in production."""
    from app.services import provider_cooldown, provider_keys, token_budget
    if not _LIVE:
        provider_cooldown.STATE.reset()
        provider_keys.REGISTRY.reset()
        token_budget.BUDGET.reset()
    yield
    if not _LIVE:
        provider_cooldown.STATE.reset()
        provider_keys.REGISTRY.reset()
        token_budget.BUDGET.reset()
