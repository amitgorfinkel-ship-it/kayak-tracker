// Tiny DOM helpers. Text is always set via text nodes (no innerHTML) so user data cannot inject markup.
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "value") el.value = v;
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

let toastTimer;
export function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2800);
}

export const fmtDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "-";
export const fmtDateTime = (iso) =>
  iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "-";

export const f1 = (v) => (typeof v === "number" ? v.toFixed(1) : "-");
export const f2 = (v) => (typeof v === "number" ? v.toFixed(2) : "-");
export const f0 = (v) => (typeof v === "number" ? String(Math.round(v)) : "-");
export const km = (m) => (typeof m === "number" ? (m / 1000).toFixed(2) : "-");

/** Parse "mm:ss", "h:mm:ss" or plain seconds. Returns integer seconds or null. */
export function parseTime(s) {
  s = String(s).trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) return null;
  return (m[1] ? parseInt(m[1], 10) * 3600 : 0) + parseInt(m[2], 10) * 60 + parseInt(m[3], 10);
}

/** Wire up a form button: disables during async work, shows error/ok text. */
export function msgBox() {
  const el = h("p", { class: "err", hidden: true });
  return {
    el,
    err(m) { el.className = "err"; el.textContent = m; el.hidden = false; },
    ok(m) { el.className = "okmsg"; el.textContent = m; el.hidden = false; },
    clear() { el.hidden = true; },
  };
}
