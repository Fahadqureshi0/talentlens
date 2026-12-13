import { useState } from "react";
import { motion } from "framer-motion";
import { Github, ShieldCheck, Quote, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "../api.js";
import { Button, Input } from "../components/ui.jsx";

export default function Login() {
  const [mode, setMode] = useState("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const result = mode === "in"
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password });
    setBusy(false);
    if (result.error) return toast.error(result.error.message);
    if (mode === "up") toast.success("Check your email to confirm your account.");
  };

  const github = async () => {
    const { error } = await supabase.auth.signInWithOAuth({ provider: "github", options: { redirectTo: window.location.origin } });
    if (error) toast.error(error.message);
  };

  const reset = async () => {
    if (!email) return toast.warning("Type your email first.");
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
    error ? toast.error(error.message) : toast.success("Reset email sent.");
  };

  const points = [
    [Quote, "Every score comes with a quote from the resume."],
    [ShieldCheck, "Fake quotes are caught and downgraded by code."],
    [Sparkles, "You decide. A score never rejects anyone."],
  ];

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-gradient-to-br from-slate-900 to-teal-900 p-12 text-white lg:flex">
        <div className="flex items-center gap-3"><img src="/favicon.svg" className="h-10 w-10" alt="" /><b className="text-xl">TalentLens</b></div>
        <div className="space-y-5">
          <h2 className="text-4xl font-bold leading-tight">Screen faster.<br />Trust every score.</h2>
          {points.map(([Icon, text], i) => (
            <motion.p key={text} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + i * 0.12 }} className="flex items-center gap-3 text-teal-100">
              <Icon className="h-5 w-5 shrink-0" />{text}
            </motion.p>
          ))}
        </div>
        <p className="text-sm text-teal-200/70">The LLM reads, the code verifies and scores, the recruiter decides.</p>
      </div>
      <div className="grid place-items-center p-6">
        <motion.form onSubmit={submit} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-sm space-y-4">
          <h1 className="text-2xl font-bold">{mode === "in" ? "Welcome back" : "Create your account"}</h1>
          <Button type="button" className="w-full" onClick={github}><Github className="h-4 w-4" />Continue with GitHub</Button>
          <div className="muted flex items-center gap-3 text-xs"><hr className="flex-1 border-slate-300 dark:border-slate-700" />or<hr className="flex-1 border-slate-300 dark:border-slate-700" /></div>
          <Input type="email" required aria-label="Email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Input type="password" required minLength={6} aria-label="Password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <Button type="submit" variant="primary" className="w-full" loading={busy}>{mode === "in" ? "Log in" : "Sign up"}</Button>
          <div className="flex justify-between text-sm">
            <button type="button" className="text-teal-600 hover:underline dark:text-teal-400" onClick={() => setMode(mode === "in" ? "up" : "in")}>
              {mode === "in" ? "Create an account" : "I already have an account"}
            </button>
            <button type="button" className="muted hover:underline" onClick={reset}>Forgot password?</button>
          </div>
        </motion.form>
      </div>
    </div>
  );
}
