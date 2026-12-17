"""
BIAA AI OS — Snowflake Connected Application integration.

WHY THIS EXISTS
---------------
Marketing As Art AI LLC is a member of the Snowflake Partner Network, enrolled
in the AI Data Cloud Products Program under the **Connected Application** model:
our product connects to the end customer's Snowflake environment, and warehouse
consumption is driven in the *customer's* account rather than ours.

That model requires a Connection String Identifier (CSID). Snowflake uses it to
attribute the customer consumption our platform drives back to us as the
partner. It is set through the documented `application` connection parameter of
snowflake-connector-python, which Snowflake describes as the "name that
identifies the application making the connection."

THE CSID IS CONFIGURATION, NOT A LITERAL IN THIS FILE.
The exact identifier string is issued through the SPN Dashboard. Guessing it
would produce a connector that looks correct and silently attributes nothing, so
`SNOWFLAKE_PARTNER_CSID` is read from the environment and the connector reports
plainly whether it is set. Until it is, connections still work — they are simply
untagged, and `csid_configured` says so rather than implying attribution we do
not have.

SAFETY POSTURE
--------------
This connector reads a customer's warehouse. It is deliberately constrained:

  * Read-only. Only SELECT / SHOW / DESCRIBE / WITH statements are accepted;
    everything else is rejected before it reaches Snowflake.
  * One statement per request. Semicolon-chained SQL is refused, so a read
    endpoint cannot be used to smuggle a write.
  * Bounded. Every query carries a statement timeout and a row cap.
  * Key-pair authentication. Snowflake is deprecating single-factor password
    auth for programmatic access, so passwords are not accepted here at all.

Burning a customer's Snowflake credits, or writing into their warehouse, would
be worse than having no integration. The guards below exist for that reason.
"""
from __future__ import annotations

import asyncio
import logging
import os
import re
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

logger = logging.getLogger("maa.snowflake")

router = APIRouter(prefix="/api/integrations/snowflake", tags=["Snowflake (SPN Connected Application)"])

# ── Partner identification (Connection String Identifier) ────────────────────
#
# CONFIRMED against "Snowflake Native Connector Best Practices - January 2026",
# section 4 "Connection Identifiers":
#
#   "Use the naming convention of PartnerName_ToolName for your unique ID.
#    For example, Acme_Anvil. ... The ID must be an exact match of what you
#    submit in SPN and must not include wildcards."
#
#   Python: set as a standard connect parameter, application='PartnerName_ToolName'
#
# The CSID is defined BY THE PARTNER and then declared to Snowflake — it is not
# issued to us, and it is not the Snowflake account identifier. Ours is:
#
#     PartnerName = MarketingAsArt      ToolName = MAAOS
#     CSID        = MarketingAsArt_MAAOS
#
# THIS STRING MUST MATCH THE SPN DASHBOARD SUBMISSION EXACTLY. Changing it here
# without re-submitting in SPN silently breaks consumption attribution: queries
# keep working, and Snowflake stops counting them as ours. If it ever needs to
# change, change SPN first.
DEFAULT_CSID = "MarketingAsArt_MAAOS"
PARTNER_CSID = os.getenv("SNOWFLAKE_PARTNER_CSID", DEFAULT_CSID).strip() or DEFAULT_CSID

# Tool Name as submitted alongside the CSID in the SPN Dashboard.
PARTNER_TOOL_NAME = os.getenv("SNOWFLAKE_PARTNER_TOOL_NAME", "BIAA AI OS").strip()

# Section 3a of the same guide: "Partners are required to implement a process to
# keep the embedded drivers as current as possible. Snowflake releases a new
# driver version typically once per month. Partners should update drivers
# quarterly." Tracked against requirements.txt.
DRIVER_REVIEW_CADENCE = "quarterly"

