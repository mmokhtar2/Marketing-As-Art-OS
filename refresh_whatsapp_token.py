"""
MAA OS — WhatsApp Token Refresh Helper (Task 5)
Run: python refresh_whatsapp_token.py NEW_TOKEN_HERE

Steps to get a new System User token (NEVER expires):
1. Go to business.facebook.com → Settings → Users → System Users
2. Select your system user (or create one)
3. Click "Generate New Token"
4. Select app: MAA AI (App ID: 1537446044697971)
5. Grant permissions:
   - whatsapp_business_management
   - whatsapp_business_messaging
   - business_management
6. Copy the token and run: python refresh_whatsapp_token.py <TOKEN>

OR — via Graph API Explorer (short-lived token, 60 days):
1. Go to developers.facebook.com/tools/explorer/
2. Select App: MAA AI
3. Add permissions: whatsapp_business_management, whatsapp_business_messaging
4. Click "Generate Access Token" → Login
5. Copy and run this script with the new token

Current status: Token expired June 7, 2026 (Sunday 12:00 PDT)
WABA ID: 1883731068950523
"""
import sys, os, re, json, urllib.request, urllib.parse

WABA_ID = "1883731068950523"
ENV_FILE = os.path.join(os.path.dirname(__file__), "Backend", ".env")


def update_env(new_token: str) -> None:
    with open(ENV_FILE, "r", encoding="utf-8") as f:
        content = f.read()
    # Replace WHATSAPP_TOKEN line
    updated = re.sub(
        r"^WHATSAPP_TOKEN=.*$",
        f"WHATSAPP_TOKEN={new_token}",
        content,
        flags=re.MULTILINE
    )
    with open(ENV_FILE, "w", encoding="utf-8") as f:
        f.write(updated)
    print(f"[OK] .env updated with new WHATSAPP_TOKEN")


def subscribe_waba(token: str) -> dict:
    """POST /v20.0/{WABA_ID}/subscribed_apps"""
    url = f"https://graph.facebook.com/v20.0/{WABA_ID}/subscribed_apps"
    data = urllib.parse.urlencode({"access_token": token}).encode()
    req = urllib.request.Request(url, data=data, method="POST",
                                  headers={"Content-Type": "application/x-www-form-urlencoded"})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return {"error": json.loads(e.read().decode())}


def validate_token(token: str) -> dict:
    url = f"https://graph.facebook.com/debug_token?input_token={token}&access_token={token}"
    req = urllib.request.Request(url, headers={"Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return json.loads(r.read().decode())
    except Exception as e:
        return {"error": str(e)}


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)

    new_token = sys.argv[1].strip()
    if not new_token.startswith("EAA"):
        print(f"[WARN] Token doesn't start with 'EAA' — verify it's a valid Meta access token")

    print(f"\n=== MAA OS WhatsApp Token Refresh ===")
    print(f"Token (first 30 chars): {new_token[:30]}...")

    # 1. Validate token
    print("\n[1/3] Validating token...")
    debug = validate_token(new_token)
    token_data = debug.get("data", {})
    if token_data.get("is_valid"):
        expires = token_data.get("expires_at", "never")
        scopes = token_data.get("scopes", [])
        print(f"      ✓ Valid | expires={expires} | scopes={scopes}")
        if "whatsapp_business_management" not in scopes:
            print(f"      ⚠️  WARNING: whatsapp_business_management not in scopes — subscription may fail")
    else:
        err = debug.get("error", token_data.get("error", {}))
        print(f"      ✗ Invalid token: {err}")
        sys.exit(1)

    # 2. Update .env
    print("\n[2/3] Updating Backend/.env...")
    update_env(new_token)

    # 3. Subscribe WABA
    print(f"\n[3/3] Subscribing WABA {WABA_ID}...")
    result = subscribe_waba(new_token)
    if result.get("success") is True:
        print(f"      ✓ WABA subscribed successfully!")
    else:
        print(f"      Result: {json.dumps(result, indent=2)}")

    print("\n=== Done. Next steps:")
    print("  1. Add WHATSAPP_TOKEN to Render environment variables")
    print("     → dashboard.render.com → marketing-as-art-backend → Environment")
    print("  2. Redeploy the backend service")
    print("  3. Verify: GET https://marketing-as-art-backend.onrender.com/api/health")


if __name__ == "__main__":
    main()
