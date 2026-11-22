"""Create (or reuse) the Growth and Pro products and monthly prices in Stripe TEST mode.

Reads STRIPE_SECRET_KEY from the environment and never prints it. Refuses any
live or restricted-live key. Prints only the resulting price ids (not secrets).

  python scripts/stripe_setup.py            # create/reuse products + prices
  python scripts/stripe_setup.py --cleanup  # archive them again
"""
import os
import sys

import httpx

API = "https://api.stripe.com/v1"
PLANS = {"growth": ("Growth", 79900), "pro": ("Pro", 189900)}  # USD cents / month
TAG = "maa_plan"


def main() -> int:
    key = os.getenv("STRIPE_SECRET_KEY", "").strip()
    if not key:
        print("STRIPE_SECRET_KEY is not set"); return 2
    if key.startswith(("sk_live", "rk_live")) or not key.startswith(("sk_test", "rk_test")):
        print("Refusing: this script only runs with a Stripe TEST key"); return 2
    c = httpx.Client(base_url=API, headers={"Authorization": f"Bearer {key}"}, timeout=20)
    cleanup = "--cleanup" in sys.argv
    for plan, (name, cents) in PLANS.items():
        found = c.get("/products/search", params={"query": f"metadata['{TAG}']:'{plan}' AND active:'true'"}).json().get("data", [])
        if cleanup:
            for p in found:
                c.post(f"/products/{p['id']}", data={"active": "false"})
            print(f"{plan}: archived {len(found)}"); continue
        prod = found[0] if found else c.post("/products", data={"name": f"MAA {name}", f"metadata[{TAG}]": plan}).json()
        prices = c.get("/prices", params={"product": prod["id"], "active": "true", "limit": 10}).json().get("data", [])
        price = next((p for p in prices if p["unit_amount"] == cents and p["currency"] == "usd"
                      and (p.get("recurring") or {}).get("interval") == "month"), None)
        if not price:
            price = c.post("/prices", data={"product": prod["id"], "unit_amount": cents, "currency": "usd",
                                            "recurring[interval]": "month"}).json()
        print(f"STRIPE_PRICE_{plan.upper()}={price['id']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
