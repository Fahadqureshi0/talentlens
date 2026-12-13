import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { Download, Star, StarOff } from "lucide-react";
import { toast } from "sonner";
import { api, downloadCsv } from "../api.js";
import { Avatar, Badge, Button, Card, Empty, PageHeader, QueryState, Skeleton, candidateName } from "../components/ui.jsx";
import { useBlind } from "../context.jsx";

export default function Shortlist() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { blind } = useBlind();
  const [job, setJob] = useState("all");
  const { data, error } = useQuery({ queryKey: ["shortlist"], queryFn: () => api("/api/shortlist") });

  const unstar = useMutation({
    mutationFn: (c) => api(`/api/candidates/${c.id}/shortlist`, { method: "PUT", json: { shortlisted: false, note: c.note } }),
    onSuccess: () => {
      toast.success("Removed from shortlist");
      queryClient.invalidateQueries({ queryKey: ["shortlist"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const exportCsv = async () => {
    try { await downloadCsv("/api/shortlist.csv", "shortlist.csv"); toast.success("CSV downloaded"); }
    catch (e) { toast.error(e.message); }
  };

  const jobs = [...new Set((data || []).map((c) => c.job))];
  const rows = (data || []).filter((c) => job === "all" || c.job === job);

  return (
    <>
      <PageHeader
        title="Shortlist" subtitle="Shortlisting is your decision. A score never rejects a candidate."
        actions={<Button onClick={exportCsv} disabled={!data?.length}><Download className="h-4 w-4" />Export CSV</Button>}
      />
      <QueryState error={error}>
        {!data ? <Skeleton /> : (
          <Card>
            {jobs.length > 1 && (
              <select aria-label="Filter by job" className="input mb-3 max-w-xs" value={job} onChange={(e) => setJob(e.target.value)}>
                <option value="all">All jobs</option>
                {jobs.map((j) => <option key={j}>{j}</option>)}
              </select>
            )}
            {rows.length === 0 && <Empty icon={Star} title="Nobody shortlisted yet" text="Open a job and click the star next to a candidate." />}
            <AnimatePresence>
              {rows.map((c) => (
                <motion.div key={c.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: 40 }} className="row-hover flex items-center gap-3 rounded-lg px-2 py-2.5">
                  <button onClick={() => navigate(`/candidates/${c.id}`)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                    <Avatar src={c.avatar} name={c.name} />
                    <div className="min-w-0">
                      <p className="truncate font-medium">{candidateName(blind, c.id, c.name)}</p>
                      <p className="muted truncate text-xs">{c.job}{c.note && ` · ${c.note}`}</p>
                    </div>
                  </button>
                  {c.source === "github" && <Badge tone="teal">GitHub</Badge>}
                  <b>{c.score}</b>
                  <button className="btn btn-ghost !p-1.5" aria-label="Remove from shortlist" onClick={() => unstar.mutate(c)}><StarOff className="h-4 w-4" /></button>
                </motion.div>
              ))}
            </AnimatePresence>
          </Card>
        )}
      </QueryState>
    </>
  );
}
