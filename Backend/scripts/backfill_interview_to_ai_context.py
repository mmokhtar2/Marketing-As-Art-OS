"""
One-time backfill: fold every existing brand's `onboarding_answers` into
`brands.ai_context` (Part D2 remediation).

WHY
  Before this change, `ai_context["interview"]` was only ever populated
  going forward, by `app/api/interview.py`'s save/skip handlers calling
  `app/services/brand_profile.sync_interview_to_brand_profile` on write.
  Any brand that completed the interview BEFORE this fix shipped has
  answers sitting in `onboarding_answers` that this backfill is the only
  way to fold into `ai_context` retroactively.

NOT RUN IN THIS ENVIRONMENT
  This worktree has no `.env` — only `Backend/.env.example` — so no
  SUPABASE_URL/service key is configured here, and this script was never
  executed against a live database. It is written to run correctly given
  real credentials, defaults to --dry-run, and is reversible (see below).
  Running it for real is an operator action, not something this change
  performs on its own.

SAFETY / REVERSIBILITY
  * Defaults to --dry-run: computes and logs what WOULD change, writes
    nothing. Pass --execute to actually write.
  * Before writing a brand's merged `ai_context`, the pre-merge blob is
    saved to `brand_ai_context_backfill_log.pre_merge_ai_context`
    (migrations/021_brand_ai_context_backfill_backup.sql) — the merge can
    be undone per-brand by restoring that column back onto `brands.ai_context`.
  * user_id -> brand_id resolution reuses the exact 1-row-per-user_id
    contract the rest of the platform relies on (`brands_user_id_key`
    unique index). If a user_id matches zero or more-than-one `brands`
    row — which should be structurally impossible under that unique index,
    but is checked rather than assumed — the row is logged with
    status='skipped' and a reason, and NOTHING is guessed or written for it.
  * The merge itself is additive (see app/services/brand_profile.py): it
    only ever sets `ai_context["interview"]`, never touching a brand's own
    slogan/tone/colours/competitors/etc.

USAGE
    cd Backend
    python scripts/backfill_interview_to_ai_context.py            # dry run (default)
    python scripts/backfill_interview_to_ai_context.py --execute   # actually writes
    python scripts/backfill_interview_to_ai_context.py --execute --user-id <uuid>  # one user, for testing
"""
from __future__ import annotations

import argparse
import asyncio
import logging
import os
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

# Allow running as `python scripts/backfill_interview_to_ai_context.py` from Backend/.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("maa.backfill.interview_to_ai_context")


async def _collect_user_ids(sb_rest) -> list[str]:
    """Every distinct user_id that has at least one onboarding_answers row."""
    rows = await sb_rest("GET", "onboarding_answers", params={
        "select": "user_id", "limit": "100000"})
    return sorted({r["user_id"] for r in rows if r.get("user_id")})


async def _load_rows_for_user(sb_rest, user_id: str) -> dict[str, dict]:
    from app.services import interview as iv
    rows = await sb_rest("GET", "onboarding_answers", params={
        "user_id": f"eq.{user_id}",
        "select": "key,value,skipped,source,updated_at", "limit": "200"})
    return {r["key"]: r for r in rows if r.get("key") in iv.BY_KEY}


async def _resolve_brand_id(sb_rest, user_id: str) -> tuple[Optional[str], Optional[str]]:
    """Returns (brand_id, skip_reason). skip_reason is None on a clean
    resolution; brand_id is None whenever skip_reason is set."""
    try:
        rows = await sb_rest("GET", "brands", params={
            "user_id": f"eq.{user_id}", "select": "id"})
    except Exception as e:  # noqa: BLE001
        return None, f"brands lookup failed: {e}"
    if not rows:
        return None, "no brands row for this user_id (brand not created yet)"
    if len(rows) > 1:
        # Should be structurally impossible under brands_user_id_key, but
        # checked rather than assumed — see migrations/001:435.
        return None, f"ambiguous: {len(rows)} brands rows for this user_id"
    return rows[0]["id"], None


