// The one test that loses a real device skips where there is no sound server to kill, so
// the lane that has one has to say it must run.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string): string => readFileSync(resolve(__dirname, '..', path), 'utf8')

describe('the lost-device test', () => {
  it('runs in test:native, and may not skip in the native lane', () => {
    expect(JSON.parse(read('package.json')).scripts['test:native']).toContain('node native/audio/tests/device-lost.mjs')
    const lane = /\n {2}- name: native\n[\s\S]*?(?=\n {2}- name: )/.exec(read('.slipway/ci.yaml'))?.[0] ?? ''
    expect(lane).toContain("DEVICE_LOST_REQUIRED: '1'")
    expect(lane).toMatch(/apt-get install .*\bpulseaudio\b.*\blibasound2-plugins\b/)
  })
})
