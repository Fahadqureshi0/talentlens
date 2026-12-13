# TalentLens
The LLM reads, the code verifies and scores, the recruiter decides.

## What is new in this version
- **Left sidebar app**: Dashboard, Jobs, New job, GitHub sourcing, Talent pool, Shortlist. Dashboard opens first.
- **Dark / light mode** toggle (remembered, follows your system on first visit). Ctrl/Cmd+K command palette. Blind mode.
- **Interactive everything**: live charts, bulk select, filters, drag-and-drop upload, drawers, confirm dialogs, toasts, progress bars that update by themselves.
- **GitHub sourcing**: search developers, preview repos, see a keyword match with a job, add them to a job. Their public profile becomes text that goes through the same quote-verified screening as a PDF resume.
- **Supabase** for login (email + GitHub sign-in) and Postgres database.
- **Scaling**: queue lives in the database, separate worker service (many copies allowed, no row is taken twice), retry with backoff on LLM rate limits, connection pooling, indexes, server-side filtering and paging, aggregate queries (no N+1), gzip, multi-process API.

## Setup
1. **Supabase**: create a project. Copy the Project URL, the publishable key, and the Postgres connection string (use the pooler, port 6543).
   For GitHub login: Authentication > Providers > GitHub, and add your site URL under URL Configuration.
2. `cp .env.example backend/.env` and `cp .env.example frontend/.env`, fill in the keys (comments inside).
3. Start the backend once (it creates the tables), then run `migrations/001_enable_rls.sql` in the Supabase SQL editor.
4. Run:
```bash
cd backend && pip install -r requirements.txt && pytest && uvicorn app.main:app --reload   # API + embedded worker
cd frontend && npm install && npm run dev                                                  # http://localhost:5173
```
5. Create a GitHub token (no scopes needed) and set `GITHUB_TOKEN` for sourcing.

Upgrading an old database? Start the new backend (it adds the new columns). On Postgres also run `migrations/002_indexes.sql`.

## Production / scaling
```bash
docker compose up --build --scale worker=3     # web :8080, api :8000, 3 workers
```
- API runs with `EMBEDDED_WORKER=0`; workers are their own service. Add workers when the queue grows.
- Throughput is limited by your LLM rate limit: `WORKER_CONCURRENCY` x workers, capped per process by `LLM_CONCURRENCY`.
- Rows stuck in `running` for 10 minutes (crashed worker) go back to the queue automatically.
- The API is stateless (only the GitHub cache is per process), so add replicas behind a load balancer.

## Status flow
`waiting` (draft job from talent pool) -> `queued` -> `running` -> `done` / `failed`.

## Limits
GitHub keyword match is only a preview; the real score comes from screening. GitHub text uses public data only (bio, repo names, descriptions, topics, languages). Schema is created by SQLAlchemy, not Alembic. The bias check still runs inside the API process.
