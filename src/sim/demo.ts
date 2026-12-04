import { RAD_PER_MS } from "./constants";
import { addressNumber, formatAddress, parseAddress, type Address } from "./address";
import { accessCaption, armPoseAt, phaseLine, planAccess, type AccessPlan, type ArmPose } from "./access";
import { tapeScanFromStartMs } from "./tape";
import { smoothstep, trackRadiusIn } from "./seek";
import type { CameraBlend, ChartBar, PoseName, ViewState } from "./view";

/**
 * Authored cinematic. 56 seconds.
 * Machine times are the real milliseconds; the arm's motion is given
 * most of each lookup, then the rotational wait and the 10 ms read are
 * held long enough to read. Captions say so.
 */
export const DEMO_DURATION = 56;

export const DEMO_ACCESS_START = 22.4;
export const DEMO_ACCESS_DUR = 3.55;
const DOOR_OPEN_START = 3.2;
const DOOR_OPEN_END = 8.2;
const PANEL_AT = 21.5;
const COMPARE_AT = 40.3;
const END_AT = 48.8;

/** Where the arm is resting when the picture fades up. */
export const DEMO_START_ADDRESS = 25000;
const INITIAL_ANGLE = 0.4;

/**
 * Five inventory inquiries, chosen so the arm does a platter change,
 * a same-platter slide, and a long trip. All sit in the 20000–39999
 * inventory band of the 1957 manual's example.
 */
export const DEMO_PARTS = [28350, 28799, 24100, 36050, 20099] as const;

const SEEK_FRAC = 0.62;
const ROT_FRAC = 0.22;

interface CameraKey {
  t: number;
  pose: PoseName;
}

const CAMERA_KEYS: CameraKey[] = [
  { t: 0, pose: "establish" },
  { t: 8, pose: "quarter" },
  { t: 14.2, pose: "stack" },
  { t: 19.2, pose: "gap" },
  { t: 23.2, pose: "work" },
  { t: 40.2, pose: "workB" },
  { t: 48.6, pose: "pullback" },
  { t: DEMO_DURATION, pose: "payoff" },
];

export interface ScheduledAccess {
  start: number;
  dur: number;
  plan: AccessPlan;
  angle0: number;
  tapeMs: number;
  caption: string;
}

export interface DemoTimeline {
  start: Address;
  accesses: ScheduledAccess[];
  /** Angle at video t = 0. */
  angleAt0: number;
}

export function machineElapsedMs(u: number, plan: AccessPlan): number {
  if (u <= 0) return 0;
  if (u >= 1) return plan.totalMs;
  if (u < SEEK_FRAC) return (u / SEEK_FRAC) * plan.motion.totalMs;
  if (u < SEEK_FRAC + ROT_FRAC) {
    const k = (u - SEEK_FRAC) / ROT_FRAC;
    return plan.motion.totalMs + k * plan.rotationMs;
  }
  const k = (u - SEEK_FRAC - ROT_FRAC) / (1 - SEEK_FRAC - ROT_FRAC);
  return plan.motion.totalMs + plan.rotationMs + Math.min(1, k) * plan.transferMs;
}

export function realizeDemo(parts: readonly number[] = DEMO_PARTS): DemoTimeline {
  let angle = INITIAL_ANGLE + RAD_PER_MS * DEMO_ACCESS_START * 1000;
  let from = parseAddress(DEMO_START_ADDRESS);
  const accesses: ScheduledAccess[] = parts.map((part, i) => {
    const to = parseAddress(part);
    const plan = planAccess(from, to, angle);
    const scheduled: ScheduledAccess = {
      start: DEMO_ACCESS_START + i * DEMO_ACCESS_DUR,
      dur: DEMO_ACCESS_DUR,
      plan,
      angle0: angle,
      tapeMs: tapeScanFromStartMs(part),
      caption: accessCaption(plan),
    };
    angle += RAD_PER_MS * plan.totalMs;
    from = to;
    return scheduled;
  });
  return { start: parseAddress(DEMO_START_ADDRESS), accesses, angleAt0: INITIAL_ANGLE };
}

