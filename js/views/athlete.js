import { sb, callFn, isCoach } from "../api.js";
import { h, fmtDate, fmtDateTime, f0, f1, km, msgBox, toast } from "../ui.js";
import { fmtTime, cmsToKmh } from "../stats.js";
import { maxHrForm } from "./settings.js";

export async function renderAthlete(app, ctx, athleteId) {
  const [{ data: profile, error: pe }, { data: workouts, error: we }] = await Promise.all([
    sb.from("profiles").select("id, name, max_hr, role").eq("id", athleteId).maybeSingle(),
    sb.from("workouts").select("id, started_at, duration_s, distance_m, summary, status, title")
      .eq("athlete_id", athleteId).order("started_at", { ascending: false }).limit(300),
  ]);
  if (pe || we) throw (pe || we);
  if (ctx.stale()) return;
  if (!profile) { app.replaceChildren(h("p", { class: "err pad" }, "Athlete not found.")); return; }

  const rows = h("tbody", {});
  for (const w of workouts) {
    const receiving = w.status !== "complete";
    const s = w.summary || {};
    const go = () => (location.hash = `#/workout/${w.id}`);
    rows.append(h("tr", { class: "link" + (receiving ? " grey" : ""), onclick: go },
      h("td", {}, h("a", { href: `#/workout/${w.id}` }, fmtDate(w.started_at)), w.title ? h("div", { class: "muted small" }, w.title) : null),
      receiving
        ? h("td", { colspan: 5, style: "text-align:left" }, "Uploading…")
        : [h("td", {}, fmtTime(w.duration_s)), h("td", {}, km(w.distance_m)),
           h("td", {}, f1(cmsToKmh(s.avg_speed_cms))), h("td", {}, f0(s.avg_hr)), h("td", {}, f0(s.avg_spm))]));
  }

  const parts = [
    h("h1", {}, isCoach() ? profile.name || "Athlete" : "My workouts"),
    h("div", { class: "card table-wrap" },
      workouts.length
        ? h("table", {}, h("thead", {}, h("tr", {}, ...["Date", "Time", "km", "Avg km/h", "Avg HR", "Avg spm"].map((t) => h("th", {}, t)))), rows)
        : h("p", { class: "muted" }, "No workouts yet.")),
  ];

  if (isCoach()) {
    parts.push(h("div", { class: "card" }, h("h2", {}, "Max heart rate"), maxHrForm(athleteId, profile.max_hr)));
    const devBox = h("div", {}, h("p", { class: "muted" }, "Loading…"));
    const loadDevices = async () => {
      const { data, error } = await sb.from("devices").select("id, device_id, paired_at, revoked_at")
        .eq("athlete_id", athleteId).order("paired_at", { ascending: false });
      if (error) { devBox.replaceChildren(h("p", { class: "err" }, "Could not load devices.")); return; }
      devBox.replaceChildren(data.length
        ? h("div", { class: "table-wrap" }, h("table", {},
            h("thead", {}, h("tr", {}, h("th", {}, "Watch"), h("th", {}, "Paired"), h("th", {}, "Status"))),
            h("tbody", {}, data.map((d) => h("tr", {}, h("td", {}, d.device_id.slice(0, 8) + "…"),
              h("td", {}, fmtDateTime(d.paired_at)), h("td", {}, d.revoked_at ? "Revoked" : "Active"))))))
        : h("p", { class: "muted" }, "No watch paired."));
    };
    loadDevices();

    const msg = msgBox();
    const code = h("input", { type: "text", maxlength: 6, autocapitalize: "characters", autocomplete: "off", placeholder: "K7Q2XM", style: "text-transform:uppercase;letter-spacing:.2em" });
    const btn = h("button", { class: "btn accent", type: "submit" }, "Pair watch");
    parts.push(h("div", { class: "card" },
      h("h2", {}, "Watch"),
      devBox,
      h("form", { onsubmit: async (e) => {
        e.preventDefault(); msg.clear();
        const c = code.value.trim().toUpperCase();
        if (!/^[A-Z0-9]{6}$/.test(c)) return msg.err("Enter the 6-character code shown on the watch.");
        btn.disabled = true;
        try {
          await callFn("pair-claim", { code: c, athlete_id: athleteId });
          code.value = ""; toast("Watch paired"); msg.ok("Paired. The watch will connect within a few seconds.");
          loadDevices();
        } catch (err) { msg.err(err.message); }
        btn.disabled = false;
      } },
        h("label", {}, "Pairing code"),
        h("div", { class: "row" }, h("div", { class: "grow" }, code), btn), msg.el)));
  }
  app.replaceChildren(...parts);
}
