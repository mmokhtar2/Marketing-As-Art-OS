"""
Verify every model id this backend uses against the live NVIDIA endpoint.

Run this from anywhere the NVIDIA_API_KEY is set (locally, or as a Render shell
command). It makes one tiny call per model and reports exactly which ids answer.

    python verify_models.py

Exit code 0 = every model used on a critical path answered.
Exit code 1 = at least one critical model is unreachable.

Nothing here writes to the database or touches production data.
"""
import os, sys, json, time
import urllib.request, urllib.error

KEY = os.getenv("NVIDIA_API_KEY", "").strip()
BASE = os.getenv("NVIDIA_BASE_URL", "https://integrate.api.nvidia.com/v1")

if not KEY or KEY.startswith("<") or KEY.lower() in ("your key", "your_key", "xxx"):
    print("NVIDIA_API_KEY is not set to a real key in this shell.")
    print(f"  current value: {KEY!r}")
    print()
    print("In PowerShell, paste the ACTUAL key (no angle brackets):")
    print('  $env:NVIDIA_API_KEY = "nvapi-xxxxxxxxxxxxxxxxxxxx"')
    print()
    print("If you do not have it to hand, it is the NVIDIA_API_KEY value in")
    print("Backend/.env, or in Render -> your service -> Environment.")
    sys.exit(2)

# role -> (model id, critical?)  — critical means a user-facing feature breaks.
MODELS = {
    "main / strategy / content": (os.getenv("MODEL_MAIN",      "nvidia/nemotron-3-super-120b-a12b"), True),
    "fast / reasoning / automation": (os.getenv("MODEL_FAST",  "nvidia/nemotron-3.5-lightning-30b-a3b"), True),
    "judge (SKB 0.35 gate)":     (os.getenv("MODEL_JUDGE",     "nvidia/nemotron-3-super-120b-a12b"), True),
    "fallback #2":               (os.getenv("MODEL_FALLBACK_2","openai/gpt-oss-120b"), True),
    "vision":                    (os.getenv("MODEL_VISION",    "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning"), False),
    "safety":                    (os.getenv("MODEL_SAFETY",    "nvidia/nemotron-3.5-content-safety"), False),
    "reward (deprecated)":       (os.getenv("MODEL_REWARD",    "nvidia/llama-3.1-nemotron-70b-reward"), False),
    "deepseek deep":             (os.getenv("MODEL_DEEPSEEK",  "deepseek-ai/deepseek-v4-pro-0813"), False),
    "deepseek fast":             (os.getenv("MODEL_DEEPSEEK_FAST","deepseek-ai/deepseek-v4-flash-0731"), False),
}


def catalogue():
    """The authoritative list of ids this key can call, if the endpoint allows it."""
    req = urllib.request.Request(f"{BASE}/models")
    req.add_header("Authorization", f"Bearer {KEY}")
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return sorted(m["id"] for m in json.load(r).get("data", []))
    except Exception as e:
        print(f"  (could not list catalogue: {e})")
        return None


def probe(model_id):
    """One minimal completion. Returns (ok, detail)."""
    body = json.dumps({
        "model": model_id,
        "messages": [{"role": "user", "content": "ping"}],
        "max_tokens": 1,
        "temperature": 0,
    }).encode()
    req = urllib.request.Request(f"{BASE}/chat/completions", data=body, method="POST")
    req.add_header("Authorization", f"Bearer {KEY}")
    req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            r.read()
            return True, "answered"
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors="replace")[:200]
        return False, f"HTTP {e.code} — {detail}"
    except Exception as e:
        return False, f"{type(e).__name__}: {e}"


print(f"Endpoint: {BASE}\n")

ids = catalogue()
if ids is not None:
    print(f"Catalogue reports {len(ids)} models available to this key.\n")
    print("FULL CATALOGUE — these are the ids this key may use:")
    for i in ids:
        print(f"  {i}")
    print()

print(f"{'ROLE':<32} {'MODEL':<48} RESULT")
print("-" * 110)

failed_critical = []
auth_failures = 0
for role, (mid, critical) in MODELS.items():
    in_cat = "" if ids is None else ("" if mid in ids else "  [not in catalogue]")
    ok, detail = probe(mid)
    is_auth = (not ok) and "401" in detail
    if is_auth:
        auth_failures += 1
    # A 401 is a statement about the key, not about the model. Never report a
    # model as unreachable on the strength of an authentication failure.
    mark = "PASS" if ok else ("auth?" if is_auth else ("FAIL" if critical else "warn"))
    print(f"{role:<32} {mid:<48} {mark}  {detail}{in_cat}")
    if not ok and critical and not is_auth:
        failed_critical.append((role, mid, detail))
    time.sleep(0.4)

print()
if auth_failures:
    print(f"{auth_failures} model(s) returned HTTP 401 Unauthorized.")
    print("That is the API rejecting the KEY, not the models. Nothing about model")
    print("availability was established by this run. Set a real NVIDIA_API_KEY and")
    print("run again — the catalogue above is still valid, since /models is public.")
    sys.exit(2)

if failed_critical:
    print("CRITICAL MODELS UNREACHABLE — these break user-facing features:")
    for role, mid, detail in failed_critical:
        print(f"  {role}: {mid}\n    {detail}")
    if ids:
        print("\nPick replacements from the catalogue above and set them as env vars")
        print("(MODEL_MAIN, MODEL_FAST, MODEL_JUDGE, ...) — no code change needed.")
    sys.exit(1)

print("All critical models answered.")
sys.exit(0)
