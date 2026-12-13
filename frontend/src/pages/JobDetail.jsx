import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { FileText, Github, Plus, RefreshCw, Search, Star, Trash2, X, Play, RotateCcw, Scale } from "lucide-react";
import { toast } from "sonner";
import { api, toForm } from "../api.js";
import { Avatar, Badge, Button, Card, ConfirmModal, Drop, Empty, Input, PageHeader, QueryState, Ring, Segmented, Skeleton, candidateName } from "../components/ui.jsx";
import { useBlind } from "../context.jsx";

function useDebounced(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function useRefreshJob(id) {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: ["job", id] });
    queryClient.invalidateQueries({ queryKey: ["candidates", id] });
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["jobs"] });
  };
}

/* ---------- candidates tab ---------- */
function CandidatesTab({ id, job }) {
  const navigate = useNavigate();
  const { blind } = useBlind();
  const queryClient = useQueryClient();
  const refresh = useRefreshJob(id);
  const refreshShortlist = () => queryClient.invalidateQueries({ queryKey: ["shortlist"] });
  const [search, setSearch] = useState("");
  const [minScore, setMinScore] = useState(0);
  const [onlyShortlisted, setOnlyShortlisted] = useState(false);
  const [source, setSource] = useState("all");
  const [limit, setLimit] = useState(50);
  const [selected, setSelected] = useState(new Set());
  const [confirmDelete, setConfirmDelete] = useState(false);
  const debouncedSearch = useDebounced(search);
  const counts = job.counts;
  const pending = (counts.queued || 0) + (counts.running || 0);

  const params = new URLSearchParams({ q: debouncedSearch, min_score: minScore, shortlisted: onlyShortlisted, source: source === "all" ? "" : source, limit });
  const { data } = useQuery({
    queryKey: ["candidates", id, params.toString()],
    queryFn: () => api(`/api/jobs/${id}/candidates?${params}`),
    placeholderData: keepPreviousData,
    refetchInterval: pending > 0 ? 3000 : false,
  });

  const upload = useMutation({
    mutationFn: (files) => api(`/api/jobs/${id}/resumes`, { method: "POST", body: toForm(files) }),
    onSuccess: (r) => { r.warnings.forEach((w) => toast.warning(w)); toast.success(`${r.queued} resume(s) queued for screening`); refresh(); },
    onError: (e) => toast.error(e.message),
  });

  const screen = useMutation({
    mutationFn: (which) => api(`/api/jobs/${id}/screen?which=${which}`, { method: "POST" }),
    onSuccess: (r) => { toast.success(`${r.queued} candidate(s) queued`); refresh(); },
    onError: (e) => toast.error(e.message),
  });

  const star = useMutation({
    mutationFn: (c) => api(`/api/candidates/${c.id}/shortlist`, { method: "PUT", json: { shortlisted: !c.shortlisted, note: c.note } }),
    onSuccess: (_, c) => { toast.success(c.shortlisted ? "Removed from shortlist" : "Shortlisted"); refresh(); refreshShortlist(); },
  });
  const bulk = useMutation({
    mutationFn: (action) => api("/api/candidates/bulk", { method: "POST", json: { ids: [...selected], action } }),
    onSuccess: (r, action) => { toast.success(`${r.changed} candidate(s) updated (${action})`); setSelected(new Set()); refresh(); refreshShortlist(); },
    onError: (e) => toast.error(e.message),
  });

  const rows = data?.items || [];
  const toggle = (cid) => {
    const next = new Set(selected);
    next.has(cid) ? next.delete(cid) : next.add(cid);
    setSelected(next);
  };
  const allSelected = rows.length > 0 && rows.every((c) => selected.has(c.id));
  const done = counts.done || 0;

  return (
    <>
      {counts.waiting > 0 && (
        <Card className="mb-4 flex flex-wrap items-center gap-3 !bg-amber-50 dark:!bg-amber-500/10">
          <span className="text-sm">{counts.waiting} candidate(s) are waiting. Check the requirements tab first, then start screening.</span>
          <Button variant="primary" className="ml-auto" loading={screen.isPending} onClick={() => screen.mutate("waiting")}><Play className="h-4 w-4" />Start screening</Button>
        </Card>
      )}
      <div className="mb-4"><Drop label="Upload resumes (up to 50)" loading={upload.isPending} onFiles={(f) => upload.mutate(f)} /></div>

      {pending > 0 && (
        <Card className="mb-4">
          <p className="mb-1 text-sm">Screening… {done} of {job.total} done</p>
          <div className="h-2 rounded bg-slate-200 dark:bg-slate-700"><motion.div className="h-2 rounded bg-teal-500" animate={{ width: `${(100 * done) / Math.max(job.total, 1)}%` }} /></div>
        </Card>
      )}

      <Card>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <div className="relative w-full max-w-[14rem]">
            <Search className="muted absolute left-3 top-2.5 h-4 w-4" />
            <Input className="!pl-9" aria-label="Search candidates" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Segmented id="source" value={source} onChange={setSource} options={[["all", "All"], ["resume", "Resumes"], ["github", "GitHub"]]} />
          <label className="flex items-center gap-2 text-sm">Min score <b className="w-6">{minScore}</b>
            <input type="range" min="0" max="100" step="5" value={minScore} onChange={(e) => setMinScore(+e.target.value)} className="accent-teal-600" />
          </label>
          <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="accent-teal-600" checked={onlyShortlisted} onChange={(e) => setOnlyShortlisted(e.target.checked)} />Shortlisted</label>
          {counts.failed > 0 && <Button className="ml-auto" onClick={() => screen.mutate("failed")}><RotateCcw className="h-4 w-4" />Retry {counts.failed} failed</Button>}
        </div>

        <AnimatePresence>
          {selected.size > 0 && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-teal-50 p-2 text-sm dark:bg-teal-500/10">
                <b className="px-2">{selected.size} selected</b>
                <Button onClick={() => bulk.mutate("shortlist")}><Star className="h-4 w-4" />Shortlist</Button>
                <Button onClick={() => bulk.mutate("unshortlist")}>Unshortlist</Button>
                <Button onClick={() => bulk.mutate("rescreen")}><RefreshCw className="h-4 w-4" />Re-screen</Button>
                <Button variant="danger" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" />Delete</Button>
                <button className="btn btn-ghost ml-auto !p-1" onClick={() => setSelected(new Set())} aria-label="Clear selection"><X className="h-4 w-4" /></button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {!data ? <Skeleton /> : rows.length === 0 ? (
          <Empty icon={FileText} title="No candidates match" text="Upload resumes, source from GitHub, or relax the filters." />
        ) : (
          <>
            <label className="muted mb-1 flex items-center gap-2 px-3 text-xs"><input type="checkbox" className="accent-teal-600" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((c) => c.id)))} />Select all shown</label>
            <AnimatePresence initial={false}>
              {rows.map((c, i) => (
                <motion.div
                  key={c.id} layout initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}
                  onClick={() => navigate(`/candidates/${c.id}`)} className="row-hover flex cursor-pointer items-center gap-3 rounded-xl p-3"
                >
                  <input type="checkbox" className="accent-teal-600" aria-label="Select" checked={selected.has(c.id)} onClick={(e) => e.stopPropagation()} onChange={() => toggle(c.id)} />
                  <span className="muted w-5 text-sm">{i + 1}</span>
                  <Avatar src={c.avatar} name={c.filename} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 truncate font-medium">
                      {candidateName(blind, c.id, c.filename)}
                      {c.source === "github" && <Badge tone="teal"><Github className="h-3 w-3" />GitHub</Badge>}
                    </p>
                    <p className="muted truncate text-xs">
                      {c.status === "done" ? (c.missing_must.length ? "Missing: " + c.missing_must.join(", ") : "All must-haves met") : c.status + (c.error ? " · " + c.error : "")}
                    </p>
                  </div>
                  {(c.status === "queued" || c.status === "running") && <span className="animate-pulse text-xs text-teal-600">{c.status}…</span>}
                  {c.status === "failed" && <Button onClick={(e) => { e.stopPropagation(); api(`/api/candidates/${c.id}/retry`, { method: "POST" }).then(() => { toast.success("Retrying…"); refresh(); }); }}>Retry</Button>}
                  <Ring value={c.score} />
                  <motion.button aria-label="Shortlist" whileTap={{ scale: 1.5, rotate: 20 }} className="p-1" onClick={(e) => { e.stopPropagation(); star.mutate(c); }}>
                    <Star className={`h-5 w-5 ${c.shortlisted ? "fill-amber-400 text-amber-400" : "text-slate-400"}`} />
                  </motion.button>
                </motion.div>
              ))}
            </AnimatePresence>
            {data.total > rows.length && <div className="mt-3 text-center"><Button onClick={() => setLimit(limit + 50)}>Load more ({data.total - rows.length} left)</Button></div>}
          </>
        )}
      </Card>
      <ConfirmModal
        open={confirmDelete} title="Delete selected candidates?" text={`${selected.size} candidate(s) will be removed for good.`}
        onClose={() => setConfirmDelete(false)} onConfirm={() => bulk.mutateAsync("delete")}
      />
    </>
  );
}

