import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Check, ChevronLeft, ChevronRight, ExternalLink, Github, MapPin, Search, Sparkles, Star, UserPlus, Users, X, GitFork } from "lucide-react";
import { toast } from "sonner";
import { api } from "../api.js";
import { Badge, Button, Card, Empty, Input, PageHeader, Skeleton } from "../components/ui.jsx";

const LANGUAGES = ["", "Python", "JavaScript", "TypeScript", "Java", "Go", "Rust", "C#", "C++", "PHP", "Ruby", "Kotlin", "Swift"];
const IDEAS = ["fastapi", "react", "machine learning", "devops", "django", "flutter"];
const langColor = { Python: "#3572A5", JavaScript: "#f1e05a", TypeScript: "#3178c6", Java: "#b07219", Go: "#00ADD8", Rust: "#dea584", "C#": "#178600", "C++": "#f34b7d", PHP: "#4F5D95", Ruby: "#701516", Kotlin: "#A97BFF", Swift: "#F05138" };

function Languages({ languages }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {languages.map((l) => (
        <span key={l.name} className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs dark:bg-slate-800">
          <span className="h-2 w-2 rounded-full" style={{ background: langColor[l.name] || "#94a3b8" }} />{l.name}
        </span>
      ))}
    </div>
  );
}

function ProfileCard({ p, selected, onToggle, onPreview, hasJob }) {
  return (
    <motion.div layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} whileHover={{ y: -3 }}>
      <Card className={`flex h-full flex-col gap-3 !p-4 transition-shadow ${selected ? "!ring-2 !ring-teal-500" : ""}`}>
        <div className="flex items-start gap-3">
          <img src={p.avatar} alt="" className="h-12 w-12 rounded-full" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{p.name}</p>
            <a href={p.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-sm text-teal-600 hover:underline dark:text-teal-400">@{p.login}<ExternalLink className="h-3 w-3" /></a>
          </div>
          {p.already_added ? <Badge tone="met"><Check className="h-3 w-3" />Added</Badge> : hasJob && (
            <input type="checkbox" className="h-5 w-5 accent-teal-600" aria-label={`Select ${p.login}`} checked={selected} onChange={onToggle} />
          )}
        </div>
        {p.bio && <p className="line-clamp-2 text-sm text-slate-600 dark:text-slate-300">{p.bio}</p>}
        <div className="muted flex flex-wrap gap-x-3 gap-y-1 text-xs">
          {p.location && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{p.location}</span>}
          <span className="flex items-center gap-1"><Users className="h-3 w-3" />{p.followers}</span>
          <span className="flex items-center gap-1"><GitFork className="h-3 w-3" />{p.public_repos} repos</span>
        </div>
        <Languages languages={p.languages} />
        {p.match !== undefined && (
          <div>
            <div className="mb-1 flex justify-between text-xs"><span className="muted">Keyword match with job</span><b>{p.match}%</b></div>
            <div className="h-1.5 rounded bg-slate-200 dark:bg-slate-700"><motion.div className="h-1.5 rounded bg-teal-500" initial={{ width: 0 }} animate={{ width: `${p.match}%` }} /></div>
          </div>
        )}
        <Button className="mt-auto" onClick={onPreview}>View repositories</Button>
      </Card>
    </motion.div>
  );
}

