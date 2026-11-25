"""The job queue as the worker sees it: three database functions over Supabase REST.

See migrations/ordi_001_jobs_results.sql.
"""
from __future__ import annotations

from typing import Any, Optional

import httpx


class QueueError(RuntimeError):
    """A queue call failed. The message never includes the credential or the response body."""


class SupabaseQueue:
    def __init__(self, url: str, service_key: str, timeout: float = 30.0,
                 transport: Optional[httpx.BaseTransport] = None):
        if not url or not service_key:
            raise ValueError("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must both be set")
        self._client = httpx.Client(
            base_url=f"{url.rstrip('/')}/rest/v1/",
            headers={"apikey": service_key, "Authorization": f"Bearer {service_key}"},
            timeout=timeout, transport=transport)

    def _call(self, function: str, arguments: dict[str, Any]) -> list[dict[str, Any]]:
        try:
            response = self._client.post(f"rpc/{function}", json=arguments)
            response.raise_for_status()
            return response.json()
        except httpx.HTTPStatusError as error:
            raise QueueError(f"{function} failed with HTTP {error.response.status_code}") from None
        except (httpx.HTTPError, ValueError) as error:
            raise QueueError(f"{function} failed: {type(error).__name__}") from None

    def claim(self, worker_id: str, lease_seconds: int) -> Optional[dict[str, Any]]:
        rows = self._call("ordi_claim_job", {"p_worker_id": worker_id, "p_lease_seconds": lease_seconds})
        return rows[0] if rows else None

    def finish(self, job_id: str, worker_id: str, status: str, result: Optional[dict[str, Any]],
               error: Optional[str]) -> bool:
        """False when this worker no longer holds the job."""
        return bool(self._call("ordi_finish_job", {
            "p_job_id": job_id, "p_worker_id": worker_id, "p_status": status,
            "p_result": result, "p_error": error}))

    def release(self, job_id: str, worker_id: str, error: str) -> bool:
        """Report an infrastructure failure: the database re-queues the job once, then fails it."""
        return bool(self._call("ordi_release_job", {
            "p_job_id": job_id, "p_worker_id": worker_id, "p_error": error}))
