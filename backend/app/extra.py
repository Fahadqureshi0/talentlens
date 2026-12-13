import json, statistics as st
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, BackgroundTasks
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel
from sqlalchemy import select
from . import llm, pipeline as P
from .db import Session, Job, Requirement, Candidate, PoolResume, BiasCheck
from .deps import user_id, db, own_job, extract_pdf
from .screening import score_text

router = APIRouter(prefix="/api")


def pool_own(s, pid, uid):
    p = s.get(PoolResume, pid)
    if not p or p.user_id != uid:
        raise HTTPException(404)
    return p


# ---------- talent pool ----------
@router.post("/pool")
async def pool_upload(files: list[UploadFile] = File(...), uid=Depends(user_id), s=Depends(db)):
    known = {h for (h,) in s.execute(select(PoolResume.text_hash).where(PoolResume.user_id == uid))}
    queued, warnings = 0, []
    for f in files[:50]:
        raw = await f.read()
        try:
            text = await run_in_threadpool(extract_pdf, raw)
        except Exception:
            warnings.append(f"{f.filename}: unreadable PDF")
            continue
        if len(text.strip()) < 200:
            warnings.append(f"{f.filename}: no selectable text")
            continue
        h = P.text_hash(text)
        if h in known:
            warnings.append(f"{f.filename}: duplicate, skipped")
            continue
        known.add(h)
        s.add(PoolResume(user_id=uid, filename=f.filename, text=text, text_hash=h))  # the worker suggests roles
        queued += 1
    s.commit()
    return {"queued": queued, "warnings": warnings}


@router.get("/pool")
def pool_list(uid=Depends(user_id), s=Depends(db)):
    ps = s.scalars(select(PoolResume).where(PoolResume.user_id == uid).order_by(PoolResume.id.desc()).limit(300)).all()
    return [dict(id=p.id, filename=p.filename, status=p.status, error=p.error, roles=json.loads(p.roles)) for p in ps]


@router.delete("/pool/{pid}")
def pool_delete(pid: int, uid=Depends(user_id), s=Depends(db)):
    s.delete(pool_own(s, pid, uid))
    s.commit()
    return {"ok": True}


class FromGroup(BaseModel):
    role: str
    resume_ids: list[int]


@router.post("/pool/create-job")
def job_from_group(body: FromGroup, uid=Depends(user_id), s=Depends(db)):
    if body.role not in llm.ROLES:
        raise HTTPException(422, "unknown role")
    try:
        reqs = llm.extract_requirements(f"Typical requirements for a {body.role} in a software company.")
    except Exception as e:
        raise HTTPException(502, f"LLM failed: {e}")
    job = Job(user_id=uid, title=body.role, description=f"Drafted for {body.role}; edit before screening.",
              requirements=[Requirement(text=r.text, importance=r.importance) for r in reqs])
    for pid in body.resume_ids:
        p = pool_own(s, pid, uid)
        # "waiting" = not screened until the recruiter confirms the requirements
        job.candidates.append(Candidate(user_id=uid, filename=p.filename, text=p.text, text_hash=p.text_hash, status="waiting"))
    s.add(job)
    s.commit()
    return {"id": job.id}


@router.post("/pool/{pid}/match")
def match(pid: int, uid=Depends(user_id), s=Depends(db)):
    p = pool_own(s, pid, uid)
    jobs = s.scalars(select(Job).where(Job.user_id == uid).order_by(Job.id.desc()).limit(5)).all()
    res = []
    for j in jobs:
        try:
            res.append(dict(job_id=j.id, title=j.title, score=score_text(j.requirements, p.text)))
        except Exception as e:
            res.append(dict(job_id=j.id, title=j.title, error=str(e)[:100]))
    return sorted(res, key=lambda r: -r.get("score", -1))


# ---------- bias check ----------
def run_bias(job_id, uid, kind, cand_ids):
    with Session() as s:
        j = s.get(Job, job_id)
        for cid in cand_ids:
            c = s.get(Candidate, cid)
            try:
                a = score_text(j.requirements, c.text)  # fresh run, never the old saved score
                b = score_text(j.requirements, P.mask(c.text) if kind == "bias" else c.text)
                s.add(BiasCheck(job_id=job_id, user_id=uid, candidate_id=cid, kind=kind, original=a, masked=b))
                s.commit()
            except Exception:
                s.rollback()


@router.post("/jobs/{jid}/bias-check")
def start_bias(jid: int, bg: BackgroundTasks, kind: str = "bias", uid=Depends(user_id), s=Depends(db)):
    if kind not in ("bias", "noise"):
        raise HTTPException(422, "kind must be bias or noise")
    j = own_job(s, jid, uid)
    done = [c for c in sorted(j.candidates, key=lambda c: -c.score) if c.status == "done"]
    ids = [c.id for c in done][: 20 if kind == "bias" else 10]
    s.query(BiasCheck).filter_by(job_id=jid, kind=kind).delete()
    s.commit()
    bg.add_task(run_bias, jid, uid, kind, ids)
    return {"started": len(ids)}


@router.get("/jobs/{jid}/bias")
def bias_summary(jid: int, uid=Depends(user_id), s=Depends(db)):
    own_job(s, jid, uid)
    rows = s.scalars(select(BiasCheck).where(BiasCheck.job_id == jid)).all()
    bias = [r for r in rows if r.kind == "bias"]
    noise = [r for r in rows if r.kind == "noise"]
    change = lambda r: round(r.masked - r.original, 1)
    changes = [abs(change(r)) for r in bias]
    return dict(checked=len(bias), noise_checked=len(noise),
                avg_change=round(st.mean(changes), 2) if changes else None, largest=max(changes, default=None),
                over_5=sum(c > 5 for c in changes),
                noise=round(st.mean(abs(change(r)) for r in noise), 2) if noise else None,
                rows=[dict(candidate_id=r.candidate_id, original=r.original, masked=r.masked, change=change(r)) for r in bias],
                note="Evidence about the tested details only, not proof of fairness. Compare changes with run-to-run noise.")
