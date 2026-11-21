#!/usr/bin/env python3
"""
Register the MAA OS Telegram webhook and publish the bot's command list (T38).

Run once after setting TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET:

    TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=... \
    python scripts/telegram_setup.py --backend-url https://marketing-as-art-backend.onrender.com

It reads the token and the secret from the environment, prints only Telegram's
answers (ok / description), and never prints the token or the secret.

What it sets (setWebhook):
  url              <backend-url>/webhooks/telegram
  secret_token     TELEGRAM_WEBHOOK_SECRET (sent back in X-Telegram-Bot-Api-Secret-Token)
  allowed_updates  ["message", "callback_query"]
  drop_pending_updates  true
and then setMyCommands with the command list in Backend/app/services/telegram_bot.py.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.request

COMMANDS = [  # kept in step with telegram_bot.COMMAND_LIST
    ("help", "List the commands"), ("status", "Service health and jobs"),
    ("signups", "Recent sign-ups"), ("pending", "Accounts waiting for approval"),
    ("account", "One account: /account <email>"), ("payments", "Recent payment events"),
    ("errors", "Recent application errors"), ("usage", "Generations in the last 24h"),
    ("test", "Test every notification channel"), ("approve", "Open a waiting account"),
    ("ask", "Ask a waiting customer a question"), ("mute", "Pause non-critical alerts"),
    ("unmute", "Resume alerts"), ("digest", "Daily summary on or off"),
]


def call(token: str, method: str, payload: dict) -> dict:
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/{method}",
        data=json.dumps(payload).encode(), headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:  # noqa: S310 (fixed https host)
            return json.loads(resp.read().decode() or "{}")
    except Exception as e:  # noqa: BLE001
        # The exception text can contain the request URL, which holds the token.
        return {"ok": False, "description": f"request failed ({type(e).__name__})"}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--backend-url", default=os.getenv("MAA_BACKEND_URL", ""),
                        help="public https URL of the backend (or MAA_BACKEND_URL)")
    args = parser.parse_args(argv)

    token = (os.getenv("TELEGRAM_BOT_TOKEN") or "").strip()
    secret = (os.getenv("TELEGRAM_WEBHOOK_SECRET") or "").strip()
    base = (args.backend_url or "").rstrip("/")
    missing = [n for n, v in (("TELEGRAM_BOT_TOKEN", token), ("TELEGRAM_WEBHOOK_SECRET", secret),
                              ("--backend-url", base)) if not v]
    if missing:
        print("Not set: " + ", ".join(missing))
        return 2
    if not base.startswith("https://"):
        print("--backend-url must be an https URL (Telegram only calls https webhooks).")
        return 2

    hook = call(token, "setWebhook", {"url": f"{base}/webhooks/telegram", "secret_token": secret,
                                      "allowed_updates": ["message", "callback_query"],
                                      "drop_pending_updates": True})
    print(f"setWebhook: ok={hook.get('ok')} {hook.get('description', '')}".rstrip())
    cmds = call(token, "setMyCommands",
                {"commands": [{"command": c, "description": d} for c, d in COMMANDS]})
    print(f"setMyCommands: ok={cmds.get('ok')} {cmds.get('description', '')}".rstrip())
    info = call(token, "getWebhookInfo", {})
    result = info.get("result") or {}
    print(f"getWebhookInfo: url={result.get('url', '')} pending_update_count="
          f"{result.get('pending_update_count', 'not available')} "
          f"last_error={result.get('last_error_message') or 'none'}")
    return 0 if hook.get("ok") and cmds.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main())
