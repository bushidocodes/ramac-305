/**
 * Sequential comparison against the IBM 727 Magnetic Tape Unit,
 * the standard IBM tape drive of the mid-1950s (CE manual 22-6681-0).
 * The 305 RAMAC did not include a 727. This is the store RAMAC's
 * random inquiries replaced, not a peripheral of the 305.
 */
export const TAPE_727 = {
  model: "IBM 727",
  speedIps: 75,
  densityCpi: 200,
  gapInches: 0.75,
  reelFeet: 2400,
  recordChars: 100,
} as const;

/** Inches of a 100-character record at 200 characters per inch. */
export function recordDataInches(chars = TAPE_727.recordChars): number {
  return chars / TAPE_727.densityCpi;
}

/**
 * Each record is preceded by the 3/4-inch start/stop gap the 727 manual
 * says cannot hold data. The gap is charged at full speed — the manual
 * gives the distance, not an acceleration curve.
 */
export function recordPitchInches(): number {
  return TAPE_727.gapInches + recordDataInches();
}

/**
 * Time to start at the beginning of the reel and finish reading
 * `index` (0-based), having passed every record in front of it.
 */
export function tapeScanFromStartMs(index: number): number {
  if (!Number.isInteger(index) || index < 0) throw new Error(`record index out of range: ${index}`);
  const inches = (index + 1) * recordPitchInches();
  return (inches / TAPE_727.speedIps) * 1000;
}

export function fileLengthFeet(records: number): number {
  return (records * recordPitchInches()) / 12;
}

export function reelsRequired(records: number): number {
  return fileLengthFeet(records) / TAPE_727.reelFeet;
}
