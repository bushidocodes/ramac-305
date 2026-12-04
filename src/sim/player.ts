import { RAD_PER_MS } from "./constants";
import { addressNumber, formatAddress, parseAddress, type Address } from "./address";
import { armPoseAt, phaseLine, planAccess, type AccessPlan, type ArmPose } from "./access";
import { mulberry32 } from "./rng";
import { tapeScanFromStartMs } from "./tape";
import { trackRadiusIn } from "./seek";
import { nextAddress, type WorkloadName } from "./workload";
import type { ChartBar, ViewState } from "./view";

export interface CompletedAccess {
  plan: AccessPlan;
  tapeMs: number;
}

export interface Player {
  address: Address;
  spin: number;
  workload: WorkloadName;
  timeScale: number;
  paused: boolean;
  seed: number;
  rng: () => number;
  queue: number[];
  plan: AccessPlan | null;
  elapsedMs: number;
  history: CompletedAccess[];
}

export function createPlayer(seed = 1956): Player {
  return {
    address: parseAddress(25000),
    spin: 0.4,
    workload: "inventory",
    timeScale: 1,
    paused: false,
    seed,
    rng: mulberry32(seed),
    queue: [],
    plan: null,
    elapsedMs: 0,
    history: [],
  };
}

export function resetPlayer(player: Player, seed = player.seed): void {
  const next = createPlayer(seed);
  next.workload = player.workload;
  next.timeScale = player.timeScale;
  Object.assign(player, next);
}

function resting(address: Address): ArmPose {
  return {
    disk: address.disk,
    radiusIn: trackRadiusIn(address.track),
    phase: "hold",
    headsLoaded: true,
    activeHead: "none",
  };
}

function startNext(player: Player): void {
  const n = player.queue.shift();
  if (n === undefined) {
    player.plan = null;
    player.elapsedMs = 0;
    return;
  }
  const to = parseAddress(n);
  player.plan = planAccess(player.address, to, player.spin);
  player.elapsedMs = 0;
}

/** Queue one lookup from the current workload and run it if the arm is idle. */
export function enqueueOne(player: Player): void {
  let look = player.plan ? player.plan.to : player.address;
  for (const n of player.queue) look = parseAddress(n);
  player.queue.push(nextAddress(player.workload, look, player.rng));
  if (!player.plan) startNext(player);
}

export function enqueueMany(player: Player, count: number): void {
  for (let i = 0; i < count; i += 1) enqueueOne(player);
}

/**
 * Advance `realMs` of wall time. Returns nothing; read `snapshot`.
 * The disk spins whether or not a seek is in progress.
 */
export function tick(player: Player, realMs: number): void {
  if (player.paused) return;
  let machineMs = realMs * player.timeScale;
  if (!(machineMs > 0)) return;
  while (machineMs > 0) {
    if (!player.plan) {
      player.spin += RAD_PER_MS * machineMs;
      return;
    }
    const remain = player.plan.totalMs - player.elapsedMs;
    const step = Math.min(machineMs, remain);
    player.spin += RAD_PER_MS * step;
    player.elapsedMs += step;
    machineMs -= step;
    if (player.elapsedMs >= player.plan.totalMs - 1e-6) {
      const finished = player.plan;
      player.history.push({ plan: finished, tapeMs: tapeScanFromStartMs(addressNumber(finished.to)) });
      player.address = finished.to;
      player.elapsedMs = 0;
      startNext(player);
    }
  }
}

export function snapshot(player: Player): ViewState {
  const plan = player.plan;
  const pose = plan ? armPoseAt(plan, player.elapsedMs) : resting(player.address);
  const address = plan ? plan.to : player.address;
  const bars: ChartBar[] = player.history.slice(-7).map((item) => ({
    label: formatAddress(item.plan.to),
    seekMs: item.plan.motion.totalMs,
    waitMs: item.plan.rotationMs,
    readMs: item.plan.transferMs,
  }));
  let diskTotalMs = player.history.reduce((s, item) => s + item.plan.totalMs, 0);
  let tapeTotalMs = player.history.reduce((s, item) => s + item.tapeMs, 0);
  let armMs: number | null = null;
  let waitMs: number | null = null;
  let readMs: number | null = null;
  let totalMs: number | null = null;
  let phase = plan ? phaseLine(plan, pose) : "Arm is on the track. The platters keep turning.";
  if (plan) {
    const seek = plan.motion.totalMs;
    const rotEnd = seek + plan.rotationMs;
    if (player.elapsedMs >= seek) armMs = seek;
    if (player.elapsedMs >= rotEnd) waitMs = plan.rotationMs;
    if (player.elapsedMs >= plan.totalMs) {
      readMs = plan.transferMs;
      totalMs = plan.totalMs;
    }
    bars.push({
      label: formatAddress(plan.to),
      seekMs: Math.min(seek, player.elapsedMs),
      waitMs: Math.max(0, Math.min(plan.rotationMs, player.elapsedMs - seek)),
      readMs: Math.max(0, Math.min(plan.transferMs, player.elapsedMs - rotEnd)),
    });
    diskTotalMs += Math.min(player.elapsedMs, plan.totalMs);
    const u = Math.min(1, player.elapsedMs / plan.totalMs);
    tapeTotalMs += tapeScanFromStartMs(addressNumber(plan.to)) * u;
  }
  return {
    spin: player.spin,
    arm: pose,
    door: 1,
    camera: null,
    highlightDisk: pose.disk,
    address,
    title: null,
    caption: null,
    endCard: false,
    showPanel: true,
    finale: false,
    phaseLine: phase,
    partLabel: formatAddress(address),
    armMs,
    waitMs,
    readMs,
    totalMs,
    bars: bars.slice(-8),
    diskTotalMs,
    tapeTotalMs,
    showControls: true,
  };
}