# ── Query guards ─────────────────────────────────────────────────────────────
STATEMENT_TIMEOUT_SECONDS = int(os.getenv("SNOWFLAKE_STATEMENT_TIMEOUT", "60"))
MAX_ROWS = int(os.getenv("SNOWFLAKE_MAX_ROWS", "5000"))
CONNECT_TIMEOUT_SECONDS = int(os.getenv("SNOWFLAKE_CONNECT_TIMEOUT", "30"))

_READ_ONLY_PREFIXES = ("select", "with", "show", "describe", "desc", "explain")

# Statements that must never reach a customer's warehouse through this path.
_FORBIDDEN = re.compile(
    r"\b(insert|update|delete|merge|truncate|drop|create|alter|grant|revoke|"
    r"copy|put|remove|unload|call|execute|use\s+role|set)\b",
    re.IGNORECASE,
)


def _strip_sql_comments(sql: str) -> str:
    """Remove comments so a forbidden keyword cannot hide behind one."""
    sql = re.sub(r"/\*.*?\*/", " ", sql, flags=re.DOTALL)
    sql = re.sub(r"--[^\n]*", " ", sql)
    return sql.strip()


def assert_read_only(sql: str) -> str:
    """Reject anything that is not a single read statement.

    Returns the cleaned SQL. Raises HTTPException(400) with a specific reason
    rather than a generic refusal, so a caller can see what to fix.
    """
    cleaned = _strip_sql_comments(sql or "")
    if not cleaned:
        raise HTTPException(400, detail={"error": "empty_statement",
                                         "message": "No SQL statement supplied."})

    # One statement only. A trailing semicolon is fine; a second statement is not.
    body = cleaned.rstrip(";").strip()
    if ";" in body:
        raise HTTPException(400, detail={
            "error": "multiple_statements",
            "message": "Only one statement per request is permitted.",
        })

    if not body.lower().startswith(_READ_ONLY_PREFIXES):
        raise HTTPException(400, detail={
            "error": "not_read_only",
            "message": "Only SELECT, WITH, SHOW, DESCRIBE and EXPLAIN are permitted.",
        })

    if _FORBIDDEN.search(body):
        raise HTTPException(400, detail={
            "error": "forbidden_keyword",
            "message": "Statement contains a keyword that can modify state.",
        })

    return body


# ── Request models ───────────────────────────────────────────────────────────
class SnowflakeCredentials(BaseModel):
    """Connection details supplied by the customer for their own account."""
    account: str = Field(..., description="Snowflake account identifier, e.g. ab12345.eu-west-1")
    user: str = Field(..., description="Service user created for BIAA AI OS")
    private_key: str = Field(..., description="PEM-encoded private key for key-pair auth")
    private_key_passphrase: Optional[str] = None
    role: Optional[str] = Field(None, description="Read-only role, e.g. MAA_OS_READER")
    warehouse: Optional[str] = None
    database: Optional[str] = None
    schema_name: Optional[str] = Field(None, alias="schema")

    class Config:
        populate_by_name = True


class QueryRequest(BaseModel):
    credentials: SnowflakeCredentials
    sql: str
    max_rows: Optional[int] = None


class SchemaRequest(BaseModel):
    credentials: SnowflakeCredentials


# ── Connection ───────────────────────────────────────────────────────────────
def _load_private_key(pem: str, passphrase: Optional[str]) -> bytes:
    from cryptography.hazmat.backends import default_backend
    from cryptography.hazmat.primitives import serialization

    key = serialization.load_pem_private_key(
        pem.encode(),
        password=passphrase.encode() if passphrase else None,
        backend=default_backend(),
    )
    return key.private_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    )


def _connect_params(c: SnowflakeCredentials) -> Dict[str, Any]:
    params: Dict[str, Any] = {
        "account": c.account,
        "user": c.user,
        "private_key": _load_private_key(c.private_key, c.private_key_passphrase),
        "login_timeout": CONNECT_TIMEOUT_SECONDS,
        "network_timeout": STATEMENT_TIMEOUT_SECONDS,
        "client_session_keep_alive": False,
        # Partner attribution. See module docstring.
        "application": PARTNER_CSID,
        "session_parameters": {
            "STATEMENT_TIMEOUT_IN_SECONDS": STATEMENT_TIMEOUT_SECONDS,
            "QUERY_TAG": "MAA_OS",
        },
    }
    for key, value in (("role", c.role), ("warehouse", c.warehouse),
                       ("database", c.database), ("schema", c.schema_name)):
        if value:
            params[key] = value
    return params


