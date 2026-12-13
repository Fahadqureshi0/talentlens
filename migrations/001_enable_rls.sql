-- Run once in the Supabase SQL editor AFTER the backend has started (it creates the tables).
-- RLS on + no policies = the public Supabase API returns nothing; the backend connects directly as the DB owner.
ALTER TABLE jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE verdicts ENABLE ROW LEVEL SECURITY;
ALTER TABLE pool_resumes ENABLE ROW LEVEL SECURITY;
ALTER TABLE bias_checks ENABLE ROW LEVEL SECURITY;
