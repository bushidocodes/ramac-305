import { formatMs, formatMsExact } from "./sim/format";
import { frameAt, realizeDemo, DEMO_DURATION } from "./sim/demo";
import {
  createPlayer,
  enqueueMany,
  enqueueOne,
  resetPlayer,
  snapshot,
  tick,
  type Player,
} from "./sim/player";
import { WORKLOADS, type WorkloadName } from "./sim/workload";
import type { ViewState } from "./sim/view";
import { createView } from "./render/scene";
import { drawChart } from "./ui/chart";
import { createAudio } from "./audio";

const params = new URLSearchParams(location.search);
const demoMode = params.get("demo") === "1";
const manualClock = params.get("clock") === "manual";
const square = params.get("aspect") === "square";

const root = document.documentElement;
root.dataset.aspect = square ? "square" : "wide";
root.dataset.demo = demoMode ? "1" : "0";

const app = document.querySelector("#app") as HTMLElement;
const canvas = document.querySelector("#view") as HTMLCanvasElement;
const titleEl = document.querySelector("#title") as HTMLElement;
const endEl = document.querySelector("#endcard") as HTMLElement;
const captionEl = document.querySelector("#caption") as HTMLElement;
const panelEl = document.querySelector("#panel") as HTMLElement;
const chartEl = document.querySelector("#chart") as HTMLCanvasElement;
const controlsEl = document.querySelector("#controls") as HTMLElement;
const fallback = document.querySelector("#fallback") as HTMLElement;

const timeline = realizeDemo();
const player: Player = createPlayer(1956);
const audio = createAudio();

let view: ReturnType<typeof createView>;
try {
  view = createView(canvas, { fast: params.get("fast") === "1" });
} catch (error) {
  console.error(error);
  fallback.hidden = false;
  throw error;
}

function resize(): void {
  const rect = app.getBoundingClientRect();
  const ratio = demoMode ? 1 : Math.min(2, window.devicePixelRatio || 1);
  view.resize(rect.width, rect.height, ratio);
}

const ro = new ResizeObserver(() => resize());
ro.observe(app);
resize();

function paint(state: ViewState): void {
  view.apply(state, square);
  view.render();
  audio.setPhase(state.arm.phase);

  titleEl.hidden = state.title === null;
  if (state.title) {
    setText("#title-kicker", state.title.kicker);
    setText("#title-headline", state.title.headline);
    setText("#title-sub", state.title.sub);
    titleEl.style.opacity = String(state.title.opacity);
  }

  endEl.hidden = !state.endCard;
  captionEl.hidden = !state.caption;
  captionEl.textContent = state.caption ?? "";

  panelEl.hidden = !state.showPanel;
  panelEl.classList.toggle("finale", state.finale);
  controlsEl.hidden = !state.showControls;
  setText("#addr", state.partLabel);
  setText("#phase", state.phaseLine);
  setFigure("arm", state.armMs);
  setFigure("wait", state.waitMs);
  setFigure("read", state.readMs);
  setFigure("total", state.totalMs);
  setText("#disk-total", formatMs(state.diskTotalMs));
  setText("#tape-total", formatMs(state.tapeTotalMs));
  drawChart(chartEl, state.bars);
}

function setText(selector: string, text: string): void {
  const node = document.querySelector(selector);
  if (node && node.textContent !== text) node.textContent = text;
}

function setFigure(key: string, ms: number | null): void {
  const row = document.querySelector(`#math li[data-key="${key}"]`);
  if (!row) return;
  row.classList.toggle("lit", ms !== null);
  const value = row.querySelector("b");
  if (!value) return;
  const text = ms === null ? "—" : formatMsExact(ms);
  if (value.textContent !== text) value.textContent = text;
}

function workloadBlurb(name: WorkloadName): string {
  return WORKLOADS.find((item) => item.id === name)?.blurb ?? "";
}

const speedEl = document.querySelector("#speed") as HTMLSelectElement;
const workloadEl = document.querySelector("#workload") as HTMLSelectElement;
const seedEl = document.querySelector("#seed") as HTMLInputElement;
const blurbEl = document.querySelector("#blurb") as HTMLElement;
const soundBtn = document.querySelector("#sound") as HTMLButtonElement;

function syncWorkload(): void {
  player.workload = workloadEl.value as WorkloadName;
  blurbEl.textContent = workloadBlurb(player.workload);
}

speedEl.addEventListener("change", () => {
  player.timeScale = Number(speedEl.value);
});
workloadEl.addEventListener("change", syncWorkload);
syncWorkload();

document.querySelector("#run")?.addEventListener("click", () => {
  player.paused = false;
  if (!player.plan && player.queue.length === 0) enqueueMany(player, 8);
});
document.querySelector("#step")?.addEventListener("click", () => {
  player.paused = false;
  if (!player.plan) enqueueOne(player);
});
document.querySelector("#pause")?.addEventListener("click", () => {
  player.paused = !player.paused;
});
document.querySelector("#reset")?.addEventListener("click", () => {
  const seed = Number(seedEl.value) || 1956;
  resetPlayer(player, seed);
  player.timeScale = Number(speedEl.value);
  player.workload = workloadEl.value as WorkloadName;
});
seedEl.addEventListener("change", () => {
  const seed = Number(seedEl.value) || 1956;
  resetPlayer(player, seed);
  player.timeScale = Number(speedEl.value);
  player.workload = workloadEl.value as WorkloadName;
});
soundBtn.addEventListener("click", () => {
  audio.setEnabled(!audio.enabled);
  soundBtn.setAttribute("aria-pressed", audio.enabled ? "true" : "false");
  soundBtn.textContent = audio.enabled ? "Sound on" : "Sound off";
});

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && demoMode) {
    location.search = square ? "?aspect=square" : "";
    return;
  }
  if (demoMode) return;
  if (event.key === " ") {
    event.preventDefault();
    player.paused = false;
    if (!player.plan && player.queue.length === 0) enqueueMany(player, 8);
  } else if (event.key === "ArrowRight") {
    player.paused = false;
    if (!player.plan) enqueueOne(player);
  }
});

interface RamacApi {
  ready: boolean;
  duration: number;
  renderAt(videoSeconds: number): void;
}

const api: RamacApi = {
  ready: true,
  duration: DEMO_DURATION,
  renderAt(videoSeconds: number) {
    paint(frameAt(timeline, videoSeconds));
  },
};

declare global {
  interface Window {
    __ramac?: RamacApi;
  }
}
window.__ramac = api;

view.setOrbitEnabled(!demoMode);

if (demoMode && manualClock) {
  api.renderAt(0);
} else if (demoMode) {
  const started = performance.now();
  const loop = (now: number) => {
    api.renderAt((now - started) / 1000);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
} else {
  let last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(50, now - last);
    last = now;
    tick(player, dt);
    paint(snapshot(player));
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
