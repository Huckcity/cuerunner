// What the app says about the show that is open, unasked: something it tried and could not
// do, sound that is not coming out where it was sent, and what it mended as the show opened.
// Each is the only place the operator finds that out, so what matters is that it is said,
// that it says how much, and that it goes away when the reason for it does and not before.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Notices } from './Notices'
import { useNav } from './nav'
import { useStore } from '../store'
import { resetAudioRoutingSync } from '../engine/audioRouting'
import type { AudioOutputStatus } from '../../../shared/audio'
import type { OutputPatch } from '../../../shared/audioRouting'
import type { Cue } from '../../../shared/cue'
import type { LoadNote } from '../../../shared/workspace'

const FRESH = useStore.getState()

let container: HTMLDivElement
let root: Root

const card = (): HTMLElement | null => container.querySelector('.rd-nt-card')
const button = (label: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll('button')].find(each => each.textContent === label)

async function press(label: string): Promise<void> {
  const target = button(label)
  if (target === undefined) throw new Error(`no “${label}” to press`)
  await act(async () => { target.click() })
}

beforeEach(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  useStore.setState(FRESH, true)
  useNav.setState({ view: 'order', sheet: null })
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
  useStore.setState(FRESH, true)
  useNav.setState({ view: 'order', sheet: null })
})

async function open(): Promise<void> {
  await act(async () => { root.render(<Notices showMode={false} />) })
}

describe('something that failed', () => {
  it('is said until it is put away, as it was written', async () => {
    await open()
    expect(card()).toBeNull()

    // A path is part of the sentence, and a folder may be called anything: nothing in it is reworded.
    await act(async () => { useStore.getState().setNotice('Could not save the show: /home/sam/workspace/Macbeth.cuerunner is on a full disk') })

    expect(card()?.getAttribute('role')).toBe('alert')
    expect(container.querySelector('.rd-nt-say')?.textContent).toBe('Could not save the show: /home/sam/workspace/Macbeth.cuerunner is on a full disk')

    await press('OK')

    expect(card()).toBeNull()
    expect(useStore.getState().notice).toBeNull()
  })
})

