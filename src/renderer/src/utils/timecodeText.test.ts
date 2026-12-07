// A frame as the operator types it for a timecode trigger: a label, or seconds from midnight
// for a show whose times were written against a stopwatch.
import { describe, it, expect } from 'vitest'
import { parseTriggerText } from './timecodeText'

describe('parseTriggerText', () => {
  it('reads a label', () => {
    expect(parseTriggerText('01:00:10:00', '25')).toEqual({ hours: 1, minutes: 0, seconds: 10, frames: 0 })
  })

  it('reads seconds from midnight, with or without a space before the s', () => {
    expect(parseTriggerText('3610s', '25')).toEqual({ hours: 1, minutes: 0, seconds: 10, frames: 0 })
    expect(parseTriggerText('3610.5 s', '25')).toEqual({ hours: 1, minutes: 0, seconds: 10, frames: 12 })
  })

  it('refuses a time past the end of the day', () => {
    expect(parseTriggerText('90000s', '25')).toBeNull()
  })

  it('refuses a frame the rate does not have', () => {
    // Drop-frame skips frames 00 and 01 at the top of every minute but each tenth.
    expect(parseTriggerText('00:01:00;00', '29.97df')).toBeNull()
    expect(parseTriggerText('00:00:00:30', '30')).toBeNull()
  })

  it('refuses what is neither', () => {
    expect(parseTriggerText('soon', '25')).toBeNull()
    expect(parseTriggerText('', '25')).toBeNull()
  })
})
