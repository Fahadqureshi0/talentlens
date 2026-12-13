import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { Briefcase, PlusCircle, Search, Trash2, Users, Star } from "lucide-react";
import { toast } from "sonner";
import { api } from "../api.js";
import { Button, Card, ConfirmModal, Empty, Input, PageHeader, QueryState, Skeleton } from "../components/ui.jsx";

export default function Jobs() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [toDelete, setToDelete] = useState(null);
  const { data, error } = useQuery({ queryKey: ["jobs"], queryFn: () => api("/api/jobs") });

  const remove = useMutation({
    mutationFn: (id) => api(`/api/jobs/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Job deleted");
      queryClient.invalidateQueries({ queryKey: ["jobs"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e) => toast.error(e.message),
  });

  const jobs = (data || []).filter((j) => j.title.toLowerCase().includes(search.toLowerCase()));

  return (
    <>
      <PageHeader title="Jobs" subtitle={data ? `${data.length} jobs` : ""} actions={<Button variant="primary" onClick={() => navigate("/jobs/new")}><PlusCircle className="h-4 w-4" />New job</Button>} />
      <div className="relative mb-4 max-w-sm">
        <Search className="muted absolute left-3 top-2.5 h-4 w-4" />
        <Input className="!pl-9" placeholder="Search jobs" aria-label="Search jobs" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <QueryState error={error}>
        {!data ? <Skeleton rows={3} height="h-24" /> : jobs.length === 0 ? (
          <Card><Empty icon={Briefcase} title={data.length ? "No job matches" : "No jobs yet"} text="Create a job from a job description." action={<Button variant="primary" onClick={() => navigate("/jobs/new")}>Create job</Button>} /></Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <AnimatePresence>
              {jobs.map((job) => (
                <motion.div key={job.id} layout initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} whileHover={{ y: -3 }}>
                  <Card className="group relative h-full">
                    <Link to={`/jobs/${job.id}`} className="block">
                      <h3 className="mb-3 pr-8 text-lg font-semibold">{job.title}</h3>
                      <div className="muted flex gap-4 text-sm">
                        <span className="flex items-center gap-1"><Users className="h-4 w-4" />{job.candidates}</span>
                        <span className="flex items-center gap-1"><Star className="h-4 w-4" />{job.shortlisted}</span>
                        <span>Top score <b className="text-slate-900 dark:text-slate-100">{job.top}</b></span>
                      </div>
                    </Link>
                    <button onClick={() => setToDelete(job)} aria-label={`Delete ${job.title}`} className="btn btn-ghost absolute right-3 top-3 !p-1.5 opacity-0 transition-opacity focus:opacity-100 group-hover:opacity-100">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </Card>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </QueryState>
      <ConfirmModal
        open={!!toDelete} title="Delete this job?" onClose={() => setToDelete(null)}
        text={`"${toDelete?.title}" and all its candidates will be removed. This cannot be undone.`}
        onConfirm={() => remove.mutateAsync(toDelete.id)}
      />
    </>
  );
}
