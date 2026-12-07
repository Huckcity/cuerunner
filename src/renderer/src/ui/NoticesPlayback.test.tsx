// What the sound engine has to say for itself on the transport beside Pause: that the engine
// was restarted, that a sound stalled or dropped out, that a device was lost. Normal disk
// streaming of long songs stays quiet on the transport (and lives in the Sound sheet instead).
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { PlaybackNote } from './Notices'
import { useNav } from './nav'
import { audioEngine } from '../engine/audioEngineClient'
import type { AudioEngineInfo } from '../engine/audioEngineClient'
import { useStore } from '../store'
import type { AudioCue } from '../../../shared/cue'
import type { AudioProbe } from '../../../shared/audio'

vi.mock('../engine/audioEngineClient')

const engine = vi.mocked(audioEngine)
const MB = 1024 * 1024

function audioCue(id: string, filePath: string): AudioCue {
  return {
    id, number: id, name: id, colorLabel: 'none', parentId: null, preWait: 0, postWait: 0,
    timelineOffset: 0, duration: 0, advance: 'none', isArmed: true, notes: '', type: 'audio',
    filePath, startTime: 0, endTime: null, fadeInDuration: 0, volume: 1, pan: 0, outputs: null,
    loopCount: 0, playbackRate: 1, trim: 1
  }
}

function probe(overrides: Partial<AudioProbe> = {}): AudioProbe {
  return {
    filePath: '/shows/long.wav', format: 'wav', durationMs: 120_000, sampleRate: 48000, channels: 2,
    frames: 120_000 * 48, fileBytes: 23 * MB, decodedBytes: 46 * MB, streaming: true, resident: false,
    ...overrides
  }
}

describe('what the sound engine says on the transport', () => {
  let container: HTMLDivElement
  let root: Root
  // The engine's clean answer, captured before any test bends it.
  let cleanInfo: AudioEngineInfo
  let sessionListeners: Array<() => void>

  beforeAll(async () => {
    cleanInfo = await engine.info()
  })

  beforeEach(() => {
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    engine.info.mockReset()
    engine.probe.mockReset()
    engine.probe.mockRejectedValue(new Error('not measured in this test'))
    engine.sessionWarnings.mockReset()
    engine.sessionWarnings.mockReturnValue([])
    sessionListeners = []
    engine.onSessionChange.mockReset()
    engine.onSessionChange.mockImplementation(listener => {
      sessionListeners.push(listener as () => void)
      return () => {}
    })
    useStore.setState({ cues: [] })
    useNav.setState({ sheet: null })
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    useStore.setState({ cues: [] })
    useNav.setState({ sheet: null })
  })

  /** An engine with a budget a two-minute file is over, saying these things about itself. */
  function saying(warnings: string[] = []): void {
    engine.info.mockResolvedValue({
      ...cleanInfo,
      warnings,
      cache: { ...cleanInfo.cache, limitBytes: 512 * MB, maxFileBytes: 32 * MB }
    })
  }

  async function show(): Promise<void> {
    await act(async () => { root.render(<PlaybackNote />) })
    // The engine is read once as this comes up, then the show's files are measured.
    await act(async () => { await Promise.resolve() })
  }

  const key = (): HTMLButtonElement | null => container.querySelector('.rd-nt-play-key')
  const pop = (): HTMLElement | null => container.querySelector('.rd-nt-play-pop')

  it('is not there while the engine has nothing to say and the show is small', async () => {
    saying()
    await show()

    expect(container.textContent).toBe('')
  })

  it('says what the engine noticed in a few plain words, and keeps the engine’s own in reach', async () => {
    saying(['streaming underruns: 3 since start', 'device runs at 44100 Hz, the show at 48000 Hz'])
    await show()

    // One line on the transport: the first thing, and how many more.
    expect(key()?.textContent).toBe('A sound waited for its file 3 times+1')
    expect(key()?.getAttribute('title')).toBe('streaming underruns: 3 since start\ndevice runs at 44100 Hz, the show at 48000 Hz')
    expect(pop()).toBeNull()

    await act(async () => { key()?.click() })

    expect([...container.querySelectorAll('.rd-nt-play-pop li')].map(item => item.textContent)).toEqual([
      'streaming underruns: 3 since start',
      'device runs at 44100 Hz, the show at 48000 Hz'
    ])
  })

  it('says a warning it has no plainer words for as the engine said it', async () => {
    saying(['media memory pressure: 1.4 GB resident'])
    await show()

    expect(key()?.textContent).toBe('media memory pressure: 1.4 GB resident')
  })

  it('goes when the condition does', async () => {
    vi.useFakeTimers()
    try {
      saying(['device callback xruns: 1'])
      await show()
      expect(key()?.textContent).toBe('Sound dropped out once')
      await act(async () => { key()?.click() })
      expect(pop()).not.toBeNull()

      saying([])
      await act(async () => { await vi.advanceTimersByTimeAsync(4100) })

      expect(container.textContent).toBe('')
    } finally {
      vi.useRealTimers()
    }
  })

  it('stays quiet when long show files stream from disk normally', async () => {
    saying()
    engine.probe.mockResolvedValue(probe())
    useStore.setState({ cues: [audioCue('a1', '/shows/long.wav')] })

    await show()

    expect(engine.probe).not.toHaveBeenCalled()
    expect(container.textContent).toBe('')
  })

  it('shows the first warning with a count of the rest, and keeps the whole list in the hover', async () => {
    saying(['device callback xruns: 1', 'streaming underruns: 2'])

    await show()

    expect(key()?.textContent).toBe('Sound dropped out once+1')
    expect(key()?.getAttribute('title')).toContain('device callback xruns: 1')
    expect(key()?.getAttribute('title')).toContain('streaming underruns: 2')
  })

  it('leads with an engine that was replaced under the show, the moment it happens', async () => {
    saying(['device callback xruns: 2'])
    await show()
    expect(key()?.textContent).toBe('Sound dropped out twice')

    engine.sessionWarnings.mockReturnValue(['the audio engine restarted'])
    await act(async () => { for (const listener of sessionListeners) listener() })

    expect(key()?.textContent).toBe('Sound engine restarted+1')
    expect(key()?.getAttribute('title')).toContain('The sound engine stopped and started again.')
    expect(key()?.getAttribute('title')).toContain('what was playing went quiet')

    engine.sessionWarnings.mockReturnValue(['the audio engine restarted', 'the audio engine restarted'])
    await act(async () => { for (const listener of sessionListeners) listener() })
    expect(key()?.textContent).toBe('Sound engine restarted twice+1')
  })

  it('is put away by a press anywhere else, and leads to Sound', async () => {
    saying(['audio engine has no device'])
    await show()
    expect(key()?.textContent).toBe('No sound device')

    await act(async () => { key()?.click() })
    expect(key()?.getAttribute('aria-expanded')).toBe('true')
    await act(async () => { document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) })
    expect(pop()).toBeNull()
    // The line itself stays: only its details were put away.
    expect(key()?.textContent).toBe('No sound device')

    await act(async () => { key()?.click() })
    const openSound = [...container.querySelectorAll('button')].find(each => each.textContent === 'Open Sound')
    await act(async () => { openSound?.click() })
    expect(useNav.getState().sheet).toBe('sound')
    expect(pop()).toBeNull()
  })
})
