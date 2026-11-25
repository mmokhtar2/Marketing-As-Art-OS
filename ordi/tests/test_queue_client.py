"""The worker's only outside connection: Supabase REST with the service credential."""
import json

import httpx
import pytest

from ordi.worker.queue import QueueError, SupabaseQueue

SECRET = "sb-secret-never-print-me"


def queue_with(handler):
    seen = []

    def record(request):
        seen.append(request)
        return handler(request)

    return SupabaseQueue("https://preview.supabase.co/", SECRET, transport=httpx.MockTransport(record)), seen


def test_claim_calls_the_claim_function_with_the_service_credential():
    queue, seen = queue_with(lambda r: httpx.Response(200, json=[{"id": "j1"}]))
    assert queue.claim("w1", 180) == {"id": "j1"}
    request = seen[0]
    assert str(request.url) == "https://preview.supabase.co/rest/v1/rpc/ordi_claim_job"
    assert request.headers["apikey"] == SECRET
    assert request.headers["authorization"] == f"Bearer {SECRET}"
    assert json.loads(request.content) == {"p_worker_id": "w1", "p_lease_seconds": 180}


def test_an_empty_queue_is_none():
    queue, _ = queue_with(lambda r: httpx.Response(200, json=[]))
    assert queue.claim("w1", 180) is None


def test_finish_and_release_say_whether_the_worker_still_held_the_job():
    queue, seen = queue_with(lambda r: httpx.Response(200, json=[{"id": "j1"}]))
    assert queue.finish("j1", "w1", "succeeded", {"a": 1}, None) is True
    assert queue.release("j1", "w1", "worker_shutdown") is True
    assert json.loads(seen[0].content) == {"p_job_id": "j1", "p_worker_id": "w1", "p_status": "succeeded",
                                           "p_result": {"a": 1}, "p_error": None}
    assert seen[1].url.path.endswith("/rpc/ordi_release_job")
    lost, _ = queue_with(lambda r: httpx.Response(200, json=[]))
    assert lost.finish("j1", "w1", "failed", None, "timeout") is False


@pytest.mark.parametrize("handler", [
    lambda r: httpx.Response(401, json={"message": f"bad key {SECRET}"}),
    lambda r: (_ for _ in ()).throw(httpx.ConnectError(f"cannot connect with {SECRET}")),
])
def test_errors_are_reported_without_the_credential_or_response_body(handler):
    queue, _ = queue_with(handler)
    with pytest.raises(QueueError) as caught:
        queue.claim("w1", 180)
    assert SECRET not in str(caught.value)
    assert caught.value.__cause__ is None and caught.value.__suppress_context__


@pytest.mark.parametrize("url,key", [("", SECRET), ("https://x.supabase.co", "")])
def test_a_missing_url_or_key_is_refused(url, key):
    with pytest.raises(ValueError):
        SupabaseQueue(url, key)