function PreviewDrawer({ p, onClose, onAdd, hasJob, adding }) {
  return (
    <>
      <motion.div className="fixed inset-0 z-40 bg-black/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.aside className="fixed inset-y-0 right-0 z-50 w-full max-w-md overflow-auto bg-white p-5 shadow-xl dark:bg-slate-900" initial={{ x: 420 }} animate={{ x: 0 }} exit={{ x: 420 }} transition={{ type: "tween", duration: 0.2 }}>
        <button onClick={onClose} className="btn btn-ghost absolute right-3 top-3 !p-1" aria-label="Close"><X className="h-5 w-5" /></button>
        <img src={p.avatar} alt="" className="mb-3 h-16 w-16 rounded-full" />
        <h2 className="text-xl font-bold">{p.name}</h2>
        <a href={p.url} target="_blank" rel="noreferrer" className="text-sm text-teal-600 hover:underline dark:text-teal-400">@{p.login}</a>
        {p.bio && <p className="mt-3 text-sm">{p.bio}</p>}
        <div className="my-3"><Languages languages={p.languages} /></div>
        <h3 className="mb-2 mt-4 font-semibold">Top repositories</h3>
        {p.repos.length === 0 && <p className="muted text-sm">No public original repositories.</p>}
        {p.repos.map((r) => (
          <a key={r.name} href={r.url} target="_blank" rel="noreferrer" className="row-hover mb-2 block rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <div className="flex items-center justify-between"><b className="text-sm">{r.name}</b><span className="muted flex items-center gap-1 text-xs"><Star className="h-3 w-3" />{r.stars}</span></div>
            {r.description && <p className="muted mt-1 text-xs">{r.description}</p>}
            <div className="mt-1 flex flex-wrap gap-1">{r.language && <Badge tone="slate">{r.language}</Badge>}{r.topics.slice(0, 3).map((t) => <Badge key={t} tone="teal">{t}</Badge>)}</div>
          </a>
        ))}
        {hasJob && !p.already_added && <Button variant="primary" className="mt-4 w-full" loading={adding} onClick={onAdd}><UserPlus className="h-4 w-4" />Add to job and screen</Button>}
      </motion.aside>
    </>
  );
}