describe('sound that is not playing where it was sent', () => {
  const patch = (id: string, name: string, deviceId: string, channels: number[]): OutputPatch =>
    ({ id, name, deviceId, channels, gainDb: 0, muted: false })

  const playing = (device: string): AudioOutputStatus => ({
    slot: 0, device, name: device, channels: 2, sampleRate: 48000, running: true, failed: false, synthetic: true,
    error: null, latencyMs: 18, targetMs: 23, deviceLatencyMs: 0, driftPpm: 0, periodFrames: 512, underruns: 0,
    overruns: 0, resyncs: 0, playedFrames: 0, startedAtMs: 0
  })

  const said = (): string[] => useStore.getState().log
    .map(entry => entry.message)
    .filter(message => message.startsWith('Output patch fell back'))

  beforeEach(() => {
    vi.useFakeTimers()
    resetAudioRoutingSync()
  })

  afterEach(() => {
    vi.mocked(window.cuerunner.audio.outputStatus).mockReset().mockResolvedValue([])
  })

  /** Opens the show and waits past the second reading: the first can land before the devices are open. */
  async function show(patches: OutputPatch[]): Promise<void> {
    useStore.setState({ audioSettings: { outputDeviceId: 'default', outputPatches: patches } })
    await open()
    await act(async () => { await vi.advanceTimersByTimeAsync(2100) })
  }

  it('says nothing when every device the show names is playing', async () => {
    vi.mocked(window.cuerunner.audio.outputStatus).mockResolvedValue([playing('test:out-b')])
    await show([patch('fold', 'Foldback', 'test:out-b', [0, 1])])

    expect(card()).toBeNull()
    expect(said()).toEqual([])
  })

  it('names the one output that fell back, where it plays instead and why', async () => {
    vi.mocked(window.cuerunner.audio.outputStatus).mockResolvedValue([])
    await show([patch('fold', 'Foldback', 'usb-desk', [2, 3])])

    expect(card()?.getAttribute('role')).toBe('alert')
    expect(container.querySelector('.rd-nt-say')?.textContent).toMatch(/^Foldback is playing through .+ instead\.$/)
    expect(container.querySelector('.rd-nt-more')?.textContent).toBe('usb-desk is not connected to this machine.')
  })

  it('says how many fell back and every reason, and writes each to the log once', async () => {
    vi.mocked(window.cuerunner.audio.outputStatus).mockResolvedValue([])
    await show([
      patch('mains', 'Mains', '', [0, 1]),
      patch('fold', 'Foldback', 'usb-desk', [2, 3]),
      patch('iem', 'IEM', 'dante-rack', [4, 5])
    ])

    // The show's own device is where Mains was sent, so it has not fallen back.
    expect(container.querySelector('.rd-nt-say')?.textContent).toMatch(/^2 sound outputs are playing through .+ instead\.$/)
    expect(container.querySelector('.rd-nt-more')?.textContent)
      .toBe('usb-desk is not connected to this machine. dante-rack is not connected to this machine.')

    // Read again and again: the same two, still once each in the log, which is where the
    // night is read back and where each output is named with its sockets.
    await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
    expect(said()).toHaveLength(2)
    expect(said()[0]).toMatch(/^Output patch fell back — Foldback plays on outputs 3–4 of .+: usb-desk is not connected to this machine$/)
    expect(said()[1]).toMatch(/^Output patch fell back — IEM plays on outputs 5–6 of .+: dante-rack is not connected to this machine$/)
  })

  it('writes an output to the log when it falls back, and not again when another on that device does', async () => {
    vi.mocked(window.cuerunner.audio.outputStatus).mockResolvedValue([])
    await show([patch('fold', 'Foldback', 'usb-desk', [2, 3])])
    expect(said()).toHaveLength(1)

    await act(async () => {
      useStore.setState({ audioSettings: { outputDeviceId: 'default', outputPatches: [patch('fold', 'Foldback', 'usb-desk', [2, 3]), patch('iem', 'IEM', 'usb-desk', [4, 5])] } })
    })
    await act(async () => { await vi.advanceTimersByTimeAsync(2100) })

    expect(container.querySelector('.rd-nt-say')?.textContent).toMatch(/^2 sound outputs are playing through/)
    // One reason, said once: both are on the same missing device.
    expect(container.querySelector('.rd-nt-more')?.textContent).toBe('usb-desk is not connected to this machine.')
    expect(said()).toHaveLength(2)
    expect(said()[0]).toContain('Foldback plays on outputs 3–4')
    expect(said()[1]).toContain('IEM plays on outputs 5–6')
  })

  // The readings that settle a device are counted by device. Counted for the show as a whole,
  // a second device joining it took the note away for two readings and wrote the output that
  // had already fallen back to the log again.
  it('stays said, and is not written again, when another device joins the show’s', async () => {
    vi.mocked(window.cuerunner.audio.outputStatus).mockResolvedValue([])
    await show([patch('fold', 'Foldback', 'usb-desk', [2, 3])])
    expect(said()).toHaveLength(1)

    vi.mocked(window.cuerunner.audio.outputStatus).mockResolvedValue([playing('test:out-b')])
    await act(async () => {
      useStore.setState({ audioSettings: { outputDeviceId: 'default', outputPatches: [patch('fold', 'Foldback', 'usb-desk', [2, 3]), patch('iem', 'IEM', 'test:out-b', [0, 1])] } })
    })

    // At once, between the new device's readings, and after them.
    expect(container.querySelector('.rd-nt-say')?.textContent).toMatch(/^Foldback is playing through/)
    await act(async () => { await vi.advanceTimersByTimeAsync(600) })
    expect(container.querySelector('.rd-nt-say')?.textContent).toMatch(/^Foldback is playing through/)
    await act(async () => { await vi.advanceTimersByTimeAsync(2500) })
    expect(container.querySelector('.rd-nt-say')?.textContent).toMatch(/^Foldback is playing through/)
    expect(said()).toHaveLength(1)
  })

  // A device the show has only just named is still given its two readings.
  it('gives a device that joins the show its own two readings before saying it is missing', async () => {
    vi.mocked(window.cuerunner.audio.outputStatus).mockResolvedValue([playing('test:out-b')])
    await show([patch('iem', 'IEM', 'test:out-b', [0, 1])])
    expect(card()).toBeNull()

    await act(async () => {
      useStore.setState({ audioSettings: { outputDeviceId: 'default', outputPatches: [patch('iem', 'IEM', 'test:out-b', [0, 1]), patch('fold', 'Foldback', 'usb-desk', [2, 3])] } })
    })
    // Its first reading may land before the engine has been asked to open it.
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    expect(card()).toBeNull()

    await act(async () => { await vi.advanceTimersByTimeAsync(2100) })
    expect(container.querySelector('.rd-nt-say')?.textContent).toMatch(/^Foldback is playing through/)
    expect(said()).toHaveLength(1)
  })

  it('says a device that was lost mid-show at once, with what the engine said of it', async () => {
    vi.mocked(window.cuerunner.audio.outputStatus).mockResolvedValue([
      { ...playing('usb-desk'), name: 'USB Desk', running: false, failed: true, error: 'unplugged' }
    ])
    useStore.setState({ audioSettings: { outputDeviceId: 'default', outputPatches: [patch('fold', 'Foldback', 'usb-desk', [2, 3])] } })
    await open()
    // The first reading is enough for a device the engine itself reports lost.
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })

    expect(container.querySelector('.rd-nt-say')?.textContent).toMatch(/^Foldback is playing through .+ instead\.$/)
    expect(container.querySelector('.rd-nt-more')?.textContent).toBe('USB Desk was lost (unplugged).')
  })

  it('leads to Sound, where the devices are', async () => {
    vi.mocked(window.cuerunner.audio.outputStatus).mockResolvedValue([])
    await show([patch('fold', 'Foldback', 'usb-desk', [2, 3])])

    await press('Open Sound')

    expect(useNav.getState().sheet).toBe('sound')
  })

  it('goes when put away, until what fell back changes', async () => {
    vi.mocked(window.cuerunner.audio.outputStatus).mockResolvedValue([])
    await show([patch('fold', 'Foldback', 'usb-desk', [2, 3])])

    await press('OK')
    expect(card()).toBeNull()
    // Still away at the next reading of the same thing.
    await act(async () => { await vi.advanceTimersByTimeAsync(2100) })
    expect(card()).toBeNull()

    // The same output on other sockets is a different thing to know.
    await act(async () => {
      useStore.setState({ audioSettings: { outputDeviceId: 'default', outputPatches: [patch('fold', 'Foldback', 'usb-desk', [0, 1])] } })
    })
    await act(async () => { await vi.advanceTimersByTimeAsync(2100) })
    expect(container.querySelector('.rd-nt-say')?.textContent).toMatch(/^Foldback is playing through/)
    expect(said().at(-1)).toMatch(/Foldback plays on outputs 1–2/)
  })

  it('goes by itself when the device comes back', async () => {
    vi.mocked(window.cuerunner.audio.outputStatus).mockResolvedValue([])
    await show([patch('fold', 'Foldback', 'usb-desk', [2, 3])])
    expect(card()).not.toBeNull()

    vi.mocked(window.cuerunner.audio.outputStatus).mockResolvedValue([playing('usb-desk')])
    await act(async () => { await vi.advanceTimersByTimeAsync(1100) })

    expect(card()).toBeNull()
  })
})

