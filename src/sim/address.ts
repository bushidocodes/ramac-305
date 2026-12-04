import { DATA_DISKS, RECORDS_PER_TRACK, TOTAL_RECORDS, TRACKS_PER_DISK } from "./constants";

/** Programming address. Disk 00 is the top platter; track 00 is the outermost. */
export interface Address {
  disk: number;
  track: number;
  record: number;
}

export function assertAddress(address: Address): void {
  if (!Number.isInteger(address.disk) || address.disk < 0 || address.disk >= DATA_DISKS) {
    throw new Error(`disk out of range: ${address.disk}`);
  }
  if (!Number.isInteger(address.track) || address.track < 0 || address.track >= TRACKS_PER_DISK) {
    throw new Error(`track out of range: ${address.track}`);
  }
  if (!Number.isInteger(address.record) || address.record < 0 || address.record >= RECORDS_PER_TRACK) {
    throw new Error(`record out of range: ${address.record}`);
  }
}

/** Five-digit file address DDTTR, as in the reference manual's 35439 example. */
export function addressNumber(address: Address): number {
  assertAddress(address);
  return address.disk * 1000 + address.track * 10 + address.record;
}

export function parseAddress(value: number): Address {
  if (!Number.isInteger(value) || value < 0 || value >= TOTAL_RECORDS) {
    throw new Error(`address out of range: ${value}`);
  }
  const disk = Math.floor(value / 1000);
  const track = Math.floor((value % 1000) / 10);
  const record = value % 10;
  return { disk, track, record };
}

export function formatAddress(address: Address): string {
  const n = addressNumber(address);
  return String(n).padStart(5, "0");
}

/** Records 0–4 are the top surface; 5–9 are the bottom. CE manual 227-3534. */
export function recordSide(record: number): "top" | "bottom" {
  return record >= 5 ? "bottom" : "top";
}

/** Angular slot, 0–4. Opposite faces share a slot. */
export function recordSlot(record: number): number {
  return record % 5;
}
