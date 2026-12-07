// A sound cue's waveform, worked on where it is drawn. Held here: the length it works from
// while it has no envelope to read it from (the cue's own, and never the last file's), the
// slices drawn over it and what each says, the keys that cut and join, and where the music
// is in the slices while the cue plays.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { Wave } from './sound-wave'
import type { FileFacts } from './sound-parts'
import { useStore } from '../../store'
import { audioEngine } from '../../engine/audioEngineClient'
import { createCue } from '../../utils/cueDefaults'
import type { AudioCue, Cue } from '../../../../shared/cue'
import { button, has, plain, press, stage, type Stage } from '../../../../test/cueHands'

vi.mock('../../engine/audioEngineClient')
// jsdom has no canvas to draw on, and what is drawn is not what is on trial.
vi.mock('./sound-wave-draw', () => ({ drawWave: vi.fn(), readInk: vi.fn(() => ({})) }))

const engine = vi.mocked(audioEngine)

const FILE: FileFacts = { channels: 2, rate: 48000, fault: null }

function audio(id: string, filePath: string, duration: number): AudioCue {
  return { ...(createCue('audio') as AudioCue), id, filePath, duration }
}

/** The engine's envelope for a file of this length. */
function envelope(filePath: string, durationMs: number) {
  return {
    filePath, buckets: 2, values: [0, 0.5, 0, 0.5], durationMs, startMs: 0, endMs: durationMs,
    sampleRate: 48000, channels: 2, truncated: false, sampled: false
  }
}

/** The waveform of the chosen cue, as the panel hands it over. */
function Chosen({ file = FILE }: { file?: FileFacts }) {
  const cue = useStore(s => s.cues.find(entry => entry.id === s.selectedId))
  return cue?.type === 'audio' ? <Wave cue={cue as AudioCue} file={file} /> : null
}

let on: Stage

/** The drawing is measured once, at this size, and everything is placed against that. */
function measured(width: number, height: number): void {
  vi.stubGlobal('ResizeObserver', class {
    constructor(private readonly callback: () => void) {}
    observe(): void { this.callback() }
    disconnect(): void {}
  })
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    { left: 0, top: 0, width, height, right: width, bottom: height, x: 0, y: 0, toJSON: () => ({}) } as DOMRect)
}

function common(): void {
  HTMLElement.prototype.setPointerCapture = () => {}
  // A verb the client's hand-written mock does not carry: named here, with nothing to say.
  engine.onsets = vi.fn(async () => ({ onsetsMs: [] })) as unknown as typeof engine.onsets
  engine.getProgress.mockReturnValue(null)
  useStore.getState().endSliceDrag()
}

function done(): void {
  on.close()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
  useStore.setState({ cues: [], selectedId: null, selectedIds: [], waveformCursor: null, selectedSliceMarker: null, running: new Map() })
}

const stageEl = (): HTMLElement => on.container.querySelector<HTMLElement>('.rd-sw-stage')!
const time = (): string => plain(on.container.querySelector('.rd-sw-time'))
const said = (): string => on.container.querySelector('.rd-sw-said')?.textContent ?? ''

async function keyOn(target: Element, key: string, init: KeyboardEventInit = {}): Promise<KeyboardEvent> {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  await act(async () => { target.dispatchEvent(event) })
  await act(async () => { await Promise.resolve() })
  return event
}

