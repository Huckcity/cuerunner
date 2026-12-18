// Holding an audio cue to an incoming clock (`timecodeHold.ts`): the speed it plays at, and
// the end the runner plans for it, follow the nudge.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { CueEngine } from './CueEngine'
import { audioEngine } from './audioEngineClient'
import type { AudioCue, Cue } from '../../../shared/cue'
import { DEFAULT_TRIGGER_GUARD } from '../../../shared/workspace'
import { createCue } from '../utils/cueDefaults'

vi.mock('./audioEngineClient')

const engine = vi.mocked(audioEngine)

const runners: CueEngine[] = []
afterEach(() => {
  for (const runner of runners.splice(0)) runner.dispose()
})

function audio(overrides: Partial<AudioCue> = {}): AudioCue {
  return {
    ...(createCue('audio') as AudioCue),
    id: 'a1',
    filePath: '/walk-in.wav',
    duration: 4000,
    ...overrides
  }
}

function setup(cues: Cue[]): CueEngine {
  const runner = new CueEngine()
  runner.init({
    getCues: () => cues,
    getSelected: () => cues[0]?.id ?? null,
    setSelected: vi.fn(),
    setRunning: vi.fn(),
    clearAllRunning: vi.fn(),
    syncCueDuration: vi.fn(),
    setLastRun: vi.fn(),
    appendLog: vi.fn(),
    getWorkspacePath: () => null,
    getMidiDefaultPort: () => '',
    getTriggerGuard: () => DEFAULT_TRIGGER_GUARD
  })
  runners.push(runner)
  return runner
}

/** The speeds the runner asked the engine for on this cue. */
function rates(): unknown[][] {
  return engine.fade.mock.calls.filter(call => call[0] === 'a1' && call[1] === 'rate')
}

describe('an audio cue held to an incoming clock', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => { vi.useRealTimers(); vi.clearAllMocks() })

  it('plays at its own speed times the nudge, and the next cue still starts on its end', async () => {
    const cue = audio({ playbackRate: 1.25, duration: 5000, advance: 'on-end' })
    const next = audio({ id: 'a2', duration: 1000 })
    const runner = setup([cue, next])
    const firedAt = Date.now()
    runner.go()
    await vi.advanceTimersByTimeAsync(1000)

    runner.holdToClock('a1', 1.001)
    expect(rates()).toEqual([['a1', 'rate', 1.25 * 1.001, 0, 'linear']])
    // 5000 ms of the file at 1.25 is 4000 ms; 1000 of them played, the rest 0.1% sooner.
    await vi.advanceTimersByTimeAsync(3000)
    const remaining = (5000 - 1250) / (1.25 * 1.001)
    const startedAt = engine.start.mock.calls.find(call => call[0] === 'a2')?.[1] as number
    expect(startedAt).toBeCloseTo(firedAt + 1000 + remaining, 0)
  })

  it('leaves a fade-out that has begun alone', async () => {
    const runner = setup([audio({ volume: 0.8, fadeOutDuration: 1000 })])
    runner.go()
    await vi.advanceTimersByTimeAsync(3200)
    runner.holdToClock('a1', 0.999)
    expect(rates()).toEqual([])
    // Nothing put the level back up mid-fade.
    expect(engine.fade.mock.calls.filter(call => call[1] === 'volume')).toHaveLength(1)
  })

  it('a seek plans the end at the speed the voice is playing at, not the cue’s own', async () => {
    const cue = audio({ duration: 10_000, advance: 'on-end' })
    const next = audio({ id: 'a2', duration: 1000 })
    const runner = setup([cue, next])
    runner.go()
    await vi.advanceTimersByTimeAsync(1000)
    runner.holdToClock('a1', 0.999)
    runner.seekCue('a1', 4000)
    await vi.advanceTimersByTimeAsync(0)
    const seekedAt = Date.now()
    await vi.advanceTimersByTimeAsync(7000)
    const startedAt = engine.start.mock.calls.find(call => call[0] === 'a2')?.[1] as number
    expect(startedAt).toBeCloseTo(seekedAt + 6000 / 0.999, 0)
  })
})
