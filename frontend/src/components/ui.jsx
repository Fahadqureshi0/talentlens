import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Loader2, UploadCloud, X } from "lucide-react";
import { useBlind } from "../context.jsx";

export function Card({ className = "", children, ...rest }) {
  return <div className={`card ${className}`} {...rest}>{children}</div>;
}

const buttonStyles = {
  default: "btn-default",
  primary: "btn-primary",
  danger: "btn-danger",
  ghost: "btn-ghost",
};

export function Button({ variant = "default", loading = false, className = "", children, ...rest }) {
  return (
    <motion.button
      whileTap={{ scale: 0.96 }}
      className={`btn ${buttonStyles[variant]} ${className}`}
      {...rest}
      disabled={loading || rest.disabled}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </motion.button>
  );
}

export function Input({ className = "", ...rest }) {
  return <input className={`input ${className}`} {...rest} />;
}

const badgeStyles = {
  met: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  partial: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  not_shown: "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300",
  teal: "bg-teal-100 text-teal-800 dark:bg-teal-500/15 dark:text-teal-300",
  slate: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  red: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
};

export function Badge({ tone = "slate", children }) {
  return <span className={`badge ${badgeStyles[tone]}`}>{children}</span>;
}

export function Skeleton({ rows = 3, height = "h-16" }) {
  return (
    <div className="space-y-3" aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className={`${height} animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800`} />
      ))}
    </div>
  );
}

export function QueryState({ error, children }) {
  if (error) return <p role="alert" className="text-red-600 dark:text-red-400">{error.message}</p>;
  return children;
}

export function Empty({ icon: Icon, title, text, action }) {
  return (
    <div className="flex flex-col items-center py-10 text-center">
      {Icon && <div className="mb-3 rounded-full bg-teal-50 p-3 text-teal-600 dark:bg-teal-500/10 dark:text-teal-400"><Icon className="h-6 w-6" /></div>}
      <p className="font-semibold">{title}</p>
      {text && <p className="muted mt-1 max-w-sm text-sm">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-6 flex flex-wrap items-center gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="muted text-sm">{subtitle}</p>}
      </div>
      <div className="ml-auto flex flex-wrap gap-2">{actions}</div>
    </div>
  );
}

export function CountUp({ to }) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    let start = null;
    let frame;
    const step = (time) => {
      if (start === null) start = time;
      const progress = Math.min(1, (time - start) / 700);
      setValue(Math.round(to * progress));
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [to]);
  return <>{value}</>;
}

export function scoreColor(score) {
  if (score >= 75) return "#10b981";
  if (score >= 50) return "#f59e0b";
  return "#ef4444";
}

export function Ring({ value, size = 52 }) {
  const circumference = 2 * Math.PI * 22;
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" role="img" aria-label={`Score ${value}`}>
      <circle cx="28" cy="28" r="22" fill="none" strokeWidth="6" className="stroke-slate-200 dark:stroke-slate-700" />
      <motion.circle
        cx="28" cy="28" r="22" fill="none" strokeWidth="6" strokeLinecap="round"
        stroke={scoreColor(value)} strokeDasharray={circumference} transform="rotate(-90 28 28)"
        initial={{ strokeDashoffset: circumference }}
        animate={{ strokeDashoffset: circumference * (1 - value / 100) }}
        transition={{ duration: 0.8 }}
      />
      <text x="28" y="33" textAnchor="middle" fontSize="15" fontWeight="700" className="fill-slate-900 dark:fill-slate-100">
        {Math.round(value)}
      </text>
    </svg>
  );
}

export function Switch({ checked, onChange, label }) {
  return (
    <button
      role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${checked ? "justify-end bg-teal-500" : "justify-start bg-slate-300 dark:bg-slate-600"}`}
    >
      <motion.span layout transition={{ type: "spring", stiffness: 500, damping: 30 }} className="h-5 w-5 rounded-full bg-white shadow" />
    </button>
  );
}

// Buttons in a row where the selected one has a sliding highlight
export function Segmented({ id, value, options, onChange }) {
  return (
    <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
      {options.map(([key, label]) => (
        <button
          key={key} onClick={() => onChange(key)}
          className={`relative rounded-md px-3 py-1 text-xs font-medium ${value === key ? "text-white" : "text-slate-600 dark:text-slate-300"}`}
        >
          {value === key && (
            <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-md bg-teal-600" transition={{ type: "spring", stiffness: 400, damping: 32 }} />
          )}
          <span className="relative">{label}</span>
        </button>
      ))}
    </div>
  );
}

export function Modal({ open, title, children, onClose }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div
            initial={{ scale: 0.95, y: 10 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0 }}
            className="card w-full max-w-md" onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center">
              <h3 className="text-lg font-semibold">{title}</h3>
              <button className="btn btn-ghost ml-auto !p-1" onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function ConfirmModal({ open, title, text, confirmLabel = "Delete", onConfirm, onClose }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try { await onConfirm(); } finally { setBusy(false); onClose(); }
  };
  return (
    <Modal open={open} title={title} onClose={onClose}>
      <p className="muted mb-4 text-sm">{text}</p>
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="danger" loading={busy} onClick={run}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}

export function Drop({ onFiles, label, loading = false }) {
  const [over, setOver] = useState(false);
  const inputRef = useRef();
  return (
    <motion.div
      animate={{ scale: over ? 1.01 : 1 }}
      onClick={() => inputRef.current.click()}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); onFiles([...e.dataTransfer.files]); }}
      className={`cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${over ? "border-teal-500 bg-teal-50 dark:bg-teal-500/10" : "border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900"}`}
    >
      {loading ? <Loader2 className="mx-auto h-7 w-7 animate-spin text-teal-600" /> : <UploadCloud className="mx-auto h-7 w-7 text-teal-600" />}
      <p className="mt-2 font-medium">{label}</p>
      <p className="muted text-sm">Drag PDFs here or click to browse</p>
      <input ref={inputRef} type="file" accept=".pdf" multiple hidden onChange={(e) => { onFiles([...e.target.files]); e.target.value = ""; }} />
    </motion.div>
  );
}

// Name and picture that respect blind mode
export function candidateName(blind, id, name) {
  return blind ? `Candidate #${id}` : name;
}

export function Avatar({ src, name, size = 36 }) {
  const { blind } = useBlind();
  if (src && !blind) return <img src={src} alt="" width={size} height={size} className="rounded-full" style={{ width: size, height: size }} />;
  return (
    <div style={{ width: size, height: size }} className="grid shrink-0 place-items-center rounded-full bg-slate-200 text-xs font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-200">
      {blind ? "?" : (name || "?").slice(0, 1).toUpperCase()}
    </div>
  );
}
