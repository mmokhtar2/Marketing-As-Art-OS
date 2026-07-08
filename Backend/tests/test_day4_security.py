"""
Day 4 (Sprint 4.4) — security pass (test blitz).

Grep-based secret scan (gitleaks-equivalent, no external tool needed) plus
regression guards for the two real findings this sprint:
  1. Backend/app/engines/seo_analytics_engine.py had a hardcoded, real,
     leaked SerpAPI key AND a DataForSEO Basic-Auth pair (decodes to a real
     email:password) -- dead code (never imported), but a real leak
     regardless. Fixed to read from env vars.
  2. Four tables created earlier this sprint (account_deletions,
     forecast_accuracy_history, kpi_matrix, oauth_tokens) had RLS disabled
     in production (confirmed via pg_tables.rowsecurity) -- fixed via
     ALTER TABLE ... ENABLE ROW LEVEL SECURITY (verified: zero public
     tables now have rowsecurity=false).
"""
import os
import re

BACKEND = os.path.join(os.path.dirname(__file__), "..")

SECRET_PATTERN = re.compile(
    r"(api[_-]?key|secret|token|password|auth)\s*[:=]\s*['\"][A-Za-z0-9_\-./+]{20,}['\"]",
    re.IGNORECASE,
)
ALLOWLIST_SUBSTRINGS = ("os.getenv", "os.environ", "process.env")


def _iter_py_files():
    for root, dirs, files in os.walk(BACKEND):
        dirs[:] = [d for d in dirs if d not in (".git", "__pycache__", "node_modules", ".venv", "venv")]
        for fn in files:
            if fn.endswith(".py"):
                yield os.path.join(root, fn)


def test_no_hardcoded_secrets_in_backend():
    """Scans every .py file in Backend/ for a hardcoded-looking secret
    assignment that isn't reading from an env var. Fails with the exact
    file:line if it finds one, so a future leak is caught immediately."""
    offenders = []
    for fp in _iter_py_files():
        try:
            with open(fp, encoding="utf-8") as f:
                lines = f.readlines()
        except Exception:
            continue
        for i, line in enumerate(lines, start=1):
            if any(a in line for a in ALLOWLIST_SUBSTRINGS):
                continue
            if "test_" in os.path.basename(fp):
                continue
            if SECRET_PATTERN.search(line):
                offenders.append(f"{os.path.relpath(fp, BACKEND)}:{i}: {line.strip()[:100]}")
    assert not offenders, "Hardcoded secret(s) found:\n" + "\n".join(offenders)


def test_seo_analytics_engine_no_longer_hardcodes_credentials():
    fp = os.path.join(BACKEND, "app/engines/seo_analytics_engine.py")
    with open(fp, encoding="utf-8") as f:
        src = f.read()
    assert "2490730d5ed62da00672370ae2fa2df1ab45a1934dcb4f661f8a5ae25f8e957e" not in src
    assert "d2Vtb2xvNTYxOUBmYXh6dS5jb206" not in src
    assert 'os.getenv("SERPAPI_KEY"' in src
    assert 'os.getenv("DATAFORSEO_AUTH"' in src
