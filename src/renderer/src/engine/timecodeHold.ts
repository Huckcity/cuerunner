/**
 * Holding sound the clock started to the clock.
 *
 * A chase puts a cue in the right place when the clock locates or starts. After that the cue
 * plays on the sound card's crystal, and the clock comes from another machine's: two crystals
 * never agree, and tens of parts per million is normal. Over a short cue nobody hears it;
 * over a film's soundtrack it is not small (100 ppm is 0.54 s across 90 minutes). So while the
 * clock is locked, each audio cue it started is read every half second against it, and its
 * speed is nudged, by at most 0.1% (under two cents, which nobody hears), to pull the gap
 * out over fifteen seconds. A gap the nudge cannot close — more than two frames, twice running —
 * is closed by putting the sound back where the clock says, and the log says so.
 *
 * Only the drift is held, never the first placement. The gap is measured from where the
 * sound stood against the clock over its first readings, so a pre-wait, a trim or a list's
 * offset needs no arithmetic here: placing the cue is the chase's job, and keeping it there
 * is this one's.
 *
 * Sound moved by anything but the clock — a seek from the waveform, a pause, a new speed —
 * is taken as where the operator wants it: the hold measures again from there rather than
 * pulling it back.
 *
 * Pure: it is handed readings and says what to do, so a test runs it against a simulated
 * clock and crystal with no window.
 */

/** How often the window reads a held cue, ms. */
export const HOLD_EVERY_MS = 500
/**
 * The longest a reading of a held cue may take to come back and still be used, ms. A reading
 * is taken as the round trip's midpoint, so it can be off by half of this; the tests hold the
 * sound to the clock with every reading that far out (#108: why the hold stays in the window).
 */
export const HOLD_MAX_ROUND_TRIP_MS = 20
/** The time the nudge takes the gap out over, ms: the steady gap is the drift times this. */
const PULL_MS = 15_000
/** The most the speed is moved, as a fraction: 0.1% is 1.7 cents. */
export const MAX_PULL = 0.001
/** Readings averaged to measure where the sound stands against the clock. */
const ANCHOR_READINGS = 4
/** How much of each new reading of the gap is taken in, the rest being the readings before. */
const SMOOTHING = 0.15
/** A change of speed smaller than this is not worth sending. */
const RESEND = 10e-6
/** Frames apart, twice running, before the sound is put back rather than nudged. */
const RELOCATE_FRAMES = 2

export interface HoldReading {
  /** The run the reading is of: a new run is a new cue on the clock. */
  runId: string
  /** Whether the sound is playing now (not scheduled, paused or fading out). */
  playing: boolean
  /** Where the sound is in its file, ms. */
  elapsedMs: number
  /** Where the clock is, ms, at `wallMs`; null while it is not locked and running forward. */
  clockMs: number | null
  /** When the reading was taken, ms on the wall clock. */
  wallMs: number
  /** The cue's own speed, before the hold's nudge. */
  rate: number
  /** One frame of the clock, ms. */
  frameMs: number
}

export type HoldAction =
  | { kind: 'none' }
  /** Play at the cue's own speed times `factor`. */
  | { kind: 'rate'; factor: number }
  /** Put the sound at `positionMs` in its file; it was `gapMs` from the clock (+ ahead, − behind). */
  | { kind: 'relocate'; positionMs: number; gapMs: number }

export interface HoldState {
  /** Still taking the first readings, so there is no gap to say yet. */
  measuring: boolean
  /** How far the sound is from the clock, smoothed, ms: positive is ahead. */
  gapMs: number
  /** The speed it is playing at against its own: 1 is unchanged. */
  factor: number
}

interface Held {
  runId: string
  rate: number
  offsets: number[]
  anchor: number | null
  gap: number
  factor: number
  /** The factor last sent, which is the one the sound is playing at. */
  sent: number
  apart: number
  lastElapsed: number
  lastWall: number
}

const NONE: HoldAction = { kind: 'none' }

export class ClockHold {
  private held = new Map<string, Held>()

  /** What to do with one cue, given a reading of it. */
  read(cueId: string, reading: HoldReading): HoldAction {
    let held = this.held.get(cueId)
    if (held === undefined || held.runId !== reading.runId) {
      held = {
        runId: reading.runId,
        rate: reading.rate,
        offsets: [],
        anchor: null,
        gap: 0,
        factor: 1,
        sent: 1,
        apart: 0,
        lastElapsed: reading.elapsedMs,
        lastWall: reading.wallMs
      }
      this.held.set(cueId, held)
    }

    const rate = reading.rate > 0 ? reading.rate : 1
    // How far the sound went since the last reading, against how far it would have gone at
    // the speed it was sent: a difference of frames is something else moving it.
    const went = reading.elapsedMs - held.lastElapsed
    const shouldHaveGone = (reading.wallMs - held.lastWall) * rate * held.sent
    const moved = Math.abs(went - shouldHaveGone) > RELOCATE_FRAMES * reading.frameMs * rate
    held.lastElapsed = reading.elapsedMs
    held.lastWall = reading.wallMs

    if (!reading.playing || moved || rate !== held.rate) {
      this.measureAgain(held, rate)
      return NONE
    }
    if (reading.clockMs === null) return NONE

    const offset = reading.elapsedMs - reading.clockMs * rate
    if (held.anchor === null) {
      held.offsets.push(offset)
      if (held.offsets.length < ANCHOR_READINGS) return NONE
      held.anchor = held.offsets.reduce((sum, value) => sum + value, 0) / held.offsets.length
      return NONE
    }

    // The gap in the show's own time: positive is the sound ahead of the clock.
    const gap = (offset - held.anchor) / rate
    if (Math.abs(gap) > RELOCATE_FRAMES * reading.frameMs) {
      held.apart++
      if (held.apart >= 2) {
        held.apart = 0
        held.gap = 0
        // The jump this makes is the hold's own, not something else moving the sound.
        held.lastElapsed = reading.elapsedMs - gap * rate
        return { kind: 'relocate', positionMs: Math.max(0, reading.elapsedMs - gap * rate), gapMs: gap }
      }
      return NONE
    }
    held.apart = 0
    held.gap += SMOOTHING * (gap - held.gap)
    held.factor = 1 - Math.max(-MAX_PULL, Math.min(MAX_PULL, held.gap / PULL_MS))
    if (Math.abs(held.factor - held.sent) < RESEND) return NONE
    held.sent = held.factor
    return { kind: 'rate', factor: held.factor }
  }

  /**
   * Where a held cue stands, for the window to say: still measuring where the sound sits
   * against the clock, or how far from it (smoothed, ms in the show's time, + ahead) and the
   * speed it is playing at against its own. Null for a cue not held.
   */
  state(cueId: string): HoldState | null {
    const held = this.held.get(cueId)
    if (held === undefined) return null
    if (held.anchor === null) return { measuring: true, gapMs: 0, factor: held.sent }
    return { measuring: false, gapMs: held.gap, factor: held.sent }
  }

  /** The speed the sound is being played at against its own, or null for a cue not held. */
  factor(cueId: string): number | null {
    return this.held.get(cueId)?.sent ?? null
  }

  /** Lets go of every cue but these. */
  keepOnly(cueIds: Iterable<string>): void {
    const keep = new Set(cueIds)
    for (const cueId of [...this.held.keys()]) if (!keep.has(cueId)) this.held.delete(cueId)
  }

  private measureAgain(held: Held, rate: number): void {
    held.rate = rate
    held.offsets = []
    held.anchor = null
    held.gap = 0
    held.apart = 0
  }
}
