// Which cues the clock's hold may take: a file played once, start to end. A loop or slices
// move the playhead on purpose, and a hold would fight them.
import { describe, expect, it } from 'vitest'
import { holdable } from './useTimecodeFollow'
import { createCue } from '../utils/cueDefaults'
import type { AudioCue } from '../../../shared/cue'
import type { VideoCue } from '../../../shared/visual'

describe('what the clock holds', () => {
  it('holds an audio or video cue that plays once', () => {
    expect(holdable(createCue('audio'))).toBe(true)
    expect(holdable(createCue('video'))).toBe(true)
  })

  it('leaves a loop, a sliced sound and anything that is not a file alone', () => {
    expect(holdable({ ...(createCue('audio') as AudioCue), loopCount: 2 })).toBe(false)
    expect(holdable({ ...(createCue('audio') as AudioCue), slices: { markers: [1000], playCounts: [1, 1] } })).toBe(false)
    expect(holdable({ ...(createCue('video') as VideoCue), loopCount: -1 })).toBe(false)
    expect(holdable(createCue('image'))).toBe(false)
    expect(holdable(createCue('wait'))).toBe(false)
  })
})
