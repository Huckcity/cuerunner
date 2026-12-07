// The window's half of bringing in a QLab show: the flows its buttons run. The conversion is
// main's and has its own tests (`src/main/import/`); this is the part that decides what the
// open show becomes, and that a refusal leaves it alone.
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useStore } from './index'
import {
  closeQLabImport, findQLabMediaInFolder, findQLabWorkspaces, importQLabFile, importQLabLive,
  openQLabImport, setQLabAddress, useQLabImport
} from './qlabImport'
import type { QLabImported } from '../../../shared/ipc/qlab'
import type { AudioCue, WaitCue } from '../../../shared/cue'

const WALK_IN: AudioCue = {
  id: 'A1', number: '1', name: 'Walk-in', colorLabel: 'green', parentId: null, preWait: 0, postWait: 0,
  timelineOffset: 0, duration: 0, advance: 'none', isArmed: true, notes: '', type: 'audio',
  filePath: '/Users/sm/Show/audio/walk-in.wav', startTime: 0, endTime: null, fadeInDuration: 0, volume: 1, pan: 0,
  outputs: null, loopCount: 0, playbackRate: 1, trim: 1
}

const STING: AudioCue = { ...WALK_IN, id: 'A3', number: '3', name: 'Sting', filePath: '/Users/sm/Show/audio/sting.wav' }

const FILM: WaitCue = {
  id: 'V2', number: '2', name: 'Film', colorLabel: 'none', parentId: null, preWait: 0, postWait: 0,
  timelineOffset: 0, duration: 0, advance: 'none', isArmed: false, notes: '[From QLab: Video cue.]', type: 'wait'
}

function imported(): QLabImported {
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
      notes: [{ cueId: 'V2', number: '2', name: 'Film', qlabType: 'Video', kind: 'placeholder', detail: 'Cuerunner has no video cue' }],
      media: { referenced: 1, found: 0 }
    }
  }
}

const FRESH = useStore.getState()
const bridge = () => vi.mocked(window.cuerunner.qlab)
const logged = (): string[] => useStore.getState().log.map(entry => entry.message)

beforeEach(() => {
  for (const member of Object.values(bridge())) member.mockReset()
  bridge().importFile.mockResolvedValue({ ok: true, imported: imported() })
  vi.mocked(window.cuerunner.workspace.confirmClose).mockReset().mockResolvedValue(0)
  useStore.setState(FRESH, true)
  useStore.setState({ audioSettings: { outputDeviceId: 'Studio Out' } })
  useQLabImport.setState({
    stage: 'closed', error: null, busy: false, report: null, workspaces: null, workspaceId: null,
    host: '127.0.0.1', port: '53000', passcode: '', lastFound: null, lastAmbiguous: []
  })
})

describe('asking for a QLab show', () => {
  it('opens where the show is chosen from, and closes', () => {
    expect(useQLabImport.getState().stage).toBe('closed')
    openQLabImport()
    expect(useQLabImport.getState().stage).toBe('choose')
    closeQLabImport()
    expect(useQLabImport.getState().stage).toBe('closed')
  })

  it('keeps the address typed last time: the Mac running QLab has not moved', () => {
    openQLabImport()
    setQLabAddress({ host: '10.0.0.9', port: '53001' })
    closeQLabImport()
    openQLabImport()

    expect(useQLabImport.getState().host).toBe('10.0.0.9')
    expect(useQLabImport.getState().port).toBe('53001')
  })
})

