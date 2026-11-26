import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm";
import { SUPABASE_URL, SUPABASE_KEY } from "../config.js";

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

/** Current user: { id, email, profile } or null. */
export const state = { me: null };

export async function loadMe() {
  const { data } = await sb.auth.getSession();
  const session = data.session;
  if (!session) { state.me = null; return null; }
  const { data: profile } = await sb.from("profiles").select("id, role, name, max_hr").eq("id", session.user.id).maybeSingle();
  state.me = { id: session.user.id, email: session.user.email, profile: profile || { role: "athlete", name: "", max_hr: null } };
  return state.me;
}

export const isCoach = () => state.me?.profile?.role === "coach";

/** Call an edge function with the user's JWT. Returns parsed JSON or throws Error(message). */
export async function callFn(name, body) {
  const { data } = await sb.auth.getSession();
  const jwt = data.session?.access_token;
  if (!jwt) throw new Error("Not signed in");
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt}`, apikey: SUPABASE_KEY },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Network error");
  }
  let json = {};
  try { json = await res.json(); } catch { /* empty body */ }
  if (!res.ok) throw new Error(json.error || json.message || `Request failed (${res.status})`);
  return json;
}
