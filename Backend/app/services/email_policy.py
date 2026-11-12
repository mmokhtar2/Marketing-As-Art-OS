"""Business-email-only accounts (PLAN.md W2, checks EM1-EM8).

`validate_business_email()` is the one server-side rule. Every place an
email can be set on an account goes through `enforce()` with its entry
point name (see ENFORCED_ENTRY_POINTS), so a form-only check is never the
only line of defence.

Rules, in order:
  1. normalise: trim, NFKC, map full-width dots, lowercase, strip a trailing
     dot, convert internationalised domains to punycode
  2. an existing user is never locked out (grandfathered): allowed, with a
     dismissible banner asking for a work email
  3. a domain in env ALLOWED_EMAIL_DOMAINS is allowed, and the override is logged
  4. reject free providers (exact domain, any parent domain, the provider
     families yahoo.* hotmail.* outlook.* live.*, sub-domains of provider-owned
     hosts such as mail.google.com, and look-alike internationalised domains)
  5. reject disposable/temporary providers
  6. optional (env EMAIL_POLICY_MX_CHECK=1): reject domains with no MX record

The domain lists live in app/data/*.json so they can be refreshed without a
code change (Backend/scripts/update_email_domain_lists.py).
"""
from __future__ import annotations

import json
import logging
import os
import re
import unicodedata
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Optional

logger = logging.getLogger("maa.email_policy")

MESSAGE = ("Please use your work email. Personal addresses such as Gmail or Outlook aren't accepted "
           "for business accounts.")
MESSAGE_AR = ("يرجى استخدام بريدك الإلكتروني الخاص بالعمل. لا نقبل العناوين الشخصية مثل Gmail أو Outlook "
              "لحسابات الأعمال.")
MESSAGE_INVALID = "Please enter a valid email address."
BANNER = {
    "id": "add-work-email",
    "dismissible": True,
    "message": "Your account uses a personal email address. Please add a work email to keep your business "
               "account details up to date.",
    "message_ar": "حسابك يستخدم بريداً إلكترونياً شخصياً. يرجى إضافة بريد العمل لتحديث بيانات حساب الأعمال.",
    "action": {"label": "Add work email", "href": "/settings"},
}

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
PROVIDER_FAMILIES = ("yahoo", "hotmail", "outlook", "live")
# Hosts a provider owns where only SUB-domains are consumer mail
# (x@mail.google.com is Gmail; x@google.com is a Google employee).
PROVIDER_SUBDOMAIN_PARENTS = ("google.com",)
_TWO_LEVEL_SUFFIXES = {
    "co.uk", "org.uk", "ac.uk", "me.uk", "ltd.uk", "plc.uk", "com.au", "net.au", "org.au", "co.nz", "co.jp",
    "ne.jp", "or.jp", "com.br", "com.mx", "com.ar", "com.co", "com.pe", "com.tr", "com.sg", "com.my", "com.ph",
    "com.hk", "com.tw", "com.cn", "com.vn", "co.in", "co.id", "co.kr", "co.za", "co.il", "co.th", "com.eg",
    "com.sa", "com.pk", "com.ng", "com.ua", "com.pl", "com.es", "com.pt", "com.gr", "co.ke", "com.kw", "com.qa",
    "com.bh", "com.om", "com.lb", "com.jo",
}
# Look-alike letters used to imitate a provider name in an internationalised domain.
_CONFUSABLES = str.maketrans({
    "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "х": "x", "у": "y", "і": "i", "ј": "j", "ѕ": "s",
    "һ": "h", "ԁ": "d", "ɡ": "g", "ɑ": "a", "ο": "o", "α": "a", "ν": "v", "ι": "i", "ρ": "p", "τ": "t",
    "υ": "u", "κ": "k", "μ": "m", "ı": "i", "ł": "l", "ƚ": "l", "ḷ": "l", "ṃ": "m", "ɩ": "i", "ӏ": "l",
})

# entry point -> where the server enforces it
ENFORCED_ENTRY_POINTS = {
    "signup": "POST /api/auth/signup (creates the user only after the check); the Next.js signup server "
              "actions call POST /api/auth/email-policy/check before supabase.auth.signUp; the Supabase "
              "before-user-created hook (POST /api/auth/hooks/before-user-created) rejects direct signups",
    "email_change": "POST /api/auth/email-change (authenticated; the new address must be a work address)",
    "invite": "POST /api/auth/invite (authenticated; the invitee address must be a work address)",
    "magic_link": "POST /api/auth/magic-link (sends a link only to a work address or an existing user)",
    "social_login": "POST /api/auth/social-check (called by the OAuth callback; a new personal-address "
                    "account is removed and rejected); the before-user-created hook rejects it at the provider",
}


@dataclass(frozen=True)
class EmailDecision:
    allowed: bool
    message: str = ""
    reason: str = "ok"
    banner: Optional[dict] = None
    normalized: str = ""
    domain: str = ""
    override: bool = False
    message_ar: str = ""

    def public(self) -> dict:
        out = {"allowed": self.allowed, "reason": self.reason}
        if not self.allowed:
            out.update(message=self.message, message_ar=self.message_ar)
        if self.banner:
            out["banner"] = self.banner
        return out


@lru_cache(maxsize=1)
def _lists() -> tuple[frozenset, frozenset]:
    def load(name: str) -> frozenset:
        try:
            data = json.loads((DATA_DIR / name).read_text(encoding="utf-8"))
            return frozenset(str(d).strip().lower() for d in data.get("domains", []) if str(d).strip())
        except Exception as e:  # a missing list must fail loudly in logs, never silently allow everything
            logger.error("email policy list %s could not be loaded: %s", name, e)
            return frozenset()
    return load("free_email_domains.json"), load("disposable_email_domains.json")


