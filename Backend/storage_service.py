"""
MAA OS — Supabase Storage Service (Task 4)
==========================================
Replaces GCP Cloud Storage with Supabase Storage (free tier: 1 GB).
Bucket: maa-assets

Usage:
    from storage_service import StorageService
    storage = StorageService()
    url = await storage.upload("folder/file.png", file_bytes, "image/png")
    await storage.delete("folder/file.png")
    url = storage.get_public_url("folder/file.png")

Supabase Storage REST API docs:
    https://supabase.com/docs/guides/storage
"""

import os
import asyncio
import logging
from typing import Optional
from concurrent.futures import ThreadPoolExecutor

import httpx

logger = logging.getLogger(__name__)

SUPABASE_URL = os.getenv("NEXT_PUBLIC_SUPABASE_URL", "https://ftqbsvzwcwnvonyobgmn.supabase.co")
SUPABASE_SERVICE_KEY = os.getenv(
    "NEXT_PUBLIC_SUPABASE_SECRET_KEY",
    os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
)
STORAGE_BUCKET = "maa-assets"

_executor = ThreadPoolExecutor(max_workers=4)


class StorageService:
    """
    Wrapper around Supabase Storage REST API for upload, download, and delete.

    NOTE: Supabase Storage is free up to 1 GB total storage and 2 GB egress/month.
    No billing required — uses the project's anon/service key for auth.

    TO SET UP THE BUCKET (one-time):
    1. Go to Supabase dashboard → Storage → New bucket
    2. Name: maa-assets
    3. Public: Yes (so frontend can render images without auth)
    4. File size limit: 50 MB
    """

    def __init__(self):
        self.base_url = f"{SUPABASE_URL}/storage/v1"
        self.headers = {
            "apikey": SUPABASE_SERVICE_KEY,
            "Authorization": f"Bearer {SUPABASE_SERVICE_KEY}",
        }
        self.bucket = STORAGE_BUCKET

    # ── Upload ────────────────────────────────────────────────────────────────

    async def upload(
        self,
        path: str,
        file_bytes: bytes,
        content_type: str = "application/octet-stream",
        upsert: bool = True,
    ) -> str:
        """
        Upload a file to Supabase Storage and return its public URL.

        Args:
            path:         Storage path, e.g. "brand-assets/logo.png"
            file_bytes:   Raw file bytes
            content_type: MIME type, e.g. "image/png"
            upsert:       Overwrite if file already exists (default True)

        Returns:
            Public URL of the uploaded file
        """
        upload_headers = {
            **self.headers,
            "Content-Type": content_type,
            "x-upsert": "true" if upsert else "false",
        }
        url = f"{self.base_url}/object/{self.bucket}/{path}"

        async with httpx.AsyncClient(timeout=60) as client:
            resp = await client.post(url, headers=upload_headers, content=file_bytes)
            if resp.status_code not in (200, 201):
                logger.error(f"[Storage] Upload failed ({resp.status_code}): {resp.text[:300]}")
                raise RuntimeError(f"Supabase Storage upload failed: {resp.status_code} — {resp.text[:200]}")

        logger.info(f"[Storage] Uploaded {path} ({len(file_bytes)} bytes)")
        return self.get_public_url(path)

    # ── Download ──────────────────────────────────────────────────────────────

    async def download(self, path: str) -> bytes:
        """Download a file from Supabase Storage and return raw bytes."""
        url = f"{self.base_url}/object/{self.bucket}/{path}"
        async with httpx.AsyncClient(timeout=60) as client:
            resp = await client.get(url, headers=self.headers)
            if resp.status_code != 200:
                raise RuntimeError(f"Supabase Storage download failed: {resp.status_code}")
        return resp.content

    # ── Delete ────────────────────────────────────────────────────────────────

    async def delete(self, path: str) -> bool:
        """Delete a file from Supabase Storage. Returns True if successful."""
        url = f"{self.base_url}/object/{self.bucket}"
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.delete(
                url,
                headers={**self.headers, "Content-Type": "application/json"},
                json={"prefixes": [path]},
            )
            success = resp.status_code in (200, 204)
            if not success:
                logger.warning(f"[Storage] Delete failed ({resp.status_code}): {resp.text[:200]}")
            return success

    # ── Public URL ────────────────────────────────────────────────────────────

    def get_public_url(self, path: str) -> str:
        """Return the public CDN URL for a file in the bucket (no auth required)."""
        return f"{SUPABASE_URL}/storage/v1/object/public/{self.bucket}/{path}"

    # ── List ──────────────────────────────────────────────────────────────────

    async def list_files(self, folder: str = "", limit: int = 100) -> list:
        """List files in a folder. Returns list of file metadata dicts."""
        url = f"{self.base_url}/object/list/{self.bucket}"
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(
                url,
                headers={**self.headers, "Content-Type": "application/json"},
                json={"prefix": folder, "limit": limit, "offset": 0},
            )
            if resp.status_code != 200:
                return []
        return resp.json() or []

    # ── Signed URL (for private files) ───────────────────────────────────────

    async def get_signed_url(self, path: str, expires_in: int = 3600) -> str:
        """Generate a signed (temporary) URL for a private file."""
        url = f"{self.base_url}/object/sign/{self.bucket}/{path}"
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(
                url,
                headers={**self.headers, "Content-Type": "application/json"},
                json={"expiresIn": expires_in},
            )
            if resp.status_code != 200:
                raise RuntimeError(f"Signed URL failed: {resp.status_code}")
        data = resp.json()
        return f"{SUPABASE_URL}/storage/v1{data.get('signedURL', '')}"


# ── Singleton for import convenience ─────────────────────────────────────────
storage_service = StorageService()
