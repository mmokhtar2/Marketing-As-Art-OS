import os
import sys

# Make Backend/ importable regardless of pytest invocation directory
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# Test-environment fix (2026-11-08): `import main` runs app.core.config.
# check_environment() at module load time, which raises RuntimeError if any
# of the 6 REQUIRED_VARS are unset. Only test_judge_budget.py set 3 of the
# NVIDIA/Supabase stubs; NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY,
# DODO_PAYMENTS_API_KEY and DODO_PAYMENTS_WEBHOOK_SECRET were never set by any
# test, so `pytest tests/` failed at COLLECTION (not just in one test file),
# which aborted the entire suite before a single test ran. Stubs are set
# with setdefault so a real local/.env value is never overridden, and
# MAA_ENV_STRICT=0 is the documented escape hatch for this exact case
# (see app/core/config.py check_environment docstring) so this does not
# have to be kept in sync with REQUIRED_VARS by hand.
for _k, _v in {
    "SUPABASE_URL": "https://stub.supabase.co",
    "SUPABASE_SECRET_KEY": "stub",
    "NVIDIA_API_KEY": "stub",
    "NEXT_PUBLIC_SUPABASE_URL": "https://stub.supabase.co",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY": "stub",
    "DODO_PAYMENTS_API_KEY": "stub",
    "DODO_PAYMENTS_WEBHOOK_SECRET": "stub",
    "MAA_ENV_STRICT": "0",
}.items():
    os.environ.setdefault(_k, _v)

# The tests must not depend on the keys of whoever runs them. A second NVIDIA key in the environment adds a
# provider candidate (`nvidia_client_2`) at import time, and the stubs in test_provider_pool_second_keys,
# test_resilience_matrix and test_tenant_isolation are written for the single-key configuration. Tests that need
# a second key set `main.nvidia_client_2` themselves.
os.environ["NVIDIA_API_KEY_2"] = ""

import pytest  # noqa: E402


@pytest.fixture(autouse=True)
def _fresh_provider_cooldowns():
    """Cooldowns are per process and survive between requests (that is their purpose), so every test starts and
    ends with none: one test's 429 must never skip a provider in the next."""
    from app.services import provider_cooldown
    provider_cooldown.STATE.reset()
    yield
    provider_cooldown.STATE.reset()
