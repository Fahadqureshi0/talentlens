import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { AlertTriangle, ArrowLeft, Copy, ExternalLink, Github, RotateCcw, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "../api.js";
import { Avatar, Badge, Button, Card, ConfirmModal, Input, QueryState, Ring, Segmented, Skeleton, candidateName } from "../components/ui.jsx";
import { useBlind } from "../context.jsx";

function Highlight({ text, quote }) {
  const index = quote ? text.toLowerCase().indexOf(quote.toLowerCase()) : -1;
  if (index < 0) return null;
  const end = index + quote.length;
  return (
    <p className="my-2 rounded-lg bg-slate-50 p-2 text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-300">
      …{text.slice(Math.max(0, index - 60), index)}
      <mark className="rounded bg-yellow-200 px-0.5 text-slate-900">{text.slice(index, end)}</mark>
      {text.slice(end, end + 60)}…
    </p>
  );
}

const statusTone = (s) => s;

export default function CandidateDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { blind } = useBlind();
  const [note, setNote] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const { data: c, error } = useQuery({
    queryKey: ["candidate", id],
    queryFn: () => api(`/api/candidates/${id}`),
    refetchInterval: (query) => (["queued", "running"].includes(query.state.data?.status) ? 3000 : false),
  });
  useEffect(() => { if (c) setNote(c.note); }, [c?.id]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["candidate", id] });
    queryClient.invalidateQueries({ queryKey: ["candidates"] });
    queryClient.invalidateQueries({ queryKey: ["shortlist"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  };

  const override = useMutation({
    mutationFn: ({ verdict, status }) => api(`/api/verdicts/${verdict.id}/override`, { method: "PUT", json: { status, note: "recruiter override" } }),
    onSuccess: (_, { status }) => { toast.success(status ? `Verdict set to ${status}` : "Override reset"); refresh(); },
    onError: (e) => toast.error(e.message),
  });

  const decide = useMutation({
    mutationFn: () => api(`/api/candidates/${id}/shortlist`, { method: "PUT", json: { shortlisted: !c.shortlisted, note } }),
    onSuccess: () => { toast.success(c.shortlisted ? "Removed from shortlist" : "Shortlisted"); refresh(); },
  });

  const retry = useMutation({
    mutationFn: () => api(`/api/candidates/${id}/retry`, { method: "POST" }),
    onSuccess: () => { toast.success("Retrying…"); refresh(); },
  });

  const remove = useMutation({
    mutationFn: () => api(`/api/candidates/${id}`, { method: "DELETE" }),
    onSuccess: () => { toast.success("Candidate deleted"); refresh(); navigate(`/jobs/${c.job_id}`); },
  });

  if (error || !c) return <QueryState error={error}><Skeleton /></QueryState>;
  const questions = Object.values(c.questions).flat();
  const copyQuestions = () => { navigator.clipboard.writeText(questions.map((q, i) => `${i + 1}. ${q}`).join("\n")); toast.success("Questions copied"); };

  return (
    <>
      <Link to={`/jobs/${c.job_id}`} className="btn btn-default mb-4"><ArrowLeft className="h-4 w-4" />Back to job</Link>
      <div className="mb-5 flex flex-wrap items-center gap-4">
        <Ring value={c.score} size={84} />
        <Avatar src={c.avatar} name={c.filename} size={48} />
        <div>
          <h1 className="text-2xl font-bold">{candidateName(blind, c.id, c.filename)}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {c.source === "github" && <Badge tone="teal"><Github className="h-3 w-3" />GitHub</Badge>}
            {c.source === "github" && !blind && c.github_url && <a href={c.github_url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-sm text-teal-600 hover:underline dark:text-teal-400">@{c.login}<ExternalLink className="h-3 w-3" /></a>}
            <span className="muted text-xs">{c.run_info}</span>
          </div>
        </div>
        <div className="ml-auto flex gap-2">
          <Button loading={retry.isPending} onClick={() => retry.mutate()}><RotateCcw className="h-4 w-4" />Re-screen</Button>
          <Button variant="ghost" aria-label="Delete candidate" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" /></Button>
        </div>
      </div>

      {c.status !== "done" && (
        <Card className="mb-4 !bg-amber-50 text-sm dark:!bg-amber-500/10">
          Status: <b>{c.status}</b>{c.error && ` · ${c.error}`}
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {c.verdicts.map((v, i) => {
            const current = v.override || v.status;
            return (
              <motion.div key={v.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} className="card mb-3 !p-4">
                <div className="flex items-start justify-between gap-2">
                  <p><span className="mr-2 rounded bg-slate-800 px-1.5 py-0.5 text-xs text-white dark:bg-slate-600">{v.importance}</span>{v.requirement}</p>
                  <Badge tone={statusTone(current)}>{current}</Badge>
                </div>
                {v.verified ? <Highlight text={c.text} quote={v.quote} /> : v.model_status !== "not_shown" && (
                  <p className="my-2 flex gap-2 rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>The quote the model gave is not in this resume, so the verdict changed from {v.model_status} to not_shown. <s className="opacity-60">{v.quote}</s></span>
                  </p>
                )}
                <p className="muted text-xs">{v.reason}</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Segmented id={`v${v.id}`} value={current} onChange={(status) => override.mutate({ verdict: v, status })} options={[["met", "met"], ["partial", "partial"], ["not_shown", "not shown"]]} />
                  {v.override && <button className="text-xs text-teal-600 underline dark:text-teal-400" onClick={() => override.mutate({ verdict: v, status: "" })}>reset (model said {v.model_status})</button>}
                </div>
              </motion.div>
            );
          })}
        </div>
        <div className="space-y-4">
          <Card>
            <div className="mb-2 flex items-center"><h3 className="font-semibold">Interview questions</h3>
              {questions.length > 0 && <button className="btn btn-ghost ml-auto !p-1.5" aria-label="Copy questions" onClick={copyQuestions}><Copy className="h-4 w-4" /></button>}
            </div>
            {questions.length ? <ol className="list-decimal space-y-2 pl-5 text-sm">{questions.map((q, i) => <li key={i}>{q}</li>)}</ol> : <p className="muted text-sm">All must-haves met.</p>}
          </Card>
          <Card>
            <h3 className="mb-2 font-semibold">Your decision</h3>
            <Input aria-label="Shortlist note" placeholder="Shortlist note" value={note} onChange={(e) => setNote(e.target.value)} />
            <Button variant={c.shortlisted ? "default" : "primary"} className="mt-3 w-full" loading={decide.isPending} onClick={() => decide.mutate()}>
              <Star className={`h-4 w-4 ${c.shortlisted ? "fill-amber-400 text-amber-400" : ""}`} />{c.shortlisted ? "Remove from shortlist" : "Shortlist"}
            </Button>
          </Card>
        </div>
      </div>
      <ConfirmModal open={confirmDelete} title="Delete this candidate?" text="The resume and its verdicts will be removed." onClose={() => setConfirmDelete(false)} onConfirm={() => remove.mutateAsync()} />
    </>
  );
}
