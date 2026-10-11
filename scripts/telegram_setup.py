#!/usr/bin/env python3
"""
Register the MAA OS Telegram webhook and publish the bot's command list (T38).

Run once after setting TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET:

    TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=... \
    python scripts/telegram_setup.py --backend-url https://marketing-as-art-backend.onrender.com

It reads the token and the secret from the environment, prints only Telegram's
answers (ok / description), and never prints the token or the secret. When
TELEGRAM_BOT_TOKEN is not set it asks for it at a hidden prompt (T42).

    python scripts/telegram_setup.py --check

prints which bot the token belongs to and the current webhook, and changes
nothing.

What it sets (setWebhook):
  url              <backend-url>/webhooks/telegram
  secret_token     TELEGRAM_WEBHOOK_SECRET (sent back in X-Telegram-Bot-Api-Secret-Token)
  allowed_updates  ["message", "callback_query"]
  drop_pending_updates  true
and then setMyCommands with the command list in Backend/app/services/telegram_bot.py.
"""
from __future__ import annotations

import argparse
import getpass
import json
import os
import re
import sys
import urllib.request

# A bot token is "<numeric bot id>:<secret part>". Checked before any network
# call so a placeholder or a half-pasted value never reaches Telegram (T42).
TOKEN_RE = re.compile(r"^\d+:[A-Za-z0-9_-]+$")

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


def _print_bot(token: str) -> bool:
    """Print which bot this token belongs to. Username and numeric id are public."""
    me = call(token, "getMe", {})
    bot = me.get("result") or {}
    if not me.get("ok"):
        print(f"getMe: ok=False {me.get('description', '')}".rstrip())
        return False
    print(f"getMe: ok=True username=@{bot.get('username', 'not available')} "
          f"id={bot.get('id', 'not available')}")
    return True


def _print_webhook(token: str) -> None:
    info = call(token, "getWebhookInfo", {})
    result = info.get("result") or {}
    print(f"getWebhookInfo: url={result.get('url', '')} pending_update_count="
          f"{result.get('pending_update_count', 'not available')} "
          f"last_error={result.get('last_error_message') or 'none'}")


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--backend-url", default=os.getenv("MAA_BACKEND_URL", ""),
                        help="public https URL of the backend (or MAA_BACKEND_URL)")
    parser.add_argument("--check", action="store_true",
                        help="print getMe and getWebhookInfo only; change nothing")
    args = parser.parse_args(argv)

    token = (os.getenv("TELEGRAM_BOT_TOKEN") or "").strip()
    if not token:
        # Hidden prompt: nothing typed here is shown or stored in shell history.
        token = (getpass.getpass("TELEGRAM_BOT_TOKEN is not set. Paste the bot token (hidden): ")
                 or "").strip()
    if not TOKEN_RE.match(token):
        print("The bot token is not in the form <digits>:<letters>. Copy the whole token from "
              "BotFather. Nothing was sent to Telegram.")
        return 2

    if args.check:
        ok = _print_bot(token)
        _print_webhook(token)
        print("Check only: nothing was changed.")
        return 0 if ok else 1

    secret = (os.getenv("TELEGRAM_WEBHOOK_SECRET") or "").strip()
    base = (args.backend_url or "").rstrip("/")
    missing = [n for n, v in (("TELEGRAM_WEBHOOK_SECRET", secret), ("--backend-url", base)) if not v]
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
    _print_bot(token)
    cmds = call(token, "setMyCommands",
                {"commands": [{"command": c, "description": d} for c, d in COMMANDS]})
    print(f"setMyCommands: ok={cmds.get('ok')} {cmds.get('description', '')}".rstrip())
    _print_webhook(token)
    print("The same token must be the value of TELEGRAM_BOT_TOKEN on the server, "
          "or the bot shown above will not answer.")
    return 0 if hook.get("ok") and cmds.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main())
