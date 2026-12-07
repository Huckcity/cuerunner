// Bringing in a QLab show, as the operator meets it: the sheet that asks where the show comes
// from, and the account of what came across. The conversion is main's (`src/main/import/`) and
// the flows are `store/qlabImport.test.ts`; this is the part that decides whether a stand-in
// or a missing file is in front of the operator or quietly gone.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { FileSheets } from './FileSheets'
import { useNav } from './nav'
import { useStore } from '../store'
import { openQLabImport, useQLabImport } from '../store/qlabImport'
import type { QLabImported, QLabImportNote } from '../../../shared/ipc/qlab'
import type { AudioCue, WaitCue } from '../../../shared/cue'

const WALK_IN: AudioCue = {
  id: 'A1', number: '1', name: 'Walk-in', colorLabel: 'green', parentId: null, preWait: 0, postWait: 0,
  timelineOffset: 0, duration: 0, advance: 'none', isArmed: true, notes: '', type: 'audio',
  filePath: '/Users/sm/Show/audio/walk-in.wav', startTime: 0, endTime: null, fadeInDuration: 0, volume: 1, pan: 0,
  outputs: null, loopCount: 0, playbackRate: 1, trim: 1
}

const FILM: WaitCue = {
  id: 'V2', number: '2', name: 'Film', colorLabel: 'none', parentId: null, preWait: 0, postWait: 0,
  timelineOffset: 0, duration: 0, advance: 'none', isArmed: false, notes: '[From QLab: Video cue.]', type: 'wait'
}

const PLACEHOLDER: QLabImportNote = { cueId: 'V2', number: '2', name: 'Film', qlabType: 'Video', kind: 'placeholder', detail: 'Cuerunner has no video cue' }

function imported(notes: QLabImportNote[] = [PLACEHOLDER]): QLabImported {
  return {
    workspace: {
      version: 1, id: 'imported', name: 'Press Night', createdAt: '2026-10-08T00:00:00.000Z',
      audioSettings: { outputDeviceId: 'default' }, midiSettings: { outputPortName: '' }, cues: [WALK_IN, FILM]
    },
    missingMedia: [{ cueId: 'A1', path: WALK_IN.filePath, originalPath: WALK_IN.filePath }],
    loadNotes: [],
    report: {
      source: 'file',
      origin: '/shows/Press Night.qlab5',
      workspaceName: 'Press Night',
      cueLists: 1,
      totalCues: 2,
      types: [{ qlabType: 'Audio', becameType: 'audio', count: 1 }, { qlabType: 'Video', becameType: null, count: 1 }],
      notes,
      media: { referenced: 1, found: 0 }
    }
  }
}

const FRESH = useStore.getState()

let container: HTMLDivElement
let root: Root

const bridge = () => vi.mocked(window.cuerunner.qlab)
const sheet = (): HTMLElement | null => container.querySelector('.rd-sheet')
const title = (): string => sheet()?.querySelector('h2')?.textContent ?? ''
const button = (label: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll('button')].find(each => each.textContent === label)
/** A word of a sentence that opens to be changed. */
const word = (label: string): HTMLElement | undefined =>
  [...container.querySelectorAll<HTMLElement>('.rd-tok')].find(each => each.textContent === label)

async function press(label: string): Promise<void> {
  const target = button(label) ?? word(label)
  if (target === undefined) throw new Error(`no “${label}” to press`)
  await act(async () => { target.click() })
}

/** Types into a field that is kept when it is left. */
async function typeAndLeave(field: HTMLInputElement, text: string): Promise<void> {
  await act(async () => {
    field.value = text
    field.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
  })
}

/** Types into a field that is kept a letter at a time. */
async function type(field: HTMLInputElement, text: string): Promise<void> {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    setter.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

beforeEach(async () => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  for (const member of Object.values(bridge())) member.mockReset()
  bridge().importFile.mockResolvedValue({ ok: true, imported: imported() })
  useStore.setState(FRESH, true)
  useStore.setState({ audioSettings: { outputDeviceId: 'Studio Out' } })
  useQLabImport.setState({
    stage: 'closed', error: null, busy: false, report: null, workspaces: null, workspaceId: null,
    host: '127.0.0.1', port: '53000', passcode: '', lastFound: null, lastAmbiguous: []
  })
  useNav.setState({ view: 'order', setting: null })
  await act(async () => { root.render(<FileSheets />) })
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useStore.setState(FRESH, true)
  useNav.setState({ view: 'order', setting: null })
})

