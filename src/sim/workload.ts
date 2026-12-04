import { INVENTORY_FIRST, INVENTORY_LAST, TOTAL_RECORDS } from "./constants";
import { addressNumber, parseAddress, type Address } from "./address";

export type WorkloadName = "inventory" | "sequential" | "worst" | "same-track";

export const WORKLOADS: { id: WorkloadName; label: string; blurb: string }[] = [
  {
    id: "inventory",
    label: "Random inventory",
    blurb: "Part numbers in the 20000–39999 band, the inventory region of the 1957 manual's direct-addressing example. Each inquiry arrives already in account order — unsorted.",
  },
  {
    id: "sequential",
    label: "Next record",
    blurb: "The following address in the inventory band. On one platter this is a short slide, or no slide at all.",
  },
  {
    id: "worst",
    label: "Worst-case seek",
    blurb: "Inner track of the top platter to inner track of the bottom platter. The 1960 summary's 800 ms maximum.",
  },
  {
    id: "same-track",
    label: "Same track",
    blurb: "Another record on the track the arm already occupies. The seek instruction is the published 50 ms.",
  },
];

const WORST_A = 990; // disk 00, track 99, record 0
const WORST_B = 49990; // disk 49, track 99, record 0

export function nextAddress(name: WorkloadName, current: Address, rng: () => number): number {
  const here = addressNumber(current);
  if (name === "inventory") {
    const span = INVENTORY_LAST - INVENTORY_FIRST + 1;
    return INVENTORY_FIRST + Math.floor(rng() * span);
  }
  if (name === "sequential") {
    const next = here >= INVENTORY_LAST || here < INVENTORY_FIRST ? INVENTORY_FIRST : here + 1;
    return next > INVENTORY_LAST ? INVENTORY_FIRST : next;
  }
  if (name === "worst") {
    return here === WORST_A ? WORST_B : WORST_A;
  }
  const side = parseAddress(here);
  const record = (side.record + 1) % 10;
  return side.disk * 1000 + side.track * 10 + record;
}

export function inInventoryBand(value: number): boolean {
  return value >= INVENTORY_FIRST && value <= INVENTORY_LAST;
}

export function isWorstPair(from: number, to: number): boolean {
  return (from === WORST_A && to === WORST_B) || (from === WORST_B && to === WORST_A);
}

export { TOTAL_RECORDS };
