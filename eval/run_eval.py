"""Compare keyword baseline, LLM without quote check, and full pipeline (section 11).
Usage: GROQ_API_KEY=... python eval/run_eval.py eval/fixtures/*.json   (run from repo root, backend on PYTHONPATH)
Fixture: {"requirements":[{"text","importance","keywords":[..]}], "resumes":[{"id","split","text","labels":{"0":"met"}}]}"""
import json, sys, time
sys.path.insert(0, "backend")
from app import llm, pipeline as P

def kw_status(r, text):
    hit = [k for k in r["keywords"] if k.lower() in text.lower()]
    return "met" if len(hit) == len(r["keywords"]) else "partial" if hit else "not_shown"

def top(scores, k=5): return set(sorted(scores, key=scores.get, reverse=True)[:k])

for path in sys.argv[1:]:
    fx = json.load(open(path)); reqs = fx["requirements"]; imp = [r["importance"] for r in reqs]
    held = [r for r in fx["resumes"] if r["split"] == "test"]
    ok = {"keyword": 0, "llm_no_check": 0, "full": 0}; n = fake = claims = 0
    sc = {k: {} for k in [*ok, "author"]}
    for res in held:
        out = {j.id: j for j in llm.judge([(i, r["text"]) for i, r in enumerate(reqs)], res["text"])}; time.sleep(1)
        pred = {k: [] for k in ok}
        for i, r in enumerate(reqs):
            gold, j = res["labels"][str(i)], out[i]
            kw, raw, full = kw_status(r, res["text"]), j.status, P.check_verdict(j.status, j.quote, res["text"])[0]
            for k, v in zip(ok, (kw, raw, full)): ok[k] += v == gold; pred[k].append(v)
            if raw != "not_shown": claims += 1; fake += not P.verify_quote(j.quote, res["text"])
            n += 1
        for k in ok: sc[k][res["id"]] = P.score(zip(imp, pred[k]))
        sc["author"][res["id"]] = P.score(zip(imp, [res["labels"][str(i)] for i in range(len(reqs))]))
    print(f"\n== {path}: {n} held-out judgements ==")
    for k, v in ok.items():
        k5 = len(top(sc[k]) & top(sc["author"])) / max(1, min(5, len(held)))
        print(f"{k:13s} agreement {v}/{n} = {v/n:.0%}   top-5 overlap {k5:.0%}")
    print(f"fake quotes before check: {fake}/{claims} ; kept after check: 0 by construction (see unit tests)")
