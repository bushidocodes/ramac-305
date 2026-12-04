import { describe, expect, it } from "vitest";
import { fileLengthFeet, recordPitchInches, reelsRequired, tapeScanFromStartMs, TAPE_727 } from "../src/sim/tape";

describe("IBM 727 comparison", () => {
  it("uses the manual's speed, density, and gap", () => {
    expect(TAPE_727.speedIps).toBe(75);
    expect(TAPE_727.densityCpi).toBe(200);
    expect(TAPE_727.gapInches).toBe(0.75);
    expect(recordPitchInches()).toBeCloseTo(1.25, 8);
  });

  it("reads the first record in the time it takes to cross one gap and one record", () => {
    const ms = tapeScanFromStartMs(0);
    expect(ms).toBeCloseTo((1.25 / 75) * 1000, 8);
  });

  it("needs more than two reels for 50,000 unblocked records", () => {
    expect(fileLengthFeet(50_000)).toBeCloseTo(5208.333, 2);
    expect(reelsRequired(50_000)).toBeGreaterThan(2);
  });

  it("makes a mid-file scan last minutes, not milliseconds", () => {
    const ms = tapeScanFromStartMs(25_000);
    expect(ms).toBeGreaterThan(6 * 60_000);
    expect(ms).toBeLessThan(8 * 60_000);
  });
});
