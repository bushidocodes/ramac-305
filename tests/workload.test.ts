import { describe, expect, it } from "vitest";
import { createPlayer, enqueueMany, enqueueOne, resetPlayer, tick } from "../src/sim/player";
import { inInventoryBand, isWorstPair, nextAddress } from "../src/sim/workload";
import { mulberry32 } from "../src/sim/rng";
import { parseAddress } from "../src/sim/address";
import { seekTimeMs } from "../src/sim/seek";

describe("workloads", () => {
  it("draws inventory inquiries from the manual's example band", () => {
    const rng = mulberry32(1956);
    const here = parseAddress(25000);
    for (let i = 0; i < 40; i += 1) {
      const n = nextAddress("inventory", here, rng);
      expect(inInventoryBand(n)).toBe(true);
    }
  });

  it("repeats a seeded inventory sequence", () => {
    const a = mulberry32(1956);
    const b = mulberry32(1956);
    const here = parseAddress(25000);
    for (let i = 0; i < 10; i += 1) {
      expect(nextAddress("inventory", here, a)).toBe(nextAddress("inventory", here, b));
    }
  });

  it("walks the worst-case pair the summary rates at 800 ms", () => {
    const first = nextAddress("worst", parseAddress(25000), Math.random);
    const second = nextAddress("worst", parseAddress(first), Math.random);
    expect(isWorstPair(first, second)).toBe(true);
    expect(seekTimeMs(parseAddress(first), parseAddress(second))).toBe(800);
  });

  it("stays on the track when asked", () => {
    const n = nextAddress("same-track", parseAddress(12345), Math.random);
    expect(n).toBe(12346);
  });
});

describe("player", () => {
  it("completes a same-track read in seek plus wait plus 10 ms", () => {
    const player = createPlayer(1);
    player.address = parseAddress(12340);
    player.workload = "same-track";
    player.spin = 0;
    enqueueOne(player);
    expect(player.plan).not.toBeNull();
    const total = player.plan!.totalMs;
    expect(player.plan!.motion.totalMs).toBe(50);
    tick(player, total);
    expect(player.plan).toBeNull();
    expect(player.history).toHaveLength(1);
    expect(player.address).toEqual(parseAddress(12341));
    expect(player.history[0].tapeMs).toBeGreaterThan(player.history[0].plan.totalMs * 50);
  });

  it("honors pause and a faster clock", () => {
    const player = createPlayer(2);
    player.workload = "same-track";
    player.spin = 0;
    enqueueOne(player);
    const total = player.plan!.totalMs;
    player.paused = true;
    tick(player, 10_000);
    expect(player.history).toHaveLength(0);
    player.paused = false;
    player.timeScale = 10;
    tick(player, total / 10);
    expect(player.history).toHaveLength(1);
  });

  it("runs a batch to completion", () => {
    const player = createPlayer(3);
    player.workload = "sequential";
    enqueueMany(player, 4);
    tick(player, 60_000);
    expect(player.history).toHaveLength(4);
    expect(player.queue).toHaveLength(0);
    resetPlayer(player, 3);
    expect(player.history).toHaveLength(0);
    expect(player.address).toEqual(parseAddress(25000));
  });
});