describe('a QLab file', () => {
  it('opens as a new, unsaved show, keeping this machine’s audio device', async () => {
    openQLabImport()
    await importQLabFile()

    const store = useStore.getState()
    expect(store.cues.map(cue => cue.id)).toEqual(['A1', 'V2'])
    expect(store.workspaceName).toBe('Press Night')
    // Nothing has been written anywhere, and closing it should ask.
    expect(store.workspacePath).toBeNull()
    expect(store.isDirty).toBe(true)
    // A QLab show's outputs name another machine's devices.
    expect(store.audioSettings.outputDeviceId).toBe('Studio Out')
    expect(store.missingMedia).toHaveLength(1)
    expect(useQLabImport.getState().stage).toBe('report')
    expect(useQLabImport.getState().report?.workspaceName).toBe('Press Night')
    expect(logged()).toContain('Imported “Press Night” from QLab: 2 cues')
  })

  it('says a refusal where it was asked, writes it to the log, and leaves the open show alone', async () => {
    useStore.setState({ cues: [FILM] })
    bridge().importFile.mockResolvedValueOnce({ ok: false, error: '“x.qlab5” is not a QLab workspace' })
    openQLabImport()
    await importQLabFile()

    expect(useQLabImport.getState().error).toBe('“x.qlab5” is not a QLab workspace')
    expect(useQLabImport.getState().stage).toBe('choose')
    expect(useQLabImport.getState().busy).toBe(false)
    expect(useStore.getState().cues).toEqual([FILM])
    expect(logged()).toContain('QLab import: “x.qlab5” is not a QLab workspace')
  })

  it('says a fault as a refusal rather than leaving the buttons waiting', async () => {
    bridge().importFile.mockRejectedValueOnce(new Error('the file could not be read'))
    openQLabImport()
    await importQLabFile()

    expect(useQLabImport.getState().error).toBe('the import failed: the file could not be read')
    expect(useQLabImport.getState().busy).toBe(false)
  })

  it('changes nothing when the file picker is cancelled', async () => {
    useStore.setState({ cues: [FILM] })
    bridge().importFile.mockResolvedValueOnce({ ok: true, imported: null })
    openQLabImport()
    await importQLabFile()

    expect(useStore.getState().cues).toEqual([FILM])
    expect(useQLabImport.getState().stage).toBe('choose')
    expect(useQLabImport.getState().busy).toBe(false)
  })

  it('asks about unsaved work first, and Cancel reads no file at all', async () => {
    useStore.setState({ cues: [FILM], isDirty: true })
    vi.mocked(window.cuerunner.workspace.confirmClose).mockResolvedValue(2)
    openQLabImport()
    await importQLabFile()

    expect(bridge().importFile).not.toHaveBeenCalled()
    expect(useStore.getState().cues).toEqual([FILM])
  })
})

describe('a QLab that is running', () => {
  it('is asked for its workspaces, then the one picked is read with its passcode', async () => {
    bridge().listWorkspaces.mockResolvedValueOnce({ ok: true, workspaces: [{ id: 'WS', name: 'Tour', hasPasscode: true, version: '5.4' }] })
    bridge().importLive.mockResolvedValueOnce({ ok: true, imported: { ...imported(), report: { ...imported().report, source: 'live', origin: '10.0.0.9:53000' } } })
    openQLabImport()
    setQLabAddress({ host: '10.0.0.9' })

    await findQLabWorkspaces()
    expect(bridge().listWorkspaces).toHaveBeenCalledWith('10.0.0.9', 53000)
    // The first one it has open is the one picked until another is.
    expect(useQLabImport.getState().workspaceId).toBe('WS')

    setQLabAddress({ passcode: '4321' })
    await importQLabLive()
    expect(bridge().importLive).toHaveBeenCalledWith({ host: '10.0.0.9', port: 53000, workspaceId: 'WS', passcode: '4321' })
    expect(useQLabImport.getState().report?.origin).toBe('10.0.0.9:53000')
    expect(useStore.getState().workspaceName).toBe('Press Night')
  })

  it('says a port that is not one is not one, without asking', async () => {
    setQLabAddress({ port: '53k' })
    await findQLabWorkspaces()

    expect(useQLabImport.getState().error).toBe('53k is not a port: QLab listens on 53000')
    expect(bridge().listWorkspaces).not.toHaveBeenCalled()
  })

  it('says a QLab that answered with nothing open', async () => {
    bridge().listWorkspaces.mockResolvedValueOnce({ ok: true, workspaces: [] })
    await findQLabWorkspaces()

    expect(useQLabImport.getState().error).toBe('QLab answered, but it has no workspace open')
    expect(useQLabImport.getState().workspaceId).toBeNull()
  })

  it('reads nothing until a workspace has been picked', async () => {
    await importQLabLive()

    expect(bridge().importLive).not.toHaveBeenCalled()
    expect(useQLabImport.getState().error).toBe('ask QLab for its workspaces first, then pick one')
  })
})

