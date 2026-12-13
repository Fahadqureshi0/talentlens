"""Background worker. Reads queued rows from the database, so it survives restarts
and you can run many copies (Postgres uses FOR UPDATE SKIP LOCKED so no row is taken twice).

Run on its own:   python -m app.worker
Or inside the API for local dev (EMBEDDED_WORKER=1, the default).
"""
import logging, os, threading, time, datetime as dt
from concurrent.futures import ThreadPoolExecutor
from sqlalchemy import select, update
from . import screening
from .db import Session, Candidate, PoolResume, init, now

log = logging.getLogger("worker")
CONCURRENCY = int(os.getenv("WORKER_CONCURRENCY", "4"))
POLL_SECONDS = float(os.getenv("WORKER_POLL_SECONDS", "2"))
STUCK_MINUTES = 10

stop_event = threading.Event()
_pool = ThreadPoolExecutor(CONCURRENCY)


def claim(model, limit):
    """Take up to `limit` queued rows and mark them running."""
    with Session() as s:
        rows = s.scalars(
            select(model).where(model.status == "queued").order_by(model.id)
            .limit(limit).with_for_update(skip_locked=True)
        ).all()
        for row in rows:
            row.status, row.claimed_at = "running", now()
        s.commit()
        return [row.id for row in rows]


def release_stuck():
    """A worker that died leaves rows in 'running'. Put them back in the queue."""
    cutoff = now() - dt.timedelta(minutes=STUCK_MINUTES)
    with Session() as s:
        for model in (Candidate, PoolResume):
            s.execute(update(model).where(model.status == "running", model.claimed_at < cutoff).values(status="queued"))
        s.commit()


def run_once():
    """Process one batch. Returns how many rows were handled."""
    candidate_ids = claim(Candidate, CONCURRENCY)
    pool_ids = claim(PoolResume, CONCURRENCY)
    jobs = [_pool.submit(screening.screen, i) for i in candidate_ids]
    jobs += [_pool.submit(screening.suggest, i) for i in pool_ids]
    for job in jobs:
        try:
            job.result()
        except Exception:
            log.exception("task failed")
    return len(jobs)


def run_forever():
    last_cleanup = 0
    while not stop_event.is_set():
        try:
            if time.time() - last_cleanup > 60:
                release_stuck()
                last_cleanup = time.time()
            if run_once() == 0:
                stop_event.wait(POLL_SECONDS)
        except Exception:
            log.exception("worker loop error")
            stop_event.wait(5)


def start_in_thread():
    stop_event.clear()
    thread = threading.Thread(target=run_forever, daemon=True, name="embedded-worker")
    thread.start()
    return thread


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    init()
    log.info("worker started, concurrency=%s", CONCURRENCY)
    run_forever()