describe('where the show comes from', () => {
  it('opens from the menu’s action, says what bringing a show in does, and closes', async () => {
    expect(sheet()).toBeNull()

    await act(async () => { openQLabImport() })

    expect(title()).toBe('Bring in a QLab show')
    expect(sheet()?.textContent).toContain('It opens as a new show, with no file until you save it.')
    expect(sheet()?.textContent).toContain('Nothing in QLab is changed.')

    await act(async () => { sheet()?.querySelector<HTMLButtonElement>('button[title="Close"]')?.click() })
    expect(sheet()).toBeNull()
    expect(useQLabImport.getState().stage).toBe('closed')
  })

  it('reads a QLab file and goes straight to what came across', async () => {
    await act(async () => { openQLabImport() })

    await press('Choose a QLab file')

    expect(bridge().importFile).toHaveBeenCalledTimes(1)
    expect(title()).toBe('Press Night')
    expect(useStore.getState().cues.map(cue => cue.id)).toEqual(['A1', 'V2'])
  })

  it('says a refusal on the sheet as a sentence, and leaves the open show alone', async () => {
    useStore.setState({ cues: [FILM] })
    bridge().importFile.mockResolvedValueOnce({ ok: false, error: '“x.qlab5” is not a QLab workspace' })
    await act(async () => { openQLabImport() })

    await press('Choose a QLab file')

    expect(sheet()?.querySelector('[role="alert"]')?.textContent).toBe('“x.qlab5” is not a QLab workspace.')
    expect(title()).toBe('Bring in a QLab show')
    expect(useStore.getState().cues).toEqual([FILM])
  })

  it('asks a running QLab at the address typed for what it has open, then reads the one picked with its passcode', async () => {
    bridge().listWorkspaces.mockResolvedValueOnce({ ok: true, workspaces: [{ id: 'WS', name: 'Tour', hasPasscode: true, version: '5.4' }] })
    bridge().importLive.mockResolvedValueOnce({ ok: true, imported: { ...imported(), report: { ...imported().report, source: 'live', origin: '10.0.0.9:53000' } } })
    await act(async () => { openQLabImport() })
    expect(sheet()?.textContent).toContain('Or read it from a QLab that is running on this computer')

    await press('this computer')
    await typeAndLeave(sheet()?.querySelector('input[type="text"]') as HTMLInputElement, '10.0.0.9')
    expect(sheet()?.textContent).toContain('Or read it from a QLab that is running at 10.0.0.9')

    await press('Look for it')
    expect(bridge().listWorkspaces).toHaveBeenCalledWith('10.0.0.9', 53000)
    const row = sheet()?.querySelector('.rd-row') as HTMLElement
    expect(row.textContent).toContain('Tour')
    expect(row.textContent).toContain('Open in QLab 5.4. Asks for a passcode.')

    await type(row.querySelector('input[aria-label="Passcode for Tour"]') as HTMLInputElement, '4321')
    await press('Bring it in')

    expect(bridge().importLive).toHaveBeenCalledWith({ host: '10.0.0.9', port: 53000, workspaceId: 'WS', passcode: '4321' })
    expect(sheet()?.querySelector('[data-testid="qlab-summary"]')?.textContent).toContain('came across from QLab at 10.0.0.9:53000')
  })

  it('asks no passcode of a workspace that has none', async () => {
    bridge().listWorkspaces.mockResolvedValueOnce({ ok: true, workspaces: [{ id: 'WS', name: 'Tour', hasPasscode: false, version: '' }] })
    bridge().importLive.mockResolvedValueOnce({ ok: true, imported: imported() })
    await act(async () => { openQLabImport() })

    await press('Look for it')
    expect(sheet()?.querySelector('input[type="password"]')).toBeNull()
    await press('Bring it in')

    expect(bridge().importLive).toHaveBeenCalledWith({ host: '127.0.0.1', port: 53000, workspaceId: 'WS', passcode: '' })
  })

  it('says a port that is not one is not one, without asking QLab anything', async () => {
    await act(async () => { openQLabImport() })
    await act(async () => { sheet()?.querySelector<HTMLElement>('.rd-tok-add')?.click() })
    await typeAndLeave(sheet()?.querySelector('input[type="text"]') as HTMLInputElement, '53k')

    await press('Look for it')

    expect(sheet()?.querySelector('[role="alert"]')?.textContent).toBe('53k is not a port: QLab listens on 53000.')
    expect(bridge().listWorkspaces).not.toHaveBeenCalled()
  })
})

