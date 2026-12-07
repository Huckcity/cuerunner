// A newer CueRunner, and what the one just installed changed: what each stage says, which
// presses each offers, and a refused press said on the note itself. Neither is ever said
// while a show is being run.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Notices } from './Notices'
import { changesWereAsked, forgetChangesAsked } from './NoticesUpdate'
import { useNav } from './nav'
import { setUpdateStatus } from '../engine/updateStatus'
import { useStore } from '../store'
import { idleUpdateStatus } from '../../../test/setup'
import { HELD_FOR_SHOW, type UpdateStatus } from '../../../shared/update'

const NOTES = '# [0.18.0](x) (2026-10-20)\n\n### Features\n\n* **update:** the app updates itself'

function offered(patch: Partial<UpdateStatus> = {}): UpdateStatus {
  return {
    ...idleUpdateStatus(),
    current: '0.17.0',
    install: 'nsis',
    phase: 'available',
    available: { version: '0.18.0', notes: NOTES, releaseDate: '2026-10-20T00:00:00.000Z' },
    ...patch
  }
}

const FRESH = useStore.getState()

let container: HTMLDivElement
let root: Root

const update = (): typeof window.cuerunner.update => window.cuerunner.update
const card = (): HTMLElement | null => container.querySelector('.rd-nt-card')
const button = (label: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll('button')].find(each => each.textContent === label)

async function press(label: string): Promise<void> {
  const target = button(label)
  if (target === undefined) throw new Error(`no “${label}” to press`)
  await act(async () => { target.click() })
}

async function open(showMode = false): Promise<void> {
  await act(async () => { root.render(<Notices showMode={showMode} />) })
}

beforeEach(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  useStore.setState(FRESH, true)
  useNav.setState({ view: 'order', setting: null })
  act(() => setUpdateStatus(idleUpdateStatus()))
  vi.mocked(update().download).mockReset().mockResolvedValue({ ok: true })
  vi.mocked(update().install).mockReset().mockResolvedValue({ ok: true })
  vi.mocked(update().openDownloads).mockClear()
  vi.mocked(update().whatsNew).mockReset().mockResolvedValue(null)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  act(() => setUpdateStatus(idleUpdateStatus()))
  useStore.setState(FRESH, true)
  useNav.setState({ view: 'order', setting: null })
})

