"""
Round 2 (Part C2) remediation: the NVIDIA OpenAI-compatible client itself
must enforce a timeout, independently of generation_gateway's
asyncio.wait_for wrapper.

THE GAP (confirmed by an independent judge pass, audit/round2/judge-pass.md):
`call_nvidia_async` runs the actual OpenAI-SDK call via
`loop.run_in_executor(_executor, ...)` (main.py). `asyncio.wait_for` around
that AWAIT cancels the Python-level future -- it does NOT cancel the
underlying thread-pool work. Before this fix, `nvidia_client` was
constructed with no explicit `timeout=`, so a hung upstream call kept
running on its own `_executor` thread for the openai SDK's own default
(multi-minute) timeout, even after the gateway had already given up and
returned "NOT COMPUTED" to the user. generation_gateway's own test matrix
(test_generation_gateway.py, test_resilience_matrix.py) could not see this
gap at all: its synthetic candidates are plain `asyncio.sleep` coroutines
with no executor thread and no real HTTP call underneath them.

THIS FILE deliberately does NOT re-test asyncio.wait_for (already covered,
and already confirmed working, by test_generation_gateway.py). It proves
the REAL client-level mechanism: a genuine local HTTP server that never
responds, hit by a real (unmocked-at-the-asyncio-level) openai.OpenAI
client, with no asyncio.wait_for anywhere in the call path. If the call
still returns well before the server would ever respond, the client's own
SDK-level timeout -- not any asyncio wrapper -- is what aborted it.
"""
import os
import threading
import time

import pytest

os.environ.setdefault("SUPABASE_URL", "https://stub.supabase.co")
os.environ.setdefault("SUPABASE_SECRET_KEY", "stub")
os.environ.setdefault("NVIDIA_API_KEY", "stub")
os.environ.setdefault("NEXT_PUBLIC_SUPABASE_URL", "https://stub.supabase.co")
os.environ.setdefault("NEXT_PUBLIC_SUPABASE_ANON_KEY", "stub")
os.environ.setdefault("DODO_PAYMENTS_API_KEY", "stub")
os.environ.setdefault("DODO_PAYMENTS_WEBHOOK_SECRET", "stub")

main = pytest.importorskip(
    "main", reason="main.py runtime deps (fastapi/openai/supabase) not installed here")
openai = pytest.importorskip("openai")

from http.server import BaseHTTPRequestHandler, HTTPServer  # noqa: E402


class _SlowChatHandler(BaseHTTPRequestHandler):
    """A real local HTTP server standing in for a hung NVIDIA endpoint.

    `SLEEP` controls how long the handler blocks before ever writing a
    response -- i.e. exactly the "provider hangs" failure mode the judge's
    gap description calls out. Class-level so each test controls it without
    re-spinning the server.
    """
    SLEEP = 0.0

    def do_POST(self):
        time.sleep(self.SLEEP)
        body = (
            b'{"id":"x","object":"chat.completion","choices":'
            b'[{"index":0,"message":{"role":"assistant","content":"late"},'
            b'"finish_reason":"stop"}]}'
        )
        try:
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except Exception:
            # The client gave up and closed the socket already -- expected
            # for the "hung" case, not a test failure.
            pass

    def log_message(self, *args):  # keep test output quiet
        pass


