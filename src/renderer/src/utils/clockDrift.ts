/** A clock error as the readout writes it: signed, to a tenth of a part per million. */
export function formatDriftPpm(ppm: number): string {
  const rounded = Math.round(ppm * 10) / 10
  return `${rounded > 0 ? '+' : rounded < 0 ? '−' : '±'}${Math.abs(rounded).toFixed(1)} ppm`
}
