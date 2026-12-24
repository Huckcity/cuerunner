import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The TSan lane judges races, not timing: the soak it runs must not gate on xruns, and the
// real-time lane (`native`, unsanitized) must keep the zero-xrun default.
const read = (p: string): string => readFileSync(p, 'utf8')

describe('xrun gating', () => {
  it('the sanitized soak passes an xrun budget no run reaches', () => {
    const tsan = read('native/audio/tests/tsan.mjs')
    expect(tsan).toMatch(/'--xrun-budget', String\(XRUN_BUDGET\)/)
    expect(tsan).toMatch(/XRUN_BUDGET = 1e9/)
  })

  it('the soak defaults to zero xruns, which the native lane uses', () => {
    expect(read('native/audio/tests/soak.mjs')).toMatch(/argValue\('xrun-budget', 0\)/)
    expect(read('.github/workflows/native.yml')).not.toMatch(/xrun-budget/)
  })
})

// A sanitized engine on a busy runner can end the show still repaying time the machine took
// (#125). Only that lane may wait for it: everywhere else the clock is judged as the show ends.
describe('clock repayment', () => {
  it('the sanitized soak waits for the clock to get back in phase', () => {
    expect(read('native/audio/tests/tsan.mjs')).toMatch(/'--repay-seconds', String\(REPAY_SECONDS\)/)
  })

  it('no other soak waits', () => {
    expect(read('native/audio/tests/soak.mjs')).toMatch(/argValue\('repay-seconds', 0\)/)
    for (const lane of ['.github/workflows/native.yml', '.github/workflows/soak.yml', '.slipway/ci.yaml', '.slipway/soak.yaml', 'package.json']) {
      expect(read(lane), lane).not.toMatch(/repay-seconds/)
    }
  })
})
