-- Only needed if your tables were created by the OLD version. New installs already have these indexes.
-- (New columns are added automatically when the backend starts.)
CREATE INDEX IF NOT EXISTS ix_candidates_job_id ON candidates (job_id);
CREATE INDEX IF NOT EXISTS ix_candidates_status ON candidates (status);
CREATE INDEX IF NOT EXISTS ix_requirements_job_id ON requirements (job_id);
CREATE INDEX IF NOT EXISTS ix_verdicts_candidate_id ON verdicts (candidate_id);
CREATE INDEX IF NOT EXISTS ix_pool_resumes_status ON pool_resumes (status);
CREATE INDEX IF NOT EXISTS ix_bias_checks_job_id ON bias_checks (job_id);