/* ---------- requirements tab ---------- */
function RequirementsTab({ id, job }) {
  const refresh = useRefreshJob(id);
  const [items, setItems] = useState(job.requirements.map(({ text, importance }) => ({ text, importance })));
  const changed = JSON.stringify(items) !== JSON.stringify(job.requirements.map(({ text, importance }) => ({ text, importance })));

  const edit = (index, patch) => setItems(items.map((r, i) => (i === index ? { ...r, ...patch } : r)));

  const save = useMutation({
    mutationFn: () => api(`/api/jobs/${id}/requirements`, { method: "PUT", json: items }),
    onSuccess: () => {
      refresh();
      if (job.counts.done > 0) {
        toast.success("Requirements saved", {
          description: "Existing scores are based on the old list.",
          action: { label: "Re-screen all", onClick: () => api(`/api/jobs/${id}/screen?which=all`, { method: "POST" }).then(() => { toast.success("Re-screening started"); refresh(); }) },
        });
      } else toast.success("Requirements confirmed");
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <Card>
      <h3 className="mb-1 font-semibold">Requirements</h3>
      <p className="muted mb-3 text-sm">Click must / nice to switch the weight. Must-haves count three times more than nice-to-haves.</p>
      <AnimatePresence initial={false}>
        {items.map((r, i) => (
          <motion.div key={i} layout initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, height: 0 }} className="mb-2 flex gap-2">
            <button
              aria-label="Toggle importance" onClick={() => edit(i, { importance: r.importance === "must" ? "nice" : "must" })}
              className={`w-16 shrink-0 rounded-lg text-xs font-bold ${r.importance === "must" ? "bg-teal-600 text-white" : "bg-slate-200 dark:bg-slate-700"}`}
            >{r.importance}</button>
            <Input aria-label="Requirement" value={r.text} onChange={(e) => edit(i, { text: e.target.value })} />
            <Button aria-label="Remove" onClick={() => setItems(items.filter((_, k) => k !== i))}><X className="h-4 w-4" /></Button>
          </motion.div>
        ))}
      </AnimatePresence>
      <div className="mt-3 flex gap-2">
        <Button onClick={() => setItems([...items, { text: "", importance: "must" }])}><Plus className="h-4 w-4" />Add</Button>
        <Button variant="primary" disabled={!changed} loading={save.isPending} onClick={() => save.mutate()}>Confirm list</Button>
        {changed && <Button variant="ghost" onClick={() => setItems(job.requirements.map(({ text, importance }) => ({ text, importance })))}>Undo changes</Button>}
      </div>
    </Card>
  );
}

