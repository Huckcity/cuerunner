// Everything the app says unasked goes through one card, one note at a time, so what has to
// hold is that nothing said is lost
// behind another: the most pressing is in front, the rest are counted and a press away,
// something that failed comes back up by itself, and a show is never interrupted by something
// that could have waited.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Notices } from './Notices'
import { useStore } from '../store'
import type { LoadNote } from '../../../shared/workspace'
import type { WorkspaceRecovery } from '../../../shared/ipc/workspace'

const REPAIR: LoadNote = { cueId: 'c1', kind: 'reordered', detail: 'its children were gathered into one block behind it' }

const KEPT: WorkspaceRecovery = {
  workspace: {
    version: 1, id: 'w1', name: 'Demo Show', createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' }, midiSettings: { outputPortName: '' }, cues: []
  },
  savedAt: Date.parse('2026-01-01T20:00:00Z'),
  sourcePath: '/shows/demo.cuerunner',
  missingMedia: [],
  loadNotes: []
}

const FRESH = useStore.getState()

let container: HTMLDivElement
let root: Root

const card = (): HTMLElement | null => container.querySelector('.rd-nt-card')
const pill = (): HTMLButtonElement | null => container.querySelector('.rd-nt-pill')
const said = (): string => container.querySelector('.rd-nt-say')?.textContent ?? ''
const button = (label: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll('button')].find(each => each.textContent === label)

async function press(target: HTMLElement | null | undefined): Promise<void> {
  if (target === null || target === undefined) throw new Error('nothing there to press')
  await act(async () => { target.click() })
}

async function open(showMode = false): Promise<void> {
  await act(async () => { root.render(<Notices showMode={showMode} />) })
}

const fail = (message: string): Promise<void> => act(async () => { useStore.getState().setNotice(message) })
const repair = (): Promise<void> => act(async () => { useStore.getState().setLoadNotes([REPAIR]) })

beforeEach(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  useStore.setState(FRESH, true)
  vi.mocked(window.cuerunner.workspace.recovery).mockReset().mockResolvedValue({ ok: true, recovery: null })
  vi.mocked(window.cuerunner.app.rendererCrash).mockReset().mockResolvedValue(null)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useStore.setState(FRESH, true)
})

describe('one note at a time', () => {
  it('puts nothing on screen while there is nothing to say', async () => {
    await open()

    expect(container.textContent).toBe('')
  })

  it('says the most pressing first, counts the rest, and steps through them on a press', async () => {
    await open()
    await repair()
    await fail('Could not save the show: the disk is full')

    // The failure arrived second and is said first.
    expect(said()).toBe('Could not save the show: the disk is full')
    expect(card()?.getAttribute('role')).toBe('alert')

    await press(button('1 more'))
    expect(said()).toBe('This show needed 1 repair to open.')
    expect(card()?.getAttribute('role')).toBe('status')

    // Round again: the count is of the others, whichever is in front.
    await press(button('1 more'))
    expect(said()).toBe('Could not save the show: the disk is full')
  })

  it('shows the one behind when the one in front is put away', async () => {
    await open()
    await repair()
    await fail('Could not save the show: the disk is full')

    await press(button('OK'))

    expect(said()).toBe('This show needed 1 repair to open.')
    expect(button('1 more')).toBeUndefined()
  })
})

