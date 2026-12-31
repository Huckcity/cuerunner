// The ASIO driver thread is Windows code with no ASIO in it, so the Windows unit lane is
// where its test can run; nothing else would notice if the step went.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'

it('the Windows unit lane runs the ASIO driver thread test, before the sweep', () => {
  const ci = readFileSync(resolve(__dirname, '..', '.slipway/ci.yaml'), 'utf8')
  const start = ci.indexOf('\n  - name: unit-test-windows\n')
  const lane = ci.slice(start, ci.indexOf('\n  - name: ', start + 1))
  const step = lane.indexOf('run: node native/audio/tests/asio-thread.mjs')
  expect(step).toBeGreaterThan(-1)
  expect(lane.indexOf('- name: Leave nothing running')).toBeGreaterThan(step)
})
