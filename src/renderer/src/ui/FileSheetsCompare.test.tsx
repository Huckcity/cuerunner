// How this show differs from another file. The comparison is asked for as one call and made
// in the main process, so these are about what is asked for and what the operator is shown:
// the file on one side, this show on the other, and never an answer that belongs to a
// different show. The diff itself is `src/shared/showfile.test.ts`.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { FileSheets } from './FileSheets'
import { useNav } from './nav'
import { useStore } from '../store'
import type { Cue } from '../../../shared/cue'
import type { WorkspaceDiff } from '../../../shared/showfile'
import type { Workspace } from '../../../shared/workspace'

const SHOW = { id: 'w1', name: 'Hamlet', createdAt: '2026-01-01T00:00:00.000Z' }

function diff(over: Partial<WorkspaceDiff> = {}): WorkspaceDiff {
  return {
    from: { ...SHOW, cues: 2 },
    to: { ...SHOW, cues: 3 },
    sameShow: true,
    added: [],
    removed: [],
    changed: [],
    settings: [],
    unchanged: 2,
    empty: true,
    ...over
  }
}

const BEAT: Cue = {
  type: 'wait', id: 'w-1', number: '1', name: 'Beat', colorLabel: 'none', parentId: null,
  preWait: 0, postWait: 0, timelineOffset: 0, duration: 1000, advance: 'none', isArmed: true, notes: ''
}

const FRESH = useStore.getState()

let container: HTMLDivElement
let root: Root
// An answer is kept for the show it was made against, so each test has a show of its own.
let shows = 0

const compare = () => vi.mocked(window.cuerunner.workspace.compare)
const dialog = (): HTMLElement | null => container.querySelector('[role="dialog"][aria-label="Compare"]')
const heading = (): string => dialog()?.querySelector('h2')?.textContent ?? ''
const button = (label: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll('button')].find(each => each.textContent === label)

/** The rows of the table as they are read: the thing, then each line's file side and show side. */
function rows(): Array<{ section: string; name: string; lines: string[][] }> {
  return [...container.querySelectorAll('.rd-fs-table section')].flatMap(section =>
    [...section.querySelectorAll('.rd-fs-diff')].map(row => ({
      section: section.querySelector('h3')?.textContent ?? '',
      name: row.querySelector('.rd-fs-diff-name')?.textContent ?? '',
      lines: [...row.querySelectorAll('.rd-fs-diff-line')].map(line => [...line.children].map(cell => cell.textContent ?? ''))
    })))
}

/** File → Compare with another file: the sheet, which asks for the file as it opens. */
async function open(): Promise<void> {
  await act(async () => { root.render(<FileSheets />) })
  await act(async () => { useStore.getState().openChanges('compare') })
}

beforeEach(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  compare().mockReset().mockResolvedValue({ ok: true, comparison: null })
  useStore.setState(FRESH, true)
  useStore.setState({ workspaceId: `show-${++shows}`, workspaceName: 'Hamlet', cues: [] })
  useNav.setState({ view: 'order', setting: null })
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useStore.setState(FRESH, true)
  useNav.setState({ view: 'order', setting: null })
})

