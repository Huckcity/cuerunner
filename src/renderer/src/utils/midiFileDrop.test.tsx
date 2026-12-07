// MIDI files dropped on the running order, or on a wall of buttons, become MIDI File cues, in
// order, named for their files, with the length each file reads as — and a file that is
// neither audio nor MIDI is still refused out loud.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { RunningOrder } from '../ui/RunningOrder'
import { Cart } from '../ui/ListsCart'
import { buildOrder } from '../ui/presses'
import { useStore } from '../store'
import { addMidiFileCuesFromFiles } from './midiFileDrop'
import type { SmfSummary } from '../../../shared/smf'

const summary = (durationMs: number): SmfSummary => ({
  format: 0,
  timing: { kind: 'metrical', ticksPerQuarter: 480 },
  durationMs,
  tracks: [],
  channels: [],
  initialBpm: 120,
  tempoChanges: 0,
  eventCount: 0
})

/** The running order as the window draws it: the presses of the show in the store. */
function Order() {
  const cues = useStore(s => s.cues)
  return <RunningOrder order={buildOrder(cues)} />
}

beforeEach(() => {
  // jsdom lays nothing out: the row the hand lands on is "scrolled to" by a method it lacks.
  Element.prototype.scrollIntoView = () => {}
  act(() => useStore.getState().loadWorkspace([], 'Untitled', null))
  vi.mocked(window.cuerunner.midi.fileInspect).mockImplementation(async ({ filePath }) =>
    ({ ok: true, summary: summary(filePath.endsWith('a.mid') ? 3000 : 4500) }))
})

afterEach(() => vi.clearAllMocks())

describe('dropping MIDI files', () => {
  it('adds one MIDI File cue a file, in the order dropped, each with its file’s length', async () => {
    useStore.getState().addCue('wait')
    const wait = useStore.getState().selectedId!
    useStore.getState().addCue('wait')
    useStore.getState().select(wait)

    await act(async () => { addMidiFileCuesFromFiles(['/shows/a.mid', '/shows/b.midi'], wait) })

    const cues = useStore.getState().cues
    expect(cues.map(cue => [cue.type, cue.name])).toEqual([
      ['wait', 'Wait'], ['midiFile', 'a'], ['midiFile', 'b'], ['wait', 'Wait']
    ])
    expect(cues.filter(cue => cue.type === 'midiFile').map(cue => cue.duration)).toEqual([3000, 4500])
  })

  /** Files let go of over the place that takes them, as the window hears it. */
  async function dropOn(target: Element, names: string[]): Promise<void> {
    vi.mocked(window.cuerunner.getPathForFile).mockImplementation((file: File) => `/shows/${file.name}`)
    const drop = new Event('drop', { bubbles: true, cancelable: true })
    const files = names.map(name => new File(['?'], name))
    Object.defineProperty(drop, 'dataTransfer', { value: { types: ['Files'], files } })
    await act(async () => { target.dispatchEvent(drop) })
  }

  describe('on the window', () => {
    let container: HTMLDivElement
    let root: Root

    beforeEach(() => {
      ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
      container = document.createElement('div')
      document.body.appendChild(container)
      root = createRoot(container)
    })

    afterEach(() => {
      act(() => root.unmount())
      container.remove()
    })

    it('routes a drop on the running order: MIDI files become cues, and only what is neither is refused', async () => {
      act(() => root.render(<Order />))

      await dropOn(container.querySelector('.rd-order')!, ['click.mid', 'notes.txt'])

      expect(useStore.getState().cues.map(cue => [cue.type, cue.name])).toEqual([['midiFile', 'click']])
      expect(useStore.getState().notice).toBe('Not added — Cuerunner plays WAV, AIFF, FLAC, MP3, M4A and OGG audio, and MIDI files: notes.txt')
      // The file is a press in the running order, with the length it read as.
      expect(container.querySelector('.rd-press .rd-title')?.textContent).toBe('click')
      expect(container.querySelector('.rd-press .rd-thing-time')?.textContent).toBe('4.5s')
    })

    it('puts what is dropped on a show that has cues after the one the hand is on', async () => {
      useStore.getState().addCue('wait')
      const first = useStore.getState().selectedId!
      useStore.getState().addCue('wait')
      useStore.getState().select(first)
      act(() => root.render(<Order />))

      await dropOn(container.querySelector('.rd-order')!, ['a.mid'])

      expect(useStore.getState().cues.map(cue => [cue.type, cue.name])).toEqual([['wait', 'Wait'], ['midiFile', 'a'], ['wait', 'Wait']])
      expect(useStore.getState().notice).toBeNull()
    })

    it('routes a drop on a wall of buttons the same way: each MIDI file becomes a button', async () => {
      act(() => root.render(<Cart />))

      await dropOn(container.querySelector('.rd-ls-cart')!, ['sting.midi', 'voice.opus'])

      expect(useStore.getState().cues.map(cue => [cue.type, cue.name])).toEqual([['midiFile', 'sting']])
      expect(useStore.getState().notice).toBe('Not added — Cuerunner plays WAV, AIFF, FLAC, MP3, M4A and OGG audio, and MIDI files: voice.opus')
      expect([...container.querySelectorAll('.rd-ls-tile-name')].map(name => name.textContent)).toEqual(['sting'])
    })

    it('takes nothing dropped on a wall while the show is being run', async () => {
      act(() => root.render(<Cart locked />))

      await dropOn(container.querySelector('.rd-ls-cart')!, ['sting.mid'])

      expect(useStore.getState().cues).toHaveLength(0)
    })
  })
})