export default function Sourcing() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const jobId = params.get("job") || "";
  const [form, setForm] = useState({ q: "", language: "", location: "", min_followers: "" });
  const [submitted, setSubmitted] = useState(null);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState({});
  const [preview, setPreview] = useState(null);

  const jobs = useQuery({ queryKey: ["jobs"], queryFn: () => api("/api/jobs") });
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const search = useQuery({
    queryKey: ["github", submitted, page, jobId],
    enabled: !!submitted,
    retry: false,
    placeholderData: keepPreviousData,
    queryFn: () => {
      const query = new URLSearchParams({ ...submitted, page });
      if (jobId) query.set("job_id", jobId);
      return api(`/api/sourcing/github?${query}`);
    },
  });

  const run = (values = form) => { setSubmitted(values); setPage(1); setSelected({}); };

  const suggest = useMutation({
    mutationFn: () => api(`/api/sourcing/suggest?job_id=${jobId}`),
    onSuccess: (r) => {
      const values = { ...form, q: r.keywords, language: LANGUAGES.includes(r.language) ? r.language : "" };
      setForm(values);
      run(values);
      toast.success("Search filled from the job requirements");
    },
    onError: (e) => toast.error(e.message),
  });

  const add = useMutation({
    mutationFn: (logins) => api(`/api/sourcing/jobs/${jobId}/github`, { method: "POST", json: { logins } }),
    onSuccess: (r) => {
      r.warnings.forEach((w) => toast.warning(w));
      setSelected({});
      setPreview(null);
      queryClient.invalidateQueries({ queryKey: ["github"] });
      queryClient.invalidateQueries({ queryKey: ["job", jobId] });
      queryClient.invalidateQueries({ queryKey: ["candidates", jobId] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      if (r.queued) toast.success(`${r.queued} developer(s) added and queued for screening`, { action: { label: "Open job", onClick: () => navigate(`/jobs/${jobId}`) } });
    },
    onError: (e) => toast.error(e.message),
  });

  const chosen = Object.keys(selected).filter((k) => selected[k]);
  const data = search.data;
  const lastPage = data ? Math.ceil(data.total / 9) : 1;

  return (
    <>
      <PageHeader title="GitHub sourcing" subtitle="Find developers by what they actually build, then screen them like any resume." />

      <Card className="mb-4 space-y-3">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="md:col-span-2">
            <label className="muted mb-1 block text-xs">Keywords</label>
            <div className="relative"><Search className="muted absolute left-3 top-2.5 h-4 w-4" />
              <Input className="!pl-9" placeholder="e.g. fastapi machine learning" value={form.q} onChange={set("q")} onKeyDown={(e) => e.key === "Enter" && run()} /></div>
          </div>
          <div><label className="muted mb-1 block text-xs">Main language</label>
            <select className="input" value={form.language} onChange={set("language")}>{LANGUAGES.map((l) => <option key={l} value={l}>{l || "Any"}</option>)}</select></div>
          <div><label className="muted mb-1 block text-xs">Location</label>
            <Input placeholder="e.g. Lahore" value={form.location} onChange={set("location")} onKeyDown={(e) => e.key === "Enter" && run()} /></div>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-36"><label className="muted mb-1 block text-xs">Min followers</label>
            <Input type="number" min="0" placeholder="0" value={form.min_followers} onChange={set("min_followers")} /></div>
          <div className="min-w-[14rem]"><label className="muted mb-1 block text-xs">Add results to job</label>
            <select className="input" value={jobId} onChange={(e) => { setParams(e.target.value ? { job: e.target.value } : {}); setSelected({}); }}>
              <option value="">No job selected</option>
              {(jobs.data || []).map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
            </select></div>
          {jobId && <Button loading={suggest.isPending} onClick={() => suggest.mutate()}><Sparkles className="h-4 w-4" />Fill from job</Button>}
          <Button variant="primary" className="ml-auto" onClick={() => run()}><Github className="h-4 w-4" />Search GitHub</Button>
        </div>
      </Card>

      {data && !data.authenticated && (
        <Card className="mb-4 flex gap-2 !bg-amber-50 text-sm dark:!bg-amber-500/10"><AlertCircle className="h-4 w-4 shrink-0" />The server has no GITHUB_TOKEN, so GitHub allows only about 60 requests an hour. Add a token for real use.</Card>
      )}

      {search.error ? (
        <Card><Empty icon={AlertCircle} title="GitHub search failed" text={search.error.message} action={<Button onClick={() => search.refetch()}>Try again</Button>} /></Card>
      ) : !submitted ? (
        <Card>
          <Empty icon={Github} title="Search public GitHub profiles" text="Try one of these, or use the filters above." action={
            <div className="flex flex-wrap justify-center gap-2">{IDEAS.map((i) => <button key={i} className="btn btn-default" onClick={() => { const v = { ...form, q: i }; setForm(v); run(v); }}>{i}</button>)}</div>
          } />
        </Card>
      ) : !data ? <Skeleton rows={3} height="h-40" /> : data.items.length === 0 ? (
        <Card><Empty icon={Search} title="No developers found" text="Try fewer keywords or remove the location." /></Card>
      ) : (
        <>
          <p className="muted mb-3 text-sm">{data.total.toLocaleString()} developers found{jobId ? "" : ". Pick a job above to add them."}</p>
          <div className={`grid gap-4 md:grid-cols-2 lg:grid-cols-3 ${search.isFetching ? "opacity-60" : ""}`}>
            {data.items.map((p) => (
              <ProfileCard key={p.login} p={p} hasJob={!!jobId} selected={!!selected[p.login]} onToggle={() => setSelected({ ...selected, [p.login]: !selected[p.login] })} onPreview={() => setPreview(p)} />
            ))}
          </div>
          <div className="mt-4 flex items-center justify-center gap-3">
            <Button disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft className="h-4 w-4" />Previous</Button>
            <span className="muted text-sm">Page {page} of {Math.min(lastPage, 100)}</span>
            <Button disabled={page >= lastPage} onClick={() => setPage(page + 1)}>Next<ChevronRight className="h-4 w-4" /></Button>
          </div>
        </>
      )}

      <AnimatePresence>
        {chosen.length > 0 && (
          <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} className="fixed bottom-5 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-2xl bg-slate-900 px-4 py-3 text-white shadow-2xl dark:bg-slate-700">
            <b>{chosen.length} selected</b>
            <Button variant="primary" loading={add.isPending} onClick={() => add.mutate(chosen)}><UserPlus className="h-4 w-4" />Add to job and screen</Button>
            <button className="text-sm opacity-70 hover:opacity-100" onClick={() => setSelected({})}>Clear</button>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {preview && <PreviewDrawer p={preview} hasJob={!!jobId} adding={add.isPending} onClose={() => setPreview(null)} onAdd={() => add.mutate([preview.login])} />}
      </AnimatePresence>
    </>
  );
}
