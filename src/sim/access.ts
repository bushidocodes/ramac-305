import { SECTOR_WINDOW_MS } from "./constants";
import { addressNumber, recordSide, type Address } from "./address";
import { HOME_RADIUS_IN, seekMotion, smoothstep, trackRadiusIn, type SeekMotion } from "./seek";
import { angleAfter, rotationalLatencyMs } from "./rotate";

export type ArmPhase = "retract" | "vertical" | "radial" | "settle" | "rotate" | "transfer" | "hold";

export interface ArmPose {
  /** Fractional platter index, 0 = top recording disk. */
  disk: number;
  radiusIn: number;
  phase: ArmPhase;
  headsLoaded: boolean;
  activeHead: "none" | "top" | "bottom";
}

export interface AccessPlan {
  from: Address;
  to: Address;
  motion: SeekMotion;
  /** Disk angle at the instant the seek begins. */
  angleAtStart: number;
  rotationMs: number;
  transferMs: number;
  totalMs: number;
}

export function planAccess(from: Address, to: Address, angleAtStart: number): AccessPlan {
  const motion = seekMotion(from, to);
  const angleAtSeekEnd = angleAfter(angleAtStart, motion.totalMs);
  const rotationMs = rotationalLatencyMs(angleAtSeekEnd, to.record);
  const transferMs = SECTOR_WINDOW_MS;
  return {
    from,
    to,
    motion,
    angleAtStart,
    rotationMs,
    transferMs,
    totalMs: motion.totalMs + rotationMs + transferMs,
  };
}

function lerp(a: number, b: number, u: number): number {
  return a + (b - a) * smoothstep(u);
}

/**
 * Arm pose at `elapsedMs` into a planned access (0 at the start of the seek).
 * During a platter change the radius is HOME while the carriage moves
 * vertically — the fail-safe interlock in the CE manual.
 */
export function armPoseAt(plan: AccessPlan, elapsedMs: number): ArmPose {
  const { motion, from, to } = plan;
  const side = recordSide(to.record);
  const atTarget = (phase: ArmPhase, loaded: boolean, head: ArmPose["activeHead"]): ArmPose => ({
    disk: to.disk,
    radiusIn: trackRadiusIn(to.track),
    phase,
    headsLoaded: loaded,
    activeHead: head,
  });

  const seekEnd = motion.totalMs;
  const rotEnd = seekEnd + plan.rotationMs;
  if (elapsedMs >= plan.totalMs) return atTarget("hold", true, side);
  if (elapsedMs >= rotEnd) return atTarget("transfer", true, side);
  if (elapsedMs >= seekEnd) return atTarget("rotate", true, "none");

  let t = Math.max(0, elapsedMs);

  if (motion.kind === "same-track") {
    return atTarget("settle", true, "none");
  }

  if (motion.kind === "same-disk") {
    if (t < motion.radialMs) {
      const u = motion.radialMs === 0 ? 1 : t / motion.radialMs;
      return {
        disk: from.disk,
        radiusIn: lerp(trackRadiusIn(from.track), trackRadiusIn(to.track), u),
        phase: "radial",
        headsLoaded: false,
        activeHead: "none",
      };
    }
    return atTarget("settle", true, "none");
  }

  if (t < motion.retractMs) {
    const u = motion.retractMs === 0 ? 1 : t / motion.retractMs;
    return {
      disk: from.disk,
      radiusIn: lerp(trackRadiusIn(from.track), HOME_RADIUS_IN, u),
      phase: "retract",
      headsLoaded: false,
      activeHead: "none",
    };
  }
  t -= motion.retractMs;
  if (t < motion.verticalMs) {
    const u = motion.verticalMs === 0 ? 1 : t / motion.verticalMs;
    return {
      disk: lerp(from.disk, to.disk, u),
      radiusIn: HOME_RADIUS_IN,
      phase: "vertical",
      headsLoaded: false,
      activeHead: "none",
    };
  }
  t -= motion.verticalMs;
  if (t < motion.radialMs) {
    const u = motion.radialMs === 0 ? 1 : t / motion.radialMs;
    return {
      disk: to.disk,
      radiusIn: lerp(HOME_RADIUS_IN, trackRadiusIn(to.track), u),
      phase: "radial",
      headsLoaded: false,
      activeHead: "none",
    };
  }
  return atTarget("settle", true, "none");
}

export function phaseLine(plan: AccessPlan, pose: ArmPose): string {
  const platter = String(plan.to.disk).padStart(2, "0");
  const track = String(plan.to.track).padStart(2, "0");
  switch (pose.phase) {
    case "retract":
      return "Withdrawing the arm clear of the platters";
    case "vertical":
      return plan.to.disk > plan.from.disk
        ? `Riding down to platter ${platter}`
        : `Riding up to platter ${platter}`;
    case "radial":
      return plan.motion.kind === "same-disk"
        ? `Sliding to track ${track} on this platter`
        : `Moving in to track ${track}`;
    case "settle":
      return plan.motion.kind === "same-track"
        ? "Already on the track — selecting the record"
        : "Locking the arm and lowering the heads";
    case "rotate":
      return "Waiting for the record to come around";
    case "transfer":
      return pose.activeHead === "bottom"
        ? "Reading 100 characters from the bottom head"
        : "Reading 100 characters from the top head";
    default:
      return "Record in hand";
  }
}

export function accessCaption(plan: AccessPlan): string {
  const part = String(addressNumber(plan.to)).padStart(5, "0");
  if (plan.motion.kind === "same-track") {
    return `Part ${part}. The arm is already there. Only the record changes.`;
  }
  if (plan.motion.kind === "same-disk") {
    return `Part ${part}. Same platter — the arm slides from track to track.`;
  }
  const dir = plan.to.disk > plan.from.disk ? "down" : "up";
  return `Part ${part}. Off the platter, ${dir} the stack, then back in.`;
}
