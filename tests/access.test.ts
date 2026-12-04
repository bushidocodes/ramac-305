import { describe, expect, it } from "vitest";
import { REV_PERIOD_MS, SECTOR_WINDOW_MS } from "../src/sim/constants";
import { armPoseAt, planAccess } from "../src/sim/access";
import { HOME_RADIUS_IN, trackRadiusIn } from "../src/sim/seek";
import { markOffset, rotationalLatencyMs } from "../src/sim/rotate";

const addr = (disk: number, track: number, record = 0) => ({ disk, track, record });

describe("rotational latency", () => {
  it("is zero on the sector and a full revolution just past it", () => {
    expect(rotationalLatencyMs(0, 0)).toBe(0);
    expect(rotationalLatencyMs(0.0001, 0)).toBeGreaterThan(REV_PERIOD_MS - 0.01);
    expect(rotationalLatencyMs(Math.PI, 0)).toBeCloseTo(REV_PERIOD_MS / 2, 6);
  });

  it("averages half a revolution", () => {
    let sum = 0;
    const n = 5000;
    for (let i = 0; i < n; i += 1) sum += rotationalLatencyMs((i / n) * Math.PI * 2, 3);
    expect(sum / n).toBeCloseTo(25, 1);
  });
});

describe("access plan", () => {
  it("adds a 10 ms record window after the arm and the wait", () => {
    const plan = planAccess(addr(1, 2, 0), addr(20, 40, 7), 0.2);
    expect(plan.transferMs).toBe(SECTOR_WINDOW_MS);
    expect(plan.transferMs).toBe(10);
    expect(plan.totalMs).toBeCloseTo(plan.motion.totalMs + plan.rotationMs + 10, 8);
    expect(plan.rotationMs).toBeGreaterThanOrEqual(0);
    expect(plan.rotationMs).toBeLessThanOrEqual(REV_PERIOD_MS + 1e-6);
  });

  it("keeps the fork withdrawn while the carriage changes platters", () => {
    const plan = planAccess(addr(2, 70, 1), addr(30, 15, 6), 1);
    const midRetract = armPoseAt(plan, plan.motion.retractMs / 2);
    expect(midRetract.phase).toBe("retract");
    expect(midRetract.headsLoaded).toBe(false);
    const midVertical = armPoseAt(plan, plan.motion.retractMs + plan.motion.verticalMs / 2);
    expect(midVertical.phase).toBe("vertical");
    expect(midVertical.radiusIn).toBeCloseTo(HOME_RADIUS_IN, 8);
    expect(midVertical.disk).toBeGreaterThan(2);
    expect(midVertical.disk).toBeLessThan(30);
    const done = armPoseAt(plan, plan.totalMs);
    expect(done.phase).toBe("hold");
    expect(done.disk).toBe(30);
    expect(done.radiusIn).toBeCloseTo(trackRadiusIn(15), 8);
    expect(done.activeHead).toBe("bottom");
    expect(done.headsLoaded).toBe(true);
  });

  it("slides on the same platter without going home", () => {
    const plan = planAccess(addr(8, 10, 0), addr(8, 60, 2), 0);
    const mid = armPoseAt(plan, plan.motion.radialMs / 2);
    expect(mid.phase).toBe("radial");
    expect(mid.disk).toBe(8);
    expect(mid.radiusIn).toBeLessThan(trackRadiusIn(10));
    expect(mid.radiusIn).toBeGreaterThan(trackRadiusIn(60));
    expect(mid.radiusIn).toBeLessThan(HOME_RADIUS_IN - 1);
  });
});

describe("mark alignment", () => {
  it("puts a sector mark on the arm when the disk angle matches it", () => {
    const mark = (2 * Math.PI) / 5;
    const at = markOffset(mark, mark, 12);
    expect(at.x).toBeCloseTo(12, 8);
    expect(at.z).toBeCloseTo(0, 8);
    const before = markOffset(0, mark, 12);
    expect(before.x).toBeCloseTo(Math.cos(mark) * 12, 8);
    expect(before.z).toBeCloseTo(Math.sin(mark) * 12, 8);
  });
});
