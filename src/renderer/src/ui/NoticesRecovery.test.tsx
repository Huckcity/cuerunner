// What the last session left behind. Work that was kept is offered back as a decision, and
// what it hands back has to be all of it: a show restored without its scenes and its mic plot
// would look whole and be empty, and the next save would write that emptiness over the file.
// A window that stopped says so once, and that is the only place that does.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { StrictMode, act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Notices } from './Notices'
import { useStore } from '../store'
import { cueEngine } from '../engine/CueEngine'
import { defaultShowSettings } from '../../../shared/show'
import type { WorkspaceRecovery } from '../../../shared/ipc/workspace'
import type { Cue } from '../../../shared/cue'

const cue: Cue = {
  id: 'c1', number: '1', name: 'Walk-in Music', type: 'wait', colorLabel: 'none',
  parentId: null, preWait: 0, postWait: 0, timelineOffset: 0, duration: 1000,
  advance: 'none', isArmed: true, notes: ''
}

const secondCue: Cue = { ...cue, id: 'c2', number: '2', name: 'Sting' }

function snapshot(): WorkspaceRecovery {
  const showSettings = defaultShowSettings()
  // The show reaches its desk over MIDI, and this DCA is addressed by a number the show gave
  // it: what recovery hands back is the connection and the number, the scene and the script.
  showSettings.desk = { ...showSettings.desk, kind: 'midi', midiPort: 'Yamaha' }
  showSettings.cast = { ...showSettings.cast, dcas: [{ id: 'dca-1', deskNumber: 36 }] }
  showSettings.scenes = {
    list: [{ id: 's-1', name: 'Wedding', dcas: [{ dcaId: 'dca-1', kind: 'channel', memberId: 'channel-1' }], notes: '' }],
    allowDuplicateAssignment: true
  }
  showSettings.script = { path: '/shows/act-one.txt', fontSize: 13 }
  return {
    workspace: {
      version: 1,
      id: 'w1',
      name: 'Demo Show',
      createdAt: '2026-01-01T00:00:00.000Z',
      audioSettings: { outputDeviceId: 'default' },
      midiSettings: { outputPortName: 'Yamaha' },
      showSettings,
      triggerGuard: { windowMs: 800 },
      history: [{ at: '2026-01-01T19:00:00.000Z', by: 'adam', cues: [], settings: [] }],
      cues: [cue, secondCue]
    },
    savedAt: Date.parse('2026-01-01T20:00:00Z'),
    sourcePath: '/shows/demo.cuerunner',
    // The session was standing on the second cue when it ended: the cue GO would have fired.
    selectedCueId: 'c2',
    // The file moved while the session was down.
    missingMedia: [{ cueId: 'c1', path: 'media/walk-in.wav', originalPath: '/shows/media/walk-in.wav' }],
    // The copy also needed a grouping repair on its way back.
    loadNotes: [{ cueId: 'c1', kind: 'missing-group', detail: 'it has no group in this file: still fires with the show, at the top level' }]
  }
}

// The store as a window that has just opened has it: a test that recovers a show must not
// decide what the next one starts from.
const FRESH = useStore.getState()

let container: HTMLDivElement
let root: Root

const bridge = (): typeof window.cuerunner.workspace => window.cuerunner.workspace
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
  vi.mocked(bridge().recovery).mockReset().mockResolvedValue({ ok: true, recovery: null })
  vi.mocked(bridge().clearRecovery).mockReset().mockResolvedValue()
  vi.mocked(bridge().confirmClose).mockReset().mockResolvedValue(0)
  vi.mocked(bridge().save).mockReset().mockResolvedValue({ ok: true, saved: null })
  vi.mocked(window.cuerunner.app.rendererCrash).mockReset().mockResolvedValue(null)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
  useStore.setState(FRESH, true)
})

async function open(): Promise<void> {
  await act(async () => { root.render(<Notices showMode={false} />) })
}

