import { createClient } from "@supabase/supabase-js";

export const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_KEY;

// null when Supabase is not configured: the app then runs in local dev mode without login
export const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

async function authHeaders() {
  if (!supabase) return {};
  const { data } = await supabase.auth.getSession();
  return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {};
}

export async function api(path, options = {}) {
  const headers = await authHeaders();
  let body = options.body;
  if (options.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.json);
  }
  const res = await fetch(API_URL + path, { method: options.method || "GET", headers, body });
  if (!res.ok) {
    const error = await res.json().catch(() => ({}));
    throw new Error(error.detail || res.statusText);
  }
  return res.json();
}

export function toForm(files) {
  const form = new FormData();
  files.forEach((file) => form.append("files", file));
  return form;
}

export async function downloadCsv(path, filename) {
  const res = await fetch(API_URL + path, { headers: await authHeaders() });
  if (!res.ok) throw new Error("Download failed");
  const blob = new Blob([await res.text()], { type: "text/csv" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
}
