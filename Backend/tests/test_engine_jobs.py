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
