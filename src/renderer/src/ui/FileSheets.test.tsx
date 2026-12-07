// What the File menu asks that is not a page of the show: what happened to this file, what a
// merge did, and a problem to report. Each is read from the store and answered in a sheet, so
// these are about what the operator is shown and what is asked of the main process for them.
// The diff and the merge themselves are `src/shared/showfile*.test.ts`.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { FileSheets } from './FileSheets'
import { useNav } from './nav'
import { useStore, type MergeReport } from '../store'
import type { Cue } from '../../../shared/cue'
import type { ShowHistoryEntry } from '../../../shared/showfile'

const FRESH = useStore.getState()

let container: HTMLDivElement
let root: Root

const sheet = (): HTMLElement | null => container.querySelector('.rd-sheet')
const title = (): string => sheet()?.querySelector('h2')?.textContent ?? ''
const button = (label: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll('button')].find(each => each.textContent === label)

async function press(label: string): Promise<void> {
  const target = button(label)
  if (target === undefined) throw new Error(`no “${label}” to press`)
  await act(async () => { target.click() })
}

async function closeSheet(): Promise<void> {
  await act(async () => { sheet()?.querySelector<HTMLButtonElement>('button[title="Close"]')?.click() })
}

async function mount(): Promise<void> {
  await act(async () => { root.render(<FileSheets />) })
}

function waitCue(id: string, number: string, name: string): Cue {
  return {
    type: 'wait', id, number, name, colorLabel: 'none', parentId: null, preWait: 0, postWait: 0,
    timelineOffset: 0, duration: 1000, advance: 'none', isArmed: true, notes: ''
  }
}

beforeEach(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  useStore.setState(FRESH, true)
  useStore.setState({ workspaceName: 'Hamlet' })
  useNav.setState({ view: 'order', setting: null })
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
  useStore.setState(FRESH, true)
  useNav.setState({ view: 'order', setting: null })
})

describe('nothing asked for', () => {
  it('puts nothing on screen and holds no key', async () => {
    await mount()

    expect(container.textContent).toBe('')
    expect(useStore.getState().modals).toBe(0)
  })

  it('has the keyboard while a sheet is up, so GO does not fire behind it, and gives it back', async () => {
    await mount()
    await act(async () => { useStore.getState().openChanges('history') })
    expect(useStore.getState().modals).toBe(1)

    await closeSheet()
    expect(useStore.getState().modals).toBe(0)
  })
})

