"""The claim loop and its limits (plan section 2). Real child processes; the queue is held in memory."""
import threading
import time

import pytest

from ordi.core.schema import ResultContract
from ordi.tests import job_stubs
from ordi.worker import main as worker_main
from ordi.worker.main import Settings, Worker


def job(n=1, **overrides):
    base = {"id": f"00000000-0000-0000-0000-{n:012d}", "capability": "hello", "industry": "manufacturing",
            "params": {}, "dataset": [{"v": 1}]}
    base.update(overrides)
    return base


class MemoryQueue:
    def __init__(self, *jobs):
        self.waiting = list(jobs)
        self.claims: list[tuple[str, int]] = []
        self.finished: list[dict] = []
        self.released: list[tuple[str, str]] = []
        self.claim_error = None
        self.finish_failures = 0
        self.finish_attempts = 0

    def claim(self, worker_id, lease_seconds):
        if self.claim_error:
            raise self.claim_error
        if not self.waiting:
            return None
        self.claims.append((worker_id, lease_seconds))
        return self.waiting.pop(0)

    def finish(self, job_id, worker_id, status, result, error):
        self.finish_attempts += 1
        if self.finish_failures:
            self.finish_failures -= 1
            raise ConnectionError("database unreachable")
        self.finished.append({"id": job_id, "status": status, "result": result, "error": error})
        return True

    def release(self, job_id, worker_id, error):
        self.released.append((job_id, error))
        return True


@pytest.fixture
def make_worker():
    built = []

    def build(queue, target=None, **settings):
        config = dict(enabled=True, poll_s=0.05, retry_delay_s=0.01)
        config.update(settings)
        kwargs = {"target": target} if target else {}
        worker = Worker(queue, Settings(**config), "worker-test", **kwargs)
        built.append(worker)
        return worker

    yield build
    for worker in built:
        worker.shutdown(grace_s=0)


def drive(worker, until, timeout=60):
    deadline = time.monotonic() + timeout
    while not until():
        assert time.monotonic() < deadline, "timed out waiting for the worker"
        worker.tick()
        time.sleep(0.05)


def test_defaults_match_the_plan():
    settings = Settings.from_env({})
    assert settings.enabled is False
    assert (settings.max_concurrent, settings.job_timeout_s, settings.max_rows) == (2, 120, 50_000)


def test_settings_are_read_from_ordi_variables():
    settings = Settings.from_env({"ORDI_ENABLED": " TRUE ", "ORDI_MAX_CONCURRENT": "4", "ORDI_JOB_TIMEOUT_S": "30",
                                  "ORDI_MAX_ROWS": "10", "ORDI_MAX_MEMORY_MB": "256", "ORDI_POLL_INTERVAL_S": "0.5"})
    assert (settings.enabled, settings.max_concurrent, settings.job_timeout_s, settings.max_rows,
            settings.max_memory_mb, settings.poll_s) == (True, 4, 30, 10, 256, 0.5)


@pytest.mark.parametrize("value", ["1", "yes", "false", ""])
def test_only_the_word_true_enables_ordi(value):
    assert Settings.from_env({"ORDI_ENABLED": value}).enabled is False


@pytest.mark.parametrize("bad", [{"ORDI_MAX_CONCURRENT": "0"}, {"ORDI_JOB_TIMEOUT_S": "-1"}])
def test_nonsense_limits_stop_the_worker_at_start(bad):
    with pytest.raises(ValueError):
        Settings.from_env(bad)


def test_runs_a_job_in_a_subprocess_and_stores_the_contract(make_worker):
    queue = MemoryQueue(job())
    worker = make_worker(queue)
    drive(worker, lambda: queue.finished)
    done = queue.finished[0]
    assert (done["status"], done["error"]) == ("succeeded", None)
    assert ResultContract.model_validate(done["result"]).outputs["rows_received"] == 1
    assert worker.active_count == 0


def test_the_lease_outlasts_the_job_timeout(make_worker):
    queue = MemoryQueue(job())
    worker = make_worker(queue, job_timeout_s=30)
    drive(worker, lambda: queue.finished)
    assert queue.claims[0][1] > 30


def test_a_job_that_raises_fails_without_a_retry(make_worker):
    queue = MemoryQueue(job(capability="optimise_everything"))
    worker = make_worker(queue)
    drive(worker, lambda: queue.finished)
    assert queue.finished[0]["status"] == "failed"
    assert "UnknownCapability" in queue.finished[0]["error"]
    assert queue.released == []


def test_a_dataset_over_the_row_limit_is_refused(make_worker):
    queue = MemoryQueue(job(dataset=[{"v": 1}, {"v": 2}, {"v": 3}]))
    worker = make_worker(queue, max_rows=2)
    drive(worker, lambda: queue.finished)
    assert (queue.finished[0]["status"], queue.finished[0]["error"]) == ("failed", "dataset_too_large: 3 rows, limit 2")


