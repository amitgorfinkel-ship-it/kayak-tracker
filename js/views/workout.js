import { sb, state, isCoach } from "../api.js";
import { h, fmtDateTime, f0, f1, f2, km, parseTime, msgBox, toast } from "../ui.js";
import { concatChunks, filterExcluded, summarize, splitLaps, zoneTimes, fmtTime, ZONES } from "../stats.js";
import { createChart, SERIES } from "../chart.js";

const tile = (label, value, sub, cls) =>
  h("div", { class: "tile" + (cls ? " " + cls : "") }, h("div", { class: "l" }, label), h("div", { class: "v" }, value), sub ? h("div", { class: "s" }, sub) : null);

export async function renderWorkout(app, ctx, workoutId) {
  const { data: w, error: we } = await sb.from("workouts").select("*").eq("id", workoutId).maybeSingle();
  if (we) throw we;
  if (!w) { app.replaceChildren(h("p", { class: "err pad" }, "Workout not found.")); return; }

  const [chunksR, exclR, notesR, athleteR] = await Promise.all([
    sb.from("workout_chunks").select("seq, samples").eq("workout_id", workoutId).order("seq"),
    sb.from("exclusions").select("id, start_s, end_s, created_by, created_at").eq("workout_id", workoutId).order("start_s"),
    sb.from("notes").select("id, author_id, body, created_at").eq("workout_id", workoutId).order("created_at"),
    sb.from("profiles").select("id, name, max_hr").eq("id", w.athlete_id).maybeSingle(),
  ]);
  for (const r of [chunksR, exclR, notesR, athleteR]) if (r.error) throw r.error;
  if (ctx.stale()) return;

  const me = state.me;
  const athlete = athleteR.data || { name: "", max_hr: null };
  const samples = concatChunks(chunksR.data || []);
  let exclusions = exclR.data || [];
  let notes = notesR.data || [];
  const view = { smoothing: false, hidden: {}, sel: null };
  let chart = null;

  // ----- title -----
  const titleBox = h("div", {});
  const renderTitle = () => {
    const text = w.title || "Workout";
    if (!isCoach()) { titleBox.replaceChildren(h("h1", {}, text)); return; }
    const input = h("input", { type: "text", maxlength: 120, value: w.title || "", placeholder: "Workout title", "aria-label": "Workout title" });
    const btn = h("button", { class: "btn", type: "button", onclick: async () => {
      const v = input.value.trim() || null;
      btn.disabled = true;
      const { error } = await sb.from("workouts").update({ title: v }).eq("id", w.id);
      btn.disabled = false;
      if (error) return toast("Could not save title");
      w.title = v; toast("Title saved");
    } }, "Save");
    titleBox.replaceChildren(h("div", { class: "title-edit" }, h("div", { class: "grow" }, input), btn));
  };
  renderTitle();

  // ----- stats (summary, laps, zones, exclusion list) -----
  const tilesBox = h("div", { class: "tiles" });
  const lapsBox = h("div", { class: "card" });
  const zonesBox = h("div", { class: "card" });
  const exclBox = h("div", {});
  const noteBox = h("p", { class: "muted small" });

  const renderStats = () => {
    const kept = filterExcluded(samples, exclusions);
    const s = summarize(kept);
    const lastT = samples.length ? samples[samples.length - 1][0] : 0;
    const duration = w.duration_s ?? lastT;
    const dist = w.distance_m ?? (samples.length ? samples[samples.length - 1][4] : null);
    tilesBox.replaceChildren(
      tile("Time", fmtTime(duration)), tile("Distance km", km(dist)),
      tile("Avg km/h", f1(s.avgSpeedKmh), null, "accent"), tile("Max km/h", f1(s.maxSpeedKmh)),
      tile("Avg HR", f0(s.avgHr)), tile("Max HR", f0(s.maxHr)),
      tile("Avg spm", f0(s.avgSpm)), tile("Max spm", f0(s.maxSpm)),
      tile("Avg DPS m", f2(s.avgDps), "m per stroke"));
    noteBox.textContent = exclusions.length ? `(${exclusions.length} excluded range${exclusions.length === 1 ? "" : "s"})` : "";

    // laps
    const laps = splitLaps(samples, w.laps, duration);
    lapsBox.replaceChildren(h("h2", {}, "Laps"),
      laps.length && samples.length
        ? h("div", { class: "table-wrap" }, h("table", {},
            h("thead", {}, h("tr", {}, ...["Lap", "Time", "km", "Avg km/h", "Avg HR", "Avg spm", "Avg DPS"].map((t) => h("th", {}, t)))),
            h("tbody", {}, laps.map((l) => {
              const ls = summarize(filterExcluded(l.samples, exclusions));
              return h("tr", {}, h("td", {}, l.index), h("td", {}, fmtTime(l.durationS)), h("td", {}, km(l.distanceM)),
                h("td", {}, f1(ls.avgSpeedKmh)), h("td", {}, f0(ls.avgHr)), h("td", {}, f0(ls.avgSpm)), h("td", {}, f2(ls.avgDps)));
            }))))
        : h("p", { class: "muted" }, "No lap data."));

    // zones
    zonesBox.replaceChildren(h("h2", {}, "Heart rate zones"));
    if (!athlete.max_hr) {
      zonesBox.append(h("p", { class: "muted" },
        isCoach() ? "Set this athlete's max heart rate on the athlete page to see zones." : "Set your max heart rate in ",
        isCoach() ? null : h("a", { href: "#/settings" }, "Settings"), isCoach() ? null : " to see zones."));
    } else {
      const z = zoneTimes(kept, athlete.max_hr, w.interval_s || 1);
      zonesBox.append(h("p", { class: "muted small" }, `Max HR ${athlete.max_hr} bpm`));
      z.zones.forEach((zz, i) => {
        const def = ZONES[i];
        zonesBox.append(h("div", { class: "zone" },
          h("span", {}, `Z${zz.id} ${Math.round(def.lo * 100)}-${Math.round(def.hi * 100)}%`),
          h("div", { class: "bar" }, h("div", { style: `width:${zz.pct.toFixed(1)}%` })),
          h("span", { class: "t" }, `${fmtTime(zz.seconds)} ${Math.round(zz.pct)}%`)));
      });
      if (z.belowS) zonesBox.append(h("p", { class: "muted small" }, `Below Z1: ${fmtTime(z.belowS)}`));
    }

    // exclusion list
    exclBox.replaceChildren(...exclusions.map((e) =>
      h("div", { class: "excl-row" }, h("span", {}, `${fmtTime(e.start_s)} - ${fmtTime(e.end_s)}`),
        h("button", { class: "btn danger small", type: "button", onclick: async () => {
          const { error } = await sb.from("exclusions").delete().eq("id", e.id);
          if (error) return toast("Could not delete");
          exclusions = exclusions.filter((x) => x.id !== e.id);
          refresh(true);
        } }, "Delete"))));
  };

  // ----- chart card -----
  const chartBox = h("div", { id: "chart" });
  const drawChart = () => {
    if (chart) { chart.destroy(); chart = null; }
    chartBox.replaceChildren();
    if (!samples.length) return;
    chart = createChart(chartBox, {
      samples, exclusions, hidden: view.hidden, smoothing: view.smoothing,
      onSelect: (a, b) => { view.sel = [a, b]; fromIn.value = fmtTime(a); toIn.value = fmtTime(b); },
    });
  };
  function refresh(redrawChart) { renderStats(); if (redrawChart) drawChart(); }

  const chips = h("div", { class: "chips" },
    ...SERIES.map((s) => h("label", { class: "chip" },
      h("input", { type: "checkbox", checked: true, onchange: (e) => { view.hidden[s.key] = !e.target.checked; drawChart(); } }),
      h("i", { style: `background:var(${s.color})` }), s.label)),
    h("label", { class: "chip" },
      h("input", { type: "checkbox", onchange: (e) => { view.smoothing = e.target.checked; drawChart(); } }), "Smooth 5 s"));

  const fromIn = h("input", { type: "text", placeholder: "mm:ss", inputmode: "numeric", autocomplete: "off" });
  const toIn = h("input", { type: "text", placeholder: "mm:ss", inputmode: "numeric", autocomplete: "off" });
  const exMsg = msgBox();
  const exBtn = h("button", { class: "btn accent full", type: "button", onclick: async () => {
    exMsg.clear();
    const a = parseTime(fromIn.value), b = parseTime(toIn.value);
    if (a === null || b === null || a < 0 || b <= a) return exMsg.err("Enter a valid range (from < to), e.g. 02:10 to 03:00.");
    exBtn.disabled = true;
    const { data, error } = await sb.from("exclusions").insert({ workout_id: w.id, start_s: a, end_s: b, created_by: me.id })
      .select("id, start_s, end_s, created_by, created_at").single();
    exBtn.disabled = false;
    if (error) return exMsg.err("Could not save: " + error.message);
    exclusions = [...exclusions, data].sort((p, q) => p.start_s - q.start_s);
    fromIn.value = toIn.value = ""; view.sel = null;
    refresh(true);
  } }, "Exclude from averages");

  const chartCard = h("div", { class: "card" },
    h("h2", {}, "Chart"),
    samples.length ? [chips, chartBox,
      h("p", { class: "muted small" }, "Drag across the chart to select a range, or type it below. Shaded areas are excluded from averages."),
      h("div", { class: "excl-form" },
        h("div", {}, h("label", {}, "From"), fromIn), h("div", {}, h("label", {}, "To"), toIn), exBtn),
      exMsg.el, h("div", {}, exclBox), noteBox]
      : h("p", { class: "muted" }, w.status === "complete" ? "No samples recorded." : "Uploading…"));

  // ----- notes -----
  const names = new Map([[w.athlete_id, athlete.name || "Athlete"], [me.id, "You"]]);
  const authorIds = [...new Set(notes.map((n) => n.author_id).filter((i) => i && !names.has(i)))];
  if (authorIds.length) {
    const { data } = await sb.from("profiles").select("id, name").in("id", authorIds);
    for (const p of data || []) names.set(p.id, p.name || "User");
  }
  const authorLabel = (id) => names.get(id) || (id ? "Coach" : "Deleted user");
  const noteList = h("div", {});
  const renderNotes = () => {
    noteList.replaceChildren(...(notes.length ? notes.map((n) =>
      h("div", { class: "note" },
        h("div", { class: "meta" }, h("span", {}, `${authorLabel(n.author_id)} - ${fmtDateTime(n.created_at)}`),
          n.author_id === me.id ? h("button", { class: "btn danger small", type: "button", onclick: async () => {
            const { error } = await sb.from("notes").delete().eq("id", n.id);
            if (error) return toast("Could not delete");
            notes = notes.filter((x) => x.id !== n.id); renderNotes();
          } }, "Delete") : null),
        h("p", {}, n.body))) : [h("p", { class: "muted" }, "No notes yet.")]));
  };
  renderNotes();
  const nta = h("textarea", { rows: 3, maxlength: 5000, placeholder: "Add a note" });
  const nMsg = msgBox();
  const nBtn = h("button", { class: "btn", type: "submit" }, "Add note");
  const noteForm = h("form", { onsubmit: async (e) => {
    e.preventDefault(); nMsg.clear();
    const body = nta.value.trim();
    if (!body) return;
    nBtn.disabled = true;
    const { data, error } = await sb.from("notes").insert({ workout_id: w.id, author_id: me.id, body })
      .select("id, author_id, body, created_at").single();
    nBtn.disabled = false;
    if (error) return nMsg.err("Could not save note: " + error.message);
    notes = [...notes, data]; nta.value = ""; renderNotes();
  } }, nta, h("p", {}, nBtn), nMsg.el);

  // ----- layout -----
  const back = isCoach() ? `#/athlete/${w.athlete_id}` : "#/workouts";
  app.replaceChildren(
    h("p", {}, h("a", { href: back }, "< " + (isCoach() ? athlete.name || "Athlete" : "My workouts"))),
    titleBox,
    h("p", { class: "muted" }, fmtDateTime(w.started_at) + (w.status !== "complete" ? " - Uploading…" : "")),
    tilesBox, chartCard, lapsBox, zonesBox,
    h("div", { class: "card" }, h("h2", {}, "Notes"), noteList, noteForm));
  renderStats();
  drawChart();
}
