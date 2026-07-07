"""
Embedding Module — Day 3 (Sprint 3.1)
Wraps nvidia/nv-embedqa-e5-v5 (aliased here as EMBED_MODEL) for pgvector
write/search against the public.embeddings table (created in Migration Pack 1,
Day 1: id, user_id, source_table, source_id, content, embedding VECTOR(2048),
metadata, created_at).

Two entry points:
  - embed_and_store(...)   write one embedding row for a piece of content
  - semantic_search(...)   pgvector cosine search via a Postgres RPC
  - backfill_embeddings(...) batch-embed existing strategies/campaigns/
    personas/intelligence rows that predate this module
"""

from __future__ import annotations

import logging
from typing import Dict, List, Optional

import httpx

logger = logging.getLogger(__name__)

EMBED_MODEL = "nvidia/nv-embedqa-e5-v5"  # aka nv-embedqa-1b-v2 family; 2048-dim output
EMBED_BASE_URL = "https://integrate.api.nvidia.com/v1"
EMBED_TIMEOUT_SECONDS = 20
EMBED_DIM = 1024  # nv-embedqa-e5-v5 actually outputs 1024 dims, not 2048 (discovered Day 3.1 via live debug endpoint)

# Tables this module knows how to pull a "content" string from for backfill.
BACKFILL_SOURCES = {
    "strategies": ["strategy_data"],
    "campaigns": ["title", "goal"],
    "audience_personas": ["personas"],
    "intelligence": ["summary", "raw_data"],
}


async def embed_text(text: str, nvidia_api_key: str, input_type: str = "passage") -> Optional[List[float]]:
    """
    Call NVIDIA NIM's embedding endpoint. input_type is "query" for search
    queries and "passage" for content being indexed (asymmetric embedding model).
    Returns None on any failure — callers should skip gracefully, never crash
    the request that triggered the embed.
    """
    if not text or not nvidia_api_key:
        return None
    try:
        async with httpx.AsyncClient(timeout=EMBED_TIMEOUT_SECONDS) as client:
            resp = await client.post(
                f"{EMBED_BASE_URL}/embeddings",
                headers={"Authorization": f"Bearer {nvidia_api_key}"},
                json={
                    "model": EMBED_MODEL,
                    "input": [text[:8000]],
                    "input_type": input_type,
                    "encoding_format": "float",
                },
            )
            if resp.status_code != 200:
                logger.warning(f"[embeddings] NIM embed call failed: {resp.status_code} {resp.text[:200]}")
                return None
            data = resp.json()
            vec = data["data"][0]["embedding"]
            return vec
    except Exception as e:
        logger.warning(f"[embeddings] embed_text error: {e}")
        return None


async def embed_and_store(
    *,
    content: str,
    source_table: str,
    source_id: str,
    user_id: Optional[str],
    nvidia_api_key: str,
    db_insert_fn,
    metadata: Optional[Dict] = None,
) -> bool:
    """
    Embed `content` and write one row to public.embeddings.
    `db_insert_fn` is main.py's db_insert_async(table, data) — injected so this
    module has no hard dependency on the Supabase client/event loop wiring.
    """
    vector = await embed_text(content, nvidia_api_key, input_type="passage")
    if vector is None:
        return False
    try:
        await db_insert_fn("embeddings", {
            "user_id": user_id,
            "source_table": source_table,
            "source_id": source_id,
            "content": content[:4000],
            "embedding": vector,
            "metadata": metadata or {},
        })
        return True
    except Exception as e:
        logger.warning(f"[embeddings] store failed for {source_table}/{source_id}: {e}")
        return False


async def semantic_search(
    *,
    query: str,
    nvidia_api_key: str,
    sb_rest_fn,
    user_id: Optional[str] = None,
    source_table: Optional[str] = None,
    match_count: int = 8,
) -> List[Dict]:
    """
    Embed the query (input_type="query") and search public.embeddings via the
    `match_embeddings` Postgres RPC (cosine distance on the HNSW/halfvec index).
    `sb_rest_fn` is main.py's async Supabase REST helper — injected the same
    way as db_insert_fn above, so this module stays testable without a live DB.

    Returns a list of {content, source_table, source_id, metadata, similarity}.
    Falls back to an empty list (never raises) if the embed call, the RPC, or
    the underlying pgvector extension isn't available yet.
    """
    vector = await embed_text(query, nvidia_api_key, input_type="query")
    if vector is None:
        return []
    try:
        payload = {
            "query_embedding": vector,
            "match_count": match_count,
        }
        if user_id:
            payload["p_user_id"] = user_id
        if source_table:
            payload["p_source_table"] = source_table
        # sb_rest_fn is injected as an (fn_name, params) RPC caller — see
        # main.py's sb_rpc_async(fn_name, params). Day 3.1 bug fix: this used
        # to call sb_rest_fn("POST", "rpc/match_embeddings", json=payload),
        # a signature that doesn't match the injected helper, so the call
        # raised a silently-swallowed TypeError and semantic_search always
        # returned [] even with matching rows in the table.
        result = await sb_rest_fn("match_embeddings", payload)
        return result if isinstance(result, list) else (result.get("data", []) if result else [])
    except Exception as e:
        logger.info(f"[embeddings] semantic_search RPC unavailable, returning empty: {e}")
        return []


