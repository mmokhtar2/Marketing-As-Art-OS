"""Refresh the business-email domain lists without a code change (PLAN.md W2.3).

Pulls two maintained public lists at a PINNED commit and merges them into
app/data/*.json. Seed entries are never dropped. Run from Backend/:

    python scripts/update_email_domain_lists.py --free-ref <commit-sha> --disposable-ref <commit-sha>

Upstreams:
  free:        github.com/Kikobeats/free-email-domains            (domains.json)
  disposable:  github.com/disposable-email-domains/disposable-email-domains (disposable_email_blocklist.conf)

A commit SHA is required (no floating branch), so a refresh is reviewable and
repeatable. The fetched text is treated as data: only syntactically valid
domain names are kept.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
from pathlib import Path

import httpx

DATA = Path(__file__).resolve().parents[1] / "app" / "data"
DOMAIN = re.compile(r"^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$")
SHA = re.compile(r"^[0-9a-f]{7,40}$")
SOURCES = {
    "free_email_domains.json": ("https://raw.githubusercontent.com/Kikobeats/free-email-domains/{ref}/domains.json", "json"),
    "disposable_email_domains.json": (
        "https://raw.githubusercontent.com/disposable-email-domains/disposable-email-domains/{ref}/"
        "disposable_email_blocklist.conf", "lines"),
}


def fetch(url: str, kind: str) -> set[str]:
    r = httpx.get(url, timeout=60, follow_redirects=True)
    r.raise_for_status()
    items = json.loads(r.text) if kind == "json" else r.text.splitlines()
    return {d.strip().lower() for d in items if isinstance(d, str) and DOMAIN.match(d.strip().lower())}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--free-ref", required=True)
    ap.add_argument("--disposable-ref", required=True)
    args = ap.parse_args()
    refs = {"free_email_domains.json": args.free_ref, "disposable_email_domains.json": args.disposable_ref}
    for name, (url, kind) in SOURCES.items():
        ref = refs[name]
        if not SHA.match(ref):
            raise SystemExit(f"{name}: --ref must be a commit SHA, got {ref!r}")
        path = DATA / name
        current = json.loads(path.read_text(encoding="utf-8"))
        merged = sorted(set(current.get("domains", [])) | fetch(url.format(ref=ref), kind))
        current.update(source=url.format(ref=ref), pinned_ref=ref, updated=dt.date.today().isoformat(),
                       count=len(merged), domains=merged)
        path.write_text(json.dumps(current, indent=1) + "\n", encoding="utf-8")
        print(f"{name}: {len(merged)} domains (pinned {ref})")


if __name__ == "__main__":
    main()