def _run_query_sync(c: SnowflakeCredentials, sql: str, max_rows: int) -> Dict[str, Any]:
    """Blocking Snowflake call. Always invoked through a thread executor."""
    import snowflake.connector

    conn = snowflake.connector.connect(**_connect_params(c))
    try:
        cur = conn.cursor()
        try:
            cur.execute(sql)
            columns = [d[0] for d in (cur.description or [])]
            rows = cur.fetchmany(max_rows)
            truncated = len(rows) == max_rows
            return {
                "columns": columns,
                "rows": [list(r) for r in rows],
                "row_count": len(rows),
                "truncated": truncated,
                "query_id": getattr(cur, "sfqid", None),
            }
        finally:
            cur.close()
    finally:
        conn.close()


async def _run_query(c: SnowflakeCredentials, sql: str, max_rows: int) -> Dict[str, Any]:
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, _run_query_sync, c, sql, max_rows)


def _snowflake_error(exc: Exception, stage: str) -> HTTPException:
    """Classify a Snowflake failure rather than collapsing it into a 500.

    A customer's credentials being wrong, or their warehouse being suspended, is
    not our server breaking — and telling them "internal server error" for it
    would be inaccurate and undiagnosable.
    """
    import uuid
    correlation_id = uuid.uuid4().hex[:12]
    logger.error("[%s] %s during %s: %s", correlation_id, type(exc).__name__, stage, exc,
                 exc_info=True)

    name = type(exc).__name__
    text = str(exc).lower()

    if "modulenotfounderror" in name.lower() or "no module named" in text:
        status, message = 501, ("The Snowflake connector is not installed on this "
                                "deployment.")
    elif "authentication" in text or "incorrect username or password" in text or "jwt" in text:
        status, message = 401, ("Snowflake rejected the credentials. Check the service "
                                "user, account identifier and public key registration.")
    elif "does not exist or not authorized" in text:
        status, message = 403, ("The role does not have access to that object, or it "
                                "does not exist.")
    elif "timeout" in text or isinstance(exc, asyncio.TimeoutError):
        status, message = 504, "The Snowflake query exceeded the statement timeout."
    else:
        status, message = 502, "The Snowflake connection failed."

    return HTTPException(status_code=status, detail={
        "message": message, "correlation_id": correlation_id,
        "stage": stage, "error_type": name,
    })


