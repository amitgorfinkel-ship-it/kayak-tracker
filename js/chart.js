import uPlot from "https://cdn.jsdelivr.net/npm/uplot@1.6.30/dist/uPlot.esm.js";
import { cmsToKmh, fmtTime, smooth } from "./stats.js";

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export const SERIES = [
  { key: "speed", label: "Speed km/h", color: "--c-speed" },
  { key: "hr", label: "Heart rate", color: "--c-hr" },
  { key: "spm", label: "Stroke rate", color: "--c-spm" },
];

/**
 * opts: { samples, exclusions, hidden:{key:true}, smoothing:boolean, onSelect(start,end) }
 * Returns { destroy() }.
 */
export function createChart(container, opts) {
  const { samples, exclusions, hidden, smoothing, onSelect } = opts;
  const x = samples.map((s) => s[0]);
  let speed = samples.map((s) => cmsToKmh(s[1]));
  let hr = samples.map((s) => s[2]);
  let spm = samples.map((s) => s[3]);
  if (smoothing) {
    const win = 5;
    speed = smooth(speed, win); hr = smooth(hr, win); spm = smooth(spm, win);
  }
  const muted = css("--muted");
  const grid = css("--line");
  const colors = SERIES.map((s) => css(s.color));
  const axis = (scale, i, side, showGrid) => ({
    scale, side, show: !hidden[SERIES[i].key], size: 44, stroke: colors[i], grid: { show: showGrid, stroke: grid, width: 1 },
    ticks: { stroke: grid },
  });

  const shade = (u) => {
    const ctx = u.ctx;
    ctx.save();
    ctx.fillStyle = "rgba(201,60,60,0.18)";
    const { top, height } = u.bbox;
    for (const e of exclusions) {
      const x0 = u.valToPos(e.start_s, "x", true);
      const x1 = u.valToPos(e.end_s, "x", true);
      ctx.fillRect(x0, top, Math.max(x1 - x0, 2), height);
    }
    ctx.restore();
  };

  const width = Math.max(container.clientWidth, 280);
  const u = new uPlot({
    width,
    height: 300,
    legend: { show: false },
    cursor: { drag: { x: true, y: false, setScale: false } },
    select: { show: true },
    scales: { x: { time: false }, speed: {}, hr: {}, spm: {} },
    axes: [
      { stroke: muted, grid: { stroke: grid, width: 1 }, ticks: { stroke: grid }, values: (_u, v) => v.map(fmtTime) },
      axis("speed", 0, 3, true),
      axis("hr", 1, 1, false),
      axis("spm", 2, 1, false),
    ],
    series: [
      {},
      ...SERIES.map((s, i) => ({
        label: s.label, scale: s.key, stroke: colors[i], width: 2, spanGaps: false, points: { show: false },
        show: !hidden[s.key],
      })),
    ],
    hooks: {
      drawClear: [shade],
      setSelect: [(uu) => {
        const { left, width: w } = uu.select;
        if (w < 3) return;
        const a = Math.max(0, Math.round(uu.posToVal(left, "x")));
        const b = Math.round(uu.posToVal(left + w, "x"));
        if (b > a) onSelect(a, b);
      }],
    },
  }, [x, speed, hr, spm], container);

  const ro = new ResizeObserver(() => {
    const w = Math.max(container.clientWidth, 280);
    if (w !== u.width) u.setSize({ width: w, height: 300 });
  });
  ro.observe(container);
  return { destroy() { ro.disconnect(); u.destroy(); } };
}
