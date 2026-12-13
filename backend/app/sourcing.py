import json
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from . import github, llm, pipeline as P
from .db import Candidate
from .deps import user_id, db, own_job

router = APIRouter(prefix="/api/sourcing")


def github_error(e):
    return HTTPException(e.status, str(e))


def logins_in_job(s, job_id):
    metas = s.scalars(select(Candidate.meta).where(Candidate.job_id == job_id, Candidate.source == "github")).all()
    return {json.loads(m or "{}").get("login", "").lower() for m in metas}


@router.get("/github")
async def search(q: str = "", language: str = "", location: str = "", min_followers: int = 0, page: int = 1,
                 job_id: int | None = None, uid=Depends(user_id), s=Depends(db)):
    requirements, added = [], set()
    if job_id:
        job = own_job(s, job_id, uid)
        requirements = [r.text for r in job.requirements]
        added = logins_in_job(s, job_id)
    try:
        data = await github.search_users(q, language, location, max(0, min_followers), max(1, min(page, 100)))
    except github.GithubError as e:
        raise github_error(e)
    items = []
    for p in data["items"]:
        item = dict(p, already_added=p["login"].lower() in added)
        if requirements:
            item["match"] = github.match_percent(requirements, github.profile_text(p))
        items.append(item)
    return dict(total=data["total"], page=page, items=items, authenticated=github.has_token())


@router.get("/suggest")
def suggest(job_id: int, uid=Depends(user_id), s=Depends(db)):
    job = own_job(s, job_id, uid)
    try:
        q = llm.github_query([r.text for r in job.requirements])
    except Exception as e:
        raise HTTPException(502, f"LLM failed: {e}")
    return q.model_dump()


class AddGithub(BaseModel):
    logins: list[str]


@router.post("/jobs/{jid}/github")
async def add_to_job(jid: int, body: AddGithub, uid=Depends(user_id), s=Depends(db)):
    job = own_job(s, jid, uid)
    if not body.logins or len(body.logins) > 20:
        raise HTTPException(422, "Pick between 1 and 20 profiles")
    known_hashes = {c.text_hash for c in job.candidates}
    known_logins = logins_in_job(s, jid)
    try:
        profiles = await github.get_profiles(body.logins)
    except github.GithubError as e:
        raise github_error(e)
    queued, warnings = 0, []
    for p in profiles:
        text = github.profile_text(p)
        text_hash = P.text_hash(text)
        if p["login"].lower() in known_logins or text_hash in known_hashes:
            warnings.append(f"{p['login']}: already in this job")
            continue
        meta = {k: p[k] for k in ("login", "avatar", "url", "followers", "public_repos", "languages", "location")}
        s.add(Candidate(job_id=jid, user_id=uid, filename=p["name"], source="github", meta=json.dumps(meta),
                        text=text, text_hash=text_hash))
        known_logins.add(p["login"].lower())
        queued += 1
    s.commit()
    return {"queued": queued, "warnings": warnings}
