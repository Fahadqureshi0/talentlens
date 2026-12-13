import csv, io, json, os, datetime as dt
from contextlib import asynccontextmanager
from fastapi import FastAPI, Depends, HTTPException, UploadFile, File
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel
from sqlalchemy import select, func, case, and_
from sqlalchemy.orm import selectinload
from . import llm, pipeline as P, worker
from .db import init, now, Job, Requirement, Candidate
from .deps import user_id, db, own_job, own_cand, extract_pdf
from .screening import effective, rescore

MAX_PDF = 5 * 1024 * 1024


@asynccontextmanager
async def lifespan(app):
    init()
    if os.getenv("EMBEDDED_WORKER", "1") != "0":  # production: run `python -m app.worker` separately
        worker.start_in_thread()
    yield
    worker.stop_event.set()


app = FastAPI(title="TalentLens", lifespan=lifespan)
app.add_middleware(GZipMiddleware, minimum_size=1000)
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("CORS_ORIGIN", "http://localhost:5173").split(","),
                   allow_methods=["*"], allow_headers=["*"])


@app.get("/api/health")
def health():
    return {"ok": True}


# ---------- helpers ----------
def cand_json(c, job, detail=False):
    reqs = {r.id: r for r in job.requirements}
    missing = []
    for v in c.verdicts:
        r = reqs.get(v.requirement_id)
        if r and r.importance == "must" and effective(v) != "met":
            missing.append(r.text)
    meta = json.loads(c.meta or "{}")
    d = dict(id=c.id, job_id=c.job_id, filename=c.filename, status=c.status, error=c.error, score=c.score,
             shortlisted=c.shortlisted, note=c.note, missing_must=missing, source=c.source or "resume",
             avatar=meta.get("avatar", ""), github_url=meta.get("url", ""), login=meta.get("login", ""))
    if detail:
        verdicts = []
        for v in c.verdicts:
            r = reqs.get(v.requirement_id)
            verdicts.append(dict(id=v.id, requirement=r.text if r else "", importance=r.importance if r else "",
                                 model_status=v.model_status, status=v.status, quote=v.quote, reason=v.reason,
                                 verified=v.verified, override=v.override, override_note=v.override_note))
        d.update(text=c.text, questions=json.loads(c.questions or "{}"), run_info=c.run_info, verdicts=verdicts)
    return d


def job_summaries(uid, s):
    rows = s.execute(
        select(Job.id, Job.title, Job.created, func.count(Candidate.id), func.max(Candidate.score),
               func.sum(case((Candidate.shortlisted == True, 1), else_=0)))  # noqa: E712
        .outerjoin(Candidate, Candidate.job_id == Job.id)
        .where(Job.user_id == uid).group_by(Job.id, Job.title, Job.created).order_by(Job.id.desc())
    ).all()
    return [dict(id=r[0], title=r[1], created=r[2].isoformat() if r[2] else None, candidates=r[3],
                 top=float(r[4] or 0), shortlisted=int(r[5] or 0)) for r in rows]


def status_counts(s, job_id):
    rows = s.execute(select(Candidate.status, func.count()).where(Candidate.job_id == job_id).group_by(Candidate.status)).all()
    return {status: n for status, n in rows}


# ---------- jobs ----------
class JobIn(BaseModel):
    title: str
    description: str


class ReqIn(BaseModel):
    text: str
    importance: str


@app.post("/api/jobs")
def create_job(body: JobIn, uid=Depends(user_id), s=Depends(db)):
    try:
        reqs = llm.extract_requirements(body.description)
    except Exception as e:
        raise HTTPException(502, f"LLM failed: {e}")
    job = Job(user_id=uid, title=body.title, description=body.description,
              requirements=[Requirement(text=r.text, importance=r.importance) for r in reqs])
    s.add(job)
    s.commit()
    return {"id": job.id}


@app.get("/api/jobs")
def list_jobs(uid=Depends(user_id), s=Depends(db)):
    return job_summaries(uid, s)


@app.get("/api/jobs/{jid}")
def get_job(jid: int, uid=Depends(user_id), s=Depends(db)):
    job = own_job(s, jid, uid)
    counts = status_counts(s, jid)
    return dict(id=job.id, title=job.title, description=job.description,
                requirements=[dict(id=r.id, text=r.text, importance=r.importance) for r in job.requirements],
                counts=counts, total=sum(counts.values()))


