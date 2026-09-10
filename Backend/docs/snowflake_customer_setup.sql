-- =============================================================================
-- MAA OS — Snowflake customer setup
--
-- Run this in YOUR Snowflake account to grant Marketing As Art AI LLC's
-- platform read-only access. Requires ACCOUNTADMIN (or a role with CREATE ROLE
-- and CREATE USER) for the first three sections.
--
-- What this creates:
--   * MAA_OS_READER   — a role that can read, and nothing else
--   * MAA_OS_SERVICE  — a service user authenticated by RSA key pair
--   * grants scoped to the databases you name, not to the whole account
--
-- What it deliberately does NOT do:
--   * no INSERT, UPDATE, DELETE, MERGE, CREATE or DROP anywhere
--   * no ACCOUNTADMIN, SECURITYADMIN or SYSADMIN inheritance
--   * no password — Snowflake is deprecating single-factor password auth for
--     programmatic access, so the service user has none
--
-- Every statement is reversible; the teardown is at the bottom of this file.
-- =============================================================================

USE ROLE ACCOUNTADMIN;

-- ── 1. Read-only role ────────────────────────────────────────────────────────
CREATE ROLE IF NOT EXISTS MAA_OS_READER
  COMMENT = 'Read-only access for Marketing As Art AI LLC (MAA OS). Snowflake Partner Network Connected Application.';

-- ── 2. Warehouse ─────────────────────────────────────────────────────────────
-- A dedicated warehouse keeps MAA OS consumption separately visible in your
-- billing, and auto-suspend means an idle integration costs nothing.
CREATE WAREHOUSE IF NOT EXISTS MAA_OS_WH
  WAREHOUSE_SIZE      = 'XSMALL'
  AUTO_SUSPEND        = 60      -- seconds
  AUTO_RESUME         = TRUE
  INITIALLY_SUSPENDED = TRUE
  COMMENT = 'Warehouse for MAA OS read queries. XSMALL, suspends after 60s idle.';

GRANT USAGE, OPERATE ON WAREHOUSE MAA_OS_WH TO ROLE MAA_OS_READER;

-- ── 3. Service user (key-pair authentication) ────────────────────────────────
-- Generate the key pair first, on your own machine:
--
--   openssl genrsa 2048 | openssl pkcs8 -topk8 -inform PEM -out maa_os_key.p8 -nocrypt
--   openssl rsa -in maa_os_key.p8 -pubout -out maa_os_key.pub
--
-- Paste the PUBLIC key below (strip the BEGIN/END lines and all newlines).
-- Keep the PRIVATE key: you supply it to MAA OS when connecting, and it is
-- never stored in our source.
CREATE USER IF NOT EXISTS MAA_OS_SERVICE
  DEFAULT_ROLE      = MAA_OS_READER
  DEFAULT_WAREHOUSE = MAA_OS_WH
  TYPE              = SERVICE
  RSA_PUBLIC_KEY    = '<PASTE_PUBLIC_KEY_HERE>'
  COMMENT = 'Service user for MAA OS. Key-pair auth only, no password.';

GRANT ROLE MAA_OS_READER TO USER MAA_OS_SERVICE;

-- ── 4. Data grants — EDIT THIS SECTION ───────────────────────────────────────
-- Replace MY_DATABASE with the database(s) MAA OS should read. Grant only what
-- the analysis needs. There is no requirement to expose your whole account, and
-- we would rather you did not.
SET target_db = 'MY_DATABASE';

GRANT USAGE ON DATABASE IDENTIFIER($target_db) TO ROLE MAA_OS_READER;
GRANT USAGE ON ALL SCHEMAS IN DATABASE IDENTIFIER($target_db) TO ROLE MAA_OS_READER;
GRANT USAGE ON FUTURE SCHEMAS IN DATABASE IDENTIFIER($target_db) TO ROLE MAA_OS_READER;

GRANT SELECT ON ALL TABLES IN DATABASE IDENTIFIER($target_db) TO ROLE MAA_OS_READER;
GRANT SELECT ON FUTURE TABLES IN DATABASE IDENTIFIER($target_db) TO ROLE MAA_OS_READER;
GRANT SELECT ON ALL VIEWS IN DATABASE IDENTIFIER($target_db) TO ROLE MAA_OS_READER;
GRANT SELECT ON FUTURE VIEWS IN DATABASE IDENTIFIER($target_db) TO ROLE MAA_OS_READER;

-- ── 5. Optional guard rails ──────────────────────────────────────────────────
-- Cap what the integration can ever cost you.
CREATE RESOURCE MONITOR IF NOT EXISTS MAA_OS_MONITOR
  WITH CREDIT_QUOTA = 10          -- credits per month; adjust to taste
  FREQUENCY = MONTHLY
  START_TIMESTAMP = IMMEDIATELY
  TRIGGERS
    ON 80  PERCENT DO NOTIFY
    ON 100 PERCENT DO SUSPEND;

ALTER WAREHOUSE MAA_OS_WH SET RESOURCE_MONITOR = MAA_OS_MONITOR;

-- Restrict where the service user can connect from (recommended).
-- Ask us for the current egress IP ranges before enabling this.
-- CREATE NETWORK POLICY MAA_OS_POLICY ALLOWED_IP_LIST = ('<MAA_EGRESS_IP>/32');
-- ALTER USER MAA_OS_SERVICE SET NETWORK_POLICY = MAA_OS_POLICY;

-- ── 6. Verify ────────────────────────────────────────────────────────────────
SHOW GRANTS TO ROLE MAA_OS_READER;
SHOW GRANTS TO USER MAA_OS_SERVICE;

-- After MAA OS connects, confirm partner attribution is landing:
-- SELECT client_application_id, user_name, warehouse_name, start_time
-- FROM SNOWFLAKE.ACCOUNT_USAGE.SESSIONS
-- WHERE user_name = 'MAA_OS_SERVICE'
-- ORDER BY created_on DESC LIMIT 10;

-- =============================================================================
-- TEARDOWN — revokes everything above
-- =============================================================================
-- DROP USER IF EXISTS MAA_OS_SERVICE;
-- DROP ROLE IF EXISTS MAA_OS_READER;
-- DROP WAREHOUSE IF EXISTS MAA_OS_WH;
-- DROP RESOURCE MONITOR IF EXISTS MAA_OS_MONITOR;
