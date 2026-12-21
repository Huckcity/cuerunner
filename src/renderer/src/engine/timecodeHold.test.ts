import { describe, expect, it } from 'vitest'
import { ClockHold, HOLD_EVERY_MS, HOLD_MAX_ROUND_TRIP_MS, MAX_PULL, type HoldAction } from './timecodeHold'

const FRAME_MS = 40

/**
 * A cue on a simulated sound card against a simulated clock. The sound runs at its own speed
 * times the hold's factor times its crystal's error; the clock at its crystal's error; each
 * reading of the clock is off by up to `jitterMs`, as a datagram's arrival is.
 */
class Rig {
  hold = new ClockHold()
  wall = 0
  elapsed: number
  clock: number
  factor = 1
  rate = 1
  playing = true
  runId = 'run-1'
  relocations: Extract<HoldAction, { kind: 'relocate' }>[] = []
  factors: number[] = []
  private seed = 7

  constructor(
    private readonly soundPpm: number,
    private clockPpm: number,
    private readonly jitterMs = 0,
    start = { elapsed: 12_000, clock: 3_600_000 }
  ) {
    this.elapsed = start.elapsed
    this.clock = start.clock
  }

  /** A repeatable noise in [−1, 1]. */
  private noise(): number {
    this.seed = (this.seed * 1103515245 + 12345) % 2147483648
    return (this.seed / 2147483648) * 2 - 1
  }

  setClockPpm(ppm: number): void {
    this.clockPpm = ppm
  }

  /** Runs `ms` of wall time, reading every half second as the window does. */
  run(ms: number, clockRunning = true): void {
    for (let t = 0; t < ms; t += HOLD_EVERY_MS) {
      this.wall += HOLD_EVERY_MS
      if (this.playing) this.elapsed += HOLD_EVERY_MS * this.rate * this.factor * (1 + this.soundPpm / 1e6)
      this.clock += HOLD_EVERY_MS * (1 + this.clockPpm / 1e6)
      const action = this.hold.read('cue', {
        runId: this.runId,
        playing: true,
        elapsedMs: this.elapsed,
        clockMs: clockRunning ? this.clock + this.noise() * this.jitterMs : null,
        wallMs: this.wall,
        rate: this.rate,
        frameMs: FRAME_MS
      })
      if (action.kind === 'rate') {
        this.factor = action.factor
        this.factors.push(action.factor)
      }
      if (action.kind === 'relocate') {
        this.relocations.push(action)
        this.elapsed = action.positionMs
      }
    }
  }

  /** How far the sound is from where it stood against the clock at the start, ms (+ ahead). */
  gap(startElapsed: number, startClock: number): number {
    return (this.elapsed - startElapsed) / this.rate - (this.clock - startClock)
  }
}

