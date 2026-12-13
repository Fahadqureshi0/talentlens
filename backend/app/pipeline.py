"""Pure logic: the LLM reads, the code verifies and scores."""
import hashlib

POINTS = {"met": 1.0, "partial": 0.5, "not_shown": 0.0}
WEIGHTS = {"must": 3, "nice": 1}


def norm(s: str) -> str:
    return " ".join((s or "").lower().split())


def text_hash(text: str) -> str:
    return hashlib.sha256(norm(text).encode()).hexdigest()


def verify_quote(quote: str, resume_text: str) -> bool:
    q = norm(quote)
    return bool(q) and q in norm(resume_text)


def check_verdict(status: str, quote: str, resume_text: str):
    """Return (final_status, verified). Unsupported met/partial -> not_shown."""
    if status not in POINTS:
        return "not_shown", False
    if status == "not_shown":
        return status, True
    ok = verify_quote(quote, resume_text)
    return (status, True) if ok else ("not_shown", False)


def score(items):
    """items: iterable of (importance, status). Returns 0-100."""
    items = list(items)
    total = sum(WEIGHTS[i] for i, _ in items)
    if not total:
        return 0.0
    got = sum(WEIGHTS[i] * POINTS[s] for i, s in items)
    return round(100 * got / total, 1)


import re
PRON = {"he": "they", "she": "they", "him": "them", "her": "their", "his": "their", "hers": "theirs",
        "himself": "themself", "herself": "themself"}
DROP = re.compile(r"date of birth|\bdob\b|\bage\b|\bgender\b|\bsex\b|marital|nationality|religion", re.I)
EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
PHONE = re.compile(r"\+?\d[\d\s().-]{7,}\d")


def mask(text: str) -> str:
    """Bias-check copy: no name, contact, gendered pronouns or personal-detail lines (section 7.3)."""
    lines = text.splitlines()
    name = next((l.strip() for l in lines if l.strip()), "")
    out = "\n".join(l for l in lines if not DROP.search(l))
    out = PHONE.sub("[phone]", EMAIL.sub("[email]", out))
    for tok in {t for t in re.split(r"\W+", name) if len(t) > 2}:
        out = re.sub(rf"\b{re.escape(tok)}\b", "[candidate]", out, flags=re.I)
    return re.sub(r"\b(" + "|".join(PRON) + r")\b", lambda m: PRON[m.group(1).lower()].capitalize() if m.group(1)[0].isupper() else PRON[m.group(1).lower()], out, flags=re.I)
