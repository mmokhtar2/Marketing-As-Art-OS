"""Ledger arithmetic and WCAG contrast, recomputed independently of the app."""
from __future__ import annotations

AED_PER_USD = 3.6725


def close(a, b, tol=0.01):
    return abs(float(a) - float(b)) <= tol * max(1.0, abs(float(b)))


def sums_to(parts, total, tol=0.005):
    return close(sum(float(p) for p in parts), total, tol)


def roas_ok(revenue, paid_spend, stated):
    return paid_spend > 0 and close(revenue / paid_spend, stated)


def leads_within_budget(leads, cpl, paid_budget):
    return leads * cpl <= paid_budget * 1.001


def fx_ok(usd, aed):
    return close(float(usd) * AED_PER_USD, aed, 0.001)


def margin_roi(revenue, cogs_rate, spend):
    return (revenue * (1 - cogs_rate) - spend) / spend


def sorted_desc(vals):
    return all(a >= b for a, b in zip(vals, vals[1:]))


def _lum(hex_colour: str) -> float:
    h = hex_colour.lstrip("#")
    ch = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in ch]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def contrast(a: str, b: str) -> float:
    la, lb = sorted((_lum(a), _lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)