describe('work that was kept', () => {
  async function offer(found: WorkspaceRecovery | null): Promise<void> {
    vi.mocked(bridge().recovery).mockResolvedValue({ ok: true, recovery: found })
    await open()
  }

  it('is a decision: it names the show, cannot be put down, and says what each answer does', async () => {
    await offer(snapshot())

    expect(card()?.getAttribute('role')).toBe('alertdialog')
    expect(card()?.textContent).toContain('Unsaved work on “Demo Show” was kept')
    expect(card()?.textContent).toContain('It is newer than the saved file.')
    // Nothing else is done in the room until it is answered: no putting it down to the pill.
    expect(container.querySelector('.rd-nt-fold')).toBeNull()
    expect(container.querySelector('.rd-nt-veil')).not.toBeNull()
    expect(card()?.textContent).toContain('The saved file only changes when you save.')
    expect(card()?.textContent).toContain('Deletes the kept work for good. The saved file stays as it is.')
  })

  it('says a show that was never saved has no other copy', async () => {
    await offer({ ...snapshot(), sourcePath: null })

    expect(card()?.textContent).toContain('This show was never saved to a file, so this is the only copy.')
    expect(card()?.textContent).toContain('Nothing of this show is left.')
  })

  it('stops what this session was playing before the recovered one replaces it', async () => {
    const stop = vi.spyOn(cueEngine, 'stopForShowChange').mockImplementation(() => {
      // Said while the session that is leaving is still the one in the store.
      expect(useStore.getState().cues).toEqual([])
    })
    await offer(snapshot())

    await press('Bring it back')

    expect(stop).toHaveBeenCalledTimes(1)
    expect(useStore.getState().cues.map(c => c.name)).toEqual(['Walk-in Music', 'Sting'])
    stop.mockRestore()
  })

  it('hands back the cues and the show settings the copy was carrying', async () => {
    await offer(snapshot())

    await press('Bring it back')

    const state = useStore.getState()
    expect(state.cues.map(c => c.name)).toEqual(['Walk-in Music', 'Sting'])
    expect(state.workspaceName).toBe('Demo Show')
    expect(state.workspacePath).toBe('/shows/demo.cuerunner')
    // The desk, the plot and the script are part of that show.
    expect(state.showSettings.desk.midiPort).toBe('Yamaha')
    expect(state.showSettings.scenes.list.map(scene => scene.name)).toEqual(['Wedding'])
    expect(state.showSettings.cast.dcas).toEqual([{ id: 'dca-1', deskNumber: 36 }])
    expect(state.showSettings.script.path).toBe('/shows/act-one.txt')
    // A file that cannot be found is part of what the recovered session has to say.
    expect(state.missingMedia).toEqual([{ cueId: 'c1', path: 'media/walk-in.wav', originalPath: '/shows/media/walk-in.wav' }])
    // So is the grouping the copy needed repaired on its way back.
    expect(state.loadNotes).toEqual([
      { cueId: 'c1', kind: 'missing-group', detail: 'it has no group in this file: still fires with the show, at the top level' }
    ])
    // The copy's own history travels with it: the next save must not write an empty one over the file.
    expect(state.showHistory).toEqual([{ at: '2026-01-01T19:00:00.000Z', by: 'adam', cues: [], settings: [] }])
    // Recovered work is unsaved by definition, and the copy is done with once it is back.
    expect(state.isDirty).toBe(true)
    expect(bridge().clearRecovery).toHaveBeenCalledTimes(1)
    // The decision is answered: what stands now is the repair the copy needed, which can wait.
    expect(card()?.getAttribute('role')).not.toBe('alertdialog')
    expect(container.textContent).not.toContain('Unsaved work on')
  })

  it('hands back the place the session was standing on', async () => {
    await offer(snapshot())

    expect(card()?.textContent).toContain('It was standing on 2 Sting.')

    await press('Bring it back')

    // The next GO fires the cue it would have fired.
    expect(useStore.getState().selectedId).toBe('c2')
  })

  it('claims no place when the cue it names is not in the copy', async () => {
    await offer({ ...snapshot(), selectedCueId: 'gone' })

    expect(container.textContent).not.toContain('standing on')

    await press('Bring it back')

    // The same place any load picks: the first cue.
    expect(useStore.getState().selectedId).toBe('c1')
  })

  it('shows what is in the copy before anything is opened', async () => {
    await offer(snapshot())

    await press('What is in it')

    const sheet = container.querySelector('.rd-sheet') as HTMLElement
    const rows = [...sheet.querySelectorAll('.rd-row')].map(row => row.textContent)
    expect(rows).toContain('ShowDemo Show')
    expect(rows).toContain('Saved file/shows/demo.cuerunner')
    expect(rows).toContain('In it2 cues')
    expect(rows).toContain('Standing on2 Sting')
    expect(sheet.textContent).toContain('1 of its files is not where it was left')
    expect(sheet.textContent).toContain('It needed 1 repair to open')
    // Looking is only looking.
    expect(useStore.getState().cues).toEqual([])
    expect(bridge().clearRecovery).not.toHaveBeenCalled()
  })

  it('offers nothing when no copy is waiting', async () => {
    await offer(null)

    expect(card()).toBeNull()
  })

  it('throws the copy away only on a second press, somewhere else, a moment later', async () => {
    vi.useFakeTimers()
    await offer(snapshot())

    await press('Throw it away')

    // The first press deletes nothing. It asks, and the press that deletes is not yet live:
    // two quick presses in one place must not reach it.
    expect(bridge().clearRecovery).not.toHaveBeenCalled()
    expect(card()?.textContent).toContain('Delete the kept work for good?')
    expect(button('Throw it away')).toBeUndefined()
    expect(button('Yes, throw it away')?.disabled).toBe(true)

    await act(async () => { await vi.advanceTimersByTimeAsync(800) })
    expect(button('Yes, throw it away')?.disabled).toBe(false)
    await press('Yes, throw it away')

    expect(bridge().clearRecovery).toHaveBeenCalledTimes(1)
    expect(card()).toBeNull()
    // Thrown away is not opened.
    expect(useStore.getState().cues).toEqual([])
  })

  it('goes back from throwing it away with the copy still offered', async () => {
    await offer(snapshot())

    await press('Throw it away')
    await press('Go back')

    expect(bridge().clearRecovery).not.toHaveBeenCalled()
    expect(button('Throw it away')).toBeDefined()
    expect(button('Yes, throw it away')).toBeUndefined()
    expect(card()?.textContent).toContain('Unsaved work on “Demo Show” was kept')
  })

  it('asks before replacing a session with unsaved work, and Cancel keeps that session', async () => {
    useStore.setState({ workspaceName: 'Live Show', isDirty: true })
    vi.mocked(bridge().confirmClose).mockResolvedValue(2)
    await offer(snapshot())

    await press('Bring it back')

    expect(bridge().confirmClose).toHaveBeenCalledWith('Live Show')
    // No load, no clear, and the copy is still offered.
    expect(useStore.getState().workspaceName).toBe('Live Show')
    expect(useStore.getState().cues).toEqual([])
    expect(bridge().clearRecovery).not.toHaveBeenCalled()
    expect(card()?.textContent).toContain('Unsaved work on “Demo Show” was kept')
  })

  it('saves the live session whole, to its own file, before recovering over it', async () => {
    // The Save arm of the prompt: the session on screen goes to its file first, in the one
    // saved shape, so a part of the show cannot be missing from exactly this save.
    const history = [{ at: '2026-01-01T18:00:00.000Z', by: 'adam', cues: [], settings: ['name'] }]
    useStore.setState({ cues: [cue, secondCue], isDirty: true, workspaceName: 'Live Show', workspacePath: '/shows/live.cuerunner', showHistory: history })
    const live = useStore.getState()
    vi.mocked(bridge().save).mockResolvedValue({ ok: true, saved: { path: '/shows/live.cuerunner', history } })

    await offer(snapshot())
    await press('Bring it back')

    expect(bridge().save).toHaveBeenCalledTimes(1)
    const [workspace, path] = vi.mocked(bridge().save).mock.calls[0]
    expect(workspace).toEqual({
      version: 1,
      id: live.workspaceId,
      name: 'Live Show',
      createdAt: live.workspaceCreatedAt,
      history,
      audioSettings: live.audioSettings,
      midiSettings: live.midiSettings,
      showSettings: live.showSettings,
      triggerGuard: live.triggerGuard,
      cues: [cue, secondCue]
    })
    expect(path).toBe('/shows/live.cuerunner')
    // Saved, so the copy comes in over it.
    expect(useStore.getState().workspaceName).toBe('Demo Show')
  })

  it('recovers nothing over a session whose save was refused', async () => {
    useStore.setState({ cues: [cue], isDirty: true, workspaceName: 'Live Show' })
    vi.mocked(bridge().save).mockResolvedValue({ ok: false, error: 'the disk is full' })

    await offer(snapshot())
    await press('Bring it back')

    // Recovering over a session that is not on disk would lose it: nothing moves, the log
    // carries the sentence, and the copy is still there to be asked for again.
    expect(useStore.getState().workspaceName).toBe('Live Show')
    expect(useStore.getState().cues).toEqual([cue])
    expect(bridge().clearRecovery).not.toHaveBeenCalled()
    expect(useStore.getState().log.map(entry => entry.message)).toContain('Could not save before recovering: the disk is full')
    expect(button('Bring it back')?.disabled).toBe(false)
  })
})

