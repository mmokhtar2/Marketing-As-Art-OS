"""
DODO webhook idempotency + fail-closed tests.

Context (observed live, 23 Aug test mode): DodoPay delivered the same message
id twice, 60s apart, because the first attempt failed. That retry IS the
double-charge scenario — the same billing event arriving more than once. These
tests pin the behaviour that makes a retry safe.
"""
import asyncio
import sys
import types

import pytest

from app.api.webhooks import dodo


def _run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


@pytest.fixture
def fake_sb(monkeypatch):
    """Install a fake `app.services.supabase_rest.sb_rest` the handler imports
    lazily inside the function."""
    calls = {"n": 0, "behaviour": None}

    async def sb_rest(method, table, **kwargs):
        calls["n"] += 1
        b = calls["behaviour"]
        if b == "conflict":
            raise Exception("duplicate key value violates unique constraint (23505)")
        if b == "down":
            raise Exception("connection refused")
        return {}

    mod = types.ModuleType("app.services.supabase_rest")
    mod.sb_rest = sb_rest
    monkeypatch.setitem(sys.modules, "app.services.supabase_rest", mod)
    return calls


# ── first delivery is processed ─────────────────────────────────────────────

def test_first_delivery_is_not_a_duplicate(fake_sb):
    fake_sb["behaviour"] = "ok"
    seen = _run(dodo._already_processed("evt_1:payment.succeeded",
                                        "payment.succeeded", {"id": "evt_1"}))
    assert seen is False
    assert fake_sb["n"] == 1


# ── replay of the same event is a no-op ─────────────────────────────────────

def test_replayed_event_is_detected_as_duplicate(fake_sb):
    """The unique index does the deduplication atomically, so two concurrent
    deliveries of the same event cannot both win."""
    fake_sb["behaviour"] = "conflict"
    seen = _run(dodo._already_processed("evt_1:payment.succeeded",
                                        "payment.succeeded", {"id": "evt_1"}))
    assert seen is True, "a replayed event must be recognised and skipped"


# ── THE FIX: store unavailable must FAIL CLOSED ─────────────────────────────

def test_store_unavailable_refuses_rather_than_processing_blind(fake_sb):
    """Previously this logged a warning and returned False — i.e. it PROCESSED
    the event without confirming it was new. A retry storm during a store
    outage would then re-apply a billing event repeatedly.

    A payment webhook must never guess: if we cannot prove the event is new we
    refuse, and the provider retries later.
    """
    fake_sb["behaviour"] = "down"
    with pytest.raises(dodo.IdempotencyUnavailable):
        _run(dodo._already_processed("evt_1:payment.succeeded",
                                     "payment.succeeded", {"id": "evt_1"}))


def test_event_without_id_is_refused_not_processed(fake_sb):
    """No usable id means the delivery could never be recognised on replay.
    Refuse rather than process an event we cannot dedupe."""
    fake_sb["behaviour"] = "ok"
    with pytest.raises(dodo.IdempotencyUnavailable):
        _run(dodo._already_processed("", "payment.succeeded", {}))


# ── signature verification is unconditional ─────────────────────────────────

def test_missing_secret_is_a_misconfiguration_not_an_open_door(monkeypatch):
    """An unset secret must never be read as 'verification not required'."""
    monkeypatch.setattr(dodo, "DODO_WEBHOOK_SECRET", "")
    assert dodo._verify_dodo_signature(b'{"a":1}', "v1,abc", "msg_1", "1") is False


def test_forged_signature_is_rejected(monkeypatch):
    monkeypatch.setattr(dodo, "DODO_WEBHOOK_SECRET", "whsec_" + "A" * 32)
    assert dodo._verify_dodo_signature(b'{"a":1}', "v1,deadbeef", "msg_1", "1") is False


def test_signature_header_must_be_present_and_well_formed(monkeypatch):
    monkeypatch.setattr(dodo, "DODO_WEBHOOK_SECRET", "whsec_" + "A" * 32)
    for bad in ("", "garbage", "v1=onlysig", "t=1", "v2,abc"):
        assert dodo._verify_dodo_signature(b'{"a":1}', bad, "msg_1", "1") is False


# ── Standard Webhooks signature verification (the 401 root cause) ───────────
#
# DodoPay implements https://standardwebhooks.com/. Every delivery to this
# endpoint 401'd even with the correct secret, because the handler previously
# implemented a Stripe-style scheme: it read only `webhook-signature`, parsed
# a "t=" timestamp out of it, signed "{timestamp}.{payload}", and compared
# hex. The real scheme signs "{webhook-id}.{webhook-timestamp}.{payload}" and
# compares base64.

import base64 as _b64
import hashlib as _hashlib
import hmac as _hmac
import time as _time


def _sign(secret_body: str, wid: str, ts: str, body: bytes) -> str:
    """Produce a signature exactly the way DodoPay does."""
    signed = f"{wid}.{ts}.".encode() + body
    return _b64.b64encode(
        _hmac.new(_b64.b64decode(secret_body), signed, _hashlib.sha256).digest()
    ).decode()


_SECRET_BODY = _b64.b64encode(b"super-secret-key-material-32byte").decode()
_WHSEC = "whsec_" + _SECRET_BODY


def test_valid_standard_webhooks_signature_is_accepted(monkeypatch):
    monkeypatch.setattr(dodo, "DODO_WEBHOOK_SECRET", _WHSEC)
    body = b'{"type":"payment.succeeded","id":"evt_1"}'
    wid, ts = "msg_abc123", str(int(_time.time()))
    sig = _sign(_SECRET_BODY, wid, ts, body)
    assert dodo._verify_dodo_signature(body, f"v1,{sig}", wid, ts) is True


