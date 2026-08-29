"""
Second pass: find a reliable model for the three roles still unresolved.

verify_models.py proved the ids are correct. What it could not settle is
RELIABILITY — nemotron-3.5-lightning timed out and the omni vision model
returned 503 ResourceExhausted. Both are real ids in the catalogue; they were
simply not answering at that moment.

This probes each candidate several times with a longer timeout, so a cold start
is not mistaken for a dead model, and reports median latency. Pick the fastest
candidate that answers every attempt.

    python probe_candidates.py
"""
import os, sys, json, time, statistics
import urllib.request, urllib.error

# Mirror everything to probe_results.txt as well as the console, so a lost
# terminal buffer never costs another run.
class _Tee:
    def __init__(self, path):
        self.f = open(path, "w", encoding="utf-8")
        self.stdout = sys.stdout
    def write(self, s):
        self.stdout.write(s); self.f.write(s); self.f.flush()
    def flush(self):
        self.stdout.flush(); self.f.flush()

sys.stdout = _Tee("probe_results.txt")

KEY = os.getenv("NVIDIA_API_KEY", "").strip()
BASE = os.getenv("NVIDIA_BASE_URL", "https://integrate.api.nvidia.com/v1")
if not KEY or KEY.startswith("<"):
    print('Set the key first:  $env:NVIDIA_API_KEY = "nvapi-..."')
    sys.exit(2)

ATTEMPTS = 3
TIMEOUT  = 120          # generous: a cold NIM worker can take a while to wake

CANDIDATES = {
    # The low-latency path. Everything here is in your catalogue.
    "FAST": [
        "nvidia/nemotron-3.5-lightning-30b-a3b",   # timed out once — retry properly
        "openai/gpt-oss-20b",
        "nvidia/mistral-nemo-minitron-8b-8k-instruct",
        "nvidia/llama-3.1-nemotron-51b-instruct",
        "nvidia/nemotron-nano-3-30b-a3b",
        "mistralai/mistral-7b-instruct-v0.3",
        "google/gemma-3-4b-it",
    ],
    # Image understanding. Your ORIGINAL model is still in the catalogue.
    "VISION": [
        "meta/llama-3.2-90b-vision-instruct",
        "meta/llama-3.2-11b-vision-instruct",
        "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
    ],
    # The SKB Decision Validation scorer. nemotron-4-340b-reward is listed in
    # your catalogue despite its page saying deprecated — worth proving.
    "REWARD": [
        "nvidia/nemotron-4-340b-reward",
        "nvidia/llama-3.1-nemotron-70b-instruct",   # judge-style fallback
    ],
}


def probe(model_id, timeout=TIMEOUT):
    body = json.dumps({
        "model": model_id,
        "messages": [{"role": "user", "content": "ping"}],
        "max_tokens": 1,
        "temperature": 0,
    }).encode()
    req = urllib.request.Request(f"{BASE}/chat/completions", data=body, method="POST")
    req.add_header("Authorization", f"Bearer {KEY}")
    req.add_header("Content-Type", "application/json")
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            r.read()
            return True, round(time.time() - t0, 1), "ok"
    except urllib.error.HTTPError as e:
        return False, round(time.time() - t0, 1), f"HTTP {e.code} {e.read().decode(errors='replace')[:110]}"
    except Exception as e:
        return False, round(time.time() - t0, 1), type(e).__name__


winners = {}
for role, models in CANDIDATES.items():
    print(f"\n=== {role} " + "=" * (60 - len(role)))
    for mid in models:
        times, notes = [], []
        for _ in range(ATTEMPTS):
            ok, secs, note = probe(mid)
            times.append(secs if ok else None)
            notes.append(note)
            time.sleep(0.5)
        good = [t for t in times if t is not None]
        if len(good) == ATTEMPTS:
            med = statistics.median(good)
            print(f"  {mid:<48} OK   {ATTEMPTS}/{ATTEMPTS}  median {med}s")
            winners.setdefault(role, (mid, med))
        elif good:
            print(f"  {mid:<48} FLAKY {len(good)}/{ATTEMPTS}  {notes[-1]}")
        else:
            print(f"  {mid:<48} DEAD  0/{ATTEMPTS}  {notes[-1]}")

print("\n" + "=" * 70)
print("RECOMMENDED — set these in Render -> Environment (no code change):\n")
env = {"FAST": "MODEL_FAST", "VISION": "MODEL_VISION", "REWARD": "MODEL_REWARD"}
for role, var in env.items():
    if role in winners:
        mid, med = winners[role]
        print(f"  {var} = {mid}        # median {med}s")
    else:
        print(f"  {var} = <nothing in the candidate list answered reliably — send me this output>")
print("\nMODEL_FAST also drives reasoning and automation.")
print("\nSaved to probe_results.txt")
