// Pure stats helpers. Sample = [t, speed_cms, hr, spm, dist_m]. No DOM, no deps.

export const ZONES = [
  { id: 1, lo: 0.5, hi: 0.6 },
  { id: 2, lo: 0.6, hi: 0.7 },
  { id: 3, lo: 0.7, hi: 0.8 },
  { id: 4, lo: 0.8, hi: 0.9 },
  { id: 5, lo: 0.9, hi: 1.0 },
];

const num = (v) => typeof v === "number" && Number.isFinite(v);

/** Average ignoring null/NaN. Returns null when nothing to average. */
export function avg(values) {
  let s = 0, n = 0;
  for (const v of values) if (num(v)) { s += v; n++; }
  return n ? s / n : null;
}

/** Max ignoring null/NaN. */
export function max(values) {
  let m = null;
  for (const v of values) if (num(v) && (m === null || v > m)) m = v;
  return m;
}

/** Concatenate chunk rows ({seq, samples}) in seq order. */
export function concatChunks(chunks) {
  const sorted = [...chunks].sort((a, b) => a.seq - b.seq);
  const out = [];
  for (const c of sorted) for (const s of c.samples) out.push(s);
  return out;
}

/** True when t lies in any range {start_s, end_s} (both ends inclusive). */
export function isExcluded(t, exclusions) {
  for (const e of exclusions || []) if (t >= e.start_s && t <= e.end_s) return true;
  return false;
}

export function filterExcluded(samples, exclusions) {
  if (!exclusions || exclusions.length === 0) return samples;
  return samples.filter((s) => !isExcluded(s[0], exclusions));
}

/** m/s -> km/h from cm/s. */
export const cmsToKmh = (cms) => (num(cms) ? (cms * 3.6) / 100 : null);

/** Distance per stroke (m) from speed in cm/s and spm. null if unusable. */
export function dps(speedCms, spm) {
  if (!num(speedCms) || !num(spm) || spm <= 0) return null;
  return ((speedCms / 100) * 60) / spm;
}

/** Aggregate stats over samples (exclusions must already be removed). */
export function summarize(samples) {
  return {
    count: samples.length,
    avgSpeedKmh: cmsToKmh(avg(samples.map((s) => s[1]))),
    maxSpeedKmh: cmsToKmh(max(samples.map((s) => s[1]))),
    avgHr: avg(samples.map((s) => s[2])),
    maxHr: max(samples.map((s) => s[2])),
    avgSpm: avg(samples.map((s) => s[3])),
    maxSpm: max(samples.map((s) => s[3])),
    avgDps: avg(samples.map((s) => dps(s[1], s[3]))),
  };
}

/**
 * Split into laps. laps = start times (first is 0). Lap i covers
 * start_i <= t < start_{i+1}; the last lap runs to endS (inclusive of end).
 * Returns [{index, startS, endS, durationS, distanceM, samples}] (samples not yet filtered).
 */
export function splitLaps(samples, laps, endS) {
  const starts = (laps && laps.length ? [...laps] : [0]).sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < starts.length; i++) {
    const startS = starts[i];
    const last = i === starts.length - 1;
    const lapEnd = last ? Math.max(endS ?? 0, startS) : starts[i + 1];
    const inLap = samples.filter((s) => s[0] >= startS && (last ? s[0] <= lapEnd : s[0] < lapEnd));
    let before = 0;
    for (const s of samples) { if (s[0] < startS && num(s[4])) before = s[4]; else if (s[0] >= startS) break; }
    let endDist = before;
    for (const s of inLap) if (num(s[4])) endDist = s[4];
    out.push({
      index: i + 1,
      startS,
      endS: lapEnd,
      durationS: lapEnd - startS,
      distanceM: Math.max(0, endDist - before),
      samples: inLap,
    });
  }
  return out;
}

/** Zone index (1-5) for hr given maxHr, or 0 when below 50%. Above 100% counts as Z5. */
export function zoneOf(hr, maxHr) {
  if (!num(hr) || !num(maxHr) || maxHr <= 0) return null;
  const f = hr / maxHr;
  if (f < 0.5) return 0;
  for (const z of ZONES) if (f < z.hi) return z.id;
  return 5;
}

/**
 * Time per zone. Each sample counts intervalS seconds. pct = share of all
 * samples that have HR (below-50% time included in the denominator).
 */
export function zoneTimes(samples, maxHr, intervalS = 1) {
  const secs = [0, 0, 0, 0, 0];
  let below = 0, total = 0;
  for (const s of samples) {
    const z = zoneOf(s[2], maxHr);
    if (z === null) continue;
    total += intervalS;
    if (z === 0) below += intervalS; else secs[z - 1] += intervalS;
  }
  return {
    belowS: below,
    totalS: total,
    zones: ZONES.map((z, i) => ({ id: z.id, seconds: secs[i], pct: total ? (secs[i] / total) * 100 : 0 })),
  };
}

/** Rolling mean over `window` points (trailing-centred), ignoring nulls. null stays null. */
export function smooth(values, window = 5) {
  const half = Math.floor(window / 2);
  return values.map((v, i) => {
    if (!num(v)) return null;
    let s = 0, n = 0;
    for (let j = i - half; j <= i + half; j++) {
      const x = values[j];
      if (num(x)) { s += x; n++; }
    }
    return n ? s / n : null;
  });
}

/** mm:ss (or h:mm:ss over an hour). */
export function fmtTime(sec) {
  if (!num(sec)) return "-";
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const p = (x) => String(x).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}
