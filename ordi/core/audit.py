"""What lets a result be traced back to its input."""
from __future__ import annotations

import hashlib
import json
from typing import Any


def dataset_hash(rows: list[dict[str, Any]]) -> str:
    """SHA-256 of the rows in order. Key order inside a row does not matter."""
    canonical = json.dumps(rows, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()
