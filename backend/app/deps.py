"""Shared FastAPI helpers: auth, db session, ownership checks, PDF reading."""
import os
from functools import lru_cache
import fitz, jwt
from fastapi import Header, HTTPException
from .db import Session, Job, Candidate


@lru_cache
def jwks_client(base_url: str):
    return jwt.PyJWKClient(f"{base_url}/auth/v1/.well-known/jwks.json")


def user_id(authorization: str = Header(default="")) -> str:
    """Supabase JWT -> user id. With no SUPABASE_URL we run in local dev mode."""
    base = os.getenv("SUPABASE_URL")
    if not base:
        return os.getenv("DEV_USER_ID", "dev-user")
    token = authorization.removeprefix("Bearer ").strip()
    try:
        secret = os.getenv("SUPABASE_JWT_SECRET")  # only for old projects that sign with HS256
        if secret:
            data = jwt.decode(token, secret, algorithms=["HS256"], audience="authenticated")
        else:
            key = jwks_client(base).get_signing_key_from_jwt(token).key
            data = jwt.decode(token, key, algorithms=["ES256", "RS256"], audience="authenticated")
        return data["sub"]
    except Exception:
        raise HTTPException(401, "Invalid token")


def db():
    with Session() as s:
        yield s


def own_job(s, job_id, uid):  # 404 for other people's records
    job = s.get(Job, job_id)
    if not job or job.user_id != uid:
        raise HTTPException(404)
    return job


def own_cand(s, cand_id, uid):
    cand = s.get(Candidate, cand_id)
    if not cand or cand.user_id != uid:
        raise HTTPException(404)
    return cand


def extract_pdf(raw: bytes) -> str:
    doc = fitz.open(stream=raw, filetype="pdf")
    return "\n".join(page.get_text() for page in doc)