describe('a copy that cannot be offered', () => {
  const REFUSAL = 'that show has a cue this version of Cuerunner does not know (hologram)'

  it('says a fault rather than nothing at all, and writes it to the log', async () => {
    // A rejection is not a refusal: something broke. The operator must not be left with a
    // session that silently had no answer about their unsaved work.
    vi.mocked(bridge().recovery).mockRejectedValue(new Error('the snapshot folder could not be read'))

    await open()

    expect(card()?.getAttribute('role')).toBe('alert')
    expect(card()?.textContent).toContain('Could not look for unsaved work: the snapshot folder could not be read')
    expect(useStore.getState().log.map(entry => entry.message)).toEqual([
      'Could not look for unsaved work: the snapshot folder could not be read'
    ])
  })

  it('asks once per mount, StrictMode’s second pass included', async () => {
    // The ask can be made twice; the sentence it logs cannot: a log with the same line twice
    // is a record nobody can read.
    vi.mocked(bridge().recovery).mockResolvedValue({ ok: false, error: REFUSAL })

    await act(async () => { root.render(<StrictMode><Notices showMode={false} /></StrictMode>) })

    expect(useStore.getState().log.map(entry => entry.message)).toEqual([`Could not bring the unsaved work back: ${REFUSAL}`])
  })

  it('says a copy this build cannot read, offers nothing to decide, and leaves the copy on disk', async () => {
    vi.mocked(bridge().recovery).mockResolvedValue({ ok: false, error: REFUSAL })

    await open()

    expect(card()?.textContent).toContain('Could not bring the unsaved work back')
    expect(card()?.textContent).toContain('does not know (hologram)')
    // Nothing to decide about a copy that is not offerable.
    expect(card()?.getAttribute('role')).toBe('alert')
    expect(button('Bring it back')).toBeUndefined()
    expect(button('Throw it away')).toBeUndefined()
    expect(useStore.getState().log.map(entry => entry.message)).toEqual([`Could not bring the unsaved work back: ${REFUSAL}`])

    // Put away like any other note, and the file stays where it is: this build cannot read
    // it, and nothing here has decided to throw it away.
    await press('OK')
    expect(card()).toBeNull()
    expect(bridge().clearRecovery).not.toHaveBeenCalled()
  })

  it('carries the file the refusal names onto the note, whole', async () => {
    // The window has no path for the file, so main writes it into the sentence.
    const named = 'that file is not a show — /home/adam/.config/cuerunner/recovery.cuerunner is not JSON'
    vi.mocked(bridge().recovery).mockResolvedValue({ ok: false, error: named })

    await open()

    expect(container.querySelector('.rd-nt-say')?.textContent).toBe(`Could not bring the unsaved work back: ${named}`)
  })
})

