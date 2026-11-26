import { sb, state, loadMe, isCoach } from "../api.js";
import { h, msgBox, toast } from "../ui.js";

/** Max-HR form for a profile id (own for athletes, any for coach). */
export function maxHrForm(profileId, current, onSaved) {
  const msg = msgBox();
  const input = h("input", { type: "number", min: 100, max: 250, step: 1, inputmode: "numeric", value: current ?? "" });
  const btn = h("button", { class: "btn", type: "submit" }, "Save");
  return h("form", { onsubmit: async (e) => {
    e.preventDefault(); msg.clear();
    const v = parseInt(input.value, 10);
    if (!Number.isInteger(v) || v < 100 || v > 250) return msg.err("Enter a value from 100 to 250.");
    btn.disabled = true;
    const { error } = await sb.from("profiles").update({ max_hr: v }).eq("id", profileId);
    btn.disabled = false;
    if (error) return msg.err("Could not save: " + error.message);
    if (profileId === state.me.id) { state.me.profile.max_hr = v; }
    toast("Max heart rate saved");
    if (onSaved) onSaved(v);
  } },
    h("label", {}, "Max heart rate (bpm, 100-250)"),
    h("div", { class: "row" }, h("div", { class: "grow" }, input), btn), msg.el);
}

export async function renderSettings(app, ctx) {
  await loadMe();
  if (ctx.stale()) return;
  const me = state.me;

  const pmsg = msgBox();
  const p1 = h("input", { type: "password", autocomplete: "new-password" });
  const p2 = h("input", { type: "password", autocomplete: "new-password" });
  const pbtn = h("button", { class: "btn", type: "submit" }, "Change password");
  const pwForm = h("form", { class: "card", onsubmit: async (e) => {
    e.preventDefault(); pmsg.clear();
    if (p1.value.length < 8) return pmsg.err("Password must be at least 8 characters.");
    if (p1.value !== p2.value) return pmsg.err("Passwords do not match.");
    pbtn.disabled = true;
    const { error } = await sb.auth.updateUser({ password: p1.value });
    pbtn.disabled = false;
    if (error) return pmsg.err("Could not change password: " + error.message);
    p1.value = p2.value = "";
    pmsg.ok("Password changed.");
  } },
    h("h2", {}, "Change password"),
    h("label", {}, "New password"), p1,
    h("label", {}, "Repeat new password"), p2,
    h("p", {}, pbtn), pmsg.el);

  app.replaceChildren(
    h("h1", {}, "Settings"),
    h("div", { class: "card" },
      h("h2", {}, me.profile.name || "Account"),
      h("p", { class: "muted" }, `${me.email} (${me.profile.role})`)),
    isCoach() ? null : h("div", { class: "card" }, h("h2", {}, "Heart rate"), maxHrForm(me.id, me.profile.max_hr)),
    pwForm);
}
