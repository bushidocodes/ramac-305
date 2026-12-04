import { describe, expect, it } from "vitest";
import { HOME_RADIUS_IN } from "../src/sim/constants";
import {
  DEMO_ACCESS_DUR,
  DEMO_ACCESS_START,
  DEMO_DURATION,
  DEMO_PARTS,
  demoTotals,
  frameAt,
  machineElapsedMs,
  realizeDemo,
} from "../src/sim/demo";
import { inInventoryBand } from "../src/sim/workload";
import { POSE_NAMES } from "../src/sim/view";

describe("demo timeline", () => {
  const timeline = realizeDemo();

  it("runs between 30 and 60 seconds and scripts five inventory lookups", () => {
    expect(DEMO_DURATION).toBeGreaterThanOrEqual(30);
    expect(DEMO_DURATION).toBeLessThanOrEqual(60);
    expect(timeline.accesses).toHaveLength(5);
    expect(DEMO_PARTS).toHaveLength(5);
    for (const part of DEMO_PARTS) expect(inInventoryBand(part)).toBe(true);
    const last = timeline.accesses[4];
    expect(last.start + last.dur).toBeLessThan(DEMO_DURATION);
    expect(last.start).toBeCloseTo(DEMO_ACCESS_START + 4 * DEMO_ACCESS_DUR, 8);
  });

  it("includes a platter change and a same-platter slide", () => {
    const kinds = timeline.accesses.map((access) => access.plan.motion.kind);
    expect(kinds).toContain("disk-change");
    expect(kinds).toContain("same-disk");
  });

  it("maps each lookup onto the machine's own milliseconds", () => {
    const plan = timeline.accesses[0].plan;
    expect(machineElapsedMs(0, plan)).toBe(0);
    expect(machineElapsedMs(0.62, plan)).toBeCloseTo(plan.motion.totalMs, 6);
    expect(machineElapsedMs(0.84, plan)).toBeCloseTo(plan.motion.totalMs + plan.rotationMs, 6);
    expect(machineElapsedMs(1, plan)).toBeCloseTo(plan.totalMs, 6);
  });

  it("withdraws the arm on a platter change and finishes on the record", () => {
    const change = timeline.accesses.find((access) => access.plan.motion.kind === "disk-change");
    expect(change).toBeDefined();
    const mid = frameAt(timeline, change!.start + change!.dur * 0.2);
    if (mid.arm.phase === "vertical") expect(mid.arm.radiusIn).toBeCloseTo(HOME_RADIUS_IN, 6);
    const end = frameAt(timeline, change!.start + change!.dur - 0.01);
    expect(end.arm.disk).toBeCloseTo(change!.plan.to.disk, 5);
    expect(end.readMs).not.toBeNull();
  });

  it("keeps captions up and ends on the random-access card", () => {
    expect(frameAt(timeline, 1).title?.headline).toBe("350");
    expect(frameAt(timeline, 1).showPanel).toBe(false);
    expect(frameAt(timeline, 10).caption).toMatch(/Fifty recording platters/);
    expect(frameAt(timeline, 16).caption).toMatch(/1,200/);
    expect(frameAt(timeline, 21).caption).toMatch(/slowed/);
    expect(frameAt(timeline, 30).showPanel).toBe(true);
    expect(frameAt(timeline, 30).caption).toMatch(/Part /);
    const finale = frameAt(timeline, 44);
    expect(finale.caption).toMatch(/tape/i);
    expect(finale.finale).toBe(true);
    const card = frameAt(timeline, 52);
    expect(card.endCard).toBe(true);
    expect(card.caption).toBeNull();
    for (const pose of [frameAt(timeline, 0).camera, frameAt(timeline, 56).camera]) {
      expect(POSE_NAMES).toContain(pose!.from);
      expect(POSE_NAMES).toContain(pose!.to);
    }
  });

  it("shows the disk finishing in seconds and the tape in minutes", () => {
    const totals = demoTotals(timeline);
    expect(totals.diskMs).toBeGreaterThan(1500);
    expect(totals.diskMs).toBeLessThan(8000);
    expect(totals.tapeMs).toBeGreaterThan(20 * 60_000);
    expect(totals.tapeMs / totals.diskMs).toBeGreaterThan(200);
    const end = frameAt(timeline, DEMO_DURATION);
    expect(end.diskTotalMs).toBeCloseTo(totals.diskMs, 4);
    expect(end.tapeTotalMs).toBeCloseTo(totals.tapeMs, 4);
    expect(end.bars).toHaveLength(5);
  });

  it("spins the stack ahead by exactly the machine time of a lookup", () => {
    const access = timeline.accesses[0];
    const before = frameAt(timeline, access.start).spin;
    const after = frameAt(timeline, access.start + access.dur).spin;
    const delta = after - before;
    const expected = (access.plan.totalMs / 1000) * ((1200 / 60) * Math.PI * 2);
    expect(delta).toBeCloseTo(expected, 4);
  });
});
