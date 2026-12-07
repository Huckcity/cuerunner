// The words on a slice of a sound, and what a sound that has never been cut is.
import { describe, expect, it } from 'vitest'
import type { AudioCue } from '../../../../shared/cue'
import { SLICE_SKIP, SLICE_VAMP } from '../../../../shared/slices'
import { createCue } from '../../utils/cueDefaults'
import { countSaid, NUDGE_ALT_MS, NUDGE_MS, NUDGE_SHIFT_MS, slicesOf, TURNING_MIN_PX, turningPlace } from './sound-wave-slices'

describe('how a slice plays, in a word or two', () => {
  it('says once and twice as words, and counts from three', () => {
    expect(countSaid(1)).toBe('once')
    expect(countSaid(2)).toBe('twice')
    expect(countSaid(3)).toBe('3 times')
    expect(countSaid(12)).toBe('12 times')
  })

  it('says a slice that goes round until it is let go is held', () => {
    expect(countSaid(SLICE_VAMP)).toBe('held')
  })

  it('says a slice that is passed over is skipped', () => {
    expect(countSaid(SLICE_SKIP)).toBe('skipped')
  })
})

describe('the slices a sound has', () => {
  const sound = createCue('audio', '1') as AudioCue

  it('is one piece, played once, for a sound that has never been cut', () => {
    expect(slicesOf({ ...sound, slices: undefined })).toEqual({ markers: [], playCounts: [1] })
  })

  it('is its own cuts for one that has', () => {
    const slices = { markers: [1200, 4800], playCounts: [1, SLICE_VAMP, 1] }
    expect(slicesOf({ ...sound, slices })).toBe(slices)
  })
})

describe('how far an arrow moves a cut', () => {
  it('is a hundredth of a second, a tenth with Shift, and one millisecond with Alt', () => {
    expect([NUDGE_MS, NUDGE_SHIFT_MS, NUDGE_ALT_MS]).toEqual([10, 100, 1])
  })
})

describe('where the words about a slice going round sit', () => {
  it('keeps them inside their own slice, so they never run on under the next slice\'s chip', () => {
    // A held slice from 104 to 274 of a 349-wide drawing, with a skipped one after it from 274.
    const place = turningPlace(104, 274, 349)
    expect(place).toEqual({ left: 108, maxWidth: 162 })
    expect(place.left + place.maxWidth).toBeLessThanOrEqual(274)
  })

  it('works the same at either end of the drawing: a slice on the right is not hung out to its left', () => {
    const place = turningPlace(200, 349, 349)
    expect(place.left).toBe(204)
    expect(place.left + place.maxWidth).toBeLessThanOrEqual(349)
  })

  it('centres them under a slice too narrow to hold them, inside the drawing', () => {
    expect(turningPlace(140, 210, 349)).toEqual({ left: 115, maxWidth: TURNING_MIN_PX })
    expect(turningPlace(0, 40, 349)).toEqual({ left: 4, maxWidth: TURNING_MIN_PX })
    expect(turningPlace(320, 349, 349)).toEqual({ left: 349 - 4 - TURNING_MIN_PX, maxWidth: TURNING_MIN_PX })
  })
})