def reload_lists() -> None:
    _lists.cache_clear()


def normalise(email: str) -> tuple[str, str, str]:
    """-> (local, domain, error). `domain` is lowercase ASCII (punycode)."""
    raw = unicodedata.normalize("NFKC", str(email or "")).strip()
    raw = re.sub(r"[。．｡]", ".", raw)
    if raw.count("@") != 1 or re.search(r"\s", raw):
        return "", "", "invalid"
    local, domain = raw.rsplit("@", 1)
    domain = domain.strip().strip(".").lower()
    if not local or not domain or "." not in domain or ".." in domain:
        return "", "", "invalid"
    try:
        ascii_domain = domain.encode("idna").decode("ascii") if not domain.isascii() else domain
    except UnicodeError:
        return "", "", "invalid"
    if not re.fullmatch(r"[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+", ascii_domain):
        return "", "", "invalid"
    return local.lower(), ascii_domain, ""


def registrable(domain: str) -> str:
    labels = domain.split(".")
    if len(labels) >= 3 and ".".join(labels[-2:]) in _TWO_LEVEL_SUFFIXES:
        return ".".join(labels[-3:])
    return ".".join(labels[-2:])


def _parents(domain: str) -> list[str]:
    labels = domain.split(".")
    return [".".join(labels[i:]) for i in range(len(labels) - 1)]


def _unicode_form(domain: str) -> str:
    try:
        return domain.encode("ascii").decode("idna") if "xn--" in domain else domain
    except UnicodeError:
        return domain


def _free_reason(domain: str, free: frozenset) -> Optional[str]:
    if any(p in free for p in _parents(domain)):
        return "free_provider"
    if registrable(domain).split(".")[0] in PROVIDER_FAMILIES:
        return "free_provider_family"
    for parent in PROVIDER_SUBDOMAIN_PARENTS:
        if domain.endswith("." + parent):
            return "free_provider_subdomain"
    if "xn--" in domain:
        skeleton = _unicode_form(domain).translate(_CONFUSABLES)
        skeleton = unicodedata.normalize("NFKD", skeleton).encode("ascii", "ignore").decode("ascii")
        if skeleton and skeleton != domain and (
                any(p in free for p in _parents(skeleton))
                or registrable(skeleton).split(".")[0] in PROVIDER_FAMILIES):
            return "free_provider_lookalike"
    return None


def allowed_override_domains() -> set[str]:
    return {d.strip().lower().lstrip("@") for d in os.getenv("ALLOWED_EMAIL_DOMAINS", "").split(",") if d.strip()}


def _has_mx(domain: str) -> Optional[bool]:
    try:
        import dns.resolver  # type: ignore
    except ImportError:
        return None
    try:
        return bool(dns.resolver.resolve(domain, "MX", lifetime=3.0))
    except Exception:
        return False


def validate_business_email(email: str, existing_user: bool = False) -> EmailDecision:
    local, domain, err = normalise(email)
    if err:
        return EmailDecision(False, MESSAGE_INVALID, "invalid", message_ar=MESSAGE_INVALID)
    normalized = f"{local}@{domain}"
    free, disposable = _lists()

    reason = _free_reason(domain, free)
    if reason is None and any(p in disposable for p in _parents(domain)):
        reason = "disposable_provider"

    if reason and existing_user:
        # EM7: grandfathered, never locked out; asked (dismissibly) for a work email.
        return EmailDecision(True, "", "grandfathered_personal_email", dict(BANNER), normalized, domain)

    overrides = allowed_override_domains()
    if overrides and any(p in overrides for p in _parents(domain)):
        logger.info("email policy override: domain %s allowed through ALLOWED_EMAIL_DOMAINS (would have been: %s)",
                    domain, reason or "allowed anyway")
        return EmailDecision(True, "", "admin_override", None, normalized, domain, override=True)

    if reason:
        return EmailDecision(False, MESSAGE, reason, None, normalized, domain, message_ar=MESSAGE_AR)

    if os.getenv("EMAIL_POLICY_MX_CHECK", "").strip() in ("1", "true", "yes") and not existing_user:
        if _has_mx(domain) is False:
            return EmailDecision(False, "That email domain can't receive mail. Please use your work email.",
                                 "no_mx_record", None, normalized, domain,
                                 message_ar="نطاق البريد الإلكتروني لا يستقبل الرسائل. يرجى استخدام بريد العمل.")
    return EmailDecision(True, "", "ok", None, normalized, domain)


class EmailNotAllowed(Exception):
    def __init__(self, decision: EmailDecision, entry_point: str):
        super().__init__(decision.message)
        self.decision, self.entry_point = decision, entry_point


def enforce(entry_point: str, email: str, existing_user: bool = False) -> EmailDecision:
    """Raise EmailNotAllowed unless `email` may be set at `entry_point`."""
    if entry_point not in ENFORCED_ENTRY_POINTS:
        raise ValueError(f"unknown email entry point: {entry_point}")
    decision = validate_business_email(email, existing_user=existing_user)
    if not decision.allowed:
        logger.info("email policy rejected %s at %s (%s)", decision.domain or "an invalid address",
                    entry_point, decision.reason)
        raise EmailNotAllowed(decision, entry_point)
    return decision
