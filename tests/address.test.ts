import { describe, expect, it } from "vitest";
import { TOTAL_CHARACTERS, TOTAL_RECORDS } from "../src/sim/constants";
import { addressNumber, formatAddress, parseAddress, recordSide } from "../src/sim/address";

describe("disk address", () => {
  it("stores five million characters as 50,000 records of 100", () => {
    expect(TOTAL_RECORDS).toBe(50_000);
    expect(TOTAL_CHARACTERS).toBe(5_000_000);
  });

  it("decodes the reference manual's 35439 example", () => {
    // Disk address 35439: track 43, record 9, disk 35.
    expect(parseAddress(35439)).toEqual({ disk: 35, track: 43, record: 9 });
    expect(recordSide(9)).toBe("bottom");
  });

  it("round-trips every address", () => {
    for (const n of [0, 1, 999, 1000, 12345, 20000, 39999, 49999]) {
      expect(addressNumber(parseAddress(n))).toBe(n);
      expect(formatAddress(parseAddress(n))).toBe(String(n).padStart(5, "0"));
    }
  });

  it("puts records 0–4 on top and 5–9 on the bottom", () => {
    for (let r = 0; r < 5; r += 1) expect(recordSide(r)).toBe("top");
    for (let r = 5; r < 10; r += 1) expect(recordSide(r)).toBe("bottom");
  });

  it("rejects addresses outside one file", () => {
    expect(() => parseAddress(-1)).toThrow();
    expect(() => parseAddress(50000)).toThrow();
    expect(() => parseAddress(1.5)).toThrow();
  });
});