describe('the show’s own history', () => {
  /** Noon on a day counted back from today, so "Today" and "Yesterday" are what they say. */
  const noon = (daysBack: number): string => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysBack, 12, 0).toISOString()
  }

  const saves = (): ShowHistoryEntry[] => [
    { at: noon(1), by: 'associate', cues: [{ kind: 'added', id: 'a', label: '3 Bows' }], settings: [] },
    {
      at: noon(0), by: 'designer', machine: 'stage-box',
      cues: [{ kind: 'edited', id: 'b', label: '2 Walk-in', fields: ['volume', 'name'] }],
      settings: ['audio.sampleRate']
    }
  ]

  const moments = (): HTMLElement[] => [...container.querySelectorAll<HTMLElement>('.rd-fs-moment')]
  const lines = (moment: HTMLElement): string[] => [...moment.querySelectorAll('.rd-fs-lines > li')].map(line => line.textContent ?? '')

  async function open(): Promise<void> {
    await mount()
    await act(async () => { useStore.getState().openChanges('history') })
  }

  it('reads the file’s saves back, newest first, a day at a time, each as a sentence', async () => {
    useStore.setState({ showHistory: saves() })
    await open()

    expect(title()).toBe('History')
    expect(sheet()?.querySelector('.rd-fs-lead')?.textContent).toMatch(/^2 saves have changed Hamlet since yesterday, the last /)
    expect([...container.querySelectorAll('.rd-fs-day h3')].map(day => day.textContent)).toEqual(['Today', 'Yesterday'])
    // Two people wrote to this file, so each save says whose it was, and on which computer.
    expect(moments()[0].querySelector('.rd-fs-moment-h span')?.textContent).toBe('Changed 1 cue. Also changed the sound set-up.designer on stage-box')
    expect(moments()[1].querySelector('.rd-fs-moment-h span')?.textContent).toBe('Added 1 cue.associate')
  })

  it('opens a save to what it changed, cue by cue, in the words a cue is said in', async () => {
    useStore.setState({ showHistory: saves() })
    await open()
    expect(lines(moments()[0])).toEqual([])

    await act(async () => { moments()[0].querySelector<HTMLButtonElement>('.rd-fs-moment-h')?.click() })

    expect(lines(moments()[0])).toEqual(['2 Walk-in: level and name', 'Sound: sample rate'])
    // One save open at a time.
    await act(async () => { moments()[1].querySelector<HTMLButtonElement>('.rd-fs-moment-h')?.click() })
    expect(lines(moments()[0])).toEqual([])
    expect(lines(moments()[1])).toEqual(['3 Bows was added'])
  })

  it('goes to a cue that is still in the show, and marks one that is not', async () => {
    useStore.setState({ showHistory: saves(), cues: [waitCue('a', '3', 'Bows')] })
    useNav.setState({ view: 'mics' })
    await open()

    await act(async () => { moments()[0].querySelector<HTMLButtonElement>('.rd-fs-moment-h')?.click() })
    // "2 Walk-in" has since been removed: it is named, and it is not a way to anywhere.
    expect(moments()[0].querySelector('.rd-fs-gone')?.textContent).toBe('2 Walk-in')
    expect(button('2 Walk-in')).toBeUndefined()

    await act(async () => { moments()[1].querySelector<HTMLButtonElement>('.rd-fs-moment-h')?.click() })
    await press('3 Bows')

    expect(sheet()).toBeNull()
    expect(useNav.getState().view).toBe('order')
    expect(useStore.getState().selectedId).toBe('a')
  })

  it('goes to where a changed setting is set', async () => {
    useStore.setState({ showHistory: [{ at: noon(0), by: 'designer', cues: [], settings: ['show.rf.plot'] }] })
    await open()

    await act(async () => { moments()[0].querySelector<HTMLButtonElement>('.rd-fs-moment-h')?.click() })
    expect(lines(moments()[0])).toEqual(['Mic packs: who wears which pack'])
    await press('Mic packs')

    expect(sheet()).toBeNull()
    expect(useNav.getState().view).toBe('wireless')
  })

  it('says how much a very large save left out', async () => {
    useStore.setState({ showHistory: [{ at: noon(0), by: 'designer', cues: [{ kind: 'moved', id: 'a', label: '3 Bows' }], settings: [], omitted: { cues: 40 } }] })
    await open()

    expect(moments()[0].querySelector('.rd-fs-moment-h span')?.textContent).toBe('Moved 1 cue and touched 40 more.')
    await act(async () => { moments()[0].querySelector<HTMLButtonElement>('.rd-fs-moment-h')?.click() })
    expect(lines(moments()[0])).toEqual(['3 Bows was moved', 'and 40 more'])
  })

  it('says there are changes the file has not seen yet', async () => {
    useStore.setState({ showHistory: saves(), isDirty: true })
    await open()

    expect(sheet()?.querySelector('.rd-fs-lead')?.textContent).toContain('There are changes since then that are not saved.')
  })

  it('says so when there is nothing to read yet', async () => {
    await open()

    expect(sheet()?.textContent).toContain('Hamlet has no history yet.')
    expect(moments()).toEqual([])
  })

  it('leads to comparing with a copy kept from before', async () => {
    const compare = vi.mocked(window.cuerunner.workspace.compare)
    compare.mockReset().mockResolvedValue({
      ok: true,
      comparison: {
        path: '/shows/Hamlet, Tuesday.cuerunner',
        diff: {
          from: { id: 'w1', name: 'Hamlet', createdAt: '', cues: 0 }, to: { id: 'w1', name: 'Hamlet', createdAt: '', cues: 0 },
          sameShow: true, added: [], removed: [], changed: [], settings: [], unchanged: 0, empty: true
        }
      }
    })
    useStore.setState({ showHistory: saves() })
    await open()

    await press('compare this show with it')

    // The file is asked for at once, and the answer stands where the history did.
    expect(compare).toHaveBeenCalledTimes(1)
    expect(sheet()).toBeNull()
    expect(container.querySelector('[role="dialog"][aria-label="Compare"] h2')?.textContent)
      .toBe('This show and Hamlet, Tuesday say the same thing.')
    compare.mockReset().mockResolvedValue({ ok: true, comparison: null })
  })

  it('closes from its ✕ and from Escape', async () => {
    useStore.setState({ showHistory: saves() })
    await open()
    await closeSheet()
    expect(sheet()).toBeNull()
    expect(useStore.getState().changesTab).toBeNull()

    await act(async () => { useStore.getState().openChanges('history') })
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(sheet()).toBeNull()
  })
})

