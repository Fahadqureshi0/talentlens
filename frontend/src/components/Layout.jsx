import { useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { Command } from "cmdk";
import { LayoutDashboard, Briefcase, PlusCircle, Github, Users, Star, Menu, Search, Sun, Moon, EyeOff, LogOut, ChevronsLeft, ChevronsRight, X } from "lucide-react";
import { api, supabase } from "../api.js";
import { useTheme, useBlind } from "../context.jsx";
import { Switch } from "./ui.jsx";

const links = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/jobs", label: "Jobs", icon: Briefcase },
  { to: "/jobs/new", label: "New job", icon: PlusCircle },
  { to: "/sourcing", label: "GitHub sourcing", icon: Github },
  { to: "/pool", label: "Talent pool", icon: Users },
  { to: "/shortlist", label: "Shortlist", icon: Star },
];

function isActive(link, path) {
  if (link.to === "/jobs") return path.startsWith("/jobs") && !path.startsWith("/jobs/new");
  return path.startsWith(link.to);
}

function SidebarContent({ collapsed, onNavigate, user }) {
  const { pathname } = useLocation();
  return (
    <div className="flex h-full flex-col">
      <Link to="/dashboard" onClick={onNavigate} className="mb-6 flex items-center gap-3 px-2">
        <img src="/favicon.svg" alt="" className="h-9 w-9" />
        {!collapsed && <span className="text-lg font-bold">TalentLens</span>}
      </Link>
      <nav className="flex-1 space-y-1">
        {links.map((link) => {
          const active = isActive(link, pathname);
          return (
            <Link
              key={link.to} to={link.to} onClick={onNavigate} title={collapsed ? link.label : undefined}
              className={`relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${active ? "text-teal-700 dark:text-teal-300" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}
            >
              {active && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-lg bg-teal-50 dark:bg-teal-500/10" />}
              <link.icon className="relative h-5 w-5 shrink-0" />
              {!collapsed && <span className="relative">{link.label}</span>}
            </Link>
          );
        })}
      </nav>
      <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-800">
        {!collapsed && <p className="muted mb-2 truncate px-2 text-xs">{user.email}</p>}
        {supabase && (
          <button onClick={() => supabase.auth.signOut()} title="Log out" className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
            <LogOut className="h-5 w-5 shrink-0" />
            {!collapsed && "Log out"}
          </button>
        )}
      </div>
    </div>
  );
}

function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return (
    <button onClick={toggle} aria-label="Toggle dark mode" title="Dark / light mode" className="btn btn-ghost relative !p-2">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={theme} initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }} transition={{ duration: 0.15 }}>
          {theme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

const itemClass = "flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm data-[selected=true]:bg-teal-50 data-[selected=true]:text-teal-800 dark:data-[selected=true]:bg-teal-500/10 dark:data-[selected=true]:text-teal-200";

function CommandPalette({ open, setOpen }) {
  const navigate = useNavigate();
  const { toggle } = useTheme();
  const { blind, setBlind } = useBlind();
  const jobs = useQuery({ queryKey: ["jobs"], queryFn: () => api("/api/jobs"), enabled: open });

  const run = (action) => () => { setOpen(false); action(); };
  return (
    <Command.Dialog
      open={open} onOpenChange={setOpen} label="Search"
      overlayClassName="fixed inset-0 z-[60] bg-black/40"
      contentClassName="fixed left-1/2 top-[15%] z-[61] w-[92vw] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700"
    >
      <Command.Input placeholder="Jump to a page or job…" className="w-full border-b border-slate-200 bg-transparent px-4 py-3 text-sm outline-none dark:border-slate-700" />
      <Command.List className="max-h-80 overflow-auto p-2">
        <Command.Empty className="muted p-4 text-center text-sm">Nothing found.</Command.Empty>
        <Command.Group heading="Pages" className="text-xs text-slate-400">
          {links.map((l) => (
            <Command.Item key={l.to} value={l.label} onSelect={run(() => navigate(l.to))} className={itemClass}>
              <l.icon className="h-4 w-4" />{l.label}
            </Command.Item>
          ))}
        </Command.Group>
        {jobs.data?.length > 0 && (
          <Command.Group heading="Jobs" className="text-xs text-slate-400">
            {jobs.data.map((j) => (
              <Command.Item key={j.id} value={`job ${j.title} ${j.id}`} onSelect={run(() => navigate(`/jobs/${j.id}`))} className={itemClass}>
                <Briefcase className="h-4 w-4" />{j.title}<span className="muted ml-auto text-xs">{j.candidates} candidates</span>
              </Command.Item>
            ))}
          </Command.Group>
        )}
        <Command.Group heading="Actions" className="text-xs text-slate-400">
          <Command.Item value="toggle dark light theme" onSelect={run(toggle)} className={itemClass}><Moon className="h-4 w-4" />Toggle dark / light mode</Command.Item>
          <Command.Item value="toggle blind mode" onSelect={run(() => setBlind(!blind))} className={itemClass}><EyeOff className="h-4 w-4" />{blind ? "Turn blind mode off" : "Turn blind mode on"}</Command.Item>
        </Command.Group>
      </Command.List>
    </Command.Dialog>
  );
}

export default function Layout({ user }) {
  const { pathname } = useLocation();
  const { blind, setBlind } = useBlind();
  const [collapsed, setCollapsed] = useState(localStorage.getItem("tl-collapsed") === "1");
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);

  useEffect(() => { localStorage.setItem("tl-collapsed", collapsed ? "1" : "0"); }, [collapsed]);
  useEffect(() => { setDrawer(false); }, [pathname]);
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex min-h-screen">
      {/* desktop sidebar */}
      <motion.aside
        animate={{ width: collapsed ? 76 : 256 }} transition={{ duration: 0.2 }}
        className="sticky top-0 hidden h-screen shrink-0 border-r border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 lg:block"
      >
        <SidebarContent collapsed={collapsed} user={user} />
        <button onClick={() => setCollapsed(!collapsed)} aria-label="Collapse sidebar" className="absolute -right-3 top-8 grid h-6 w-6 place-items-center rounded-full bg-white shadow ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
          {collapsed ? <ChevronsRight className="h-3.5 w-3.5" /> : <ChevronsLeft className="h-3.5 w-3.5" />}
        </button>
      </motion.aside>

      {/* mobile drawer */}
      <AnimatePresence>
        {drawer && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-black/40 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawer(false)} />
            <motion.aside className="fixed inset-y-0 left-0 z-50 w-64 bg-white p-3 shadow-xl dark:bg-slate-900 lg:hidden" initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }} transition={{ type: "tween", duration: 0.2 }}>
              <button onClick={() => setDrawer(false)} className="btn btn-ghost absolute right-2 top-2 !p-1" aria-label="Close menu"><X className="h-5 w-5" /></button>
              <SidebarContent collapsed={false} user={user} onNavigate={() => setDrawer(false)} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-slate-200 bg-white/80 px-4 py-3 backdrop-blur dark:border-slate-800 dark:bg-slate-900/80">
          <button onClick={() => setDrawer(true)} className="btn btn-ghost !p-2 lg:hidden" aria-label="Open menu"><Menu className="h-5 w-5" /></button>
          <button onClick={() => setPalette(true)} className="btn btn-default w-full max-w-xs justify-start !font-normal text-slate-500">
            <Search className="h-4 w-4" />Search…<kbd className="ml-auto rounded bg-slate-100 px-1.5 text-xs dark:bg-slate-700">Ctrl K</kbd>
          </button>
          <div className="ml-auto flex items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm" title="Hide names and photos">
              <EyeOff className="h-4 w-4" /><span className="hidden sm:inline">Blind mode</span>
              <Switch checked={blind} onChange={setBlind} label="Blind mode" />
            </label>
            <ThemeToggle />
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-6">
          <motion.div key={pathname} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
            <Outlet />
          </motion.div>
        </main>
      </div>
      <CommandPalette open={palette} setOpen={setPalette} />
    </div>
  );
}
