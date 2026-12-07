/** How often the meter is read: a reading per frame of a 20 Hz display, which a meter's eye needs. */
export const METER_POLL_MS = 50

/** The floor of the meter and the fader, dB: below it is silence. */
export const FLOOR_DB = -60

/** A level in dB as the engine's linear gain: the floor is silence. */
export function gainFromDb(db: number): number {
  return db <= FLOOR_DB ? 0 : Math.pow(10, db / 20)
}

/** A linear peak as how far along the meter it reads, 0 to 1, on a dB scale from the floor. */
export function meterFraction(peak: number): number {
  if (!(peak > 0)) return 0
  const db = 20 * Math.log10(peak)
  return Math.min(1, Math.max(0, (db - FLOOR_DB) / -FLOOR_DB))
}

/** The fader's readout: "0.0 dB", "−12.5 dB", "−∞". */
export function formatDb(db: number): string {
  if (db <= FLOOR_DB) return '−∞'
  const text = Math.abs(db).toFixed(1)
  return db < 0 ? `−${text} dB` : db > 0 ? `+${text} dB` : `${text} dB`
}