describe('a show that was repaired as it opened', () => {
  const notes: LoadNote[] = [
    { cueId: 'o1', kind: 'missing-group', detail: 'it has no group in this file: still fires with the show, at the top level' },
    { cueId: 'g1', kind: 'reordered', detail: 'its children were gathered into one block behind it' }
  ]

  function waitCue(id: string, number: string, name: string): Cue {
    return {
      id, number, name, type: 'wait', colorLabel: 'none', parentId: null,
      preWait: 0, postWait: 0, timelineOffset: 0, duration: 1000,
      advance: 'none', isArmed: true, notes: ''
    }
  }

  const sheet = (): HTMLElement | null => container.querySelector('.rd-sheet')
  const rows = (): string[] => [...container.querySelectorAll('.rd-sheet .rd-row')].map(row => row.textContent ?? '')

  beforeEach(() => {
    useStore.setState({ cues: [waitCue('o1', '3', 'Walk-in'), waitCue('g1', '4', 'Band')], loadNotes: notes })
  })

  it('says how many repairs were made, and lists each against its cue', async () => {
    await open()

    expect(card()?.getAttribute('role')).toBe('status')
    expect(card()?.textContent).toContain('This show needed 2 repairs to open.')
    // The state the repair is really in: in the session, not the file.
    expect(card()?.textContent).toContain('The file is unchanged until you save.')

    await press('See what changed')

    expect(rows()).toHaveLength(2)
    expect(rows()[0]).toContain('3 Walk-in')
    expect(rows()[0]).toContain('still fires with the show, at the top level')
    expect(rows()[1]).toContain('4 Band')
    expect(rows()[1]).toContain('one block behind it')
    expect(sheet()?.textContent).toContain('The file on disk is unchanged')

    await act(async () => { container.querySelector<HTMLButtonElement>('.rd-sheet button[title="Close"]')?.click() })
    expect(sheet()).toBeNull()
    // The note stays until a save writes the repair; only the list was closed.
    expect(card()?.textContent).toContain('This show needed 2 repairs to open.')
  })

  it('closes the list from Escape, its ✕ and a press outside it', async () => {
    await open()

    await press('See what changed')
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(sheet()).toBeNull()

    await press('See what changed')
    await act(async () => { container.querySelector<HTMLButtonElement>('.rd-sheet button[title="Close"]')?.click() })
    expect(sheet()).toBeNull()

    // The list is only read, so a press on the dimmed room beside it puts it away.
    await press('See what changed')
    await act(async () => {
      container.querySelector('.rd-veil')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(sheet()).toBeNull()
  })

  it('closes the list on any new load, so the last show’s rows never stand over the next', async () => {
    await open()
    await press('See what changed')
    expect(sheet()).not.toBeNull()

    // A second mended show arrives with a different report.
    await act(async () => { useStore.getState().setLoadNotes([notes[0]]) })

    expect(sheet()).toBeNull()
    expect(card()?.textContent).toContain('This show needed 1 repair to open.')
  })

  it('says nothing when the show opened as it was saved', async () => {
    useStore.setState({ loadNotes: [] })
    await open()

    expect(card()).toBeNull()
  })

  it('names the cue by what the file called it when it is no longer in the show', async () => {
    useStore.setState({ cues: [], loadNotes: [{ cueId: 'gone', kind: 'cycle', detail: 'in a loop of groups: returned to the top level' }] })
    await open()
    await press('See what changed')

    expect(rows()[0]).toContain('gone')
    expect(rows()[0]).toContain('In a loop of groups: returned to the top level')
  })
})
