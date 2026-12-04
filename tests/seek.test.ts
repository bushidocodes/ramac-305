import { describe, expect, it } from "vitest";
import { HOME_RADIUS_IN, DISK_RADIUS_IN, TRACK_SPAN_IN } from "../src/sim/constants";
import { diskChangeSeekMs, sameDiskSeekMs, seekMotion, seekTimeMs, trackRadiusIn } from "../src/sim/seek";
import { mulberry32 } from "../src/sim/rng";
import { parseAddress } from "../src/sim/address";

const addr = (disk: number, track: number, record = 0) => ({ disk, track, record });

describe("seek time anchors", () => {
  it("stays on the published same-track, same-disk, and disk-to-disk figures", () => {
    expect(seekTimeMs(addr(12, 34, 5), addr(12, 34, 9))).toBe(50);
    expect(sameDiskSeekMs(1)).toBe(100);
    expect(sameDiskSeekMs(99)).toBe(250);
    expect(sameDiskSeekMs(50)).toBe(175);
    // 1958 manual: track 05 to track 55 is inside 150–200 ms.
    expect(seekTimeMs(addr(3, 5), addr(3, 55))).toBe(175);
    expect(diskChangeSeekMs(1, 0, 0)).toBe(400);
    expect(diskChangeSeekMs(25, 0, 0)).toBe(550);
    expect(diskChangeSeekMs(25, 99, 99)).toBe(650);
    expect(diskChangeSeekMs(49, 99, 99)).toBe(800);
  });

  it("keeps every 25-disk move inside the manual's 550–650 ms example", () => {
    for (let a = 0; a < 100; a += 9) {
      for (let b = 0; b < 100; b += 9) {
        const ms = seekTimeMs(addr(15, a), addr(40, b, 3));
        expect(ms).toBeGreaterThanOrEqual(550);
        expect(ms).toBeLessThanOrEqual(650);
      }
    }
  });

  it("is symmetric in direction and ignores the record number", () => {
    const ab = seekTimeMs(addr(2, 10, 1), addr(18, 80, 4));
    const ba = seekTimeMs(addr(18, 80, 9), addr(2, 10, 0));
    expect(ab).toBeCloseTo(ba, 9);
    expect(seekTimeMs(addr(4, 4, 0), addr(4, 20, 1))).toBe(seekTimeMs(addr(4, 20, 8), addr(4, 4, 2)));
  });

  it("averages near the 600 ms figure quoted for a random seek", () => {
    const rng = mulberry32(1956);
    let here = parseAddress(0);
    let sum = 0;
    const n = 2000;
    for (let i = 0; i < n; i += 1) {
      const next = parseAddress(Math.floor(rng() * 50_000));
      sum += seekTimeMs(here, next);
      here = next;
    }
    const mean = sum / n;
    expect(mean).toBeGreaterThan(520);
    expect(mean).toBeLessThan(680);
  });

  it("splits a platter change into phases that add up and grow with distance", () => {
    const near = seekMotion(addr(10, 0), addr(11, 0));
    const far = seekMotion(addr(0, 99), addr(49, 99));
    for (const motion of [near, far]) {
      const sum = motion.retractMs + motion.verticalMs + motion.radialMs + motion.settleMs;
      expect(sum).toBeCloseTo(motion.totalMs, 8);
      expect(motion.retractMs).toBeGreaterThan(0);
      expect(motion.verticalMs).toBeGreaterThan(0);
      expect(motion.radialMs).toBeGreaterThan(0);
    }
    expect(far.verticalMs).toBeGreaterThan(near.verticalMs);
    expect(far.totalMs).toBe(800);
    const outer = seekMotion(addr(0, 0), addr(5, 10));
    const inner = seekMotion(addr(0, 99), addr(5, 10));
    expect(inner.retractMs).toBeGreaterThan(outer.retractMs);
  });
});

describe("track geometry", () => {
  it("places track 00 outside track 99, across about five inches, clear of home", () => {
    expect(trackRadiusIn(0)).toBeGreaterThan(trackRadiusIn(99));
    expect(trackRadiusIn(99)).toBeGreaterThan(1);
    expect(TRACK_SPAN_IN).toBeCloseTo(4.95, 5);
    expect(HOME_RADIUS_IN).toBeGreaterThan(DISK_RADIUS_IN);
    expect(HOME_RADIUS_IN).toBeGreaterThan(trackRadiusIn(0));
  });
});