@pytest.fixture
def slow_server():
    server = HTTPServer(("127.0.0.1", 0), _SlowChatHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    # Deliberately no graceful server.shutdown()/thread.join() here: while a
    # handler is mid-`SLEEP` (the state this fixture is used to create),
    # socketserver's shutdown() blocks until that handler returns -- i.e.
    # for the remainder of the hang -- which would make the test SUITE pay
    # for the very hang duration the test proves the client doesn't have
    # to wait out. The thread is daemonic, so it never blocks interpreter
    # exit; a few lingering local sockets across a short test run are
    # harmless.
    yield server.server_port


def test_nvidia_client_is_constructed_with_an_explicit_finite_timeout_and_no_sdk_retries():
    """Pins the fix at its exact construction site: main.py's
    `nvidia_client = OpenAI(...)` must pass an explicit, finite `timeout=`
    (not left as the SDK's own `NOT_GIVEN`/default, which is several
    minutes) and `max_retries=0` (so the SDK's own blind retry-on-timeout
    cannot silently re-multiply one logical call's wall time against the
    gateway's 20-45s per-call budgets elsewhere in main.py).
    """
    configured_timeout = main.nvidia_client.timeout
    assert configured_timeout is not None
    assert configured_timeout is not openai.NOT_GIVEN
    # httpx.Timeout objects expose a `.read` attribute; a plain float (what
    # this construction actually passes) is already the number itself.
    read_timeout = getattr(configured_timeout, "read", configured_timeout)
    assert isinstance(read_timeout, (int, float))
    assert 0 < read_timeout <= 120, (
        "NVIDIA client timeout should be a short, bounded number of "
        f"seconds close to the gateway's own per-call budgets, got {read_timeout!r}"
    )
    assert main.nvidia_client.max_retries == 0
    assert main.NVIDIA_CLIENT_TIMEOUT_SECS == read_timeout


def test_hung_upstream_call_is_aborted_by_the_clients_own_timeout_not_a_wrapper(slow_server):
    """REAL client-level timeout enforcement, no asyncio.wait_for involved
    anywhere in this test's call path.

    A genuine local server accepts the connection and then blocks for
    `hang_secs` (far longer than the client's configured timeout) before
    ever writing a response. The client used here is constructed exactly
    the way main.py's `nvidia_client` now is (`timeout=..., max_retries=0`)
    -- only the magnitude differs, to keep the test fast. If the call
    returns in roughly the configured timeout rather than waiting for the
    full hang, the SDK/httpx transport itself enforced the bound.
    """
    port = slow_server
    client_timeout = 0.5
    hang_secs = 2.5

    client = openai.OpenAI(
        base_url=f"http://127.0.0.1:{port}/v1",
        api_key="test-key",
        timeout=client_timeout,
        max_retries=0,
    )

    # Warm up the connection first (local socket/accept setup can itself
    # take a while on some hosts -- e.g. local AV/firewall inspection of a
    # freshly-opened listening socket -- and that one-time cost has nothing
    # to do with the fix under test). A generous per-call `timeout=`
    # override is used ONLY for this warmup so it can't spuriously fail on
    # a slow first connection; the timed assertion below then reuses the
    # now-warm keep-alive connection with NO override, so it exercises
    # exactly the client's own construction-time timeout in isolation.
    _SlowChatHandler.SLEEP = 0.0
    client.chat.completions.create(
        model="m", messages=[{"role": "user", "content": "warmup"}], timeout=60.0,
    )

    _SlowChatHandler.SLEEP = hang_secs
    start = time.monotonic()
    with pytest.raises(openai.APITimeoutError):
        client.chat.completions.create(model="m", messages=[{"role": "user", "content": "hi"}])
    elapsed = time.monotonic() - start

    # Generous margin over the configured timeout (local scheduling jitter),
    # but nowhere near the 8s hang -- proving the client aborted on its own
    # timeout, not by waiting out (a fraction of) the hang.
    assert elapsed < hang_secs, (
        f"client took {elapsed:.2f}s against a configured {client_timeout}s timeout "
        f"and a {hang_secs}s hang -- its own timeout did not enforce the bound"
    )
    assert elapsed < 2.0


def test_timeout_bound_scales_with_the_configured_value_not_a_fixed_fluke():
    """Rules out the previous test's bound being coincidental (e.g. some
    unrelated fixed delay that happens to be under 3s): a client configured
    with a LARGER timeout against the SAME hang must take correspondingly
    longer, proving the configured number itself -- not some other
    incidental delay -- is what's being measured.
    """
    server = HTTPServer(("127.0.0.1", 0), _SlowChatHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    # See slow_server fixture above for why this deliberately does not call
    # server.shutdown()/thread.join() while a handler may still be sleeping.
    port = server.server_port
    bigger_timeout = 1.2
    hang_secs = 3.0

    client = openai.OpenAI(
        base_url=f"http://127.0.0.1:{port}/v1",
        api_key="test-key",
        timeout=bigger_timeout,
        max_retries=0,
    )
    _SlowChatHandler.SLEEP = 0.0
    client.chat.completions.create(
        model="m", messages=[{"role": "user", "content": "warmup"}], timeout=60.0,
    )

    _SlowChatHandler.SLEEP = hang_secs
    start = time.monotonic()
    with pytest.raises(openai.APITimeoutError):
        client.chat.completions.create(model="m", messages=[{"role": "user", "content": "hi"}])
    elapsed = time.monotonic() - start

    assert elapsed > bigger_timeout * 0.5, (
        f"a {bigger_timeout}s-configured client aborted after only {elapsed:.2f}s -- "
        "suspiciously fast, suggests the bound in the other test was a fixed "
        "fluke rather than the configured timeout actually being honored"
    )
    assert elapsed < hang_secs
