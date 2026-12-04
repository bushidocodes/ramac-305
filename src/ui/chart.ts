import type { ChartBar } from "../sim/view";

/** Fixed scale: a worst-case record is arm 800 + wait 50 + read 10. */
const SCALE_MS = 900;

const SEEK = "#e2b15a";
const WAIT = "#7eb6c9";
const READ = "#f3efe6";
const TRACK = "rgba(243, 239, 230, 0.14)";
const LABEL = "rgba(243, 239, 230, 0.78)";

export function drawChart(canvas: HTMLCanvasElement, bars: ChartBar[]): void {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const nextW = Math.max(1, Math.floor(width * dpr));
  const nextH = Math.max(1, Math.floor(height * dpr));
  if (canvas.width !== nextW || canvas.height !== nextH) {
    canvas.width = nextW;
    canvas.height = nextH;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const labelW = 58;
  const rows = Math.max(bars.length, 1);
  const rowH = Math.min(22, (height - 4) / rows);
  ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
  ctx.textBaseline = "middle";

  if (bars.length === 0) {
    ctx.fillStyle = "rgba(243, 239, 230, 0.45)";
    ctx.fillText("Waiting for a lookup", labelW, height / 2);
    return;
  }

  bars.forEach((bar, index) => {
    const y = 4 + index * rowH;
    const mid = y + rowH / 2;
    ctx.fillStyle = LABEL;
    ctx.textAlign = "left";
    ctx.fillText(bar.label, 0, mid);
    const x0 = labelW;
    const trackW = Math.max(0, width - labelW - 4);
    ctx.fillStyle = TRACK;
    roundRect(ctx, x0, mid - 5, trackW, 10, 2);
    ctx.fill();
    let x = x0;
    const segments: [number, string][] = [
      [bar.seekMs, SEEK],
      [bar.waitMs, WAIT],
      [bar.readMs, READ],
    ];
    for (const [ms, color] of segments) {
      const w = (Math.max(0, ms) / SCALE_MS) * trackW;
      if (w <= 0) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x, mid - 5, Math.max(1.5, w), 10);
      x += w;
    }
  });
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
