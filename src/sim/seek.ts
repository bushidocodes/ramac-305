import { HOME_RADIUS_IN, SAME_TRACK_SEEK_MS, TRACK_00_RADIUS_IN, TRACK_PITCH_IN } from "./constants";
import { assertAddress, type Address } from "./address";

export type SeekKind = "same-track" | "same-disk" | "disk-change";

/**
 * How the published seek time is spent. Only `totalMs` is calibrated to
 * the manuals. The phase split is a visualization of the three-step
 * sequence in CE manual 227-3534 (withdraw, move vertically, move in),
 * weighted so a longer distance gets a longer phase. It is not a
 * published timetable.
 */
export interface SeekMotion {
  kind: SeekKind;
  totalMs: number;
  retractMs: number;
  verticalMs: number;
  radialMs: number;
  settleMs: number;
}

/**
 * Same-platter seek. Linear between the 1960 reference summary's
 * 100 ms minimum and 250 ms maximum. A 50-track move is 175 ms, the
 * summary's stated average and the middle of the 150–200 ms band in
 * the 1958 reference manual (figure 146, track 05 to track 55).
 */
export function sameDiskSeekMs(trackDelta: number): number {
  if (trackDelta <= 0) return SAME_TRACK_SEEK_MS;
  if (trackDelta > 99) throw new Error(`track delta out of range: ${trackDelta}`);
  return 100 + (150 * (trackDelta - 1)) / 98;
}

/**
 * Platter-change seek.
 *
 *   400 + 6.25·(disks−1) + 100·(fromTrack+toTrack)/198
 *
 * Anchors, all in milliseconds, from the 1960 reference summary
 * (G26-3540-0) and the worked example in the 1958 reference manual
 * (A26-3502-0, figure 147):
 *
 *   1 disk, both tracks 00  → 400   (published minimum)
 *   25 disks, tracks 00     → 550   (low end of the 25-disk example)
 *   25 disks, tracks 99     → 650   (high end of the 25-disk example)
 *   49 disks, tracks 99     → 800   (published maximum)
 *
 * Radial cost uses fromTrack+toTrack because a platter change withdraws
 * from the current track all the way home, then comes back in to the
 * new track (CE manual). Track 00 is outermost, nearest home.
 */
export function diskChangeSeekMs(diskDelta: number, fromTrack: number, toTrack: number): number {
  if (diskDelta < 1 || diskDelta > 49) throw new Error(`disk delta out of range: ${diskDelta}`);
  const radial = fromTrack + toTrack;
  return 400 + (25 / 4) * (diskDelta - 1) + (100 * radial) / 198;
}

export function seekTimeMs(from: Address, to: Address): number {
  assertAddress(from);
  assertAddress(to);
  if (from.disk === to.disk && from.track === to.track) return SAME_TRACK_SEEK_MS;
  if (from.disk === to.disk) return sameDiskSeekMs(Math.abs(from.track - to.track));
  return diskChangeSeekMs(Math.abs(from.disk - to.disk), from.track, to.track);
}

export function seekMotion(from: Address, to: Address): SeekMotion {
  const totalMs = seekTimeMs(from, to);
  if (from.disk === to.disk && from.track === to.track) {
    return { kind: "same-track", totalMs, retractMs: 0, verticalMs: 0, radialMs: 0, settleMs: totalMs };
  }
  if (from.disk === to.disk) {
    const settleMs = Math.min(40, totalMs * 0.18);
    return {
      kind: "same-disk",
      totalMs,
      retractMs: 0,
      verticalMs: 0,
      radialMs: totalMs - settleMs,
      settleMs,
    };
  }
  const diskDelta = Math.abs(to.disk - from.disk);
  const retractW = 0.55 + from.track / 99;
  const verticalW = 0.4 + diskDelta / 49;
  const radialW = 0.55 + to.track / 99;
  const settleW = 0.28;
  const sum = retractW + verticalW + radialW + settleW;
  return {
    kind: "disk-change",
    totalMs,
    retractMs: (totalMs * retractW) / sum,
    verticalMs: (totalMs * verticalW) / sum,
    radialMs: (totalMs * radialW) / sum,
    settleMs: (totalMs * settleW) / sum,
  };
}

export function trackRadiusIn(track: number): number {
  if (!Number.isInteger(track) || track < 0 || track > 99) {
    throw new Error(`track out of range: ${track}`);
  }
  return TRACK_00_RADIUS_IN - track * TRACK_PITCH_IN;
}

export function smoothstep(u: number): number {
  const x = Math.min(1, Math.max(0, u));
  return x * x * (3 - 2 * x);
}

export { HOME_RADIUS_IN };
