import asyncio

import httpx
from fastapi import FastAPI, HTTPException

from app.api import jobs
from app.core.auth import get_current_user

CALLS = {"n": 0, "fail": False, "sleep": 0.0}


def _app():
    app = FastAPI()
    app.include_router(jobs.router)
    app.dependency_overrides[get_current_user] = lambda: {"id": "u1"}

    @app.post("/api/strategy/generate")
    async def engine(body: dict):
        CALLS["n"] += 1
        await asyncio.sleep(CALLS["sleep"])
        if CALLS["fail"]:
            raise HTTPException(502, detail={"message": "down", "correlation_id": "abc"})
        return {"echo": body["x"]}

    return app


def _run(steps):
    async def go():
        transport = httpx.ASGITransport(app=_app())
        async with httpx.AsyncClient(transport=transport, base_url="http://t",
                                     headers={"authorization": "Bearer t"}) as c:
            async def start(key, x=1):
                return (await c.post("/api/jobs", json={"engine": "strategy", "payload": {"x": x}, "key": key})).json()

            async def wait(job_id):
                for _ in range(100):
                    out = (await c.get(f"/api/jobs/{job_id}")).json()
                    if out["status"] != "RUNNING":
                        return out
                    await asyncio.sleep(0.02)
                raise AssertionError("still running")

            await steps(start, wait)

    CALLS.update(n=0, fail=False, sleep=0.0)
    jobs._jobs.clear()
    asyncio.run(go())


def test_same_key_runs_the_engine_once():
    async def steps(start, wait):
        first = await start("key-once-1")
        again = await start("key-once-1")
        assert first["job_id"] == again["job_id"]
        done = await wait(first["job_id"])
        assert (done["status"], done["result"]) == ("DONE", {"echo": 1})
        assert (await start("key-once-1"))["status"] == "DONE"
        assert CALLS["n"] == 1

    _run(steps)


def test_failed_job_keeps_the_typed_error_and_can_be_retried():
    async def steps(start, wait):
        CALLS["fail"] = True
        out = await wait((await start("key-fail-1"))["job_id"])
        assert out["status"] == "FAILED"
        assert out["result"]["detail"]["correlation_id"] == "abc"
        CALLS["fail"] = False
        assert (await wait((await start("key-fail-1"))["job_id"]))["status"] == "DONE"

    _run(steps)


def test_a_run_past_the_cap_ends_in_a_typed_error(monkeypatch):
    monkeypatch.setattr(jobs, "JOB_CAP_SECS", 0.05)

    async def steps(start, wait):
        CALLS["sleep"] = 1.0
        out = await wait((await start("key-slow-1"))["job_id"])
        assert (out["status"], out["http_status"]) == ("FAILED", 504)
        assert out["result"]["detail"]["retry"] is True

    _run(steps)


def test_overlong_input_is_rejected_422_before_the_engine_runs():
    CALLS.update(n=0, fail=False, sleep=0.0)

    async def go():
        transport = httpx.ASGITransport(app=_app())
        async with httpx.AsyncClient(transport=transport, base_url="http://t",
                                     headers={"authorization": "Bearer t"}) as c:
            for payload, field in (({"brand_name": "X" * 201}, "brand_name"),
                                   ({"goal": "Y" * 2001}, "goal"),
                                   ({"nested": {"competitor": ["Z" * 201]}}, "competitor")):
                r = await c.post("/api/jobs", json={"engine": "strategy", "payload": payload, "key": "k" * 10 + field})
                assert r.status_code == 422, payload
                d = r.json()["detail"]
                assert d["error"] == "input_too_long" and d["field"] == field and "characters" in d["message"]
            ok = await c.post("/api/jobs", json={"engine": "strategy", "payload": {"x": 1, "brand_name": "X" * 200, "goal": "Y" * 2000}, "key": "okkeyokkey"})
            assert ok.status_code == 200

    asyncio.run(go())
    # the three rejected inputs never reached the engine route (so nothing was reserved)
    assert CALLS["n"] <= 1


def test_cancel_before_completion_is_idempotent_and_finished_jobs_are_untouched():
    CALLS.update(n=0, fail=False, sleep=0.5)

    async def go():
        transport = httpx.ASGITransport(app=_app())
        async with httpx.AsyncClient(transport=transport, base_url="http://t",
                                     headers={"authorization": "Bearer t"}) as c:
            j = (await c.post("/api/jobs", json={"engine": "strategy", "payload": {"x": 1}, "key": "cancelkey1"})).json()
            await asyncio.sleep(0.05)
            first = (await c.delete(f"/api/jobs/{j['job_id']}")).json()
            assert first["status"] == "FAILED" and first["http_status"] == 499
            assert first["result"]["detail"]["error"] == "cancelled"
            again = (await c.delete(f"/api/jobs/{j['job_id']}")).json()      # idempotent
            assert again["status"] == "FAILED" and again["http_status"] == 499
            CALLS["sleep"] = 0.0
            done = (await c.post("/api/jobs", json={"engine": "strategy", "payload": {"x": 2}, "key": "finishkey1"})).json()
            for _ in range(100):
                done = (await c.get(f"/api/jobs/{done['job_id']}")).json()
                if done["status"] != "RUNNING":
                    break
                await asyncio.sleep(0.02)
            assert done["status"] == "DONE"
            after = (await c.delete(f"/api/jobs/{done['job_id']}")).json()   # finished: no change
            assert after["status"] == "DONE" and after["http_status"] in (None, 200)
            assert (await c.delete("/api/jobs/doesnotexist")).status_code == 404

    asyncio.run(go())
