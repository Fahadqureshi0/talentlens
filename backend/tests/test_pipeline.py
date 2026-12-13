from app.pipeline import check_verdict, score, verify_quote

RESUME = "Built and deployed 4 FastAPI services\nhandling 20k requests a day."

def test_quote_found_ignores_case_and_whitespace():
    assert verify_quote("built and deployed 4 fastapi   services handling 20k requests a day", RESUME)

def test_fake_quote_is_downgraded():
    assert check_verdict("met", "Containerised services with Docker Compose", RESUME) == ("not_shown", False)

def test_empty_quote_cannot_be_met():
    assert check_verdict("partial", "", RESUME) == ("not_shown", False)

def test_valid_quote_kept():
    assert check_verdict("met", "4 FastAPI services", RESUME) == ("met", True)

def test_score_weights():
    # must(3)*met + must(3)*partial + nice(1)*not_shown = 4.5 / 7
    assert score([("must", "met"), ("must", "partial"), ("nice", "not_shown")]) == 64.3

def test_score_empty():
    assert score([]) == 0.0


def test_mask_removes_personal_details():
    from app.pipeline import mask
    t = "Ayesha Khan\nEmail: a.khan@mail.com Phone: +92 300 1234567\nGender: female\nShe built APIs. Her team loved it."
    m = mask(t)
    assert "Ayesha" not in m and "mail.com" not in m and "1234567" not in m and "Gender" not in m
    assert "They built APIs" in m and "their team" in m.lower()


def test_github_keyword_match_and_text():
    from app.github import match_percent, profile_text
    p = dict(login="octo", name="Octo Cat", avatar="", url="https://github.com/octo", bio="Builds APIs", location="", company="",
             followers=1, public_repos=1, since="2021", languages=[{"name": "Python", "count": 2}],
             repos=[dict(name="api", stars=3, description="FastAPI service with Docker", language="Python", topics=["fastapi"], url="")])
    text = profile_text(p)
    assert "FastAPI service with Docker" in text and "Top languages: Python (2 repos)" in text
    reqs = ["3+ years of experience with FastAPI", "Kubernetes in production"]
    assert match_percent(reqs, text) == 50
    assert match_percent([], text) == 0