describe('what came across', () => {
  beforeEach(async () => {
    await act(async () => { openQLabImport() })
    await press('Choose a QLab file')
  })

  it('says how much came, how much has no match here, and that it is a show with no file yet', () => {
    expect(sheet()?.querySelector('[data-testid="qlab-summary"]')?.textContent).toBe(
      '2 cues came across from Press Night.qlab5. 1 has no match here and is standing in, switched off. It is a new show with no file yet. Save it to keep it.'
    )
  })

  it('lists each QLab kind with what it became, and every stand-in by its cue', () => {
    const kinds = [...container.querySelectorAll('.rd-fs-types li')].map(row => [
      row.getAttribute('data-qlab-type'), row.getAttribute('data-became'), row.querySelector('b')?.textContent, row.textContent
    ])
    expect(kinds).toEqual([
      ['Audio', 'audio', '1', '1AudioSound'],
      ['Video', 'placeholder', '1', '1Videostand-in, switched off']
    ])
    const standIns = container.querySelector('[data-notes="placeholder"]')
    expect(standIns?.querySelector('h3')?.textContent).toBe('No match here')
    expect(standIns?.querySelector('.rd-fs-notes li')?.textContent).toBe('2 FilmVideo: Cuerunner has no video cue')
  })

  it('goes to a stand-in in the running order, and what came across can be read again', async () => {
    useNav.setState({ view: 'mics' })

    await press('2 Film')

    expect(sheet()).toBeNull()
    expect(useNav.getState().view).toBe('order')
    expect(useStore.getState().selectedId).toBe('V2')

    // Asked for again from the menu, the show that is open still knows where it came from.
    await act(async () => { openQLabImport() })
    expect(sheet()?.textContent).toContain('The show that is open came from Press Night.qlab5.')
    await press('See what came across')
    expect(title()).toBe('Press Night')
    expect(container.querySelector('[data-notes="placeholder"]')).not.toBeNull()
  })

  it('lists the missing sound and finds it in a folder, updating the show', async () => {
    expect(container.querySelector('[data-testid="qlab-media-missing"]')?.textContent).toBe('1 file is not where QLab said.')
    expect(container.querySelector('.rd-fs-missing .rd-fs-notes li')?.textContent).toBe('1 Walk-in/Users/sm/Show/audio/walk-in.wav')
    bridge().findMedia.mockResolvedValueOnce({
      ok: true,
      found: {
        workspace: { ...imported().workspace, cues: [{ ...WALK_IN, filePath: '/Volumes/Stick/audio/walk-in.wav' }, FILM] },
        missingMedia: [],
        found: 1,
        ambiguous: []
      }
    })

    await press('Look in a folder')

    expect((useStore.getState().cues[0] as AudioCue).filePath).toBe('/Volumes/Stick/audio/walk-in.wav')
    expect(container.querySelector('[data-testid="qlab-media-missing"]')).toBeNull()
    expect(container.querySelector('[data-testid="qlab-media-ok"]')?.textContent).toBe('The sound file is where QLab said.')
    expect(sheet()?.textContent).toContain('Found 1 file in that folder.')
    expect(container.querySelector('[data-testid="qlab-media-ambiguous"]')).toBeNull()
  })

  it('names the files a renamed one could be when the folder holds two, and leaves the cue missing', async () => {
    const missing = useStore.getState().missingMedia
    bridge().findMedia.mockResolvedValueOnce({
      ok: true,
      found: {
        workspace: imported().workspace,
        missingMedia: missing,
        found: 0,
        ambiguous: [{ cueId: WALK_IN.id, candidates: ['/Volumes/Stick/walk_in.wav', '/Volumes/Stick/walk’in.wav'] }]
      }
    })

    await press('Look in a folder')

    expect(sheet()?.textContent).toContain('None of them were in that folder.')
    expect(container.querySelector('[data-testid="qlab-media-ambiguous"]')?.textContent)
      .toBe('1 Walk-inCould be any of walk_in.wav, walk’in.wav. Choose the file on the cue.')
    expect(container.querySelector('[data-testid="qlab-media-missing"]')?.textContent).toBe('1 file is not where QLab said.')
  })

  it('says why a folder could not be searched', async () => {
    bridge().findMedia.mockResolvedValueOnce({ ok: false, error: 'that folder cannot be read' })

    await press('Look in a folder')

    expect(sheet()?.querySelector('[role="alert"]')?.textContent).toBe('That folder cannot be read.')
    expect(container.querySelector('[data-testid="qlab-media-missing"]')).not.toBeNull()
  })
})

describe('a show that came across whole', () => {
  it('says every cue has a cue here, and keeps the retimed ones behind one quiet line', async () => {
    const whole = imported([
      { cueId: 'A1', number: '1', name: 'Walk-in', qlabType: 'Audio', kind: 'retimed', detail: 'its pre-wait is written as a wait before it' },
      { cueId: 'A1', number: '1', name: 'Walk-in', qlabType: 'Audio', kind: 'approximated', detail: 'its fade curve is the nearest one here' }
    ])
    whole.missingMedia = []
    whole.report.types = [{ qlabType: 'Audio', becameType: 'audio', count: 2 }]
    whole.report.media = { referenced: 1, found: 1 }
    bridge().importFile.mockResolvedValue({ ok: true, imported: whole })
    await act(async () => { openQLabImport() })
    await press('Choose a QLab file')

    expect(sheet()?.querySelector('[data-testid="qlab-summary"]')?.textContent).toContain('Every one has a cue here.')
    expect(container.querySelector('[data-notes="placeholder"]')).toBeNull()
    expect(container.querySelector('[data-testid="qlab-media-ok"]')).not.toBeNull()
    // Something that is close is said; something that only reads differently waits to be asked.
    expect(container.querySelector('[data-notes="approximated"]')?.textContent).toContain('its fade curve is the nearest one here')
    expect(sheet()?.textContent).toContain('1 cue fires when it did in QLab, with the times written another way.')
    expect(sheet()?.textContent).not.toContain('its pre-wait is written as a wait before it')

    await press('Which one')
    expect(container.querySelector('[data-notes="retimed"] .rd-fs-notes li')?.textContent).toBe('1 Walk-inAudio: its pre-wait is written as a wait before it')
  })
})
