"""A model can write "20% off" for a brand that runs no such offer. The prompt
asks it not to; this catches the replies where it did anyway."""
import re

_OFFER = re.compile(
    r"\d+\s?%\s*(?:off|discount)|(?:discount|coupon|promo)\s*(?:code|of)\s*\S+|"
    r"free (?:trial|month|shipping|consultation)|money[- ]back guarantee|خصم\s*\d+", re.I)

NOTE = ("\n\n_Note: the offers or discounts above ({found}) are suggestions. "
        "They are not in your brand details, so confirm them before publishing._")


def offer_note(reply: str, grounding: str) -> str:
    """Return the note to append, or "" when every offer is the user's own."""
    known = " ".join(grounding.lower().split())
    found = sorted({m.group(0).strip(".,") for m in _OFFER.finditer(reply)
                    if " ".join(m.group(0).lower().strip(".,").split()) not in known})
    return NOTE.format(found=", ".join(found)) if found else ""
