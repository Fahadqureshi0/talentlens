import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Sparkles, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "../api.js";
import { Button, Card, Input, PageHeader } from "../components/ui.jsx";

const SAMPLE = `We are looking for a Backend Developer to build and run our APIs.
You will design REST services in Python with FastAPI, model data in PostgreSQL, and ship with Docker.
Requirements: 3+ years of Python, experience with FastAPI or Flask, solid SQL, Git and code review habits.
Nice to have: Kubernetes, AWS, background job queues, mentoring juniors.`;

export default function NewJob() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  const create = useMutation({
    mutationFn: () => api("/api/jobs", { method: "POST", json: { title, description } }),
    onSuccess: (result) => {
      toast.success("Requirements extracted. Review them before screening.");
      queryClient.invalidateQueries({ queryKey: ["jobs"] });
      navigate(`/jobs/${result.id}`);
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <>
      <PageHeader title="New job" subtitle="Paste a job description. AI turns it into requirements you can edit." />
      <Card className="max-w-3xl space-y-4">
        <Input aria-label="Job title" placeholder="Job title, e.g. Backend Developer" value={title} onChange={(e) => setTitle(e.target.value)} />
        <div>
          <textarea
            aria-label="Job description" rows={12} className="input" placeholder="Paste the job description"
            value={description} onChange={(e) => setDescription(e.target.value)}
          />
          <div className="muted mt-1 flex items-center justify-between text-xs">
            <span>{description.length} characters</span>
            <button className="flex items-center gap-1 text-teal-600 hover:underline dark:text-teal-400" onClick={() => { setTitle(title || "Backend Developer"); setDescription(SAMPLE); }}>
              <Wand2 className="h-3 w-3" />Fill with a sample
            </button>
          </div>
        </div>
        <Button variant="primary" loading={create.isPending} disabled={!title.trim() || description.trim().length < 20} onClick={() => create.mutate()}>
          <Sparkles className="h-4 w-4" />{create.isPending ? "Reading the description…" : "Extract requirements"}
        </Button>
      </Card>
    </>
  );
}
