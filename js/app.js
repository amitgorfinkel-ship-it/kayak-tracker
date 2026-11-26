import { sb, state, loadMe, isCoach } from "./api.js";
import { h, msgBox } from "./ui.js";
import { renderAthletes } from "./views/athletes.js";
import { renderAthlete } from "./views/athlete.js";
import { renderWorkout } from "./views/workout.js";
import { renderSettings } from "./views/settings.js";

const app = document.getElementById("app");
const nav = document.getElementById("nav");
let renderId = 0;

// Recovery/invite links arrive as #access_token=...&type=recovery. Capture before anything touches the hash.
const initialHash = location.hash;
let recoveryMode = /[#&]type=(recovery|invite)\b/.test(initialHash);
let loginNotice = /[#&]error_description=/.test(initialHash) ? "This link is invalid or has expired. Use Forgot password to get a new one." : "";

// One-time links built from a token hash: ?token_hash=...&type=recovery|invite
const qs = new URLSearchParams(location.search);
let otpReady = Promise.resolve();
if (qs.get("token_hash") && /^(recovery|invite)$/.test(qs.get("type") || "")) {
  recoveryMode = true;
  otpReady = sb.auth.verifyOtp({ token_hash: qs.get("token_hash"), type: qs.get("type") })
    .then(({ error }) => { if (error) loginNotice = "This link is invalid or has expired. Use Forgot password to get a new one."; })
    .finally(() => history.replaceState(null, "", location.pathname + "#/"));
}

function cleanUrl() {
  history.replaceState(null, "", location.pathname + location.search + "#/");
}

function renderSetPassword() {
  nav.hidden = true;
  const msg = msgBox();
  const p1 = h("input", { type: "password", autocomplete: "new-password", required: true });
  const p2 = h("input", { type: "password", autocomplete: "new-password", required: true });
  const btn = h("button", { class: "btn", type: "submit" }, "Set password");
  app.replaceChildren(h("form", { class: "card login", onsubmit: async (e) => {
    e.preventDefault(); msg.clear();
    if (p1.value.length < 8) return msg.err("Password must be at least 8 characters.");
    if (p1.value !== p2.value) return msg.err("Passwords do not match.");
    btn.disabled = true;
    const { error } = await sb.auth.updateUser({ password: p1.value });
    btn.disabled = false;
    if (error) return msg.err("Could not set password: " + error.message);
    recoveryMode = false;
    cleanUrl();
    await loadMe();
    route();
  } },
    h("h1", {}, "Set your password"),
    h("label", {}, "New password"), p1,
    h("label", {}, "Repeat new password"), p2,
    h("p", {}, btn), msg.el));
}

function renderForgot() {
  nav.hidden = true;
  const msg = msgBox();
  const email = h("input", { type: "email", autocomplete: "username", required: true });
  const btn = h("button", { class: "btn", type: "submit" }, "Send reset link");
  app.replaceChildren(h("form", { class: "card login", onsubmit: async (e) => {
    e.preventDefault(); msg.clear(); btn.disabled = true;
    const { error } = await sb.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: location.origin + location.pathname });
    btn.disabled = false;
    if (error) return msg.err("Could not send the email: " + error.message);
    msg.ok("If this email has an account, a reset link is on its way.");
  } },
    h("h1", {}, "Forgot password"),
    h("label", {}, "Email"), email,
    h("p", {}, btn), msg.el,
    h("p", {}, h("a", { href: "#/login" }, "Back to sign in"))));
}

function renderLogin() {
  nav.hidden = true;
  const msg = msgBox();
  if (loginNotice) { msg.err(loginNotice); loginNotice = ""; }
  const email = h("input", { type: "email", autocomplete: "username", required: true });
  const pw = h("input", { type: "password", autocomplete: "current-password", required: true });
  const btn = h("button", { class: "btn", type: "submit" }, "Sign in");
  const form = h("form", { class: "card login", onsubmit: async (e) => {
    e.preventDefault();
    msg.clear(); btn.disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pw.value });
    btn.disabled = false;
    if (error) return msg.err("Sign-in failed. Check email and password.");
    await loadMe();
    location.hash = "#/";
    route();
  } },
    h("h1", {}, "Kayak Tracker"),
    h("label", {}, "Email"), email,
    h("label", {}, "Password"), pw,
    h("p", {}, btn), msg.el,
    h("p", {}, h("a", { href: "#/forgot" }, "Forgot password?")),
    h("p", { class: "muted small" }, "Accounts are created by your coach."));
  app.replaceChildren(form);
}

function renderNav(active) {
  const links = isCoach()
    ? [["#/athletes", "Athletes", "athletes"], ["#/settings", "Settings", "settings"]]
    : [["#/workouts", "Workouts", "workouts"], ["#/settings", "Settings", "settings"]];
  nav.replaceChildren(
    h("span", { class: "brand" }, "Kayak Tracker"),
    ...links.map(([href, label, key]) => h("a", { href, class: key === active ? "active" : "" }, label)),
    h("button", { type: "button", onclick: async () => { await sb.auth.signOut(); state.me = null; location.hash = "#/login"; route(); } }, "Sign out"),
  );
  nav.hidden = false;
}

async function route() {
  const id = ++renderId;
  await otpReady;
  // getSession waits for supabase-js to finish parsing any token hash
  await sb.auth.getSession();
  if (id !== renderId) return;
  if (recoveryMode) {
    const { data } = await sb.auth.getSession();
    if (data.session) return renderSetPassword();
    recoveryMode = false; // link failed
    if (!loginNotice) loginNotice = "This link is invalid or has expired. Use Forgot password to get a new one.";
    cleanUrl();
  }
  const parts = (location.hash.replace(/^#\/?/, "") || "").split("/").filter(Boolean);
  if (parts[0] === "forgot" && !state.me) { await loadMe(); if (!state.me) return renderForgot(); }
  if (!state.me) await loadMe();
  if (!state.me) return renderLogin();
  if (id !== renderId) return;
  const [page, arg] = parts;
  const ctx = { stale: () => id !== renderId };
  const go = (active, fn) => { renderNav(active); app.replaceChildren(h("p", { class: "muted pad" }, "Loading…")); return fn().catch((e) => {
    console.error(e);
    if (!ctx.stale()) app.replaceChildren(h("p", { class: "err pad" }, "Something went wrong: " + (e.message || e)));
  }); };

  if (page === "login" || !page) { location.replace(isCoach() ? "#/athletes" : "#/workouts"); return; }
  if (page === "athletes" && isCoach()) return go("athletes", () => renderAthletes(app, ctx));
  if (page === "workouts" && !isCoach()) return go("workouts", () => renderAthlete(app, ctx, state.me.id));
  if (page === "athlete" && arg) return go(isCoach() ? "athletes" : "workouts", () => renderAthlete(app, ctx, arg));
  if (page === "workout" && arg) return go(isCoach() ? "athletes" : "workouts", () => renderWorkout(app, ctx, arg));
  if (page === "settings") return go("settings", () => renderSettings(app, ctx));
  location.replace(isCoach() ? "#/athletes" : "#/workouts");
}

addEventListener("hashchange", route);
sb.auth.onAuthStateChange((ev) => {
  if (ev === "SIGNED_OUT") state.me = null;
  if (ev === "PASSWORD_RECOVERY") { recoveryMode = true; setTimeout(route, 0); }
});
route();
