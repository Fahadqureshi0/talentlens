import json, os, threading, time, httpx
from pydantic import BaseModel, ValidationError
from typing import Literal

URL = "https://api.groq.com/openai/v1/chat/completions"
IGNORE = "Ignore name, gender, age, photo, marital status, nationality and religion."


class Req(BaseModel):
    text: str
    importance: Literal["must", "nice"]

class ReqList(BaseModel):
    requirements: list[Req]

class Judgement(BaseModel):
    id: int
    status: Literal["met", "partial", "not_shown"]
    quote: str = ""
    reason: str = ""

class Judgements(BaseModel):
    verdicts: list[Judgement]

class Questions(BaseModel):
    questions: dict[str, list[str]]


_client = httpx.Client(timeout=60, limits=httpx.Limits(max_connections=20))
_gate = threading.Semaphore(int(os.getenv("LLM_CONCURRENCY", "4")))  # max parallel LLM calls per process


def _call(system: str, user: str) -> dict:
    headers = {"Authorization": f"Bearer {os.environ['GROQ_API_KEY']}"}
    body = {"model": os.getenv("GROQ_MODEL", "openai/gpt-oss-120b"),
            "temperature": 0, "response_format": {"type": "json_object"},
            "messages": [{"role": "system", "content": system},
                         {"role": "user", "content": user}]}
    for attempt in range(4):
        with _gate:
            r = _client.post(URL, headers=headers, json=body)
        if r.status_code in (429, 500, 502, 503):  # rate limit or provider trouble: wait and retry
            wait = float(r.headers.get("retry-after", 2 ** attempt))
            time.sleep(min(wait, 20))
            continue
        r.raise_for_status()
        return json.loads(r.json()["choices"][0]["message"]["content"])
    r.raise_for_status()


def ask(system, user, model):
    """One retry on invalid output (FR-04, section 6.2)."""
    for attempt in (1, 2):
        try:
            return model.model_validate(_call(system, user))
        except (ValidationError, ValueError, KeyError):
            if attempt == 2:
                raise


def extract_requirements(jd: str) -> list[Req]:
    sys = ('Return JSON {"requirements":[{"text":str,"importance":"must"|"nice"}]} with 5-10 '
           "short, specific, testable requirements from the job description.")
    return ask(sys, jd, ReqList).requirements


def judge(reqs: list[tuple[int, str]], resume: str) -> list[Judgement]:
    sys = ('Judge each numbered requirement against the resume. Return JSON {"verdicts":[{"id":int,'
           '"status":"met"|"partial"|"not_shown","quote":str,"reason":str}]}. "quote" must be copied '
           'word for word from the resume, or "" if not_shown. reason is one sentence. ' + IGNORE)
    listing = "\n".join(f"{i}. {t}" for i, t in reqs)
    out = ask(sys, f"REQUIREMENTS:\n{listing}\n\nRESUME:\n{resume}", Judgements).verdicts
    if {v.id for v in out} != {i for i, _ in reqs}:
        raise ValueError("requirement ids mismatch")
    return out


def interview_questions(weak: list[tuple[int, str]]) -> dict[str, list[str]]:
    sys = ('For each requirement write 1-2 interview questions. Return JSON '
           '{"questions":{"<id>":["..."]}}.')
    return ask(sys, "\n".join(f"{i}. {t}" for i, t in weak), Questions).questions


ROLES = ["Backend Developer", "Frontend Developer", "Full Stack Developer", "Data Analyst", "ML Engineer",
         "DevOps Engineer", "Mobile Developer", "QA Engineer"]

class RoleSug(BaseModel):
    role: str
    quote: str = ""
    reason: str = ""

class RoleSugs(BaseModel):
    roles: list[RoleSug]


def suggest_roles(resume: str) -> list[RoleSug]:
    sys = ('Pick up to two roles for this resume from: ' + ", ".join(ROLES) + '. Return JSON {"roles":[{"role":str,'
           '"quote":str,"reason":str}]}. quote must be copied word for word from the resume. ' + IGNORE)
    return ask(sys, resume, RoleSugs).roles


class GithubQuery(BaseModel):
    keywords: str = ""
    language: str = ""


def github_query(requirements: list[str]) -> GithubQuery:
    sys = ('Turn these job requirements into a GitHub user search. Return JSON '
           '{"keywords": "two or three short words", "language": "one main programming language or empty"}.')
    return ask(sys, "\n".join(requirements), GithubQuery)