describe('what a merge did', () => {
  const merge = () => vi.mocked(window.cuerunner.workspace.merge)
  const openPath = () => vi.mocked(window.cuerunner.workspace.openPath)

  function report(over: Partial<MergeReport> = {}): MergeReport {
    return {
      path: '/shows/Hamlet (merged).cuerunner',
      tally: { oursOnly: 3, theirsOnly: 2, blended: 1, same: 12, conflicts: 1 },
      policy: 'ours',
      notes: [
        { subject: '4 Bows', detail: 'volume was changed on both sides: kept this show (0.6 against 0.9)', conflict: true },
        { subject: '2 Interval', detail: 'the other show plays “bows.wav” here; this show keeps “walk-in.wav”', conflict: false }
      ],
      ...over
    }
  }

  const notes = (): string[] => [...container.querySelectorAll('.rd-fs-notes li')].map(note => note.textContent ?? '')

  async function open(merged: MergeReport = report()): Promise<void> {
    await mount()
    await act(async () => { useStore.getState().setMergeReport(merged) })
  }

  beforeEach(() => {
    merge().mockReset().mockResolvedValue({ ok: true, merged: null })
    openPath().mockReset().mockResolvedValue({
      ok: true,
      opened: {
        path: '/shows/Hamlet (merged).cuerunner',
        workspace: {
          version: 1, id: 'merged', name: 'Hamlet', createdAt: '2026-01-01T00:00:00.000Z',
          audioSettings: { outputDeviceId: 'default' }, midiSettings: { outputPortName: '' },
          cues: [waitCue('m1', '1', 'Merged cue')]
        },
        missingMedia: [],
        loadNotes: []
      }
    })
  })

  it('says where the result is and what it took from each side, and that this show is untouched', async () => {
    await open()

    expect(title()).toBe('Merged')
    expect(sheet()?.querySelector('.rd-fs-lead')?.textContent).toBe(
      'Hamlet (merged).cuerunner has 3 changes from this show, 2 changes from the other show and 1 cue put together from both. This show has not been touched.'
    )
  })

  it('names the thing it had to decide with both values, and says whose version it kept', async () => {
    await open()

    expect(sheet()?.textContent).toContain('Both of you changed 1 thing in different ways. The merged file keeps this show’s version of each.')
    // The decision is named in the words the cue uses for the field, with both values.
    expect(notes()[0]).toBe('4 Bowslevel was changed on both sides: kept this show (0.6 against 0.9)')
    // What is only worth knowing is kept apart from what was decided.
    expect(sheet()?.textContent).toContain('Worth a look')
    expect(notes()[1]).toContain('2 Interval')
    expect(notes()[1]).toContain('this show keeps “walk-in.wav”')
  })

  it('offers the other side’s choices as a second attempt over the same two files', async () => {
    await open()

    await act(async () => { sheet()?.querySelector<HTMLElement>('.rd-tok')?.click() })
    // Choosing what it already kept merges nothing again.
    await press('This show’s version')
    expect(merge()).not.toHaveBeenCalled()

    await act(async () => { sheet()?.querySelector<HTMLElement>('.rd-tok')?.click() })
    await press('The other show’s version')

    expect(merge()).toHaveBeenCalledTimes(1)
    expect(merge().mock.calls[0][2]).toEqual({ policy: 'theirs', again: true })
  })

  it('says it kept the other show’s version when that is what was asked for', async () => {
    await open(report({ policy: 'theirs' }))

    expect(sheet()?.textContent).toContain('The merged file keeps the other show’s version of each.')
  })

  it('offers nothing to decide when nobody disagreed', async () => {
    await open(report({ notes: [], tally: { oursOnly: 0, theirsOnly: 2, blended: 0, same: 12, conflicts: 0 } }))

    expect(sheet()?.querySelector('.rd-fs-lead')?.textContent).toContain('has 2 changes from the other show.')
    expect(sheet()?.textContent).not.toContain('Both of you changed')
    expect(sheet()?.querySelector('.rd-tok')).toBeNull()
    expect(notes()).toEqual([])
  })

  it('says a merge that changed nothing changed nothing', async () => {
    await open(report({ notes: [], tally: { oursOnly: 0, theirsOnly: 0, blended: 0, same: 15, conflicts: 0 } }))

    expect(sheet()?.querySelector('.rd-fs-lead')?.textContent).toContain('is the same as this show: there was nothing to merge.')
  })

  it('opens the merged show when that is what the operator asks for', async () => {
    await open()

    await press('Open the merged show')

    expect(openPath().mock.calls[0][0]).toBe('/shows/Hamlet (merged).cuerunner')
    expect(useStore.getState().cues.map(cue => cue.name)).toEqual(['Merged cue'])
    expect(useStore.getState().workspacePath).toBe('/shows/Hamlet (merged).cuerunner')
    // Opened, so the account of the merge is done with.
    expect(sheet()).toBeNull()
  })

  it('reports a merged show it cannot read, and keeps the window and the account of the merge', async () => {
    // The file is an ordinary state (one saved by a newer build): the notice carries the
    // sentence and nothing is thrown.
    openPath().mockResolvedValue({ ok: false, error: 'that show has a cue this version of Cuerunner does not know (hologram)' })
    await open()

    await press('Open the merged show')

    expect(useStore.getState().notice).toContain('Could not open')
    expect(useStore.getState().notice).toContain('does not know (hologram)')
    expect(title()).toBe('Merged')
  })

  it('is put away with its ✕', async () => {
    await open()
    await closeSheet()

    expect(sheet()).toBeNull()
    expect(useStore.getState().mergeReport).toBeNull()
  })

  it('stands in front of the history it was asked from, which comes back when it is closed', async () => {
    await open()
    await act(async () => { useStore.getState().openChanges('history') })
    expect(title()).toBe('Merged')

    await closeSheet()

    expect(title()).toBe('History')
  })
})