describe('finding the show’s files in a folder', () => {
  beforeEach(async () => {
    const both = imported()
    both.workspace.cues = [WALK_IN, FILM, STING]
    both.missingMedia = [
      { cueId: 'A1', path: WALK_IN.filePath, originalPath: WALK_IN.filePath },
      { cueId: 'A3', path: STING.filePath, originalPath: STING.filePath }
    ]
    bridge().importFile.mockResolvedValue({ ok: true, imported: both })
    openQLabImport()
    await importQLabFile()
  })

  it('writes back the files the folder held, and keeps the rest missing at the path they had', async () => {
    const stillMissing = [{ cueId: 'A3', path: STING.filePath, originalPath: STING.filePath }]
    bridge().findMedia.mockResolvedValueOnce({
      ok: true,
      found: {
        workspace: { ...imported().workspace, cues: [{ ...WALK_IN, filePath: '/Volumes/Stick/audio/walk-in.wav' }, FILM, STING] },
        missingMedia: stillMissing,
        found: 1,
        ambiguous: []
      }
    })

    await findQLabMediaInFolder()

    // The show as it stands is what is searched for, and it has no file of its own yet.
    const [sent, path] = bridge().findMedia.mock.calls[0]
    expect(sent.cues.map(cue => cue.id)).toEqual(['A1', 'V2', 'A3'])
    expect(path).toBeNull()

    const cues = useStore.getState().cues
    expect((cues[0] as AudioCue).filePath).toBe('/Volumes/Stick/audio/walk-in.wav')
    expect((cues[2] as AudioCue).filePath).toBe('/Users/sm/Show/audio/sting.wav')
    expect(useStore.getState().missingMedia).toEqual(stillMissing)
    expect(useQLabImport.getState().lastFound).toBe(1)
    expect(useQLabImport.getState().lastAmbiguous).toEqual([])
  })

  it('keeps the cues a renamed file could be more than one of, with the files it could be', async () => {
    const missing = useStore.getState().missingMedia
    const ambiguous = [{ cueId: WALK_IN.id, candidates: ['/Volumes/Stick/walk_in.wav', '/Volumes/Stick/walk’in.wav'] }]
    bridge().findMedia.mockResolvedValueOnce({
      ok: true,
      found: { workspace: { ...imported().workspace, cues: [WALK_IN, FILM, STING] }, missingMedia: missing, found: 0, ambiguous }
    })

    await findQLabMediaInFolder()

    expect(useQLabImport.getState().lastFound).toBe(0)
    expect(useQLabImport.getState().lastAmbiguous).toEqual(ambiguous)
    expect((useStore.getState().cues[0] as AudioCue).filePath).toBe(WALK_IN.filePath)
    expect(useStore.getState().missingMedia).toEqual(missing)
  })

  it('changes nothing when the folder picker is cancelled, and says a refusal', async () => {
    const before = useStore.getState().cues
    bridge().findMedia.mockResolvedValueOnce({ ok: true, found: null })
    await findQLabMediaInFolder()
    expect(useStore.getState().cues).toBe(before)
    expect(useQLabImport.getState().lastFound).toBeNull()
    expect(useQLabImport.getState().busy).toBe(false)

    bridge().findMedia.mockResolvedValueOnce({ ok: false, error: 'that folder cannot be read' })
    await findQLabMediaInFolder()
    expect(useQLabImport.getState().error).toBe('that folder cannot be read')
    expect(useStore.getState().cues).toBe(before)
  })
})
