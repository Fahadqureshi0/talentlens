import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Briefcase, Users, CheckCircle2, Star, PlusCircle, Github, Clock, Rocket } from "lucide-react";
import { api } from "../api.js";
import { Button, Card, CountUp, Empty, PageHeader, Skeleton, QueryState, Badge } from "../components/ui.jsx";

const axis = { fill: "#94a3b8", fontSize: 12 };

function ChartCard({ title, children, className = "" }) {
  return (
    <Card className={className}>
      <h3 className="mb-3 font-semibold">{title}</h3>
      <div className="h-56">{children}</div>
    </Card>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { data, error } = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api("/api/dashboard"),
    refetchInterval: (query) => (query.state.data?.pending > 0 ? 4000 : false),
  });

  const actions = (
    <>
      <Button onClick={() => navigate("/sourcing")}><Github className="h-4 w-4" />Source from GitHub</Button>
      <Button variant="primary" onClick={() => navigate("/jobs/new")}><PlusCircle className="h-4 w-4" />New job</Button>
    </>
  );

  if (error || !data) {
    return (
      <>
        <PageHeader title="Dashboard" actions={actions} />
        <QueryState error={error}><div className="grid gap-4 md:grid-cols-4"><Skeleton rows={4} height="h-28" /></div></QueryState>
      </>
    );
  }

  if (data.jobs === 0) {
    return (
      <>
        <PageHeader title="Dashboard" />
        <Card>
          <Empty
            icon={Rocket} title="Welcome! Let's screen your first batch."
            text="Paste a job description, then upload resumes or source developers from GitHub."
            action={<Button variant="primary" onClick={() => navigate("/jobs/new")}>Create your first job</Button>}
          />
        </Card>
      </>
    );
  }

  const stats = [
    ["Jobs", data.jobs, Briefcase, "/jobs"],
    ["Candidates", data.candidates, Users, "/jobs"],
    ["Screened", data.screened, CheckCircle2, "/jobs"],
    ["Shortlisted", data.shortlisted, Star, "/shortlist"],
  ];
  const sources = [
    { name: "Resume PDF", value: data.by_source.resume || 0, color: "#14b8a6" },
    { name: "GitHub", value: data.by_source.github || 0, color: "#6366f1" },
  ].filter((s) => s.value > 0);
  const barColors = ["#ef4444", "#f97316", "#f59e0b", "#84cc16", "#10b981"];

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Your hiring pipeline at a glance" actions={actions} />

      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
        {stats.map(([label, value, Icon, to], i) => (
          <motion.button
            key={label} onClick={() => navigate(to)} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.07 }} whileHover={{ y: -3 }}
            className="card text-left"
          >
            <Icon className="mb-2 h-5 w-5 text-teal-600 dark:text-teal-400" />
            <div className="text-3xl font-bold"><CountUp to={value} /></div>
            <div className="muted text-sm">{label}</div>
          </motion.button>
        ))}
      </div>

      {(data.pending > 0 || data.waiting > 0 || data.failed > 0) && (
        <Card className="mb-4 flex flex-wrap items-center gap-2 !bg-amber-50 text-sm dark:!bg-amber-500/10">
          <Clock className="h-4 w-4" />
          {data.pending > 0 && <span>{data.pending} resumes are being screened.</span>}
          {data.waiting > 0 && <span>{data.waiting} are waiting for you to start.</span>}
          {data.failed > 0 && <span>{data.failed} failed. Open the job to retry.</span>}
        </Card>
      )}

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <ChartCard title="Candidates added, last 7 days" className="lg:col-span-2">
          <ResponsiveContainer>
            <AreaChart data={data.activity}>
              <defs>
                <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#14b8a6" stopOpacity={0.4} /><stop offset="100%" stopColor="#14b8a6" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b833" vertical={false} />
              <XAxis dataKey="day" tick={axis} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={axis} axisLine={false} tickLine={false} width={28} />
              <Tooltip />
              <Area type="monotone" dataKey="count" name="Candidates" stroke="#14b8a6" strokeWidth={2} fill="url(#fill)" />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Where candidates come from">
          {sources.length === 0 ? <p className="muted text-sm">No candidates yet.</p> : (
            <ResponsiveContainer>
              <PieChart>
                <Pie data={sources} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={3}>
                  {sources.map((s) => <Cell key={s.name} fill={s.color} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <ChartCard title="Score distribution" className="lg:col-span-2">
          <ResponsiveContainer>
            <BarChart data={data.score_buckets}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b833" vertical={false} />
              <XAxis dataKey="range" tick={axis} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={axis} axisLine={false} tickLine={false} width={28} />
              <Tooltip />
              <Bar dataKey="count" name="Candidates" radius={[6, 6, 0, 0]}>
                {data.score_buckets.map((_, i) => <Cell key={i} fill={barColors[i]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <Card>
          <h3 className="mb-3 font-semibold">Top shortlisted</h3>
          {data.top_shortlisted.length === 0 && <p className="muted text-sm">Nobody yet. Star a candidate to add them.</p>}
          {data.top_shortlisted.map((c) => (
            <button key={c.id} onClick={() => navigate(`/candidates/${c.id}`)} className="row-hover flex w-full items-center justify-between rounded-lg px-2 py-2 text-left text-sm">
              <span className="truncate">{c.name}<span className="muted"> · {c.job}</span></span><b>{c.score}</b>
            </button>
          ))}
        </Card>
      </div>

      <Card>
        <h3 className="mb-2 font-semibold">Recent jobs</h3>
        {data.recent_jobs.map((j) => (
          <motion.button key={j.id} whileHover={{ x: 4 }} onClick={() => navigate(`/jobs/${j.id}`)} className="row-hover flex w-full items-center justify-between rounded-lg px-2 py-2.5 text-left">
            <b>{j.title}</b>
            <span className="flex items-center gap-2 text-sm"><span className="muted">{j.candidates} candidates</span><Badge tone="teal">top {j.top}</Badge></span>
          </motion.button>
        ))}
      </Card>
    </>
  );
}