def extract_backfill_text(table: str, row: Dict) -> str:
    """Pull a reasonable text blob out of a legacy row for backfill embedding."""
    import json as _json
    fields = BACKFILL_SOURCES.get(table, [])
    parts = []
    for f in fields:
        val = row.get(f)
        if val is None:
            continue
        parts.append(val if isinstance(val, str) else _json.dumps(val)[:1500])
    return " | ".join(parts)[:4000]


async def backfill_embeddings(
    *,
    nvidia_api_key: str,
    sb_select_fn,
    db_insert_fn,
    tables: Optional[List[str]] = None,
    limit_per_table: int = 200,
) -> Dict[str, int]:
    """
    Batch-embed existing rows in strategies/campaigns/audience_personas/
    intelligence that predate the embeddings table (Day 3, plan step 3.1:
    "backfill embeddings for existing strategies/campaigns/personas/
    intelligence"). Skips rows that already have an embedding (checked via
    source_table+source_id lookup is left to the caller/RPC — this function
    is intentionally idempotent-friendly by re-embedding being harmless,
    just wasteful, so callers should run it once per environment).

    `sb_select_fn(table, limit)` -> list[dict] with at least an "id" column.
    Returns a per-table count of rows successfully embedded.
    """
    tables = tables or list(BACKFILL_SOURCES.keys())
    counts: Dict[str, int] = {}
    for table in tables:
        counts[table] = 0
        try:
            rows = await sb_select_fn(table, limit_per_table)
        except Exception as e:
            logger.warning(f"[embeddings] backfill: could not read {table}: {e}")
            continue
        for row in rows or []:
            text = extract_backfill_text(table, row)
            if not text:
                continue
            ok = await embed_and_store(
                content=text,
                source_table=table,
                source_id=row.get("id"),
                user_id=row.get("user_id"),
                nvidia_api_key=nvidia_api_key,
                db_insert_fn=db_insert_fn,
                metadata={"backfilled": True},
            )
            if ok:
                counts[table] += 1
    return counts


# ─────────────────────────────────────────────
# Reranking — nv-rerankqa (Day 3.3)
# ─────────────────────────────────────────────
RERANK_MODEL = "nvidia/rerank-qa-mistral-4b"  # corrected Day 3.3 via live debug: NIM only accepts this exact id or "nv-rerank-qa-mistral-4b:1"
RERANK_URL = "https://ai.api.nvidia.com/v1/retrieval/nvidia/reranking"


async def rerank_passages(
    *, query: str, passages: List[str], nvidia_api_key: str, top_n: int = 5,
) -> List[Dict]:
    """
    Reranks `passages` against `query` using NVIDIA's nv-rerankqa-mistral-4b-v3
    NIM. Returns a list of {index, text, score} sorted best-first, truncated to
    top_n. Falls back to original order (score=None) on any failure — never
    raises, so callers can always render *something*.
    """
    if not passages:
        return []
    if not nvidia_api_key:
        return [{"index": i, "text": p, "score": None} for i, p in enumerate(passages[:top_n])]
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.post(
                RERANK_URL,
                headers={"Authorization": f"Bearer {nvidia_api_key}"},
                json={
                    "model": RERANK_MODEL,
                    "query": {"text": query},
                    "passages": [{"text": p[:2000]} for p in passages],
                },
            )
            if resp.status_code != 200:
                logger.warning(f"[rerank] NIM rerank failed: {resp.status_code} {resp.text[:200]}")
                return [{"index": i, "text": p, "score": None} for i, p in enumerate(passages[:top_n])]
            data = resp.json()
            rankings = data.get("rankings", [])
            out = []
            for r in rankings[:top_n]:
                idx = r.get("index", 0)
                if 0 <= idx < len(passages):
                    out.append({"index": idx, "text": passages[idx], "score": r.get("logit")})
            return out or [{"index": i, "text": p, "score": None} for i, p in enumerate(passages[:top_n])]
    except Exception as e:
        logger.warning(f"[rerank] error, falling back to original order: {e}")
        return [{"index": i, "text": p, "score": None} for i, p in enumerate(passages[:top_n])]