def test_never_runs_more_than_the_concurrency_limit(make_worker):
    queue = MemoryQueue(*[job(n) for n in range(1, 6)])
    worker = make_worker(queue, target=job_stubs.never_returns, max_concurrent=2)
    for _ in range(10):
        worker.tick()
    assert (worker.active_count, len(queue.claims), len(queue.waiting)) == (2, 2, 3)


def test_a_job_over_its_time_limit_is_killed_and_not_retried(make_worker):
    queue = MemoryQueue(job())
    worker = make_worker(queue, target=job_stubs.never_returns, job_timeout_s=1)
    drive(worker, lambda: queue.finished)
    assert (queue.finished[0]["status"], queue.finished[0]["error"]) == ("failed", "timeout")
    assert queue.released == [] and worker.active_count == 0


def test_a_job_over_its_memory_limit_is_killed_and_not_retried(make_worker):
    queue = MemoryQueue(job())
    worker = make_worker(queue, target=job_stubs.hogs_memory, max_memory_mb=200)
    drive(worker, lambda: queue.finished)
    assert (queue.finished[0]["status"], queue.finished[0]["error"]) == ("failed", "memory_limit_exceeded")
    assert queue.released == [] and worker.active_count == 0


def test_a_crashed_job_process_is_released_for_retry_and_the_worker_survives(make_worker):
    queue = MemoryQueue(job(1), job(2))
    worker = make_worker(queue, target=job_stubs.crashes, max_concurrent=1)
    drive(worker, lambda: len(queue.released) == 2)
    assert queue.released[0] == (job(1)["id"], "worker_crashed: exit code 17")
    assert queue.finished == []


def test_the_kill_switch_stops_claiming_and_can_be_lifted(make_worker, monkeypatch):
    queue = MemoryQueue(job())
    worker = make_worker(queue)
    monkeypatch.setenv("ORDI_KILL_SWITCH", "1")
    for _ in range(5):
        worker.tick()
    assert queue.claims == []
    monkeypatch.setenv("ORDI_KILL_SWITCH", "false")
    drive(worker, lambda: queue.finished)


@pytest.mark.parametrize("value,stops", [("true", True), ("on", True), ("anything", True),
                                         ("", False), ("0", False), ("off", False), ("no", False)])
def test_the_kill_switch_errs_towards_stopping(monkeypatch, value, stops):
    monkeypatch.setenv("ORDI_KILL_SWITCH", value)
    assert worker_main.kill_switch_on() is stops


def test_a_disabled_worker_claims_nothing(make_worker):
    queue = MemoryQueue(job())
    worker = make_worker(queue, enabled=False)
    for _ in range(5):
        worker.tick()
    assert queue.claims == []


def test_a_database_outage_while_claiming_does_not_stop_the_worker(make_worker):
    queue = MemoryQueue(job())
    queue.claim_error = ConnectionError("database unreachable")
    worker = make_worker(queue)
    worker.tick()
    queue.claim_error = None
    drive(worker, lambda: queue.finished)


def test_saving_a_result_is_retried(make_worker):
    queue = MemoryQueue(job())
    queue.finish_failures = 2
    worker = make_worker(queue)
    drive(worker, lambda: queue.finished)
    assert queue.finish_attempts == 3


def test_if_the_result_cannot_be_saved_the_worker_moves_on_and_the_lease_recovers_it(make_worker):
    queue = MemoryQueue(job(1))
    queue.finish_failures = 3
    worker = make_worker(queue)
    drive(worker, lambda: queue.finish_attempts == 3 and worker.active_count == 0)
    assert queue.finished == []
    queue.waiting.append(job(2))
    drive(worker, lambda: queue.finished)


def test_shutdown_hands_unfinished_jobs_back_to_the_queue(make_worker):
    queue = MemoryQueue(job())
    worker = make_worker(queue, target=job_stubs.never_returns)
    worker.tick()
    process = worker.processes[0]
    worker.shutdown(grace_s=0.2)
    assert queue.released == [(job()["id"], "worker_shutdown")]
    assert not process.is_alive() and worker.active_count == 0


def test_run_forever_works_until_told_to_stop(make_worker):
    queue = MemoryQueue(job())
    worker = make_worker(queue)
    stop = threading.Event()
    thread = threading.Thread(target=worker.run_forever, args=(stop,))
    thread.start()
    deadline = time.monotonic() + 60
    while not queue.finished and time.monotonic() < deadline:
        time.sleep(0.05)
    stop.set()
    thread.join(30)
    assert queue.finished and not thread.is_alive()