describe('a window that stopped', () => {
  async function crashed(report: { reason: string; at: number } | null): Promise<void> {
    vi.mocked(window.cuerunner.app.rendererCrash).mockResolvedValue(report)
    await open()
  }

  it('says the window stopped, why, and that the saved file is untouched', async () => {
    const at = new Date(2026, 0, 1, 20, 30).getTime()
    await crashed({ reason: 'crashed', at })

    expect(card()?.getAttribute('data-note')).toBe('crash')
    expect(card()?.textContent).toContain('CueRunner’s window stopped at 20:30 and started again.')
    expect(card()?.textContent).toContain('That closed the show.')
    expect(card()?.textContent).toContain('The saved file is untouched.')
    expect(card()?.textContent).toContain('(crashed)')
  })

  it('says nothing when the last window did not stop', async () => {
    await crashed(null)

    expect(card()).toBeNull()
  })

  it('is put away with OK and stays away', async () => {
    await crashed({ reason: 'killed', at: Date.now() })

    await press('OK')

    expect(card()).toBeNull()
    expect(container.querySelector('.rd-nt-pill')).toBeNull()
  })

  it('offers the report, because a crash is when one is worth sending', async () => {
    await crashed({ reason: 'crashed', at: Date.now() })

    await press('Report this')

    expect(useStore.getState().reportOpen).toBe(true)
  })

  it('stands behind kept work, which is answered first', async () => {
    vi.mocked(bridge().recovery).mockResolvedValue({ ok: true, recovery: snapshot() })
    await crashed({ reason: 'crashed', at: Date.now() })

    // The copy is where the operator finds out whether the unsaved work survived the stop.
    expect(card()?.getAttribute('data-note')).toBe('recovery')
    expect(card()?.textContent).toContain('1 more after this')
  })
})
