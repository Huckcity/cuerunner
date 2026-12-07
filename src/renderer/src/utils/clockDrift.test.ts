// How far a second device's clock runs from the main one, as the Sound sheet says it.
import { describe, it, expect } from 'vitest'
import { formatDriftPpm } from './clockDrift'

describe('a clock error', () => {
  it('is written signed, to a tenth of a part per million', () => {
    expect(formatDriftPpm(299.96)).toBe('+300.0 ppm')
    expect(formatDriftPpm(-12.34)).toBe('−12.3 ppm')
    expect(formatDriftPpm(0.01)).toBe('±0.0 ppm')
  })
})