@app.get("/api/jobs/{jid}/candidates")
def job_candidates(jid: int, q: str = "", min_score: float = 0, shortlisted: bool = False, source: str = "",
                   limit: int = 50, offset: int = 0, uid=Depends(user_id), s=Depends(db)):
    job = own_job(s, jid, uid)
    query = select(Candidate).where(Candidate.job_id == jid)
    if q:
        query = query.where(Candidate.filename.ilike(f"%{q}%"))
    if min_score:
        query = query.where(Candidate.score >= min_score)
    if shortlisted:
        query = query.where(Candidate.shortlisted == True)  # noqa: E712
    if source in ("resume", "github"):
        query = query.where(Candidate.source == source)
    total = s.scalar(select(func.count()).select_from(query.subquery()))
    rows = s.scalars(query.options(selectinload(Candidate.verdicts))
                     .order_by(Candidate.score.desc(), Candidate.id).limit(min(limit, 200)).offset(offset)).all()
    return dict(total=total, items=[cand_json(c, job) for c in rows])


@app.put("/api/jobs/{jid}/requirements")
def set_reqs(jid: int, body: list[ReqIn], uid=Depends(user_id), s=Depends(db)):
    job = own_job(s, jid, uid)
    if any(r.importance not in P.WEIGHTS for r in body):
        raise HTTPException(422, "importance must be must|nice")
    job.requirements = [Requirement(text=r.text.strip(), importance=r.importance) for r in body if r.text.strip()]
    s.commit()
    return {"ok": True}


@app.delete("/api/jobs/{jid}")
def del_job(jid: int, uid=Depends(user_id), s=Depends(db)):
    s.delete(own_job(s, jid, uid))
    s.commit()
    return {"ok": True}


@app.post("/api/jobs/{jid}/screen")
def screen_job(jid: int, which: str = "waiting", uid=Depends(user_id), s=Depends(db)):
    """Put candidates back in the queue. waiting = start screening, failed = retry, all = re-screen everyone."""
    own_job(s, jid, uid)
    wanted = {"waiting": ["waiting"], "failed": ["failed"], "all": ["waiting", "failed", "done"]}.get(which)
    if not wanted:
        raise HTTPException(422, "which must be waiting, failed or all")
    rows = s.scalars(select(Candidate).where(Candidate.job_id == jid, Candidate.status.in_(wanted))).all()
    for c in rows:
        c.status, c.error = "queued", ""
    s.commit()
    return {"queued": len(rows)}


# ---------- resumes ----------
@app.post("/api/jobs/{jid}/resumes")
async def upload(jid: int, files: list[UploadFile] = File(...), uid=Depends(user_id), s=Depends(db)):
    job = own_job(s, jid, uid)
    if len(files) > 50:
        raise HTTPException(422, "Max 50 resumes at once")
    known = {c.text_hash for c in job.candidates}
    queued, warnings = 0, []
    for f in files:
        raw = await f.read()
        if not f.filename.lower().endswith(".pdf") or len(raw) > MAX_PDF:
            warnings.append(f"{f.filename}: not a PDF or larger than 5 MB")
            continue
        try:
            text = await run_in_threadpool(extract_pdf, raw)  # keep the event loop free
        except Exception:
            warnings.append(f"{f.filename}: unreadable PDF")
            continue
        text_hash = P.text_hash(text)
        c = Candidate(job_id=job.id, user_id=uid, filename=f.filename, text=text, text_hash=text_hash)
        if len(text.strip()) < 200:
            c.status, c.error = "failed", "PDF has no selectable text (scanned?). Upload a text copy."
        else:
            queued += 1
            if text_hash in known:
                warnings.append(f"{f.filename}: duplicate of an existing resume")
        known.add(text_hash)
        s.add(c)
    s.commit()
    return {"queued": queued, "warnings": warnings}


@app.post("/api/candidates/{cid}/retry")
def retry(cid: int, uid=Depends(user_id), s=Depends(db)):
    c = own_cand(s, cid, uid)
    c.status, c.error = "queued", ""
    s.commit()
    return {"ok": True}


@app.get("/api/candidates/{cid}")
def get_cand(cid: int, uid=Depends(user_id), s=Depends(db)):
    c = own_cand(s, cid, uid)
    return cand_json(c, s.get(Job, c.job_id), detail=True)


@app.delete("/api/candidates/{cid}")
def del_cand(cid: int, uid=Depends(user_id), s=Depends(db)):
    s.delete(own_cand(s, cid, uid))
    s.commit()
    return {"ok": True}


class Bulk(BaseModel):
    ids: list[int]
    action: str  # shortlist | unshortlist | rescreen | delete


@app.post("/api/candidates/bulk")
def bulk(body: Bulk, uid=Depends(user_id), s=Depends(db)):
    if body.action not in ("shortlist", "unshortlist", "rescreen", "delete"):
        raise HTTPException(422, "bad action")
    rows = s.scalars(select(Candidate).where(Candidate.id.in_(body.ids), Candidate.user_id == uid)).all()
    for c in rows:
        if body.action == "delete":
            s.delete(c)
        elif body.action == "rescreen":
            c.status, c.error = "queued", ""
        else:
            c.shortlisted = body.action == "shortlist"
    s.commit()
    return {"changed": len(rows)}


