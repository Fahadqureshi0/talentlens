"""End-to-end API test on a temporary SQLite database. The LLM is replaced by a fake."""
import os, pathlib, tempfile
tmp = pathlib.Path(tempfile.mkdtemp()) / "test.db"
os.environ["DATABASE_URL"] = f"sqlite:///{tmp}"
os.environ["EMBEDDED_WORKER"] = "0"
os.environ.pop("SUPABASE_URL", None)

import fitz, pytest
from fastapi.testclient import TestClient
from app import llm, worker
from app.main import app

RESUME = ("Jane Doe\nSenior backend developer. Built and deployed 4 FastAPI services handling 20k requests a day. "
          "Wrote PostgreSQL queries and Docker Compose files for every service. Mentored two junior engineers. "
          "Worked remotely with a team in three time zones for five years.")


def make_pdf(text):
    doc = fitz.open()
    page = doc.new_page()
    page.insert_textbox(fitz.Rect(50, 50, 550, 800), text)
    return doc.tobytes()


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setattr(llm, "extract_requirements", lambda jd: [
        llm.Req(text="FastAPI experience", importance="must"), llm.Req(text="Kubernetes", importance="nice")])
    monkeypatch.setattr(llm, "judge", lambda reqs, text: [
        llm.Judgement(id=reqs[0][0], status="met", quote="4 FastAPI services", reason="ok"),
        llm.Judgement(id=reqs[1][0], status="met", quote="made up quote", reason="fake")])
    monkeypatch.setattr(llm, "interview_questions", lambda weak: {str(i): ["Q?"] for i, _ in weak})
    with TestClient(app) as c:
        yield c


def test_full_flow(client):
    job = client.post("/api/jobs", json={"title": "Backend", "description": "x"}).json()["id"]
    assert len(client.get(f"/api/jobs/{job}").json()["requirements"]) == 2

    r = client.post(f"/api/jobs/{job}/resumes", files=[("files", ("jane.pdf", make_pdf(RESUME), "application/pdf"))])
    assert r.json()["queued"] == 1
    assert client.get(f"/api/jobs/{job}").json()["counts"] == {"queued": 1}

    assert worker.run_once() == 1  # the worker screens it
    items = client.get(f"/api/jobs/{job}/candidates").json()["items"]
    assert items[0]["status"] == "done"
    assert items[0]["score"] == 75.0  # must met (3) + nice fake quote -> not_shown (0) = 3/4

    detail = client.get(f"/api/candidates/{items[0]['id']}").json()
    fake = [v for v in detail["verdicts"] if v["requirement"] == "Kubernetes"][0]
    assert fake["status"] == "not_shown" and fake["model_status"] == "met" and not fake["verified"]

    # override raises the score and shortlisting works
    assert client.put(f"/api/verdicts/{fake['id']}/override", json={"status": "met"}).json()["score"] == 100.0
    assert client.put(f"/api/candidates/{items[0]['id']}/shortlist", json={"shortlisted": True, "note": "great"}).status_code == 200
    dash = client.get("/api/dashboard").json()
    assert dash["jobs"] == 1 and dash["screened"] == 1 and dash["shortlisted"] == 1
    assert dash["activity"][-1]["count"] == 1 and sum(b["count"] for b in dash["score_buckets"]) == 1

    # filters, bulk and rescreen
    assert client.get(f"/api/jobs/{job}/candidates?min_score=99").json()["total"] == 1
    assert client.get(f"/api/jobs/{job}/candidates?source=github").json()["total"] == 0
    assert client.post("/api/candidates/bulk", json={"ids": [items[0]["id"]], "action": "unshortlist"}).json()["changed"] == 1
    assert client.post(f"/api/jobs/{job}/screen?which=all").json()["queued"] == 1


def test_github_add_uses_profile_text(client, monkeypatch):
    from app import github
    profile = dict(login="octo", name="Octo Cat", avatar="a", url="https://github.com/octo", bio="API builder",
                   location="Lahore", company="", followers=10, public_repos=3, since="2020",
                   languages=[{"name": "Python", "count": 3}],
                   repos=[dict(name="api", stars=5, description="FastAPI service", language="Python", topics=["fastapi"], url="u")])

    async def fake_profiles(logins):
        return [profile]
    monkeypatch.setattr(github, "get_profiles", fake_profiles)
    job = client.post("/api/jobs", json={"title": "Backend", "description": "x"}).json()["id"]
    r = client.post(f"/api/sourcing/jobs/{job}/github", json={"logins": ["octo"]}).json()
    assert r["queued"] == 1
    again = client.post(f"/api/sourcing/jobs/{job}/github", json={"logins": ["octo"]}).json()
    assert again["queued"] == 0 and "already" in again["warnings"][0]
    worker.run_once()
    item = client.get(f"/api/jobs/{job}/candidates?source=github").json()["items"][0]
    assert item["source"] == "github" and item["login"] == "octo"


def test_pool_job_waits_for_confirmation(client):
    from app.db import Session, PoolResume
    with Session() as s:
        s.add(PoolResume(user_id="dev-user", filename="a.pdf", text=RESUME, text_hash="h1"))
        s.commit()
    pool_id = client.get("/api/pool").json()[0]["id"]
    job = client.post("/api/pool/create-job", json={"role": "Backend Developer", "resume_ids": [pool_id]}).json()["id"]
    assert client.get(f"/api/jobs/{job}").json()["counts"] == {"waiting": 1}
    assert client.post(f"/api/jobs/{job}/screen?which=waiting").json()["queued"] == 1
