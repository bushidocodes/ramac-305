/**
 * Record the ?demo=1 sequence with Playwright and ffmpeg.
 *
 *   npm run build
 *   npm run record                 # 1920×1080 webm + mp4, plus stills
 *   node scripts/record-demo.mjs --stills
 *   node scripts/record-demo.mjs --aspect=square
 *
 * The page is stepped on the demo clock, one frame at a time, so a
 * software GPU still produces an even picture. Stills are full
 * resolution with the live lighting. The moving picture is drawn at a
 * smaller size on a lighter shading path (no bloom, no shadow map) and
 * scaled up, because SwiftShader cannot hold 1080p30. Output lands in
 * tmp/ and is copied to /opt/cursor/artifacts when that directory exists.
 */
import { spawn } from "node:child_process";
import { mkdir, copyFile, access, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = new Set(process.argv.slice(2));
const stillsOnly = args.has("--stills");
const square = args.has("--aspect=square");
const width = square ? 1080 : 1920;
const height = square ? 1080 : 1080;
// Software GL cannot hold 1080p30. Frames are drawn smaller, on a lighter
// shading path, then scaled up. Playback is still the demo's own clock.
const fps = 12;
const captureWidth = square ? 720 : 1280;
const captureHeight = square ? 720 : 720;
const port = 4173;
const query = `demo=1&clock=manual${square ? "&aspect=square" : ""}`;
const base = `http://127.0.0.1:${port}/?${query}`;
const fastBase = `${base}&fast=1`;

const tmp = path.join(root, "tmp", square ? "square" : "wide");
const framesDir = path.join(tmp, "frames");

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function waitForServer() {
  for (let i = 0; i < 80; i += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/`);
      if (response.ok) return;
    } catch {
      /* preview still booting */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("vite preview did not start");
}

function ffmpeg(argsList) {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", argsList, { stdio: "inherit" });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
  });
}

async function publish(file, name = path.basename(file)) {
  const artifacts = "/opt/cursor/artifacts";
  if (!(await exists(artifacts))) return;
  const dest = path.join(artifacts, name);
  await copyFile(file, dest);
  console.log("artifact", dest);
}

const dist = path.join(root, "dist", "index.html");
if (!(await exists(dist))) {
  console.error("dist/ is missing. Run npm run build first.");
  process.exit(1);
}

const preview = spawn(
  "npx",
  ["vite", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
  { cwd: root, stdio: "inherit", detached: true },
);

try {
  await waitForServer();
  await rm(framesDir, { recursive: true, force: true });
  await mkdir(framesDir, { recursive: true });

  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: [
      "--enable-unsafe-swiftshader",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--ignore-gpu-blocklist",
      "--disable-dev-shm-usage",
    ],
  });

  function watch(page) {
    page.on("pageerror", (error) => console.error("pageerror", error));
    page.on("console", (msg) => {
      if (msg.type() === "error") console.error("console", msg.text());
    });
  }

  const stillTimes = square ? [8, 28, 53] : [4, 12, 17, 26, 34, 45, 53];

  const stillPage = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 1,
  });
  watch(stillPage);
  await stillPage.goto(base, { waitUntil: "networkidle" });
  await stillPage.waitForFunction(() => window.__ramac && window.__ramac.ready);
  const duration = await stillPage.evaluate(() => window.__ramac.duration);
  console.log(`demo ${duration}s, stills ${width}x${height}, frames ${captureWidth}x${captureHeight} at ${fps}fps`);

  async function shoot(page, time, file) {
    await page.evaluate(async (t) => {
      window.__ramac.renderAt(t);
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, time);
    await page.screenshot({ path: file, type: "png" });
  }

  for (const time of stillTimes) {
    const file = path.join(tmp, `still-${String(time).padStart(2, "0")}.png`);
    await shoot(stillPage, time, file);
    console.log("still", file);
  }
  await stillPage.close();

  if (!stillsOnly) {
    const page = await browser.newPage({
      viewport: { width: captureWidth, height: captureHeight },
      deviceScaleFactor: 1,
    });
    watch(page);
    await page.goto(fastBase, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ramac && window.__ramac.ready);
    const frameCount = Math.round(duration * fps);
    for (let i = 0; i < frameCount; i += 1) {
      const time = i / fps;
      const file = path.join(framesDir, `${String(i).padStart(4, "0")}.jpg`);
      await page.evaluate(async (t) => {
        window.__ramac.renderAt(t);
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }, time);
      await page.screenshot({ path: file, type: "jpeg", quality: 80 });
      if (i % fps === 0) console.log(`frame ${i}/${frameCount} t=${time.toFixed(1)}s`);
    }
    await page.close();
  }

  await browser.close();

  if (!stillsOnly) {
    const tag = square ? "square" : "wide";
    const mp4 = path.join(tmp, `ramac-${tag}.mp4`);
    const webm = path.join(tmp, `ramac-${tag}.webm`);
    const sample = path.join(tmp, `ramac-${tag}-sample.mp4`);
    await ffmpeg([
      "-y",
      "-framerate",
      String(fps),
      "-i",
      path.join(framesDir, "%04d.jpg"),
      "-vf",
      `scale=${width}:${height}:flags=lanczos`,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      "18",
      "-movflags",
      "+faststart",
      mp4,
    ]);
    await ffmpeg([
      "-y",
      "-i",
      mp4,
      "-c:v",
      "libvpx-vp9",
      "-crf",
      "32",
      "-b:v",
      "0",
      webm,
    ]);
    await ffmpeg(["-y", "-ss", "22", "-t", "14", "-i", mp4, "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", sample]);
    console.log("wrote", mp4);
    await publish(mp4);
    await publish(webm);
    await publish(sample);
  }

  const stills = square ? [8, 28, 53] : [4, 12, 17, 26, 34, 45, 53];
  const stillTag = square ? "square" : "wide";
  for (const time of stills) {
    const stamp = String(time).padStart(2, "0");
    const file = path.join(tmp, `still-${stamp}.png`);
    if (await exists(file)) await publish(file, `still-${stillTag}-${stamp}.png`);
  }
} finally {
  try {
    process.kill(-preview.pid, "SIGTERM");
  } catch {
    preview.kill("SIGTERM");
  }
}
