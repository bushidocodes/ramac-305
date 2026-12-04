import { RAD_PER_MS, REV_PERIOD_MS } from "./constants";
import { recordSlot } from "./address";

const TAU = Math.PI * 2;

export function wrapTau(radians: number): number {
  let x = radians % TAU;
  if (x < 0) x += TAU;
  return x;
}

/**
 * Wait until the addressed sector's start pulse reaches the head.
 * The disk angle increases with time. Angle 0 means record slot 0 is
 * at the head. Average wait over a uniform angle is half a revolution,
 * 25 ms; the maximum is one revolution, 50 ms.
 */
export function rotationalLatencyMs(angleRad: number, record: number): number {
  const target = recordSlot(record) * (TAU / 5);
  const here = wrapTau(angleRad);
  let delta = target - here;
  if (delta < 0) delta += TAU;
  return (delta / TAU) * REV_PERIOD_MS;
}

export function angleAfter(angleRad: number, elapsedMs: number): number {
  return angleRad + RAD_PER_MS * elapsedMs;
}

/**
 * XZ offset of a mark painted at `mark` radians, after the stack has
 * spun by `spin`. When spin === mark the mark sits on +X, which is
 * where the access arm reaches in.
 *
 * This matches a Three.js rotation about Y of `spin` applied to a
 * point (cos mark, sin mark). See tests.
 */
export function markOffset(spin: number, mark: number, radius: number): { x: number; z: number } {
  const a = mark - spin;
  return { x: Math.cos(a) * radius, z: Math.sin(a) * radius };
}