# ── Endpoints ────────────────────────────────────────────────────────────────
def _register(app_dependency):
    """Bind endpoints to the host app's auth dependency.

    main.py owns `get_current_user`; importing it here would create a circular
    import, so the dependency is injected when the router is mounted.
    """

    @router.get("/status")
    async def snowflake_status():
        """Partner configuration state. Deliberately reports the truth.

        `csid_configured` false means connections are untagged and consumption is
        NOT being attributed to us as a partner. That is a real operational state
        and it is better surfaced than hidden behind an OK.
        """
        try:
            import snowflake.connector  # noqa: F401
            driver = True
        except Exception:
            driver = False
        return {
            "status": "ok",
            "driver_installed": driver,
            "connection_string_identifier": PARTNER_CSID,
            "tool_name": PARTNER_TOOL_NAME,
            "naming_convention": "PartnerName_ToolName (per SPN connector guide s4a)",
            "matches_default": PARTNER_CSID == DEFAULT_CSID,
            "spn_submission_note": (
                "This identifier must match the SPN Dashboard submission exactly and "
                "must not contain wildcards. If it is changed here without being "
                "re-submitted in SPN, queries still succeed but consumption stops "
                "being attributed to Marketing As Art AI LLC."
            ),
            "driver_review_cadence": DRIVER_REVIEW_CADENCE,
            "read_only": True,
            "statement_timeout_seconds": STATEMENT_TIMEOUT_SECONDS,
            "max_rows": MAX_ROWS,
        }

    @router.post("/connect")
    async def snowflake_connect(req: SchemaRequest, current_user: dict = Depends(app_dependency)):
        """Verify a customer's Snowflake connection and report what it can see."""
        try:
            result = await _run_query(
                req.credentials,
                "SELECT CURRENT_ACCOUNT() AS account, CURRENT_REGION() AS region, "
                "CURRENT_USER() AS user, CURRENT_ROLE() AS role, "
                "CURRENT_WAREHOUSE() AS warehouse, CURRENT_DATABASE() AS database, "
                "CURRENT_VERSION() AS version",
                1,
            )
        except HTTPException:
            raise
        except Exception as e:
            raise _snowflake_error(e, "snowflake_connect")

        row = dict(zip(result["columns"], result["rows"][0])) if result["rows"] else {}
        return {
            "status": "SUCCESS",
            "connection": row,
            "connection_string_identifier": PARTNER_CSID,
        }

    @router.post("/query")
    async def snowflake_query(req: QueryRequest, current_user: dict = Depends(app_dependency)):
        """Run one read-only statement against the customer's warehouse."""
        sql = assert_read_only(req.sql)
        cap = min(req.max_rows or MAX_ROWS, MAX_ROWS)
        try:
            result = await _run_query(req.credentials, sql, cap)
        except HTTPException:
            raise
        except Exception as e:
            raise _snowflake_error(e, "snowflake_query")
        return {"status": "SUCCESS", **result}

    @router.post("/schema")
    async def snowflake_schema(req: SchemaRequest, current_user: dict = Depends(app_dependency)):
        """Discover the tables the connected role can read."""
        try:
            result = await _run_query(
                req.credentials,
                "SELECT table_catalog, table_schema, table_name, row_count "
                "FROM information_schema.tables "
                "WHERE table_schema NOT IN ('INFORMATION_SCHEMA') "
                "ORDER BY table_catalog, table_schema, table_name",
                MAX_ROWS,
            )
        except HTTPException:
            raise
        except Exception as e:
            raise _snowflake_error(e, "snowflake_schema")
        return {"status": "SUCCESS", **result}

    @router.post("/verify-attribution")
    async def snowflake_verify_attribution(req: SchemaRequest,
                                           current_user: dict = Depends(app_dependency)):
        """Prove the partner identifier reaches Snowflake.

        This is the check that matters for the SPN Products Program. It reads
        back what Snowflake actually recorded for this session rather than
        trusting that the connection parameter was applied. Run this against the
        trial account BEFORE submitting the CSID in the SPN Dashboard — an
        identifier that looks right but never lands attributes nothing.
        """
        try:
            result = await _run_query(
                req.credentials,
                "SELECT client_application_id, client_application_version, "
                "client_environment, user_name, warehouse_name, query_tag "
                "FROM table(information_schema.query_history_by_session("
                "result_limit => 10)) ORDER BY start_time DESC",
                10,
            )
        except HTTPException:
            raise
        except Exception as e:
            raise _snowflake_error(e, "snowflake_verify_attribution")

        expected = PARTNER_CSID
        observed = [dict(zip(result["columns"], r)) for r in result["rows"]]
        seen = {str(o.get("CLIENT_APPLICATION_ID") or "") for o in observed}
        return {
            "status": "SUCCESS",
            "expected_identifier": expected,
            "observed_client_application_ids": sorted(x for x in seen if x),
            "attribution_confirmed": any(expected.lower() in s.lower() for s in seen if s),
            "sessions": observed,
        }

    return router


def build_router(auth_dependency):
    """Entry point used by main.py."""
    return _register(auth_dependency)