describe('putting a note down', () => {
  it('folds to a pill that counts what is waiting, and comes back on a press', async () => {
    await open()
    await repair()
    await fail('Could not save the show: the disk is full')

    await press(container.querySelector<HTMLButtonElement>('.rd-nt-fold'))

    expect(card()).toBeNull()
    expect(pill()?.textContent).toBe('2 notes')
    // The pill carries the rank of the worst thing behind it.
    expect(pill()?.getAttribute('data-rank')).toBe('failed')

    await press(pill())
    expect(said()).toBe('Could not save the show: the disk is full')
  })

  it('comes back up by itself for something new that failed', async () => {
    await open()
    await fail('Could not save the show: the disk is full')
    await press(container.querySelector<HTMLButtonElement>('.rd-nt-fold'))
    expect(pill()?.textContent).toBe('1 note')

    await fail('Could not open that show: it is not a show')

    expect(pill()).toBeNull()
    expect(said()).toBe('Could not open that show: it is not a show')
  })

  it('stays down for something new that can wait', async () => {
    await open()
    await fail('Could not save the show: the disk is full')
    await press(container.querySelector<HTMLButtonElement>('.rd-nt-fold'))

    await repair()

    expect(card()).toBeNull()
    expect(pill()?.textContent).toBe('2 notes')
  })
})

describe('in the Show room', () => {
  it('keeps something that can wait down to a pill, and brings it up on leaving', async () => {
    useStore.setState({ loadNotes: [REPAIR] })
    await open(true)

    expect(card()).toBeNull()
    expect(pill()?.textContent).toBe('1 note')
    expect(pill()?.getAttribute('data-rank')).toBe('wait')

    await open(false)
    expect(said()).toBe('This show needed 1 repair to open.')
  })

  it('puts a waiting note down on the way in, and picks it up again on the way out', async () => {
    useStore.setState({ loadNotes: [REPAIR] })
    await open(false)
    expect(card()).not.toBeNull()

    await open(true)
    expect(card()).toBeNull()
    expect(pill()).not.toBeNull()

    await open(false)
    expect(card()).not.toBeNull()
  })

  it('can still be read there by pressing the pill', async () => {
    useStore.setState({ loadNotes: [REPAIR] })
    await open(true)

    await press(pill())

    expect(said()).toBe('This show needed 1 repair to open.')
  })

  it('still says something that failed, as a card', async () => {
    await open(true)
    await fail('Could not save the show: the disk is full')

    expect(card()?.getAttribute('role')).toBe('alert')
    expect(said()).toBe('Could not save the show: the disk is full')

    // And it is not put down by walking into the room with it up.
    await open(false)
    await open(true)
    expect(card()).not.toBeNull()
  })
})

describe('a decision', () => {
  it('stands in front of everything, dims the room, and cannot be put down or stepped past', async () => {
    vi.mocked(window.cuerunner.workspace.recovery).mockResolvedValue({ ok: true, recovery: KEPT })
    useStore.setState({ notice: 'Could not save the show: the disk is full' })
    await open()

    expect(card()?.getAttribute('role')).toBe('alertdialog')
    expect(said()).toContain('Unsaved work on “Demo Show” was kept')
    expect(container.querySelector('.rd-nt-veil')).not.toBeNull()
    expect(container.querySelector('.rd-nt-fold')).toBeNull()
    // What is behind it is counted, and waits for the answer.
    expect(container.querySelector('.rd-nt-next')?.textContent).toBe('1 more after this')
    expect(container.querySelector('button.rd-nt-next')).toBeNull()
  })

  it('is asked in the Show room too', async () => {
    vi.mocked(window.cuerunner.workspace.recovery).mockResolvedValue({ ok: true, recovery: KEPT })
    await open(true)

    expect(card()?.getAttribute('role')).toBe('alertdialog')
    expect(pill()).toBeNull()
  })

  it('gives the room back once it is answered, with what was behind it now in front', async () => {
    vi.useFakeTimers()
    try {
      vi.mocked(window.cuerunner.workspace.recovery).mockResolvedValue({ ok: true, recovery: KEPT })
      useStore.setState({ notice: 'Could not save the show: the disk is full' })
      await open()

      await press(button('Throw it away'))
      await act(async () => { await vi.advanceTimersByTimeAsync(800) })
      await press(button('Yes, throw it away'))

      expect(container.querySelector('.rd-nt-veil')).toBeNull()
      expect(said()).toBe('Could not save the show: the disk is full')
      expect(container.querySelector('.rd-nt-fold')).not.toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})
