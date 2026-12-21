// The clock readout says what the hold is doing to sound the clock started (#108): the hold
// nudges a sound's speed by up to a tenth of a percent, and an operator who hears it, or who
// wonders whether the film is still on the clock, reads it here.
import { afterEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import { holdWords, TimecodeReadout } from './SettingsTimecode'
import { setHeldToClock, setTimecodeStatus, type HeldToClock } from '../engine/timecodeStatus'
import { idleReceiverStatus } from '../../../shared/timecode'
import { plain, stage, type Stage } from '../../../test/pageHands'

const FILM: HeldToClock = { cueId: 'a1', label: '1 · Film', measuring: false, gapMs: 0, factor: 1 }

describe('holdWords', () => {
  it('says it is measuring while it finds where the sound stands', () => {
    expect(holdWords({ ...FILM, measuring: true })).toBe('Holding 1 · Film to the clock: measuring.')
  })

  it('says how far from the clock, and the speed only while it is nudged', () => {
    expect(holdWords({ ...FILM, gapMs: -3.4, factor: 1.000_23 })).toBe('Holding 1 · Film to the clock: 3 ms behind, playing 0.02% fast.')
    expect(holdWords({ ...FILM, gapMs: 12.6, factor: 0.999 })).toBe('Holding 1 · Film to the clock: 13 ms ahead, playing 0.10% slow.')
    expect(holdWords({ ...FILM, gapMs: 2, factor: 1 })).toBe('Holding 1 · Film to the clock: 2 ms ahead.')
  })

  it('says it is on the clock under half a millisecond, and drops a speed too small to show', () => {
    expect(holdWords({ ...FILM, gapMs: 0.4, factor: 1.000_02 })).toBe('Holding 1 · Film to the clock: on it.')
  })
})

describe('TimecodeReadout', () => {
  let page: Stage | null = null
  afterEach(() => {
    page?.close()
    page = null
    act(() => setHeldToClock([]))
  })

  it('draws a line for each sound held, and takes it away when the hold lets go', async () => {
    setTimecodeStatus({ receiver: { ...idleReceiverStatus(), state: 'locked', source: 'artnet' }, generators: [] })
    page = stage()
    await page.show(<TimecodeReadout />)
    expect(page.container.querySelectorAll('.rd-st-held')).toHaveLength(0)

    act(() => setHeldToClock([FILM, { ...FILM, cueId: 'a2', label: '2 · Rain', gapMs: -3, factor: 1.0002 }]))
    const lines = [...page.container.querySelectorAll('.rd-st-held')].map(line => plain(line))
    expect(lines).toEqual([
      'Holding 1 · Film to the clock: on it.',
      'Holding 2 · Rain to the clock: 3 ms behind, playing 0.02% fast.'
    ])

    act(() => setHeldToClock([]))
    expect(page.container.querySelectorAll('.rd-st-held')).toHaveLength(0)
  })
})