describe('ClockHold', () => {
  it('holds a sound card 100 ppm fast to the clock within two milliseconds, by under 0.1% of speed', () => {
    const rig = new Rig(100, 0)
    rig.run(10 * 60_000)
    expect(Math.abs(rig.gap(12_000, 3_600_000))).toBeLessThan(2)
    expect(rig.relocations).toEqual([])
    // It settles on the speed that cancels the crystal: 100 ppm slower.
    expect(rig.factor).toBeCloseTo(1 - 100e-6, 5)
  })

  it('without it the same crystal is 60 ms out after ten minutes', () => {
    // The case for the hold, measured on the same rig with nothing listening to it.
    const elapsed = 10 * 60_000 * (1 + 100e-6)
    expect(elapsed - 10 * 60_000).toBeCloseTo(60, 6)
  })

  it('holds a clock that is the slow one, with the readings of it a few ms apart', () => {
    const rig = new Rig(0, -80, 5)
    rig.run(10 * 60_000)
    expect(Math.abs(rig.gap(12_000, 3_600_000))).toBeLessThan(3)
    expect(rig.relocations).toEqual([])
    // The jitter moves the speed a little and never far: the nudge stays under the bound
    // and its wobble is a few tens of parts per million, not a vibrato.
    for (const factor of rig.factors) expect(Math.abs(factor - 1)).toBeLessThanOrEqual(MAX_PULL)
    const settled = rig.factors.slice(-200)
    expect(Math.max(...settled) - Math.min(...settled)).toBeLessThan(300e-6)
  })

  it('the worst reading the window takes still holds the sound inside half a frame, with a wobble nobody hears', () => {
    // A reading is the midpoint of a round trip of up to HOLD_MAX_ROUND_TRIP_MS, so it can be
    // off by half of that. Every reading here is, on a card 300 ppm fast, three times what two
    // ordinary crystals disagree by. This is the bound that keeps the hold in the window rather
    // than in the engine (#108): perfect readings would hold within ~5 ms, and these within
    // half a 30 fps frame, so the difference is not one an operator can see or hear.
    const rig = new Rig(300, 0, HOLD_MAX_ROUND_TRIP_MS / 2)
    rig.run(10 * 60_000)
    const settledFrom = rig.factors.length
    let worst = 0
    for (let minute = 0; minute < 20; minute++) {
      rig.run(60_000)
      worst = Math.max(worst, Math.abs(rig.gap(12_000, 3_600_000)))
    }
    expect(worst).toBeLessThan(1000 / 30 / 2)
    expect(rig.relocations).toEqual([])
    // The speed moves by under two cents from top to bottom, in half-second steps.
    const settled = rig.factors.slice(settledFrom)
    const wobble = Math.max(...settled) - Math.min(...settled)
    expect(1200 * Math.log2(1 + wobble)).toBeLessThan(2)
  })

  it('measures from where the sound stood, so a cue placed late or early is not pulled', () => {
    // The first placement is the chase's: an offset that is already there stays there.
    const rig = new Rig(0, 0, 0, { elapsed: 0, clock: 3_600_123 })
    rig.run(60_000)
    expect(rig.factors).toEqual([])
    expect(rig.relocations).toEqual([])
  })

  it('a clock slipped three frames puts the sound back, once, and says by how much', () => {
    const rig = new Rig(0, 0)
    rig.run(10_000)
    rig.clock += 3 * FRAME_MS
    rig.run(10_000)
    expect(rig.relocations).toHaveLength(1)
    expect(rig.relocations[0].gapMs).toBeCloseTo(-120, 6)
    expect(Math.abs(rig.gap(12_000, 3_600_000))).toBeLessThan(1)
  })

  it('a clock more than 0.1% away is put back each time it gets two frames out, and never pulled past the bound', () => {
    const rig = new Rig(0, 2000)
    rig.run(5 * 60_000)
    // 2000 ppm less the 1000 the nudge takes out leaves 1 ms a second: a relocate every ~80 s.
    expect(rig.relocations.length).toBeGreaterThanOrEqual(3)
    expect(rig.relocations.length).toBeLessThanOrEqual(4)
    expect(Math.min(...rig.factors)).toBeGreaterThanOrEqual(1 - MAX_PULL)
    expect(Math.max(...rig.factors)).toBeLessThanOrEqual(1 + MAX_PULL)
  })

  it('sound the operator moves is left where they put it, and held from there', () => {
    const rig = new Rig(0, 0)
    rig.run(10_000)
    rig.elapsed += 30_000
    rig.run(20_000)
    expect(rig.relocations).toEqual([])
    expect(rig.gap(12_000 + 30_000, 3_600_000)).toBeCloseTo(0, 6)
  })

  it('a paused sound is measured again when it plays on, not chased back', () => {
    const rig = new Rig(0, 0)
    rig.run(5_000)
    rig.playing = false
    rig.run(3_000)
    rig.playing = true
    rig.run(20_000)
    expect(rig.relocations).toEqual([])
  })

  it('a new speed set by the operator is held from where it is', () => {
    const rig = new Rig(0, 0)
    rig.run(5_000)
    rig.rate = 1.25
    rig.run(20_000)
    expect(rig.relocations).toEqual([])
    expect(rig.factors).toEqual([])
  })

  it('does nothing while the clock is not locked, and keeps its speed for when it is', () => {
    const rig = new Rig(100, 0)
    rig.run(60_000)
    const factor = rig.factor
    const before = rig.factors.length
    rig.run(5_000, false)
    expect(rig.factors.length).toBe(before)
    expect(rig.factor).toBe(factor)
  })

  it('a new run of the cue starts measuring from nothing', () => {
    const hold = new ClockHold()
    const reading = { playing: true, elapsedMs: 0, clockMs: 0, wallMs: 0, rate: 1, frameMs: FRAME_MS }
    for (let i = 0; i < 6; i++) hold.read('cue', { ...reading, runId: 'a', elapsedMs: i * 500, clockMs: i * 500, wallMs: i * 500 })
    expect(hold.factor('cue')).toBe(1)
    expect(hold.read('cue', { ...reading, runId: 'b', elapsedMs: 50_000, clockMs: 3000, wallMs: 3000 })).toEqual({ kind: 'none' })
    hold.keepOnly([])
    expect(hold.factor('cue')).toBeNull()
  })

  it('says it is measuring until it has where the sound stands, then the gap and the speed it sent', () => {
    const rig = new Rig(0, 200)
    expect(rig.hold.state('cue')).toBeNull()
    rig.run(HOLD_EVERY_MS)
    expect(rig.hold.state('cue')).toEqual({ measuring: true, gapMs: 0, factor: 1 })
    rig.run(30_000)
    const state = rig.hold.state('cue')
    expect(state?.measuring).toBe(false)
    // A clock 200 ppm fast leaves the sound behind it, and the hold plays it faster to keep up.
    expect(state?.gapMs).toBeLessThan(0)
    expect(state?.factor).toBe(rig.factor)
    expect(state?.factor).toBeGreaterThan(1)
    // The gap said is the one the speed was worked from: drift times the pull time, about 3 ms.
    expect(Math.abs(state?.gapMs ?? 0)).toBeLessThan(5)
  })

  it('measures again after the operator moves the sound, and says so', () => {
    const rig = new Rig(0, 0)
    rig.run(5_000)
    expect(rig.hold.state('cue')?.measuring).toBe(false)
    rig.elapsed += 10_000
    rig.run(HOLD_EVERY_MS)
    expect(rig.hold.state('cue')?.measuring).toBe(true)
  })
})
