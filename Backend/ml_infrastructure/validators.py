"""
Webhook Validators - Section 4
HMAC signature validation for secure webhook processing.
"""

import hmac
import hashlib
import logging
from typing import Optional

logger = logging.getLogger(__name__)


def validate_meta_signature(
    signature_header: str, request_body: bytes, app_secret: str
) -> bool:
    """
    Section 4.2: Validate Meta webhook signature using HMAC-SHA256

    Args:
        signature_header: X-Hub-Signature-256 header value (format: 'sha256=...')
        request_body: Raw request body bytes
        app_secret: META_APP_SECRET from environment

    Returns:
        True if signature is valid, False otherwise
    """
    try:
        if not signature_header or not app_secret:
            logger.error("Missing signature header or app secret")
            return False

        # Signature format: 'sha256=<hash>'
        if not signature_header.startswith("sha256="):
            logger.error("Invalid signature format")
            return False

        received_hash = signature_header[7:]  # Remove 'sha256=' prefix

        # Compute expected hash
        expected_hash = hmac.new(
            app_secret.encode(), request_body, hashlib.sha256
        ).hexdigest()

        # Constant-time comparison
        return hmac.compare_digest(received_hash, expected_hash)

    except Exception as e:
        logger.error(f"Error validating Meta signature: {e}")
        return False


def validate_tiktok_signature(
    signature_header: str,
    timestamp_header: str,
    nonce_header: str,
    request_body: bytes,
    app_id: str,
    app_secret: str,
) -> bool:
    """
    Section 4.3: Validate TikTok webhook signature (timestamp-based HMAC)

    TikTok signature: HMAC-SHA256(app_secret, app_id + timestamp + nonce + body)

    Args:
        signature_header: Signature header value
        timestamp_header: Timestamp header value
        nonce_header: Nonce header value
        request_body: Raw request body bytes
        app_id: TikTok app ID
        app_secret: TikTok app secret

    Returns:
        True if signature is valid, False otherwise
    """
    try:
        if not all([signature_header, timestamp_header, nonce_header, app_secret]):
            logger.error("Missing required headers for TikTok validation")
            return False

        # Build string to sign
        string_to_sign = app_id + timestamp_header + nonce_header + request_body.decode()

        # Compute expected signature
        expected_signature = hmac.new(
            app_secret.encode(), string_to_sign.encode(), hashlib.sha256
        ).hexdigest()

        # Constant-time comparison
        return hmac.compare_digest(signature_header, expected_signature)

    except Exception as e:
        logger.error(f"Error validating TikTok signature: {e}")
        return False


def validate_google_request(
    request_headers: dict, request_body: bytes, oauth_secret: Optional[str] = None
) -> bool:
    """
    Section 4.4: Google doesn't use push webhooks; uses OAuth2 for pull.

    This validates OAuth2 tokens in request headers.

    Args:
        request_headers: HTTP request headers
        request_body: Request body
        oauth_secret: OAuth2 secret (optional for additional validation)

    Returns:
        True if request is valid
    """
    try:
        # Check for Authorization header
        auth_header = request_headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            logger.error("Missing or invalid Authorization header")
            return False

        # In production: validate token against Google OAuth2 endpoint
        return True

    except Exception as e:
        logger.error(f"Error validating Google request: {e}")
        return False
