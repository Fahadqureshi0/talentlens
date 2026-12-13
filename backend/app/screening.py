"""The slow work that the worker runs: screening a candidate, suggesting roles."""
import json, os
from . import llm, pipeline as P
from .db import Session, Job, Candidate, Verdict, PoolResume

PROMPT_VERSION = "v1"


def effective(verdict):
    return verdict.override or verdict.status


def rescore(candidate, job):
    importance = {r.id: r.importance for r in job.requirements}
    pairs = [(importance[v.requirement_id], effective(v)) for v in candidate.verdicts if v.requirement_id in importance]
    candidate.score = P.score(pairs)


def screen(candidate_id: int):
    with Session() as s:
        c = s.get(Candidate, candidate_id)
        if not c:
            return
        job = s.get(Job, c.job_id)
        try:
            reqs = [(r.id, r.text) for r in job.requirements]
            judgements = llm.judge(reqs, c.text)
            for old in list(c.verdicts):
                s.delete(old)
            for j in judgements:
                status, verified = P.check_verdict(j.status, j.quote, c.text)
                s.add(Verdict(candidate_id=c.id, requirement_id=j.id, model_status=j.status,
                              status=status, quote=j.quote, reason=j.reason, verified=verified))
            s.flush()
            s.refresh(c)
            rescore(c, job)
            weak = []
            for r in job.requirements:
                if r.importance != "must":
                    continue
                verdict = next((v for v in c.verdicts if v.requirement_id == r.id), None)
                if not verdict or effective(verdict) != "met":
                    weak.append((r.id, r.text))
            c.questions = json.dumps(llm.interview_questions(weak) if weak else {})
            c.run_info = f"{os.getenv('GROQ_MODEL', 'openai/gpt-oss-120b')} | prompt {PROMPT_VERSION}"
            c.status, c.error = "done", ""
        except Exception as e:
            s.rollback()
            c.status, c.error = "failed", str(e)[:250]
        s.commit()


def suggest(pool_id: int):
    with Session() as s:
        p = s.get(PoolResume, pool_id)
        if not p:
            return
        try:
            roles = llm.suggest_roles(p.text)
            good = [r.model_dump() for r in roles if r.role in llm.ROLES and P.verify_quote(r.quote, p.text)][:2]
            p.roles, p.status, p.error = json.dumps(good), "done", ""
        except Exception as e:
            p.status, p.error = "failed", str(e)[:250]
        s.commit()


def score_text(requirements, text):
    """Fresh screening of any text, with the same quote check as the main pipeline."""
    out = llm.judge([(r.id, r.text) for r in requirements], text)
    importance = {r.id: r.importance for r in requirements}
    return P.score((importance[j.id], P.check_verdict(j.status, j.quote, text)[0]) for j in out)