function cameraAt(t: number): CameraBlend {
  let i = 0;
  while (i < CAMERA_KEYS.length - 2 && t >= CAMERA_KEYS[i + 1].t) i += 1;
  const a = CAMERA_KEYS[i];
  const b = CAMERA_KEYS[i + 1];
  const span = b.t - a.t;
  const u = span <= 0 ? 1 : smoothstep((t - a.t) / span);
  return { from: a.pose, to: b.pose, u };
}

function doorAt(t: number): number {
  if (t <= DOOR_OPEN_START) return 0;
  if (t >= DOOR_OPEN_END) return 1;
  return smoothstep((t - DOOR_OPEN_START) / (DOOR_OPEN_END - DOOR_OPEN_START));
}

function spinAt(timeline: DemoTimeline, t: number): number {
  const clamped = Math.min(Math.max(t, 0), DEMO_DURATION);
  let angle = timeline.angleAt0 + RAD_PER_MS * Math.min(clamped, DEMO_ACCESS_START) * 1000;
  for (const access of timeline.accesses) {
    if (clamped <= access.start) break;
    const local = Math.min(access.dur, clamped - access.start);
    const u = local / access.dur;
    angle = access.angle0 + RAD_PER_MS * machineElapsedMs(u, access.plan);
    if (clamped < access.start + access.dur) return extra(angle, t);
  }
  const last = timeline.accesses[timeline.accesses.length - 1];
  if (last && clamped > last.start + last.dur) {
    const after = clamped - (last.start + last.dur);
    angle = last.angle0 + RAD_PER_MS * last.plan.totalMs + RAD_PER_MS * after * 1000;
  }
  return extra(angle, t);
}

function extra(angle: number, t: number): number {
  if (t > DEMO_DURATION) return angle + RAD_PER_MS * (t - DEMO_DURATION) * 1000;
  return angle;
}

function restingPose(address: Address): ArmPose {
  return {
    disk: address.disk,
    radiusIn: trackRadiusIn(address.track),
    phase: "hold",
    headsLoaded: true,
    activeHead: "none",
  };
}

function barOf(access: ScheduledAccess, complete: boolean, elapsedMs: number): ChartBar {
  const seek = access.plan.motion.totalMs;
  const wait = access.plan.rotationMs;
  const read = access.plan.transferMs;
  if (complete) {
    return { label: formatAddress(access.plan.to), seekMs: seek, waitMs: wait, readMs: read };
  }
  return {
    label: formatAddress(access.plan.to),
    seekMs: Math.min(seek, elapsedMs),
    waitMs: Math.max(0, Math.min(wait, elapsedMs - seek)),
    readMs: Math.max(0, Math.min(read, elapsedMs - seek - wait)),
  };
}

function shown(value: number, ready: boolean): number | null {
  return ready ? value : null;
}