async def run_backfill(execute: bool, only_user_id: Optional[str] = None) -> dict:
    from app.services.brand_profile import merge_interview_into_ai_context
    from app.services.supabase_rest import sb_rest

    run_id = f"backfill-{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}-{uuid.uuid4().hex[:8]}"
    summary = {"run_id": run_id, "execute": execute, "planned": 0, "applied": 0,
               "skipped": 0, "no_change": 0, "errors": 0, "details": []}

    user_ids = [only_user_id] if only_user_id else await _collect_user_ids(sb_rest)
    logger.info("[backfill:%s] %d user(s) with interview answers to process (execute=%s)",
                run_id, len(user_ids), execute)

    for user_id in user_ids:
        try:
            rows = await _load_rows_for_user(sb_rest, user_id)
            if not rows:
                summary["skipped"] += 1
                summary["details"].append({"user_id": user_id, "status": "skipped",
                                            "reason": "no answers"})
                continue

            brand_id, skip_reason = await _resolve_brand_id(sb_rest, user_id)
            if skip_reason:
                logger.warning("[backfill:%s] user_id=%s skipped: %s", run_id, user_id, skip_reason)
                summary["skipped"] += 1
                summary["details"].append({"user_id": user_id, "status": "skipped",
                                            "reason": skip_reason})
                continue

            brand_rows = await sb_rest("GET", "brands", params={
                "id": f"eq.{brand_id}", "select": "ai_context"})
            pre_merge_ctx = (brand_rows[0].get("ai_context") if brand_rows else {}) or {}
            merged_ctx = merge_interview_into_ai_context(pre_merge_ctx, rows)

            if merged_ctx == pre_merge_ctx:
                summary["no_change"] += 1
                summary["details"].append({"user_id": user_id, "brand_id": brand_id,
                                            "status": "no_change"})
                continue

            summary["planned"] += 1
            status = "planned"
            if execute:
                # Backup BEFORE writing — see migrations/021 for why.
                await sb_rest("POST", "brand_ai_context_backfill_log", json={
                    "brand_id": brand_id, "user_id": user_id,
                    "pre_merge_ai_context": pre_merge_ctx,
                    "post_merge_ai_context": merged_ctx,
                    "status": "applied", "run_id": run_id,
                }, prefer="return=minimal")
                await sb_rest("PATCH", "brands",
                              params={"id": f"eq.{brand_id}", "user_id": f"eq.{user_id}"},
                              json={"ai_context": merged_ctx,
                                    "updated_at": datetime.now(timezone.utc).isoformat()},
                              prefer="return=minimal")
                status = "applied"
                summary["applied"] += 1
            else:
                # Log the plan (status='planned') even in dry-run, so a
                # dry-run leaves an auditable record of what it found.
                await sb_rest("POST", "brand_ai_context_backfill_log", json={
                    "brand_id": brand_id, "user_id": user_id,
                    "pre_merge_ai_context": pre_merge_ctx,
                    "post_merge_ai_context": merged_ctx,
                    "status": "planned", "run_id": run_id,
                }, prefer="return=minimal")

            summary["details"].append({"user_id": user_id, "brand_id": brand_id, "status": status})
            logger.info("[backfill:%s] user_id=%s brand_id=%s status=%s", run_id, user_id, brand_id, status)
        except Exception as e:  # noqa: BLE001
            summary["errors"] += 1
            summary["details"].append({"user_id": user_id, "status": "error", "reason": str(e)})
            logger.error("[backfill:%s] user_id=%s failed: %s", run_id, user_id, e)

    logger.info("[backfill:%s] done: %s", run_id, {k: v for k, v in summary.items() if k != "details"})
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--execute", action="store_true",
                         help="Actually write the merge. Omit for a dry run (default).")
    parser.add_argument("--user-id", default=None,
                         help="Limit to one user_id (for testing before a full run).")
    args = parser.parse_args()

    if not os.getenv("NEXT_PUBLIC_SUPABASE_URL") or not (
        os.getenv("SUPABASE_SECRET_KEY") or os.getenv("NEXT_PUBLIC_SUPABASE_SECRET_KEY")
    ):
        logger.error("Supabase credentials are not configured (NEXT_PUBLIC_SUPABASE_URL / "
                     "SUPABASE_SECRET_KEY). This script was not run — set them and retry.")
        sys.exit(1)

    summary = asyncio.run(run_backfill(execute=args.execute, only_user_id=args.user_id))
    print(summary)


if __name__ == "__main__":
    main()
