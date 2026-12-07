// A level as the Sound sheet and the transport's meter read it: dB as the engine's gain,
// a peak as a place along the meter, and the readout a desk would write.
import { describe, it, expect } from 'vitest'
import { formatDb, gainFromDb, meterFraction } from './levels'

describe('the level arithmetic', () => {
  it('reads dB as a gain, the floor as silence', () => {
    expect(gainFromDb(0)).toBe(1)
    expect(gainFromDb(6)).toBeCloseTo(1.995, 3)
    expect(gainFromDb(-6)).toBeCloseTo(0.501, 3)
    expect(gainFromDb(-60)).toBe(0)
  })

  it('reads a peak along a dB scale from the floor', () => {
    expect(meterFraction(1)).toBe(1)
    expect(meterFraction(0)).toBe(0)
    expect(meterFraction(0.001)).toBeCloseTo(0, 5)
    expect(meterFraction(Math.pow(10, -30 / 20))).toBeCloseTo(0.5, 5)
    expect(meterFraction(4)).toBe(1)
  })

  it('writes the readout as a desk does', () => {
    expect(formatDb(0)).toBe('0.0 dB')
    expect(formatDb(-12.5)).toBe('−12.5 dB')
    expect(formatDb(3)).toBe('+3.0 dB')
    expect(formatDb(-60)).toBe('−∞')
  })
})