describe('a newer version', () => {
  it('says nothing while there is none, then offers it with a way to get it and to read what it changes', async () => {
    await open()
    expect(card()).toBeNull()

    act(() => setUpdateStatus(offered()))

    expect(card()?.getAttribute('role')).toBe('status')
    expect(container.querySelector('.rd-nt-say')?.textContent).toBe('CueRunner 0.18.0 is out.')
    expect(button('Get it')).toBeDefined()
    expect(button('Later')).toBeDefined()

    // What it changes is read where updates are kept.
    await press('What it changes')
    expect(useNav.getState().view).toBe('settings')
    expect(useNav.getState().setting).toBe('updates')
    // And the sheet is told the notes were what was asked for, once.
    expect(changesWereAsked()).toBe(true)
    forgetChangesAsked()
  })

  it('stays out of the Show room altogether', async () => {
    act(() => setUpdateStatus(offered()))
    await open(true)

    expect(card()).toBeNull()
    expect(container.querySelector('.rd-nt-pill')).toBeNull()
    expect(container.textContent).not.toContain('0.18.0')
  })

  it('says why a press to get it was refused, then why it is held, from the status main pushed', async () => {
    vi.mocked(update().download).mockResolvedValueOnce({ ok: false, error: 'A cue is running.' })
    act(() => setUpdateStatus(offered()))
    await open()

    await press('Get it')

    expect(update().download).toHaveBeenCalledTimes(1)
    // The refusal is said under the sentence; it is never a dialog.
    expect(container.querySelector('.rd-nt-more')?.textContent).toBe('A cue is running.')

    // The sentence belongs to the state it was refused in: once the update moves on, so does it.
    act(() => setUpdateStatus(offered({ phase: 'held', message: HELD_FOR_SHOW })))
    expect(container.querySelector('.rd-nt-say')?.textContent).toBe('CueRunner 0.18.0 is waiting.')
    expect(container.querySelector('.rd-nt-more')?.textContent).toBe(HELD_FOR_SHOW)
    expect(button('Get it again')).toBeDefined()
    expect(button('Get it')).toBeUndefined()
  })

  it('shows how far the download has come, with nothing to put off while it comes', async () => {
    act(() => setUpdateStatus(offered({ phase: 'downloading', progress: 0.4 })))
    await open()

    expect(container.querySelector('.rd-nt-say')?.textContent).toBe('Getting CueRunner 0.18.0, 40%')
    expect(container.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('40')
    expect(button('Later')).toBeUndefined()
    expect(button('Get it')).toBeUndefined()

    act(() => setUpdateStatus(offered({ phase: 'downloading', progress: null })))
    expect(container.querySelector('.rd-nt-say')?.textContent).toBe('Getting CueRunner 0.18.0…')
  })

  it('asks for the show to be saved before a restart, and restarts nothing until it is', async () => {
    useStore.setState({ isDirty: true })
    act(() => setUpdateStatus(offered({ phase: 'downloaded', progress: 1 })))
    await open()

    expect(container.querySelector('.rd-nt-say')?.textContent).toBe('CueRunner 0.18.0 is ready.')
    expect(card()?.textContent).toContain('It goes in when CueRunner quits, or now if you restart.')

    await press('Restart now')
    expect(card()?.textContent).toContain('Save the show first: restarting closes it.')
    expect(update().install).not.toHaveBeenCalled()

    act(() => useStore.setState({ isDirty: false }))
    await press('Restart now')
    expect(update().install).toHaveBeenCalledTimes(1)
  })

  it('sends a copy that cannot replace itself to the download page instead', async () => {
    act(() => setUpdateStatus(offered({ install: 'deb', message: 'This copy was installed from the .deb package, which cannot replace itself.' })))
    await open()

    expect(card()?.textContent).toContain('which cannot replace itself.')
    expect(button('Get it')).toBeUndefined()

    await press('Open the download page')
    expect(update().openDownloads).toHaveBeenCalled()
    expect(update().download).not.toHaveBeenCalled()
  })

  it('is put away with Later until the app next starts, however the update moves on', async () => {
    // Later is remembered for the life of the window, so this test has a version of its own.
    const later = { version: '0.18.1', notes: '', releaseDate: null }
    act(() => setUpdateStatus(offered({ available: later })))
    await open()

    await press('Later')

    expect(card()).toBeNull()
    expect(container.querySelector('.rd-nt-pill')).toBeNull()
    act(() => setUpdateStatus(offered({ available: later, phase: 'held', message: HELD_FOR_SHOW })))
    expect(card()).toBeNull()
  })
})

describe('what is new after an update', () => {
  const NEWS = {
    version: '0.18.0',
    previous: '0.16.2',
    sections: [
      { version: '0.18.0', date: '2026-10-20', groups: [{ title: 'Features', items: [{ scope: 'update', text: 'the app updates itself' }] }] },
      { version: '0.17.0', date: null, groups: [{ title: 'Bug Fixes', items: [{ scope: null, text: 'a fade no longer clicks' }] }] }
    ]
  }

  it('is said once, and the notes of every version since are a press away', async () => {
    vi.mocked(update().whatsNew).mockResolvedValue(NEWS)
    await open()

    expect(container.querySelector('.rd-nt-say')?.textContent).toBe('CueRunner was updated to 0.18.0.')

    await press('See what is new')

    const sheet = container.querySelector('.rd-sheet') as HTMLElement
    expect(sheet.querySelector('h2')?.textContent).toBe('New in CueRunner 0.18.0')
    expect(sheet.textContent).toContain('Updated from 0.16.2.')
    // Newest first, each version with its own kinds of change.
    expect([...sheet.querySelectorAll('[data-version]')].map(section => section.getAttribute('data-version'))).toEqual(['0.18.0', '0.17.0'])
    expect(sheet.textContent).toContain('the app updates itself')
    expect(sheet.textContent).toContain('a fade no longer clicks')

    // Read is read: closing the notes puts the note away with them.
    await act(async () => { sheet.querySelector<HTMLButtonElement>('button[title="Close"]')?.click() })
    expect(container.querySelector('.rd-sheet')).toBeNull()
    expect(card()).toBeNull()
  })

  it('is put away with OK without being read', async () => {
    vi.mocked(update().whatsNew).mockResolvedValue(NEWS)
    await open()

    await press('OK')

    expect(card()).toBeNull()
    expect(container.querySelector('.rd-sheet')).toBeNull()
  })

  it('says nothing on a start that followed no update', async () => {
    await open()

    expect(card()).toBeNull()
  })
})