# ---------- override and shortlist ----------
class Override(BaseModel):
    status: str = ""
    note: str = ""


@app.put("/api/verdicts/{vid}/override")
def override(vid: int, body: Override, uid=Depends(user_id), s=Depends(db)):
    from .db import Verdict
    v = s.get(Verdict, vid)
    if not v:
        raise HTTPException(404)
    c = own_cand(s, v.candidate_id, uid)
    if body.status and body.status not in P.POINTS:
        raise HTTPException(422, "bad status")
    v.override, v.override_note = body.status, body.note
    s.flush()
    s.refresh(c)
    rescore(c, s.get(Job, c.job_id))
    s.commit()
    return {"score": c.score}


class Shortlist(BaseModel):
    shortlisted: bool
    note: str = ""


@app.put("/api/candidates/{cid}/shortlist")
def shortlist(cid: int, body: Shortlist, uid=Depends(user_id), s=Depends(db)):
    c = own_cand(s, cid, uid)
    c.shortlisted, c.note = body.shortlisted, body.note
    s.commit()
    return {"ok": True}


def shortlist_rows(uid, s):
    rows = s.execute(select(Candidate, Job.title).join(Job, Job.id == Candidate.job_id)
                     .where(Candidate.user_id == uid, Candidate.shortlisted == True)  # noqa: E712
                     .order_by(Candidate.score.desc())).all()
    return [dict(id=c.id, name=c.filename, job=title, job_id=c.job_id, score=c.score, note=c.note,
                 source=c.source or "resume", avatar=json.loads(c.meta or "{}").get("avatar", "")) for c, title in rows]


@app.get("/api/shortlist")
def shortlist_all(uid=Depends(user_id), s=Depends(db)):
    return shortlist_rows(uid, s)


@app.get("/api/shortlist.csv", response_class=PlainTextResponse)
def shortlist_csv(uid=Depends(user_id), s=Depends(db)):
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["candidate", "job", "score", "note"])
    for r in shortlist_rows(uid, s):
        w.writerow([r["name"], r["job"], r["score"], r["note"]])
    return buf.getvalue()


# ---------- dashboard ----------
@app.get("/api/dashboard")
def dashboard(uid=Depends(user_id), s=Depends(db)):
    mine = Candidate.user_id == uid
    n_jobs = s.scalar(select(func.count()).select_from(Job).where(Job.user_id == uid))
    by_status = dict(s.execute(select(Candidate.status, func.count()).where(mine).group_by(Candidate.status)).all())
    by_source = {(k or "resume"): n for k, n in
                 s.execute(select(Candidate.source, func.count()).where(mine).group_by(Candidate.source)).all()}
    shortlisted = s.scalar(select(func.count()).select_from(Candidate).where(mine, Candidate.shortlisted == True))  # noqa: E712

    ranges = [(0, 20), (20, 40), (40, 60), (60, 80), (80, 101)]
    columns = [func.coalesce(func.sum(case((and_(Candidate.score >= lo, Candidate.score < hi), 1), else_=0)), 0)
               for lo, hi in ranges]
    row = s.execute(select(*columns).where(mine, Candidate.status == "done")).one()
    buckets = [dict(range=f"{lo}-{min(hi, 100)}", count=int(n)) for (lo, hi), n in zip(ranges, row)]

    today = now().replace(hour=0, minute=0, second=0, microsecond=0)
    start = today - dt.timedelta(days=6)
    created = s.scalars(select(Candidate.created).where(mine, Candidate.created >= start)).all()
    per_day = {}
    for d in created:
        per_day[d.date()] = per_day.get(d.date(), 0) + 1
    activity = []
    for i in range(7):
        day = (start + dt.timedelta(days=i)).date()
        activity.append(dict(day=day.strftime("%a"), date=day.isoformat(), count=per_day.get(day, 0)))

    total = sum(by_status.values())
    return dict(jobs=n_jobs, candidates=total, screened=by_status.get("done", 0), shortlisted=shortlisted,
                pending=by_status.get("queued", 0) + by_status.get("running", 0), waiting=by_status.get("waiting", 0),
                failed=by_status.get("failed", 0), by_status=by_status, by_source=by_source,
                score_buckets=buckets, activity=activity,
                recent_jobs=job_summaries(uid, s)[:5], top_shortlisted=shortlist_rows(uid, s)[:5])


from .extra import router  # noqa: E402  (talent pool, bias check)
from .sourcing import router as sourcing_router  # noqa: E402  (GitHub)
app.include_router(router)
app.include_router(sourcing_router)