describe('reporting a problem', () => {
  const app = () => vi.mocked(window.cuerunner.app)
  const writeText = vi.fn((_text: string) => Promise.resolve())

  beforeEach(() => {
    vi.useFakeTimers()
    app().composeReport.mockReset().mockImplementation(input => Promise.resolve(`REPORT\n${input.description}`))
    app().saveReport.mockReset().mockResolvedValue({ ok: true, path: null })
    app().emailReport.mockReset().mockResolvedValue({ ok: true })
    writeText.mockReset().mockImplementation(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    useStore.setState({ log: [{ id: 1, at: 0, level: 'error', message: 'engine stopped' }] })
  })

  async function open(): Promise<void> {
    await mount()
    await act(async () => { useStore.getState().openReport() })
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
  }

  async function type(text: string): Promise<void> {
    const box = container.querySelector('textarea[aria-label="What happened"]') as HTMLTextAreaElement
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
      setter.call(box, text)
      box.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => { await vi.advanceTimersByTimeAsync(300) })
  }

  const shown = (): string => container.querySelector('pre[aria-label="Report text"]')?.textContent ?? ''
  const status = (): string | undefined => container.querySelector('.rd-fs-status')?.textContent ?? undefined

  it('builds the report with the session’s log and shows it whole before anything is pressed', async () => {
    await open()

    const input = app().composeReport.mock.calls[0][0]
    expect(input.log).toHaveLength(1)
    expect(input.log[0]).toContain('[error] engine stopped')
    expect(shown()).toContain('REPORT')
    expect(sheet()?.textContent).toContain('Nothing is sent until you send it.')
    expect(app().saveReport).not.toHaveBeenCalled()
    expect(app().emailReport).not.toHaveBeenCalled()
  })

  it('offers nothing to send until there is a report to send', async () => {
    app().composeReport.mockImplementation(() => new Promise<string>(() => {}))
    await open()

    expect(button('Email it')?.disabled).toBe(true)
    expect(button('Copy')?.disabled).toBe(true)
    expect(button('Save as a file')?.disabled).toBe(true)
  })

  it('rebuilds around what the operator writes, and every way out gets exactly the text on screen', async () => {
    await open()
    await type('the cue never fired')

    expect(shown()).toBe('REPORT\nthe cue never fired')
    await press('Save as a file')
    expect(app().saveReport).toHaveBeenCalledWith('REPORT\nthe cue never fired')
    await press('Email it')
    expect(app().emailReport).toHaveBeenCalledWith('REPORT\nthe cue never fired')
    expect(status()).toBe('The report is copied. Paste it into the message that opened, and send it.')
    await press('Copy')
    expect(writeText).toHaveBeenCalledWith('REPORT\nthe cue never fired')
    expect(status()).toBe('Copied.')
  })

  it('says where the file went', async () => {
    app().saveReport.mockResolvedValue({ ok: true, path: '/home/sm/report.txt' })
    await open()
    await press('Save as a file')

    expect(status()).toBe('Saved to /home/sm/report.txt')
  })

  it('says what a refusal said rather than pretending the report was saved', async () => {
    app().saveReport.mockResolvedValue({ ok: false, error: 'The report is too large to save or mail.' })
    await open()
    await press('Save as a file')

    expect(status()).toBe('The report is too large to save or mail.')
  })

  it('does not let a slow earlier build overwrite a newer one', async () => {
    let releaseFirst: (text: string) => void = () => {}
    app().composeReport.mockImplementationOnce(() => new Promise<string>(resolve => { releaseFirst = resolve }))
    await open()
    await type('newer')
    await act(async () => { releaseFirst('STALE') })

    expect(shown()).toBe('REPORT\nnewer')
  })

  it('closes on Escape and on the ✕', async () => {
    await open()
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(sheet()).toBeNull()
    expect(useStore.getState().reportOpen).toBe(false)

    await act(async () => { useStore.getState().openReport() })
    await closeSheet()
    expect(useStore.getState().reportOpen).toBe(false)
  })
})
