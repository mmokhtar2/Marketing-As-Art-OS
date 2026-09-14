-- MAA OS — Snowflake service account setup
-- Run this in Snowsight: Projects > Worksheets > + > paste > Run All
-- Account: XBHOPYK-EE02366 (me-central2.gcp)
-- Role required: ACCOUNTADMIN (your default on a new account)

USE ROLE ACCOUNTADMIN;

-- 1. Read-only role
CREATE ROLE IF NOT EXISTS MAA_OS_READER
  COMMENT = 'Read-only role used by the MAA OS connected application';

-- 2. Small warehouse, auto-suspends after 60s so it costs almost nothing
CREATE WAREHOUSE IF NOT EXISTS MAA_OS_WH
  WAREHOUSE_SIZE = 'XSMALL'
  AUTO_SUSPEND = 60
  AUTO_RESUME = TRUE
  INITIALLY_SUSPENDED = TRUE
  COMMENT = 'Warehouse for MAA OS read-only analytics';

-- 3. Service user — key-pair auth only, NO password
CREATE USER IF NOT EXISTS MAA_OS_SERVICE
  TYPE = SERVICE
  DEFAULT_ROLE = MAA_OS_READER
  DEFAULT_WAREHOUSE = MAA_OS_WH
  RSA_PUBLIC_KEY = 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAl9wah+TYGZ8Ujs05y3Xo2iijlsxOcpWWYpklxtLcXTx7M7ZloudQZiIa/Invui7N+s3JowY4CFUtGgHjgoLEMJASLzH89ua/wfkkU5qNNGl7wdRrQNlGgMRKe2abPRMUT3CUOtEXJS7qzbLlDHny5V2gJuSalewQHaYNVKMRBm+s3ECrKiHRiEy8104ocVvRshqMcmes7+l6BwzUThPs0npz8fAm1mTOh3Z+5oXJISlQNeEOv3wFvDnL5hwr1mRtgSbrOHBLiQYDjke/z4GhvK3KDO2omDmaxrg0T0iVnNKRhsm7RLQf/xaUiWgx4gNrHCwWtgJkCY0IzK6QwV+cNwIDAQAB'
  COMMENT = 'MAA OS connected application service user';

-- 4. Grants — read-only, scoped
GRANT ROLE MAA_OS_READER TO USER MAA_OS_SERVICE;
GRANT USAGE ON WAREHOUSE MAA_OS_WH TO ROLE MAA_OS_READER;
GRANT IMPORTED PRIVILEGES ON DATABASE SNOWFLAKE TO ROLE MAA_OS_READER;

-- 5. Confirm
SHOW USERS LIKE 'MAA_OS_SERVICE';
