// The repeat pipeline's input check (scripts/ci/repeat-args.mjs, .slipway/repeat.yaml).
import { describe, expect, it } from 'vitest'
import { refuseRepeat } from './repeat-args.mjs'

const here = (): boolean => true

describe('refuseRepeat', () => {
  it('takes a spec, or a spec at a line, and a count', () => {
    expect(refuseRepeat('e2e/media-footprint-warning.spec.ts:74', '50')).toBeNull()
    expect(refuseRepeat('e2e/media-footprint-warning.spec.ts', '1')).toBeNull()
    expect(refuseRepeat('e2e/media-footprint-warning.spec.ts', '200')).toBeNull()
  })

  it('refuses what Playwright would read as a flag, a pattern or another path', () => {
    for (const spec of ['--grep=.', 'e2e', 'e2e/', 'e2e/../src/x.spec.ts', 'media-footprint-warning.spec.ts', 'e2e/a.spec.ts --headed', 'e2e/a.spec.ts:0', '', undefined]) {
      expect(refuseRepeat(spec, '50', here), String(spec)).toMatch(/is not an e2e spec/)
    }
  })

  it('refuses a spec that is not in the checkout', () => {
    expect(refuseRepeat('e2e/no-such-thing.spec.ts:3', '50')).toBe('e2e/no-such-thing.spec.ts is not in this checkout')
  })

  it('refuses a count outside 1 to 200', () => {
    for (const times of ['0', '201', '-1', '5x', '1e3', '', undefined]) {
      expect(refuseRepeat('e2e/a.spec.ts', times, here), String(times)).toMatch(/is not a count from 1 to 200/)
    }
  })
})