/* ---------- fairness tab ---------- */
function FairnessTab({ id }) {
  const [watching, setWatching] = useState(null); // { kind, target }
  const { data, error } = useQuery({
    queryKey: ["bias", id],
    queryFn: () => api(`/api/jobs/${id}/bias`),
    refetchInterval: watching ? 4000 : false,
  });

  useEffect(() => {
    if (!watching || !data) return;
    const count = watching.kind === "bias" ? data.checked : data.noise_checked;
    if (count >= watching.target) { setWatching(null); toast.success("Fairness check finished"); }
  }, [data, watching]);

  const run = useMutation({
    mutationFn: (kind) => api(`/api/jobs/${id}/bias-check?kind=${kind}`, { method: "POST" }).then((r) => ({ ...r, kind })),
    onSuccess: (r) => {
      if (r.started === 0) return toast.warning("Screen some candidates first.");
      toast.success(`Started on ${r.started} candidates. Results appear as they finish.`);
      setWatching({ kind: r.kind, target: r.started });
    },
    onError: (e) => toast.error(e.message),
  });

  const stats = data ? [["Checked", data.checked], ["Avg change", data.avg_change], ["Largest", data.largest], ["Over 5 pts", data.over_5], ["Noise", data.noise]] : [];
  return (
    <Card>
      <h3 className="font-semibold">Fairness check</h3>
      <p className="muted mb-3 text-sm">Screens each resume again with and without personal details. Measure the noise first, then compare.</p>
      <div className="mb-4 flex flex-wrap gap-2">
        <Button loading={run.isPending && run.variables === "noise"} onClick={() => run.mutate("noise")}>1 · Measure noise</Button>
        <Button variant="primary" loading={run.isPending && run.variables === "bias"} onClick={() => run.mutate("bias")}><Scale className="h-4 w-4" />2 · Run bias check</Button>
        {watching && <span className="muted flex items-center gap-2 text-sm"><RefreshCw className="h-4 w-4 animate-spin" />Running…</span>}
      </div>
      <QueryState error={error}>
        {data && (
          <>
            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
              {stats.map(([label, value]) => <div key={label}><div className="text-2xl font-bold">{value ?? "–"}</div><div className="muted text-xs">{label}</div></div>)}
            </div>
            {data.rows.length > 0 && (
              <div className="h-56">
                <ResponsiveContainer>
                  <BarChart data={data.rows.map((r) => ({ name: `#${r.candidate_id}`, change: r.change }))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b833" vertical={false} />
                    <XAxis dataKey="name" tick={{ fill: "#94a3b8", fontSize: 12 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: "#94a3b8", fontSize: 12 }} axisLine={false} tickLine={false} width={30} />
                    <Tooltip />
                    <Bar dataKey="change" name="Score change" radius={4}>{data.rows.map((r, i) => <Cell key={i} fill={r.change < 0 ? "#f59e0b" : "#14b8a6"} />)}</Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
            <p className="muted mt-2 text-xs">{data.note}</p>
          </>
        )}
      </QueryState>
    </Card>
  );
}

/* ---------- page ---------- */
export default function JobDetail() {
  const { id } = useParams();
  const [tab, setTab] = useState("candidates");
  const { data: job, error } = useQuery({
    queryKey: ["job", id],
    queryFn: () => api(`/api/jobs/${id}`),
    refetchInterval: (query) => { const c = query.state.data?.counts || {}; return (c.queued || 0) + (c.running || 0) > 0 ? 3000 : false; },
  });

  if (error || !job) return <QueryState error={error}><Skeleton /></QueryState>;
  return (
    <>
      <PageHeader
        title={job.title} subtitle={`${job.total} candidates · ${job.requirements.length} requirements`}
        actions={<Link to={`/sourcing?job=${id}`} className="btn btn-default"><Github className="h-4 w-4" />Source from GitHub</Link>}
      />
      <div className="mb-4"><Segmented id="tabs" value={tab} onChange={setTab} options={[["candidates", "Candidates"], ["requirements", "Requirements"], ["fairness", "Fairness"]]} /></div>
      {tab === "candidates" && <CandidatesTab id={id} job={job} />}
      {tab === "requirements" && <RequirementsTab key={JSON.stringify(job.requirements)} id={id} job={job} />}
      {tab === "fairness" && <FairnessTab id={id} />}
    </>
  );
}
