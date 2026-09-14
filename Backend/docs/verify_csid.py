"""
MAA OS — Snowflake CSID attribution verification.

Opens a real connection to Snowflake stamped with the partner Connection
String Identifier, runs one read-only query, then reads QUERY_HISTORY back
to prove the identifier arrived on Snowflake's side.

Run:
    pip install "snowflake-connector-python>=3.12" cryptography
    python 2_verify_csid.py

Keep maa_os_service_key.p8 in the same folder. It is a private key -- do not
commit it, email it, or paste it anywhere.
"""

import sys, time, pathlib
import snowflake.connector
from cryptography.hazmat.primitives import serialization

ACCOUNT = "XBHOPYK-EE02366"
USER    = "MAA_OS_SERVICE"
ROLE    = "MAA_OS_READER"
WAREHOUSE = "MAA_OS_WH"

# This MUST match exactly what was submitted in the Snowflake Partner Network.
CSID = "MarketingAsArt_MAAOS"

key_path = pathlib.Path(__file__).with_name("maa_os_service_key.p8")
if not key_path.exists():
    sys.exit(f"Private key not found next to this script: {key_path}")

pkey = serialization.load_pem_private_key(key_path.read_bytes(), password=None)
pkb = pkey.private_bytes(
    encoding=serialization.Encoding.DER,
    format=serialization.PrivateFormat.PKCS8,
    encryption_algorithm=serialization.NoEncryption(),
)

print(f"Connecting to {ACCOUNT} as {USER} with application={CSID} ...")
conn = snowflake.connector.connect(
    account=ACCOUNT,
    user=USER,
    private_key=pkb,
    role=ROLE,
    warehouse=WAREHOUSE,
    application=CSID,                 # <-- the partner attribution stamp
    session_parameters={"QUERY_TAG": "MAA_OS"},
    client_session_keep_alive=False,
)

try:
    cur = conn.cursor()
    cur.execute("SELECT CURRENT_ACCOUNT(), CURRENT_REGION(), CURRENT_USER(), CURRENT_ROLE()")
    acct, region, who, role = cur.fetchone()
    print(f"  connected: account={acct} region={region} user={who} role={role}")

    cur.execute("SELECT 'MAA_OS attribution probe' AS probe, CURRENT_TIMESTAMP() AS ts")
    print(f"  probe query ok: {cur.fetchone()}")

    print("Waiting 45s for QUERY_HISTORY to populate ...")
    time.sleep(45)

    cur.execute("""
        SELECT QUERY_ID, CLIENT_APPLICATION_ID, USER_NAME, QUERY_TAG, START_TIME
        FROM SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY
        WHERE USER_NAME = %s
        ORDER BY START_TIME DESC
        LIMIT 5
    """, (USER,))
    rows = cur.fetchall()

    if not rows:
        print("\nNo rows in ACCOUNT_USAGE.QUERY_HISTORY yet.")
        print("That view lags up to 45 minutes on a new account -- this is NOT a failure.")
        print("Falling back to the real-time view:")
        cur.execute("""
            SELECT QUERY_ID, QUERY_TEXT, USER_NAME, START_TIME
            FROM TABLE(INFORMATION_SCHEMA.QUERY_HISTORY_BY_USER(USER_NAME => %s, RESULT_LIMIT => 5))
            ORDER BY START_TIME DESC
        """, (USER,))
        for r in cur.fetchall():
            print("   ", r)
    else:
        print("\nQUERY_HISTORY (CLIENT_APPLICATION_ID is the attribution field):")
        ok = False
        for r in rows:
            print("   ", r)
            if r[1] and CSID.lower() in str(r[1]).lower():
                ok = True
        print("\nRESULT:", "CSID FOUND — attribution is working." if ok
              else f"CSID not visible yet. Expected to contain '{CSID}'.")
finally:
    conn.close()
    print("Connection closed.")
