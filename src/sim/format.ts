export function formatMs(ms: number): string {
  const sign = ms < 0 ? "-" : "";
  const v = Math.abs(ms);
  if (v >= 60_000) {
    const minutes = v / 60_000;
    return `${sign}${minutes >= 10 ? minutes.toFixed(1) : minutes.toFixed(2)} min`;
  }
  if (v >= 1000) return `${sign}${(v / 1000).toFixed(2)} s`;
  return `${sign}${Math.round(v)} ms`;
}

export function formatMsExact(ms: number): string {
  return `${Math.round(ms)} ms`;
}
