<div align="center">

# TalentLens

**AI candidate screening where every score comes with a verified quote.**

The LLM reads. The code verifies and scores. The recruiter decides.

![React](https://img.shields.io/badge/React-18-149eca?logo=react&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Auth%20%26%20Postgres-3ecf8e?logo=supabase&logoColor=white)
![Groq](https://img.shields.io/badge/LLM-Groq-f55036)
![Docker](https://img.shields.io/badge/Docker-ready-2496ed?logo=docker&logoColor=white)

</div>

<p align="center">
  <img src="docs/screenshots/dashboard.png" alt="TalentLens dashboard in dark mode with live pipeline stats, activity chart and score distribution" width="900">
</p>

---

## Why TalentLens

Most AI resume screeners give you a number and ask you to trust it. TalentLens does not.

- **Every verdict needs evidence.** For each requirement, the model must quote the resume. Code then checks that the quote really appears in the text. A made-up quote is downgraded to `not_shown` automatically.
- **Scores are computed by code, not by the model.** The same inputs always give the same score.
- **The recruiter keeps control.** Override any verdict, shortlist, or ignore the ranking. A score never rejects anyone.
- **Fairness can be tested.** A built-in check re-screens candidates with personal details removed and compares the result with normal run-to-run noise.

## Features

| Area | What you get |
| --- | --- |
| **Job intake** | Paste a job description and get editable `must` / `nice` requirements |
| **Resume screening** | Drag and drop up to 50 PDFs. Scores, verdicts, highlighted quotes and interview questions for weak spots |
| **GitHub sourcing** | Search developers by keyword, language, location and followers. Preview repos, see a keyword match against a job, and add people to a job for screening |
| **Talent pool** | Upload resumes without a job. AI suggests roles with a verified quote, then groups them into a draft job |
| **Dashboard** | Pipeline stats, 7-day activity, score distribution and candidate sources |
| **Fairness check** | Bias test (details masked) and noise test (same resume twice) |
| **Recruiter tools** | Verdict overrides, notes, shortlist, CSV export, bulk actions, blind mode |
| **Interface** | Left-sidebar app, dark and light mode, `Ctrl/Cmd + K` command palette, live progress bars |
| **Auth** | Supabase email login and "Continue with GitHub" |

## System design

### Architecture

```mermaid
flowchart LR
    subgraph Client
        UI["React app<br/>Vite + Tailwind"]
    end
    subgraph Backend
        API["FastAPI service<br/>REST + JWT check"]
        W["Worker pool<br/>screens the queue"]
    end
    subgraph Supabase
        DB[("Postgres<br/>jobs, candidates, verdicts")]
        AUTH["Auth"]
    end
    GH["GitHub API"]
    LLM["Groq LLM"]

    UI -- "login" --> AUTH
    UI -- "REST + token" --> API
    API --> DB
    API -- "search, profiles" --> GH
    API -- "extract requirements" --> LLM
    W -- "claim queued rows" --> DB
    W -- "judge requirements" --> LLM
```

The API only stores work in the database. Workers pull that work from the queue. This keeps the API fast and lets you add workers when the load grows.

### How one candidate is screened

```mermaid
flowchart TD
    A["Resume PDF or GitHub profile"] --> B["Saved as queued"]
    B --> C["Worker claims it"]
    C --> D["LLM judges each requirement<br/>and must give a quote"]
    D --> E{"Is the quote in<br/>the source text?"}
    E -- "yes" --> F["Verdict kept"]
    E -- "no" --> G["Downgraded to not_shown"]
    F --> H["Code computes the score"]
    G --> H
    H --> I["Interview questions for<br/>missing must-haves"]
    I --> J["Recruiter reviews and decides"]
```

### Status flow

`waiting` (draft job from the talent pool) → `queued` → `running` → `done` or `failed`

### Scoring

```
score = 100 × Σ(weight × points) / Σ(weight)

weight:  must = 3, nice = 1
points:  met = 1, partial = 0.5, not_shown = 0
```

A recruiter override replaces the model's verdict and the score is recomputed immediately.

## Built for scale

- **Database-backed queue.** Work survives restarts. Postgres uses `FOR UPDATE SKIP LOCKED`, so many workers can run and no row is taken twice.
- **Self-healing.** Rows stuck in `running` for 10 minutes are put back in the queue.
- **Rate-limit aware.** LLM calls retry with backoff and honour `Retry-After`. Parallel calls are capped per process.
- **Efficient queries.** Server-side filtering and paging, aggregate queries instead of per-row lookups, indexes on foreign keys and status.
- **Connection pooling.** Works with the Supabase pooler.
- **Stateless API.** Run several processes or replicas behind a load balancer.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 18, Vite, Tailwind CSS, React Router, TanStack Query, Framer Motion, Recharts, cmdk, Sonner |
| Backend | FastAPI, SQLAlchemy 2, Pydantic, PyMuPDF, httpx |
| Data and auth | Supabase (Postgres and Auth) |
| AI | Groq API (`openai/gpt-oss-120b` by default) |
| Infrastructure | Docker, Docker Compose, Nginx |
| Testing | pytest |

## Getting started

### Prerequisites

- Python 3.11+ and Node.js 20+
- A [Supabase](https://supabase.com) project
- A [Groq](https://console.groq.com) API key
- A GitHub personal access token with no scopes (for sourcing)

### 1. Configure

Create `backend/.env`:

```env
DATABASE_URL="postgresql://postgres.<project-ref>:<password>@<region>.pooler.supabase.com:6543/postgres"
SUPABASE_URL="https://<project-ref>.supabase.co"
GROQ_API_KEY="your-groq-key"
GITHUB_TOKEN="your-github-token"
CORS_ORIGIN="http://localhost:5173"
```

Create `frontend/.env`:

```env
VITE_API_URL="http://localhost:8000"
VITE_SUPABASE_URL="https://<project-ref>.supabase.co"
VITE_SUPABASE_KEY="your-publishable-key"
```

> Use the **Transaction pooler** connection string from Supabase (Connect, then Connection string). Special characters in the password must be URL-encoded.

### 2. Run the backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
pytest                           # optional
uvicorn app.main:app --reload --port 8000
```

On first start the backend creates all tables. Then run `migrations/001_enable_rls.sql` once in the Supabase SQL editor.

### 3. Run the frontend

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>.

### 4. Enable GitHub login (optional)

In Supabase, go to Authentication, then Providers, then GitHub, and add your OAuth app. Set the Site URL and Redirect URLs under URL Configuration.

## Production

```bash
docker compose up --build --scale worker=3
```

| Service | Port | Role |
| --- | --- | --- |
| `web` | 8080 | Nginx serving the React build |
| `api` | 8000 | FastAPI (multi-process) |
| `worker` | none | Queue workers, scale with `--scale` |

Set `EMBEDDED_WORKER=0` on the API in production so only the worker service screens candidates.

### Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `WORKER_CONCURRENCY` | 4 | Candidates screened in parallel per worker |
| `LLM_CONCURRENCY` | 4 | Maximum parallel LLM calls per process |
| `DB_POOL_SIZE` / `DB_MAX_OVERFLOW` | 10 / 20 | Database connection pool |
| `EMBEDDED_WORKER` | 1 | `1` runs a worker inside the API (development) |
| `SUPABASE_JWT_SECRET` | none | Only for old projects that sign tokens with HS256 |

## Project structure

```
talentlens/
├── backend/
│   ├── app/
│   │   ├── main.py         # API routes
│   │   ├── sourcing.py     # GitHub sourcing routes
│   │   ├── github.py       # GitHub client, profile text, keyword match
│   │   ├── worker.py       # queue worker
│   │   ├── screening.py    # screening and role suggestion
│   │   ├── pipeline.py     # quote check, scoring, masking
│   │   ├── llm.py          # LLM calls with retry
│   │   ├── extra.py        # talent pool and fairness check
│   │   ├── deps.py         # auth and helpers
│   │   └── db.py           # models and connection
│   └── tests/
├── frontend/
│   └── src/
│       ├── pages/          # Dashboard, Jobs, JobDetail, Sourcing, Pool ...
│       └── components/     # Layout, UI kit
├── migrations/             # SQL for Supabase
├── eval/                   # screening evaluation script
└── docker-compose.yml
```

## Limitations

- The GitHub keyword match is a quick preview. The real score comes from screening.
- GitHub profiles show projects, not years of experience, so requirements like "3+ years" often come back `not_shown`. Use sourcing to build a list of people to contact.
- The fairness check gives evidence about the tested details only. It is not proof of fairness.
- The schema is created by SQLAlchemy, not a migration tool such as Alembic.
- The fairness check still runs inside the API process, not the worker.

## Roadmap

- [ ] Alembic migrations
- [ ] Move the fairness check to the worker queue
- [ ] Realtime progress through Supabase Realtime
- [ ] Email outreach to sourced developers
- [ ] Team workspaces with shared jobs

## Author

**Fahad Qureshi**
[GitHub](https://github.com/Fahadqureshi0) · [LinkedIn](https://www.linkedin.com/in/fahad-qureshi-b85664444/) · fahadqureshi.dev@gmail.com

---

<sub>Built to show that AI screening can be transparent: no score without evidence.</sub>