describe('comparing this show with a file', () => {
  it('asks which file as it opens, sends the show as it stands, and draws the answer side by side', async () => {
    useStore.setState({ cues: [BEAT] })
    compare().mockResolvedValue({
      ok: true,
      comparison: {
        path: '/shows/Hamlet — press.cuerunner',
        diff: diff({
          empty: false,
          added: [{ id: 'n', label: '4 Bows', type: 'wait', place: { parent: null, after: null } }],
          removed: [{ id: 'gone', label: '2 Thunder', type: 'wait', place: { parent: null, after: { id: 'w-1', label: '1 Beat' } } }],
          changed: [{ id: 'w-1', label: '1 Beat', type: 'wait', fields: [{ field: 'duration', from: 1000, to: 2000 }] }],
          settings: [{ path: 'audio.sampleRate', from: 48000, to: 44100 }],
          unchanged: 1
        })
      }
    })

    await open()

    // The window's own show goes down with the call: the comparison is between the file that
    // is picked and the show as it stands, unsaved edits included.
    expect(compare()).toHaveBeenCalledTimes(1)
    const sent = compare().mock.calls[0][0] as Workspace
    expect(sent.cues).toEqual([BEAT])
    expect(sent.name).toBe('Hamlet')
    expect(sent.history).toBeUndefined()

    expect(heading()).toBe('This show and Hamlet — press differ in 3 cues and 1 setting.')
    expect(dialog()?.textContent).toContain('1 cue is the same in both.')
    expect(rows()).toEqual([
      // Read down the show in its own order: the changed cue, the one the file had after it,
      // then the one only this show has.
      { section: 'Running order', name: '1 Beat', lines: [['length', '1s', '2s']] },
      { section: 'Running order', name: '2 Thunder', lines: [['', 'Only here', 'Not here']] },
      { section: 'Running order', name: '4 Bows', lines: [['', 'Not here', 'Only here']] },
      { section: 'Sound', name: 'Sample rate', lines: [['48000', '44100']] }
    ])
  })

  it('says the two files say the same thing when they do', async () => {
    compare().mockResolvedValue({ ok: true, comparison: { path: '/shows/copy.cuerunner', diff: diff() } })

    await open()

    expect(heading()).toBe('This show and copy say the same thing.')
    expect(container.querySelector('.rd-fs-table')).toBeNull()
  })

  it('says the two files are different shows rather than pretending they are versions', async () => {
    compare().mockResolvedValue({
      ok: true,
      comparison: {
        path: '/shows/Macbeth.cuerunner',
        diff: diff({ sameShow: false, empty: false, to: { ...SHOW, id: 'w2', name: 'Macbeth', cues: 3 } })
      }
    })

    await open()

    expect(dialog()?.textContent).toContain('These are two different shows, so every cue is in only one of them.')
  })

  it('stops showing an answer when another show is opened under it', async () => {
    compare().mockResolvedValue({ ok: true, comparison: { path: '/shows/other.cuerunner', diff: diff({ empty: false, unchanged: 0 }) } })
    await open()
    expect(heading()).toContain('This show and other')

    // The system's own File menu still opens a show while this is up.
    await act(async () => { useStore.setState({ workspaceId: 'another-show' }) })

    expect(heading()).not.toContain('other')
    expect(heading()).toBe('Compare this show with a file.')
    expect(container.querySelector('.rd-fs-table')).toBeNull()
    expect(button('Choose a file')).toBeDefined()
  })

  it('shows what the main process said instead of an empty table, and offers another file', async () => {
    compare().mockResolvedValue({ ok: false, error: 'that file could not be read' })

    await open()

    expect(heading()).toBe('That file could not be compared.')
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toBe('That file could not be read.')
    expect(container.querySelector('.rd-fs-table')).toBeNull()

    compare().mockResolvedValue({ ok: true, comparison: { path: '/shows/copy.cuerunner', diff: diff() } })
    await act(async () => { button('Choose another file')?.click() })

    expect(compare()).toHaveBeenCalledTimes(2)
    expect(heading()).toBe('This show and copy say the same thing.')
  })

  it('closes when the file picker it opened with is cancelled', async () => {
    // Nothing chosen is nothing to show: an empty sheet would be a second thing to close.
    await open()

    expect(compare()).toHaveBeenCalledTimes(1)
    expect(dialog()).toBeNull()
    expect(useStore.getState().changesTab).toBeNull()
  })

  it('keeps the answer on screen when choosing another file is cancelled', async () => {
    compare().mockResolvedValueOnce({ ok: true, comparison: { path: '/shows/copy.cuerunner', diff: diff() } })
    await open()

    // The file's name in the sentence is the word that chooses another.
    await act(async () => { dialog()?.querySelector<HTMLElement>('h2 [role="button"]')?.click() })

    expect(compare()).toHaveBeenCalledTimes(2)
    expect(heading()).toBe('This show and copy say the same thing.')
  })

  it('goes to a cue that differs, and has the answer still there on coming back', async () => {
    useStore.setState({ cues: [BEAT] })
    compare().mockResolvedValue({
      ok: true,
      comparison: {
        path: '/shows/copy.cuerunner',
        diff: diff({ empty: false, changed: [{ id: 'w-1', label: '1 Beat', type: 'wait', fields: [{ field: 'name', from: 'Beet', to: 'Beat' }] }] })
      }
    })
    await open()
    useNav.setState({ view: 'mics' })

    await act(async () => { container.querySelector<HTMLButtonElement>('button.rd-fs-diff')?.click() })

    expect(dialog()).toBeNull()
    expect(useNav.getState().view).toBe('order')
    expect(useStore.getState().selectedId).toBe('w-1')

    // Looked at, not changed: the same answer, without being asked for the file again.
    await act(async () => { useStore.getState().openChanges('compare') })
    expect(compare()).toHaveBeenCalledTimes(1)
    expect(rows()).toEqual([{ section: 'Running order', name: '1 Beat', lines: [['name', 'Beet', 'Beat']] }])
  })

  it('asks for the file again once the show has changed since the answer', async () => {
    useStore.setState({ cues: [BEAT] })
    compare().mockResolvedValue({ ok: true, comparison: { path: '/shows/copy.cuerunner', diff: diff() } })
    await open()

    await act(async () => { container.querySelector<HTMLButtonElement>('button[title="Close"]')?.click() })
    expect(dialog()).toBeNull()
    await act(async () => { useStore.setState({ cues: [{ ...BEAT, name: 'Beat, longer' }] }) })
    await act(async () => { useStore.getState().openChanges('compare') })

    expect(compare()).toHaveBeenCalledTimes(2)
    expect((compare().mock.calls[1][0] as Workspace).cues[0].name).toBe('Beat, longer')
  })

  it('closes on Escape and on a press outside it', async () => {
    compare().mockResolvedValue({ ok: true, comparison: { path: '/shows/copy.cuerunner', diff: diff() } })
    await open()

    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(dialog()).toBeNull()

    await act(async () => { useStore.getState().openChanges('compare') })
    expect(dialog()).not.toBeNull()
    await act(async () => { container.querySelector('.rd-fs-veil')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) })
    expect(dialog()).toBeNull()
  })
})