export function frameAt(timeline: DemoTimeline, videoT: number): ViewState {
  const t = Math.max(0, videoT);
  const spin = spinAt(timeline, t);
  const camera = cameraAt(Math.min(t, DEMO_DURATION));
  const door = doorAt(Math.min(t, DEMO_DURATION));

  let arm = restingPose(timeline.start);
  let address = timeline.start;
  let phase = "";
  let caption: string | null = null;
  let partLabel = formatAddress(timeline.start);
  let armMs: number | null = null;
  let waitMs: number | null = null;
  let readMs: number | null = null;
  let totalMs: number | null = null;
  const bars: ChartBar[] = [];
  let diskTotalMs = 0;
  let tapeTotalMs = 0;
  let active: ScheduledAccess | null = null;
  let activeElapsed = 0;

  for (const access of timeline.accesses) {
    const end = access.start + access.dur;
    if (t >= end) {
      bars.push(barOf(access, true, access.plan.totalMs));
      diskTotalMs += access.plan.totalMs;
      tapeTotalMs += access.tapeMs;
      arm = restingPose(access.plan.to);
      address = access.plan.to;
      partLabel = formatAddress(access.plan.to);
      continue;
    }
    if (t >= access.start) {
      active = access;
      const u = (t - access.start) / access.dur;
      activeElapsed = machineElapsedMs(u, access.plan);
      arm = armPoseAt(access.plan, activeElapsed);
      address = access.plan.to;
      phase = phaseLine(access.plan, arm);
      caption = access.caption;
      partLabel = formatAddress(access.plan.to);
      const seek = access.plan.motion.totalMs;
      const rotEnd = seek + access.plan.rotationMs;
      armMs = shown(seek, activeElapsed >= seek - 1e-6);
      waitMs = shown(access.plan.rotationMs, activeElapsed >= rotEnd - 1e-6);
      readMs = shown(access.plan.transferMs, activeElapsed >= rotEnd - 1e-6);
      totalMs = shown(access.plan.totalMs, activeElapsed >= rotEnd - 1e-6);
      bars.push(barOf(access, false, activeElapsed));
      diskTotalMs += activeElapsed;
      tapeTotalMs += access.tapeMs * Math.min(1, u);
      break;
    }
    break;
  }

  if (!active && bars.length > 0) {
    const last = bars[bars.length - 1];
    armMs = last.seekMs;
    waitMs = last.waitMs;
    readMs = last.readMs;
    totalMs = last.seekMs + last.waitMs + last.readMs;
  }

  const showPanel = t >= PANEL_AT;
  const finale = t >= COMPARE_AT;
  const endCard = t >= END_AT;
  let title: ViewState["title"] = null;

  if (t < 7.4) {
    const fade = t < 0.45 ? t / 0.45 : t > 6.4 ? Math.max(0, (7.4 - t) / 1) : 1;
    title = {
      kicker: "International Business Machines",
      headline: "350",
      sub: "Disk Storage  ·  1956",
      opacity: fade,
    };
  }

  if (!active && t >= 7.4 && t < 13.4) {
    caption = "Fifty recording platters. Twenty-four inches across, aluminum under iron-oxide paint.";
  } else if (!active && t >= 13.4 && t < 19.3) {
    caption = "1,200 revolutions a minute. One full turn takes 50 milliseconds.";
  } else if (!active && t >= 19.3 && t < DEMO_ACCESS_START) {
    caption =
      "One forked arm. To change platters it pulls clear, rides up or down, then moves back in. The motion is slowed so it can be followed; the times are the machine's.";
  } else if (!active && t >= COMPARE_AT && t < END_AT) {
    caption = "Five inquiries, in the order they arrived. On tape, each one is read from the start of the reel.";
  } else if (endCard) {
    caption = null;
  }

  if (!active && t >= COMPARE_AT) {
    phase = "Random access, against a sequential reel";
  }

  return {
    spin,
    arm,
    door,
    camera,
    highlightDisk: arm.disk,
    address,
    title,
    caption,
    endCard,
    showPanel,
    finale,
    phaseLine: phase,
    partLabel,
    armMs,
    waitMs,
    readMs,
    totalMs,
    bars,
    diskTotalMs,
    tapeTotalMs,
    showControls: false,
  };
}

export function demoTotals(timeline: DemoTimeline): { diskMs: number; tapeMs: number } {
  return timeline.accesses.reduce(
    (sum, access) => ({
      diskMs: sum.diskMs + access.plan.totalMs,
      tapeMs: sum.tapeMs + access.tapeMs,
    }),
    { diskMs: 0, tapeMs: 0 },
  );
}

export function partLabelOf(address: Address): string {
  return addressNumber(address).toString().padStart(5, "0");
}
