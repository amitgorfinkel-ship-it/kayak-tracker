import { sb, callFn } from "../api.js";
import { h, fmtDate, msgBox } from "../ui.js";

export async function renderAthletes(app, ctx) {
  const weekAgo = Date.now() - 7 * 86400000;
  const [{ data: athletes, error: e1 }, { data: workouts, error: e2 }] = await Promise.all([
    sb.from("profiles").select("id, name").eq("role", "athlete").order("name"),
    sb.from("workouts").select("athlete_id, started_at").eq("status", "complete").order("started_at", { ascending: false }).limit(1000),
  ]);
  if (e1 || e2) throw (e1 || e2);
  if (ctx.stale()) return;

  const info = new Map();
  for (const w of workouts || []) {
    const i = info.get(w.athlete_id) || { last: w.started_at, week: 0 };
    if (new Date(w.started_at).getTime() >= weekAgo) i.week++;
    info.set(w.athlete_id, i);
  }

  const list = h("tbody", {});
  for (const a of athletes) {
    const i = info.get(a.id);
    list.append(h("tr", { class: "link", onclick: () => (location.hash = `#/athlete/${a.id}`) },
      h("td", {}, h("a", { href: `#/athlete/${a.id}` }, a.name || "(no name)")),
      h("td", {}, i ? fmtDate(i.last) : "-"),
      h("td", {}, i ? i.week : 0)));
  }

  // add athlete form
  const msg = msgBox();
  const name = h("input", { type: "text", maxlength: 80, autocomplete: "off" });
  const email = h("input", { type: "email", autocomplete: "off" });
  const pw = h("input", { type: "text", autocomplete: "off", placeholder: "At least 8 characters" });
  const btn = h("button", { class: "btn", type: "submit" }, "Create athlete");
  const form = h("form", { class: "card", hidden: true, onsubmit: async (e) => {
    e.preventDefault(); msg.clear(); btn.disabled = true;
    try {
      const r = await callFn("coach-create-user", { name: name.value.trim(), email: email.value.trim(), password: pw.value });
      location.hash = `#/athlete/${r.athlete_id}`;
    } catch (err) { msg.err(err.message); }
    btn.disabled = false;
  } },
    h("h2", {}, "Add athlete"),
    h("label", {}, "Name"), name,
    h("label", {}, "Email"), email,
    h("label", {}, "Temporary password"), pw,
    h("p", { class: "muted small" }, "Give the athlete this password; they can change it in Settings."),
    h("p", {}, btn), msg.el);

  app.replaceChildren(
    h("div", { class: "row between" }, h("h1", {}, "Athletes"),
      h("button", { class: "btn accent", type: "button", onclick: () => (form.hidden = !form.hidden) }, "Add athlete")),
    form,
    h("div", { class: "card table-wrap" },
      athletes.length
        ? h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Athlete"), h("th", {}, "Last workout"), h("th", {}, "This week"))), list)
        : h("p", { class: "muted" }, "No athletes yet.")));
}
