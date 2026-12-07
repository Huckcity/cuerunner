// What the sound engine is doing, for someone chasing a crackle, a gap or a delay. Each
// device the show plays on has a line saying how it is: playing, its rate, how far behind
// the main output it sounds and how its clock runs against it — or lost, and why.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { SoundEngine } from './SoundEngine'
import { useStore } from '../store'
import { createCue } from '../utils/cueDefaults'
import { plain, stage, type Stage } from '../../../test/pageHands'
import type { AudioEngineInfo } from '../engine/audioEngineClient'
import type { AudioOutputStatus } from '../../../shared/audio'
import type { AudioCue } from '../../../shared/cue'

const status = (overrides: Partial<AudioOutputStatus>): AudioOutputStatus => ({
  slot: 0, device: 'test:out-b', name: 'Test output B', channels: 2, sampleRate: 48000, running: true, failed: false,
  synthetic: true, error: null, latencyMs: 18.4, targetMs: 23.8, deviceLatencyMs: 0, driftPpm: 12.34, periodFrames: 512,
  underruns: 0, overruns: 0, resyncs: 0, playedFrames: 48000, startedAtMs: 0, ...overrides
})

describe('what the sound engine is doing', () => {
  let page: Stage
  let info: AudioEngineInfo

  beforeEach(async () => {
    page = stage()
    info = { ...(await window.cuerunner.audio.info()), backend: 'pulseaudio', deviceId: 'sink-9', deviceName: 'Acceptance Sink' }
  })
  afterEach(() => page.close())

  const noop = (): void => {}
  async function show(statuses: AudioOutputStatus[], reading: AudioEngineInfo | null = info, available = true): Promise<void> {
    await page.show(<SoundEngine info={reading} available={available} statuses={statuses} onBack={noop} onReopen={noop} reopening={false} />)
  }
  /** The line about a device, by its name: what it says, the note under it, and whether it is a warning. */
  function line(name: string): { says: string; note: string; warn: boolean } {
    const found = [...page.container.querySelectorAll<HTMLElement>('.rd-so-line')].find(entry => plain(entry.querySelector('b')) === name)
    if (!found) throw new Error(`no line is about ${name}`)
    return { says: plain(found.querySelector('p')), note: plain(found.querySelector('small')), warn: found.dataset.level === 'warn' }
  }

  it('says a device is playing, at what rate, how far behind it sounds and how its clock runs', async () => {
    await show([status({ deviceLatencyMs: 10.7 })])
    expect(line('Test output B')).toEqual({
      says: 'Test output B is playing at 48,000 Hz on 2 outputs, 29.1 ms behind the main output: 18.4 ms to keep in step and 10.7 ms of its own.',
      note: 'Its clock runs at +12.3 ppm against the main one, which CueRunner corrects as it goes.',
      warn: false
    })
  })

  it('says how often a device slipped since it opened, as a warning', async () => {
    await show([status({ underruns: 2, resyncs: 1 })])
    expect(line('Test output B').warn).toBe(true)
    expect(line('Test output B').note).toContain('Since it opened it ran dry twice and was pulled back into step once.')
  })

  it('says a lost device was lost, and why', async () => {
    await show([status({ running: false, failed: true, error: 'the device stopped unexpectedly' })])
    expect(line('Test output B')).toEqual({ says: 'Test output B was lost: the device stopped unexpectedly.', note: '', warn: true })
  })

  it('says a closed device is closed', async () => {
    await show([status({ running: false })])
    expect(line('Test output B')).toEqual({ says: 'Test output B is closed.', note: '', warn: false })
  })

  it('says which system and device it is playing through, in the names their own settings use', async () => {
    await show([], { ...info, backend: 'wasapi', exclusive: true })
    expect(plain(page.container.querySelector('.rd-so-say')))
      .toBe('CueRunner is playing through Windows audio (WASAPI) on Acceptance Sink, with other apps kept off it.')
  })

  it('says the engine is not answering when it is not, and only that', async () => {
    await show([], null, false)
    expect(plain(page.container.querySelector('.rd-so-say'))).toBe('The sound engine is not answering.')
    expect(page.container.querySelectorAll('.rd-so-line')).toHaveLength(0)
  })

  it('opens the device again from its one press', async () => {
    const onReopen = vi.fn()
    await page.show(<SoundEngine info={info} available statuses={[]} onBack={noop} onReopen={onReopen} reopening={false} />)
    const again = [...page.container.querySelectorAll('button')].find(entry => plain(entry) === 'Open the device again')!
    again.click()
    expect(onReopen).toHaveBeenCalledTimes(1)
  })

  it('quietly notes inside the Sound sheet when long sounds read from disk, measuring each distinct file once', async () => {
    const MB = 1024 * 1024
    const probe = vi.mocked(window.cuerunner.audio.probe)
    probe.mockClear()
    probe.mockResolvedValue({
      filePath: '/shows/long.wav', format: 'wav', durationMs: 180_000, sampleRate: 48000, channels: 2,
      frames: 180_000 * 48, fileBytes: 34 * MB, decodedBytes: 68 * MB, streaming: true, resident: false
    })
    useStore.setState({
      cues: [
        { ...(createCue('audio', '1') as AudioCue), id: 'a1', filePath: '/shows/long.wav' },
        { ...(createCue('audio', '2') as AudioCue), id: 'a2', filePath: '/shows/long.wav' }
      ]
    })
    await show([])
    await act(async () => { await Promise.resolve() })
    expect(probe).toHaveBeenCalledTimes(1)
    expect(plain(page.container)).toContain('1 of the show\'s sounds is too long to keep ready, and is read from disk as it plays.')
    act(() => { useStore.setState({ cues: [] }) })
  })
})
