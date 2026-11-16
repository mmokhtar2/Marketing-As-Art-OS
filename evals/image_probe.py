"""One probe of every image provider, with short timeouts. Writes evals/final/image_providers.md.

    python -m evals.image_probe

Providers are the ones the backend uses (`Backend/app/foundations/visuals.py: image_providers()`),
called the same way (same URL, same body), plus the two alternatives that were looked at (Gemini,
OpenRouter) for the record. A provider counts as working only when it returns bytes that decode as an
image. Keys come from the environment or Backend/.env, are never printed, and are redacted from every
error text before it is written.
"""
from __future__ import annotations

import base64
import datetime as dt
import io
import os
import re
import socket
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "evals" / "final" / "image_providers.md"
PROMPT = "plain grey studio backdrop, no text, no logos"
SHORT = httpx.Timeout(45, connect=10)


def _env(name: str) -> str | None:
    if os.environ.get(name):
        return os.environ[name]
    f = ROOT / "Backend" / ".env"
    if f.exists():
        for line in f.read_text(encoding="utf-8", errors="ignore").splitlines():
            if line.startswith(name + "="):
                return line.split("=", 1)[1].strip().strip('"').strip("'") or None
    return None


KEYS = {k: _env(k) for k in ("NVIDIA_API_KEY", "NVIDIA_API_KEY_2", "HUGGINGFACE_TOKEN", "GEMINI_API_KEY",
                             "OPENROUTER_API_KEY")}


def clean(text: str) -> str:
    for v in KEYS.values():
        if v:
            text = text.replace(v, "<key>")
    text = re.sub(r"(Bearer |key=)[A-Za-z0-9_\-\.]{12,}", r"\1<key>", text)
    return re.sub(r"\s+", " ", text)[:240]


def is_image(data: bytes) -> bool:
    try:
        from PIL import Image
        Image.open(io.BytesIO(data)).load()
        return True
    except Exception:  # noqa: BLE001
        return False


def probe(label: str, fn) -> dict:
    t = time.time()
    try:
        status, detail, ok = fn()
    except Exception as e:  # noqa: BLE001
        status, detail, ok = type(e).__name__, clean(str(e)) or "no response within the timeout", False
    return {"provider": label, "ok": ok, "status": status, "detail": clean(detail), "secs": round(time.time() - t, 1)}


def nvidia(model: str, key: str, timeout: httpx.Timeout = SHORT):
    def go():
        schnell = "schnell" in model
        r = httpx.post(f"https://ai.api.nvidia.com/v1/genai/{model}",
                       headers={"Authorization": f"Bearer {key}", "Accept": "application/json"},
                       json={"prompt": PROMPT, "mode": "base", "width": 1024, "height": 1024,
                             "steps": 4 if schnell else 30, "cfg_scale": 0 if schnell else 3.5, "seed": 0}, timeout=timeout)
        if r.status_code != 200:
            return f"HTTP {r.status_code}", r.text, False
        art = (r.json().get("artifacts") or [{}])[0].get("base64")
        return "HTTP 200", ("image decoded" if art and is_image(base64.b64decode(art)) else "200 but no decodable image"), \
            bool(art and is_image(base64.b64decode(art)))
    return go


def huggingface(model: str, key: str):
    def go():
        try:                                   # the token, checked on its own host
            who = f"token check (whoami) HTTP {httpx.get('https://huggingface.co/api/whoami-v2', headers={'Authorization': f'Bearer {key}'}, timeout=15).status_code}"
        except Exception as e:  # noqa: BLE001
            who = f"token check (whoami) {type(e).__name__}"
        host = "api-inference.huggingface.co"  # the host the backend calls
        try:
            socket.getaddrinfo(host, 443)
        except OSError as e:
            return type(e).__name__, f"{who}; host {host} does not resolve ({clean(str(e))})", False
        r = httpx.post(f"https://{host}/models/{model}",
                       headers={"Authorization": f"Bearer {key}"}, json={"inputs": PROMPT}, timeout=SHORT)
        ok = r.status_code == 200 and r.headers.get("content-type", "").startswith("image/") and is_image(r.content)
        return f"HTTP {r.status_code}", f"{who}; " + ("image decoded" if ok else r.text), ok
    return go


def gemini(key: str):
    def go():
        r = httpx.get("https://generativelanguage.googleapis.com/v1beta/models", params={"key": key}, timeout=20)
        return f"HTTP {r.status_code}", ("key accepted" if r.status_code == 200 else r.text), False
    return go


def openrouter(key: str):
    def go():
        r = httpx.get("https://openrouter.ai/api/v1/key", headers={"Authorization": f"Bearer {key}"}, timeout=20)
        info = ""
        if r.status_code == 200:
            d = r.json().get("data", {})
            info = f"free_tier={d.get('is_free_tier')} limit_remaining={d.get('limit_remaining')} usage={d.get('usage')}"
        return f"HTTP {r.status_code}", info or r.text, False
    return go


def main() -> int:
    rows = []
    model = _env("IMAGE_MODEL_NVIDIA") or "black-forest-labs/flux.1-dev"
    for label, k in (("nvidia", "NVIDIA_API_KEY"), ("nvidia-2", "NVIDIA_API_KEY_2")):
        if KEYS[k]:
            rows.append(probe(f"{label} {model} (configured)", nvidia(model, KEYS[k])))
    if KEYS["NVIDIA_API_KEY"]:
        rows.append(probe("nvidia black-forest-labs/flux.1-schnell (not configured)",
                          nvidia("black-forest-labs/flux.1-schnell", KEYS["NVIDIA_API_KEY"])))
        if not any(r["ok"] for r in rows):     # one full-length attempt, the product's own 75 s per-attempt timeout
            rows.append(probe(f"nvidia {model} at the product timeout of 75 s (configured)",
                              nvidia(model, KEYS["NVIDIA_API_KEY"], httpx.Timeout(80, connect=10))))
    if KEYS["HUGGINGFACE_TOKEN"]:
        rows.append(probe("huggingface " + (_env("IMAGE_MODEL_HF") or "black-forest-labs/FLUX.1-schnell") + " (configured)",
                          huggingface(_env("IMAGE_MODEL_HF") or "black-forest-labs/FLUX.1-schnell", KEYS["HUGGINGFACE_TOKEN"])))
    if KEYS["GEMINI_API_KEY"]:
        rows.append(probe("gemini key check (not a configured image provider)", gemini(KEYS["GEMINI_API_KEY"])))
    if KEYS["OPENROUTER_API_KEY"]:
        rows.append(probe("openrouter key check (not a configured image provider)", openrouter(KEYS["OPENROUTER_API_KEY"])))
    working = [r for r in rows if r["ok"] and "(configured)" in r["provider"]]
    lines = [f"# Image provider probe", "",
             f"Run {dt.datetime.now().strftime('%Y-%m-%d %H:%M')} local time by `python -m evals.image_probe`. Timeouts: 45 s per image call.",
             "A provider works only if it returned bytes that decode as an image.", "",
             "| provider | works | status | detail | seconds |", "|---|---|---|---|---|"]
    lines += [f"| {r['provider']} | {'YES' if r['ok'] else 'no'} | {r['status']} | {r['detail'].replace('|', '/')} | {r['secs']} |" for r in rows]
    lines += ["", ("**At least one configured provider returned a real image.** Licensing: flux.1-dev on NVIDIA is "
                   "trial-only (not production-ready); flux.1-schnell is Apache-2.0." if working else
                   "**No configured provider returned an image: feature disabled because no image provider is available.**")]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))
    return 0 if working else 1


if __name__ == "__main__":
    raise SystemExit(main())
