// Updates on this computer, where they are kept: which CueRunner this is, getting a newer
// one, the rules for looking, and a refused press said beside the buttons. Nothing is ever
// fetched or put in without a press.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { UpdatesSheet } from './SettingsUpdates'
import { readChanges } from './NoticesUpdate'
import { setUpdateStatus } from '../engine/updateStatus'
import { useStore } from '../store'
import { idleUpdateStatus } from '../../../test/setup'
import type { UpdateStatus } from '../../../shared/update'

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
const onClose = vi.fn()

const update = (): typeof window.cuerunner.update => window.cuerunner.update
const sheet = (): HTMLElement => container.querySelector('.rd-sheet') as HTMLElement
const button = (label: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll('button')].find(each => each.textContent === label)
/** A word of a sentence that opens to be changed. */
const word = (label: string): HTMLElement | undefined =>
  [...container.querySelectorAll<HTMLElement>('.rd-tok')].find(each => each.textContent === label)
const caution = (): string | undefined => container.querySelector('.rd-st-caution')?.textContent ?? undefined

async function press(label: string): Promise<void> {
  const target = button(label) ?? word(label)
  if (target === undefined) throw new Error(`no “${label}” to press`)
  await act(async () => { target.click() })
}

async function open(checkFirst = false): Promise<void> {
  await act(async () => { root.render(<UpdatesSheet onClose={onClose} checkFirst={checkFirst} />) })
}

beforeEach(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  useStore.setState(FRESH, true)
  onClose.mockReset()
  act(() => setUpdateStatus(idleUpdateStatus()))
  vi.mocked(update().check).mockReset().mockImplementation(() => Promise.resolve({ ok: true, status: idleUpdateStatus() }))
  vi.mocked(update().download).mockReset().mockResolvedValue({ ok: true })
  vi.mocked(update().install).mockReset().mockResolvedValue({ ok: true })
  vi.mocked(update().configure).mockReset().mockImplementation(() => Promise.resolve(idleUpdateStatus()))
  vi.mocked(update().openDownloads).mockClear()
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  act(() => setUpdateStatus(idleUpdateStatus()))
  useStore.setState(FRESH, true)
})