describe('the waveform: the length it works from', () => {
  beforeEach(() => {
    measured(100, 50)
    on = stage()
    common()
  })
  afterEach(done)

  it('reads the cue it is showing, not the file before it, while the envelope is on its way', async () => {
    const first = audio('a', '/shows/overture.wav', 10_000)
    const second = audio('b', '/shows/sting.wav', 4_000)
    useStore.setState({ cues: [first, second], selectedId: 'a', selectedIds: ['a'], waveformCursor: null })
    engine.waveform.mockResolvedValueOnce(envelope(first.filePath, 10_000) as never)
    await on.show(<Chosen />)
    await act(async () => { await vi.waitFor(() => expect(engine.waveform).toHaveBeenCalledTimes(1)) })
    expect(time()).toBe('0:10.0')

    // The next cue's envelope has not answered: what the drawing says is that cue's length.
    engine.waveform.mockReturnValue(new Promise(() => {}) as never)
    await act(async () => { useStore.setState({ selectedId: 'b', selectedIds: ['b'] }) })
    expect(time()).toBe('0:04.0')
    expect(plain(on.container.querySelector('.rd-sw-blank'))).toBe('Reading the file…')
  })

  it('places a press against the cue’s own length when the file could not be read, and says it could not be drawn', async () => {
    const cue = audio('a', '/shows/gone.wav', 4_000)
    useStore.setState({ cues: [cue], selectedId: 'a', selectedIds: ['a'], waveformCursor: null })
    engine.waveform.mockRejectedValue(new Error('decode'))
    await on.show(<Chosen />)
    await act(async () => { await vi.waitFor(() => expect(engine.waveform).toHaveBeenCalled()) })
    await act(async () => { await Promise.resolve() })
    expect(plain(on.container.querySelector('.rd-sw-blank'))).toBe('This file could not be read to draw it.')

    const canvas = on.container.querySelector<HTMLCanvasElement>('.rd-sw-canvas')!
    act(() => {
      canvas.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 50, clientY: 10 }))
    })

    // Half-way across a four-second cue is two seconds in, not two thousand.
    expect(useStore.getState().waveformCursor).toEqual({ cueId: 'a', ms: 2_000 })
    expect(time()).toBe('0:02.0 of 0:04.0')
  })

  it('folds down to nothing to work on for a file that cannot be played at all', async () => {
    const cue = audio('a', '/shows/gone.wav', 4_000)
    useStore.setState({ cues: [cue], selectedId: 'a', selectedIds: ['a'] })
    engine.waveform.mockRejectedValue(new Error('decode'))
    await on.show(<Chosen file={{ channels: 0, rate: 0, fault: 'file not found' }} />)
    await act(async () => { await vi.waitFor(() => expect(engine.waveform).toHaveBeenCalled()) })
    await act(async () => { await Promise.resolve() })

    // The cue's own line says why; the drawing has no ends to hold and nothing to say twice.
    expect(stageEl().dataset.gone).toBe('true')
    expect(on.container.querySelector('.rd-sw-blank')).toBeNull()
    expect(on.container.querySelector('[role="slider"]')).toBeNull()
  })
})

