import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2, Target, FolderPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { api, toForm } from "../api.js";
import { Badge, Button, Card, Drop, Empty, PageHeader, QueryState, Skeleton, candidateName } from "../components/ui.jsx";
import { useBlind } from "../context.jsx";

export default function Pool() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { blind } = useBlind();
  const [selected, setSelected] = useState({});
  const [matches, setMatches] = useState({});
  const [matching, setMatching] = useState(null);

  const { data, error } = useQuery({
    queryKey: ["pool"],
    queryFn: () => api("/api/pool"),
    refetchInterval: (query) => (query.state.data?.some((p) => p.status === "queued" || p.status === "running") ? 3000 : false),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["pool"] });

  const upload = useMutation({
    mutationFn: (files) => api("/api/pool", { method: "POST", body: toForm(files) }),
    onSuccess: (r) => { r.warnings.forEach((w) => toast.warning(w)); toast.success(`${r.queued} resume(s) added. Suggesting roles…`); refresh(); },
    onError: (e) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: (id) => api(`/api/pool/${id}`, { method: "DELETE" }),
    onSuccess: () => { toast.success("Deleted"); refresh(); },
  });

  const createJob = useMutation({
    mutationFn: ({ role, ids }) => api("/api/pool/create-job", { method: "POST", json: { role, resume_ids: ids } }),
    onSuccess: (r) => { toast.success("Job drafted. Edit the requirements, then start screening."); queryClient.invalidateQueries({ queryKey: ["jobs"] }); navigate(`/jobs/${r.id}`); },
    onError: (e) => toast.error(e.message),
  });

  const match = async (id) => {
    setMatching(id);
    try { setMatches({ ...matches, [id]: await api(`/api/pool/${id}/match`, { method: "POST" }) }); }
    catch (e) { toast.error(e.message); }
    setMatching(null);
  };

  // group resumes by suggested role
  const groups = {};
  (data || []).forEach((p) => p.roles.forEach((r) => { (groups[r.role] ||= []).push({ ...p, quote: r.quote }); }));
  const processing = (data || []).filter((p) => p.status === "queued" || p.status === "running").length;

  const create = (role) => {
    const ids = groups[role].filter((p) => selected[p.id]).map((p) => p.id);
    if (!ids.length) return toast.warning("Tick at least one resume first.");
    createJob.mutate({ role, ids });
  };

  return (
    <>
      <PageHeader title="Talent pool" subtitle="Upload resumes without a job. AI suggests roles, then you group them into a job." />
      <div className="mb-4"><Drop label="Upload resumes to the pool" loading={upload.isPending} onFiles={(f) => upload.mutate(f)} /></div>
      {processing > 0 && <p className="muted mb-3 text-sm">Suggesting roles for {processing} resume(s)…</p>}
      <QueryState error={error}>
        {!data ? <Skeleton /> : data.length === 0 ? <Card><Empty icon={Users} title="No resumes yet" text="Drop some PDFs above." /></Card> : (
          Object.entries(groups).map(([role, people]) => (
            <Card key={role} className="mb-4">
              <div className="mb-2 flex items-center gap-2">
                <h3 className="font-semibold">{role}</h3><Badge tone="teal">{people.length}</Badge>
                <Button variant="primary" className="ml-auto" loading={createJob.isPending} onClick={() => create(role)}><FolderPlus className="h-4 w-4" />Create job from selected</Button>
              </div>
              {people.map((p) => (
                <div key={p.id} className="row-hover flex flex-wrap items-center gap-2 border-t border-slate-100 px-1 py-2 text-sm dark:border-slate-800">
                  <input type="checkbox" className="h-4 w-4 accent-teal-600" aria-label={`Select ${p.filename}`} checked={!!selected[p.id]} onChange={(e) => setSelected({ ...selected, [p.id]: e.target.checked })} />
                  <b>{candidateName(blind, p.id, p.filename)}</b>
                  <mark className="rounded bg-yellow-200 px-1 text-slate-900">{p.quote}</mark>
                  <Button className="ml-auto" loading={matching === p.id} onClick={() => match(p.id)}><Target className="h-4 w-4" />Match to my jobs</Button>
                  <button className="btn btn-ghost !p-1.5" aria-label="Delete" onClick={() => remove.mutate(p.id)}><Trash2 className="h-4 w-4" /></button>
                  {matches[p.id] && (
                    <div className="flex w-full flex-wrap gap-2">
                      {matches[p.id].map((m) => (
                        <Link key={m.job_id} to={`/jobs/${m.job_id}`}><Badge tone={m.error ? "red" : "teal"}>{m.title}: {m.score ?? "error"}</Badge></Link>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </Card>
          ))
        )}
        {data && data.length > 0 && Object.keys(groups).length === 0 && processing === 0 && <p className="muted text-sm">No roles could be suggested with a verified quote.</p>}
      </QueryState>
    </>
  );
}