def test_signature_over_wrong_string_is_rejected(monkeypatch):
    """The exact bug: signing without the webhook-id must NOT validate."""
    monkeypatch.setattr(dodo, "DODO_WEBHOOK_SECRET", _WHSEC)
    body = b'{"type":"payment.succeeded","id":"evt_1"}'
    wid, ts = "msg_abc123", str(int(_time.time()))
    wrong = _b64.b64encode(_hmac.new(
        _b64.b64decode(_SECRET_BODY), f"{ts}.".encode() + body, _hashlib.sha256
    ).digest()).decode()
    assert dodo._verify_dodo_signature(body, f"v1,{wrong}", wid, ts) is False


def test_hex_encoded_signature_is_rejected(monkeypatch):
    """Encoding matters: hex must not pass where base64 is required."""
    monkeypatch.setattr(dodo, "DODO_WEBHOOK_SECRET", _WHSEC)
    body = b'{"a":1}'
    wid, ts = "msg_x", str(int(_time.time()))
    hexsig = _hmac.new(_b64.b64decode(_SECRET_BODY),
                       f"{wid}.{ts}.".encode() + body, _hashlib.sha256).hexdigest()
    assert dodo._verify_dodo_signature(body, f"v1,{hexsig}", wid, ts) is False


def test_tampered_body_is_rejected(monkeypatch):
    monkeypatch.setattr(dodo, "DODO_WEBHOOK_SECRET", _WHSEC)
    wid, ts = "msg_abc123", str(int(_time.time()))
    sig = _sign(_SECRET_BODY, wid, ts, b'{"amount":400}')
    assert dodo._verify_dodo_signature(b'{"amount":99999}', f"v1,{sig}", wid, ts) is False


def test_stale_timestamp_is_rejected_replay_protection(monkeypatch):
    """A captured request must not stay valid forever."""
    monkeypatch.setattr(dodo, "DODO_WEBHOOK_SECRET", _WHSEC)
    body = b'{"a":1}'
    wid = "msg_old"
    ts = str(int(_time.time()) - (dodo.WEBHOOK_TOLERANCE_SECONDS + 60))
    sig = _sign(_SECRET_BODY, wid, ts, body)
    assert dodo._verify_dodo_signature(body, f"v1,{sig}", wid, ts) is False


def test_multiple_signatures_any_match_accepted(monkeypatch):
    """During a secret rotation the header carries several v1 pairs."""
    monkeypatch.setattr(dodo, "DODO_WEBHOOK_SECRET", _WHSEC)
    body = b'{"a":1}'
    wid, ts = "msg_rot", str(int(_time.time()))
    good = _sign(_SECRET_BODY, wid, ts, body)
    header = f"v1,{_b64.b64encode(b'not-the-one').decode()} v1,{good}"
    assert dodo._verify_dodo_signature(body, header, wid, ts) is True


def test_missing_id_or_timestamp_cannot_validate(monkeypatch):
    """Dropping either header changes the signed string, so it must fail."""
    monkeypatch.setattr(dodo, "DODO_WEBHOOK_SECRET", _WHSEC)
    body = b'{"a":1}'
    wid, ts = "msg_abc", str(int(_time.time()))
    sig = _sign(_SECRET_BODY, wid, ts, body)
    assert dodo._verify_dodo_signature(body, f"v1,{sig}", "", ts) is False
    assert dodo._verify_dodo_signature(body, f"v1,{sig}", wid, "") is False


# --- secret-derivation tolerance (added after the live 401 investigation) ---


import time


def _sign_with_key(key_bytes, wid, ts, body):
    import base64 as _b64, hashlib as _h, hmac as _hm

    signed = f"{wid}.{ts}.".encode() + body
    return "v1," + _b64.b64encode(
        _hm.new(key_bytes, signed, _h.sha256).digest()
    ).decode()


def test_accepts_signature_made_with_raw_secret_string(monkeypatch):
    """A sender that HMACs the literal secret (no base64 decode) still verifies.

    This is the failure mode that produced 401s on every genuine delivery: the
    key derivation was assumed, not verified against the sender.
    """
    secret = "whsec_" + "A" * 32
    monkeypatch.setattr(dodo, "DODO_WEBHOOK_SECRET", secret)
    body = b'{"type":"payment.succeeded"}'
    wid, ts = "msg_raw", str(int(time.time()))
    header = _sign_with_key(secret[6:].encode(), wid, ts, body)
    assert dodo._verify_dodo_signature(body, header, wid, ts) is True


def test_accepts_signature_made_with_prefixed_secret_string(monkeypatch):
    secret = "whsec_" + "A" * 32
    monkeypatch.setattr(dodo, "DODO_WEBHOOK_SECRET", secret)
    body = b'{"type":"payment.succeeded"}'
    wid, ts = "msg_prefixed", str(int(time.time()))
    header = _sign_with_key(secret.encode(), wid, ts, body)
    assert dodo._verify_dodo_signature(body, header, wid, ts) is True


def test_wrong_secret_still_rejected_under_all_derivations(monkeypatch):
    """Tolerance must not become permissiveness: a foreign key still fails."""
    monkeypatch.setattr(dodo, "DODO_WEBHOOK_SECRET", "whsec_" + "A" * 32)
    body = b'{"type":"payment.succeeded"}'
    wid, ts = "msg_wrong", str(int(time.time()))
    header = _sign_with_key(b"a-completely-different-key", wid, ts, body)
    assert dodo._verify_dodo_signature(body, header, wid, ts) is False
