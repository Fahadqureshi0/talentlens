import { useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { supabase } from "./api.js";
import Layout from "./components/Layout.jsx";
import Login from "./pages/Login.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Jobs from "./pages/Jobs.jsx";
import NewJob from "./pages/NewJob.jsx";
import JobDetail from "./pages/JobDetail.jsx";
import CandidateDetail from "./pages/CandidateDetail.jsx";
import Sourcing from "./pages/Sourcing.jsx";
import Pool from "./pages/Pool.jsx";
import Shortlist from "./pages/Shortlist.jsx";

// undefined = still checking, null = logged out, object = logged in
function useUser() {
  const [user, setUser] = useState(supabase ? undefined : { email: "Local dev mode" });
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setUser(data.session?.user ?? null));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => data.subscription.unsubscribe();
  }, []);
  return user;
}

export default function App() {
  const user = useUser();
  if (user === undefined) {
    return <div className="grid min-h-screen place-items-center"><Loader2 className="h-8 w-8 animate-spin text-teal-600" /></div>;
  }
  if (user === null) return <Login />;

  return (
    <Routes>
      <Route element={<Layout user={user} />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="jobs" element={<Jobs />} />
        <Route path="jobs/new" element={<NewJob />} />
        <Route path="jobs/:id" element={<JobDetail />} />
        <Route path="candidates/:id" element={<CandidateDetail />} />
        <Route path="sourcing" element={<Sourcing />} />
        <Route path="pool" element={<Pool />} />
        <Route path="shortlist" element={<Shortlist />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Route>
    </Routes>
  );
}