describe('the waveform: its slices', () => {
  beforeEach(() => {
    measured(800, 80)
    // A frame is a timer here: the playhead's loop runs on frames.
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(performance.now()), 16) as unknown as number)
    vi.stubGlobal('cancelAnimationFrame', (handle: number) => clearTimeout(handle))
    on = stage()
    common()
    engine.waveform.mockResolvedValue(envelope('/shows/track.wav', 4_000) as never)
  })
  afterEach(done)

  async function show(cue: AudioCue, others: Cue[] = [], file: FileFacts = FILE): Promise<void> {
    useStore.setState({
      cues: [cue, ...others], selectedId: cue.id, selectedIds: [cue.id], waveformCursor: null,
      selectedSliceMarker: null, running: new Map(), past: [], future: []
    })
    await on.show(<Chosen file={file} />)
    await act(async () => { await vi.waitFor(() => expect(engine.waveform).toHaveBeenCalled()) })
    await act(async () => { await Promise.resolve() })
  }

  /** A few frames of the playhead's loop, with what they set drawn. */
  const frames = (): Promise<void> => act(async () => { await new Promise(resolve => setTimeout(resolve, 80)) })

  const sliced = (slices: AudioCue['slices']): AudioCue => ({ ...audio('a', '/shows/track.wav', 4_000), slices })
  const stored = (): AudioCue => useStore.getState().cues[0] as AudioCue
  const chips = (): HTMLElement[] => [...on.container.querySelectorAll<HTMLElement>('.rd-sw-chip')]
  const chip = (piece: number): HTMLElement => on.container.querySelector<HTMLElement>(`.rd-sw-chip[data-piece="${piece}"]`)!
  const playing = (): void => {
    useStore.setState({ running: new Map([['a', { cueId: 'a', state: 'playing', startedAt: 0, progress: 0 }]]) })
  }

  it('draws a line and a grip for every cut, and a chip on every slice saying how it plays', async () => {
    await show(sliced({ markers: [1000, 2000, 3000], playCounts: [1, -1, 0, 2] }))

    expect(on.container.querySelectorAll('.rd-sw-cut')).toHaveLength(3)
    expect(on.container.querySelectorAll('.rd-sw-grip[role="slider"]')).toHaveLength(3)
    expect(chips().map(plain)).toEqual(['once', 'held', 'skipped', 'twice'])
    // A quarter of the file is a quarter of the width: 200 px a second.
    const lefts = [...on.container.querySelectorAll<HTMLElement>('.rd-sw-cut')].map(node => node.style.left)
    expect(lefts).toEqual(['200px', '400px', '600px'])
    expect(chip(1).getAttribute('aria-label')).toBe('Slice 2 of 4, from 0:01.00 to 0:02.00: held')
    expect(on.container.querySelector('.rd-sw-grip[data-cut="0"]')?.getAttribute('aria-valuetext')).toBe('0:01.00, then held')
  })

  it('keeps Space for GO on a focused slice: the press does not also open its choices', async () => {
    await show(sliced({ markers: [1000], playCounts: [1, 1] }))
    let reachedWindow = false
    const onWindow = (): void => { reachedWindow = true }
    window.addEventListener('keydown', onWindow)
    const pressed = await keyOn(chip(0), ' ', { code: 'Space' })
    window.removeEventListener('keydown', onWindow)

    expect(pressed.defaultPrevented).toBe(true)
    expect(reachedWindow).toBe(true)
    expect(on.container.querySelector('.rd-sw-pop')).toBeNull()
  })

  it('draws no chips or cuts on a cue that is one piece', async () => {
    await show(audio('a', '/shows/track.wav', 4_000))

    expect(chips()).toHaveLength(0)
    expect(on.container.querySelector('.rd-sw-row')).toBeNull()
    expect(stageEl().dataset.cuts).toBe('0')
  })

  it('cuts at the cursor with M, moved onto the zero crossing beside it, as one edit', async () => {
    // Asked about the few milliseconds either side of a cut, one reading a sample, the file
    // here goes from below zero to above it two milliseconds after the cursor.
    engine.waveform.mockImplementation((async (filePath: string, buckets: number, region?: { startMs: number; endMs: number }) => {
      if (region === undefined) return envelope(filePath, 4_000)
      const step = (region.endMs - region.startMs) / buckets
      const values = Array.from({ length: buckets }, (_, i) => (region.startMs + i * step < 1502 ? -0.5 : 0.5)).flatMap(value => [value, value])
      return { ...envelope(filePath, 4_000), buckets, values, startMs: region.startMs, endMs: region.endMs }
    }) as never)
    await show(audio('a', '/shows/track.wav', 4_000))
    act(() => { useStore.getState().setWaveformCursor('a', 1500) })

    await keyOn(stageEl(), 'm')
    await act(async () => { await vi.waitFor(() => expect(stored().slices?.markers).toHaveLength(1)) })
    await act(async () => { await vi.waitFor(() => expect(stored().slices?.markers[0]).not.toBe(1500)) })

    // A cut between two samples of opposite sign is a click in the speakers.
    expect(stored().slices?.markers[0]).toBeGreaterThan(1501.9)
    expect(stored().slices?.markers[0]).toBeLessThan(1502.1)
    expect(stored().slices?.playCounts).toEqual([1, 1])
    // Undo takes the cut out whole: the cut and its move are one step.
    expect(useStore.getState().past).toHaveLength(1)
    expect(on.container.querySelectorAll('.rd-sw-cut')).toHaveLength(1)
    expect(chips().map(plain)).toEqual(['once', 'once'])
  })

  it('says where M would cut when nothing has been pressed yet', async () => {
    await show(audio('a', '/shows/track.wav', 4_000))
    await keyOn(stageEl(), 'm')

    expect(stored().slices ?? null).toBeNull()
    expect(said()).toBe('Press on the waveform first, then M cuts there.')
  })

  it('offers the cut where the cursor is, and has nothing to offer on top of a cut that is there', async () => {
    await show(sliced({ markers: [1000], playCounts: [1, 1] }))
    expect(has(on.container, 'Cut here')).toBe(false)

    act(() => { useStore.getState().setWaveformCursor('a', 1000) })
    expect(has(on.container, 'Cut here')).toBe(false)

    act(() => { useStore.getState().setWaveformCursor('a', 2500) })
    await press(button(on.container, 'Cut here'))
    expect(stored().slices?.markers).toEqual([1000, 2500])
  })

  it('takes the selected cut out with Delete, and says how the joined slice plays', async () => {
    await show(sliced({ markers: [1000, 2000], playCounts: [2, -1, 1] }))
    act(() => { useStore.getState().selectSliceMarker({ cueId: 'a', index: 0 }) })

    await keyOn(stageEl(), 'Delete')

    expect(stored().slices).toEqual({ markers: [2000], playCounts: [2, 1] })
    expect(said()).toBe('The two slices are one again. Like the first of them, it plays twice.')
  })

  it('nudges a cut with the arrows on its grip, and takes it out with Delete there', async () => {
    await show(sliced({ markers: [1000, 2000], playCounts: [1, 1, 1] }))
    const grip = on.container.querySelector<HTMLElement>('.rd-sw-grip[data-cut="1"]')!

    await keyOn(grip, 'ArrowRight')
    expect(stored().slices?.markers).toEqual([1000, 2010])
    await keyOn(grip, 'ArrowLeft', { shiftKey: true })
    expect(stored().slices?.markers).toEqual([1000, 1910])

    await keyOn(on.container.querySelector<HTMLElement>('.rd-sw-grip[data-cut="1"]')!, 'Delete')
    expect(stored().slices?.markers).toEqual([1000])
  })

  // The chip is where a slice's count is set: its choices, or a number typed on it.
  it('opens a slice’s choices from its chip, and writes the one chosen', async () => {
    await show(sliced({ markers: [1000], playCounts: [1, 1] }))

    await press(chip(1))
    const choices = on.container.querySelector<HTMLElement>('.rd-sw-pop')!
    expect([...choices.querySelectorAll('button')].map(plain))
      .toEqual(['once', 'twice', '3 times', '4 times', 'more times', 'held in a loop until it is released', 'skipped'])

    await press(button(choices, 'held in a loop until it is released'))

    expect(stored().slices?.playCounts).toEqual([1, -1])
    expect(on.container.querySelector('.rd-sw-pop')).toBeNull()
    expect(chips().map(plain)).toEqual(['once', 'held'])
  })

  it('takes a number, or H to hold, typed on a focused chip', async () => {
    await show(sliced({ markers: [1000], playCounts: [1, 1] }))

    await keyOn(chip(0), '3')
    expect(stored().slices?.playCounts).toEqual([3, 1])
    await keyOn(chip(1), '0')
    expect(stored().slices?.playCounts).toEqual([3, 0])
    await keyOn(chip(0), 'h')
    expect(stored().slices?.playCounts).toEqual([-1, 0])
    expect(chips().map(plain)).toEqual(['held', 'skipped'])
  })

  it('lights the slice the engine says the music is in, with its pass and what will let it go', async () => {
    await show(sliced({ markers: [1000, 2000, 3000], playCounts: [1, 0, -1, 1] }))
    engine.getProgress.mockReturnValue({ elapsedMs: 2400, fraction: 0.6, slice: { index: 2, pass: 3 } } as never)
    await act(async () => { playing() })
    await frames()

    const lit = on.container.querySelector<HTMLElement>('.rd-sw-chip[data-playing="true"]')!
    expect(lit.dataset.piece).toBe('2')
    expect(plain(on.container.querySelector('.rd-sw-turning'))).toBe('Pass 3. Nothing is set to release it yet')
  })

  it('names the release cue aimed at the sound on the slice it is held in', async () => {
    const release = { ...createCue('devamp', '2'), id: 'd1', name: 'Out of the vamp', targetCueId: 'a' } as Cue
    await show(sliced({ markers: [1000, 2000, 3000], playCounts: [1, 0, -1, 1] }), [release])
    engine.getProgress.mockReturnValue({ elapsedMs: 2400, fraction: 0.6, slice: { index: 2, pass: 3 } } as never)
    await act(async () => { playing() })
    await frames()

    expect(plain(on.container.querySelector('.rd-sw-turning'))).toBe('Pass 3. Out of the vamp lets it go')
  })

  it('works the slice out from the position when the engine does not report one', async () => {
    await show(sliced({ markers: [1000, 2000, 3000], playCounts: [1, 2, -1, 1] }))
    engine.getProgress.mockReturnValue({ elapsedMs: 1500, fraction: 0.375 } as never)
    await act(async () => { playing() })
    await frames()

    expect(on.container.querySelector<HTMLElement>('.rd-sw-chip[data-playing="true"]')?.dataset.piece).toBe('1')
    expect(plain(on.container.querySelector('.rd-sw-turning'))).toBe('Pass 1 of 2')

    // The position moves back inside the slice: its second pass, and a jump drawn.
    engine.getProgress.mockReturnValue({ elapsedMs: 1010, fraction: 0.2525 } as never)
    await frames()
    expect(plain(on.container.querySelector('.rd-sw-turning'))).toBe('Pass 2 of 2')
    expect(Number(stageEl().dataset.jumps)).toBeGreaterThan(0)
  })

  it('lights nothing once the cue has stopped', async () => {
    await show(sliced({ markers: [1000, 2000, 3000], playCounts: [1, 2, -1, 1] }))
    engine.getProgress.mockReturnValue({ elapsedMs: 1500, fraction: 0.375 } as never)
    await act(async () => { playing() })
    await frames()
    expect(on.container.querySelector('.rd-sw-chip[data-playing="true"]')).not.toBeNull()

    await act(async () => { useStore.setState({ running: new Map() }) })
    expect(on.container.querySelector('.rd-sw-chip[data-playing="true"]')).toBeNull()
    expect(on.container.querySelector('.rd-sw-turning')).toBeNull()
  })

  // ── The two ends ──

  it('moves an end with the arrows, and leaves the end of the file where it already is', async () => {
    await show(audio('a', '/shows/track.wav', 4_000))
    const start = on.container.querySelector<HTMLElement>('[role="slider"][aria-label="Where it starts"]')!
    const end = on.container.querySelector<HTMLElement>('[role="slider"][aria-label="Where it ends"]')!

    await keyOn(start, 'ArrowRight', { shiftKey: true })
    expect(stored().startTime).toBe(100)

    // Nudged further than the file, the end would only be written down.
    await keyOn(end, 'ArrowRight')
    expect(stored().endTime).toBeNull()
    await keyOn(end, 'ArrowLeft')
    expect(stored().endTime).toBe(3990)
  })

  // ── The file's rate ──

  it('says when the file is not at the rate the engine is mixing at, a hover away', async () => {
    await show(audio('a', '/shows/track.wav', 4_000), [], { channels: 2, rate: 44100, fault: null })
    await act(async () => { await vi.waitFor(() => expect(on.container.querySelector<HTMLElement>('.rd-sw-time')?.title).not.toBe('')) })

    expect(on.container.querySelector<HTMLElement>('.rd-sw-time')!.title).toBe('44.1 kHz file, played at 48 kHz.')
  })

  it('says nothing about a file that is already at the engine rate', async () => {
    await show(audio('a', '/shows/track.wav', 4_000))
    await frames()

    expect(on.container.querySelector<HTMLElement>('.rd-sw-time')!.title).toBe('')
  })
})