describe('where the update stands', () => {
  it('says which CueRunner this is and that a newer one is there, with what it changes a press away', async () => {
    act(() => setUpdateStatus(offered()))
    await open()

    expect(container.querySelector('.rd-st-standing')?.textContent)
      .toBe('This is CueRunner 0.17.0, installed with the Windows installer. CueRunner 0.18.0 is available.')
    expect(sheet().textContent).not.toContain('the app updates itself')

    await press('What it changes')

    expect(sheet().textContent).toContain('What changes from 0.17.0, released 2026-10-20:')
    expect(sheet().textContent).toContain('the app updates itself')
  })

  it('opens with what it changes already up when that is what was asked for, and only that once', async () => {
    act(() => setUpdateStatus(offered()))
    // What the note's "What it changes" does on its way to this sheet.
    act(() => readChanges())
    await open()
    expect(sheet().textContent).toContain('What changes from 0.17.0, released 2026-10-20:')

    await act(async () => { root.render(<></>) })
    await open()
    expect(sheet().textContent).not.toContain('What changes from 0.17.0')
  })

  it('gets the newer one on a press, and says why when the press is refused', async () => {
    vi.mocked(update().download).mockResolvedValueOnce({ ok: false, error: 'A cue is running.' })
    act(() => setUpdateStatus(offered()))
    await open()

    await press('Get 0.18.0')

    expect(update().download).toHaveBeenCalledTimes(1)
    expect(caution()).toBe('A cue is running.')
  })

  it('shows how far the download has come, and does not look again while it comes', async () => {
    act(() => setUpdateStatus(offered({ phase: 'downloading', progress: 0.4 })))
    await open()

    expect(container.querySelector('.rd-st-standing')?.textContent).toContain('Getting CueRunner 0.18.0, 40%')
    expect(container.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('40')
    expect(button('Check now')?.disabled).toBe(true)
    expect(button('Get 0.18.0')).toBeUndefined()
  })

  it('asks for the show to be saved before a restart, and restarts nothing until it is', async () => {
    useStore.setState({ isDirty: true })
    act(() => setUpdateStatus(offered({ phase: 'downloaded', progress: 1 })))
    await open()

    expect(container.querySelector('.rd-st-standing')?.textContent).toContain('It goes in when CueRunner quits, or now if you restart.')

    await press('Restart now')
    expect(caution()).toBe('Save the show first: restarting closes it.')
    expect(update().install).not.toHaveBeenCalled()

    act(() => useStore.setState({ isDirty: false }))
    await press('Restart now')
    expect(update().install).toHaveBeenCalledTimes(1)
  })

  it('sends a copy that cannot replace itself to the download page instead', async () => {
    act(() => setUpdateStatus(offered({ install: 'deb', message: 'This copy was installed from the .deb package, which cannot replace itself.' })))
    await open()

    expect(container.querySelector('.rd-st-standing')?.textContent).toContain('installed from the .deb package')
    expect(sheet().textContent).toContain('which cannot replace itself.')
    expect(button('Get 0.18.0')).toBeUndefined()

    await press('Open the download page')
    expect(update().openDownloads).toHaveBeenCalled()
  })
})

describe('looking for a newer one', () => {
  it('looks at once when it was opened by asking, and only then', async () => {
    await open()
    expect(update().check).not.toHaveBeenCalled()
    act(() => root.unmount())

    root = createRoot(container)
    await open(true)
    expect(update().check).toHaveBeenCalledTimes(1)
  })

  it('says what the check found', async () => {
    vi.mocked(update().check).mockResolvedValueOnce({ ok: true, status: { ...idleUpdateStatus(), current: '0.18.0', phase: 'up-to-date', lastCheckedAt: Date.now() } })
    await open()

    await press('Check now')

    expect(container.querySelector('.rd-st-standing')?.textContent).toContain('This is CueRunner 0.18.0')
    expect(container.querySelector('.rd-st-standing')?.textContent).toContain('It is up to date. Last checked today at')
  })

  it('says why a check was refused, and names where the rule is in this window', async () => {
    vi.mocked(update().check).mockResolvedValueOnce({
      ok: false,
      error: 'Update checks are locked out from 18:00 to 23:30. Change that in Settings, under this copy’s version.'
    })
    act(() => setUpdateStatus({ ...idleUpdateStatus(), lockout: 'Update checks are locked out from 18:00 to 23:30.' }))
    await open()

    // The standing rule is said whether or not anything is pressed.
    expect(sheet().textContent).toContain('Update checks are locked out from 18:00 to 23:30.')

    await press('Check now')

    // The updater's own words, which name where this is kept in this window.
    expect(caution()).toBe('Update checks are locked out from 18:00 to 23:30. Change that in Settings, under this copy’s version.')
  })
})

describe('the rules for looking', () => {
  it('changes when it looks, from the word that says when', async () => {
    await open()

    expect(sheet().textContent).toContain('It looks for a newer version when it starts and once a day.')
    await press('when it starts and once a day')
    await press('Only when asked')

    expect(update().configure).toHaveBeenCalledWith({ check: false })
  })

  it('changes whether it looks with a show open in the Show room', async () => {
    await open()

    expect(sheet().textContent).toContain('With a show open in the Show room, it does not look.')
    await press('does not look')
    await press('Still looks')

    expect(update().configure).toHaveBeenCalledWith({ lockInShowMode: false })
  })

  it('adds hours it must never look in, and takes them away again', async () => {
    await open()
    expect(sheet().textContent).not.toContain('It never looks between')

    await press('Hours it must never look in')
    expect(update().configure).toHaveBeenLastCalledWith({ lockout: { enabled: true, from: '18:00', to: '23:30' } })

    const locked = idleUpdateStatus()
    locked.settings.lockout.enabled = true
    act(() => setUpdateStatus(locked))
    expect(sheet().textContent).toContain('It never looks between 18:00 and 23:30.')
    // Offered once: the hours are there now.
    expect(button('Hours it must never look in')).toBeUndefined()

    await act(async () => { container.querySelector<HTMLButtonElement>('button[aria-label="Take these hours away"]')?.click() })
    expect(update().configure).toHaveBeenLastCalledWith({ lockout: { enabled: false, from: '18:00', to: '23:30' } })
  })

  it('says a rule that could not be kept, and puts the sentence back as it was', async () => {
    vi.mocked(update().configure).mockRejectedValueOnce(new Error("Error invoking remote method 'update:configure': Error: the settings file is read-only"))
    await open()

    await press('when it starts and once a day')
    await press('Only when asked')

    expect(caution()).toBe('That could not be kept: the settings file is read-only.')
    expect(sheet().textContent).toContain('It looks for a newer version when it starts and once a day.')
  })
})
