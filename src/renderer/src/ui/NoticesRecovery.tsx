import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import type { WorkspaceRecovery } from '../../../shared/ipc/workspace'
import { buildWorkspace } from '../utils/workspace'
import { witnessSave } from '../utils/saveWitness'
import { cueEngine } from '../engine/CueEngine'
import { Ico } from './icons'
import { Row, Rows, Sheet } from './page'
import { clock, when, type Source } from './NoticesKit'

// What the last session left behind: work that was kept when it ended without saving, and the
// fact that the window stopped. Both are asked of main once, when the window opens.

/** How long the second press of "throw it away" stays unarmed after it appears. */
const ARM_MS = 700

/**
 * Autosave keeps unsaved work in the app's own folder, never over the show's file. If a copy
 * is waiting, the last session ended without saving: it is offered back, never applied
 * unasked, and nothing else can be done in the room until it is answered.
 */
export function useRecovery(): Source {
  const [snapshot, setSnapshot] = useState<WorkspaceRecovery | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  /** Throwing it away was pressed once; the second press is what does it. */
  const [sure, setSure] = useState(false)
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [looking, setLooking] = useState(false)
  /** One ask per mount: the sentence a refusal logs is the operator's record, said once. */
  const asked = useRef(false)

  useEffect(() => {
    if (asked.current) return
    asked.current = true
    void window.cuerunner.workspace
      .recovery()
      .then(answer => {
        if (answer.ok) {
          if (answer.recovery) setSnapshot(answer.recovery)
          return
        }
        // A copy this build cannot read is said, not offered as nothing.
        const message = `Could not bring the unsaved work back: ${answer.error}`
        useStore.getState().appendLog([{ level: 'error', message }])
        setRefusal(message)
      })
      .catch((error: unknown) => {
        const message = `Could not look for unsaved work: ${error instanceof Error ? error.message : String(error)}`
        useStore.getState().appendLog([{ level: 'error', message }])
        setRefusal(message)
      })
  }, [])

  useEffect(() => {
    if (!sure) { setArmed(false); return }
    const timer = window.setTimeout(() => setArmed(true), ARM_MS)
    return () => window.clearTimeout(timer)
  }, [sure])

  if (refusal !== null) {
    // Nothing to decide: the copy cannot be offered, and the file on disk is left as it is.
    return {
      note: {
        id: 'recovery-refused',
        rank: 'failed',
        say: refusal,
        acts: [{ label: 'OK', run: () => setRefusal(null) }]
      }
    }
  }
  if (snapshot === null) return { note: null }

  const name = snapshot.workspace.name || 'Untitled'
  // Where the session was standing. Nothing when the cue it names is not in the copy: the
  // copy is a file on disk, and a file can say anything.
  const standingOn = snapshot.selectedCueId
    ? snapshot.workspace.cues.find(candidate => candidate.id === snapshot.selectedCueId) ?? null
    : null
  const standing = standingOn === null ? null : `${standingOn.number} ${standingOn.name || 'untitled'}`.trim()
  const kept = when(snapshot.savedAt)
  const hasFile = snapshot.sourcePath !== null

  const recover = async (): Promise<void> => {
    const store = useStore.getState()
    if (store.running.size > 0 && !await window.cuerunner.workspace.confirmStop('replace', store.running.size)) return
    // Bringing it back over unsaved work would throw that work away unasked, so the close
    // prompt is asked first: Save writes this session, Don't Save drops it for the copy.
    if (store.isDirty) {
      const response = await window.cuerunner.workspace.confirmClose(store.workspaceName)
      if (response === 2) return
      if (response === 0) {
        try {
          const ws = buildWorkspace({
            id: store.workspaceId,
            name: store.workspaceName,
            createdAt: store.workspaceCreatedAt,
            history: store.showHistory,
            audioSettings: store.audioSettings,
            midiSettings: store.midiSettings,
            showSettings: store.showSettings,
            triggerGuard: store.triggerGuard,
            lighting: store.lighting,
            timecode: store.timecode,
            videoOutputs: store.videoOutputs,
            cueLists: store.cueLists,
            pictures: store.pictures,
            oscPatches: store.oscPatches,
            cues: store.cues
          })
          const answer = await window.cuerunner.workspace.save(ws, store.workspacePath)
          // A save that was refused is an answer, and recovering over a session that is not
          // on disk would lose it: the sentence goes to the log and nothing moves.
          if (!answer.ok) {
            useStore.getState().appendLog([{ level: 'error', message: `Could not save before recovering: ${answer.error}` }])
            return
          }
          const saved = answer.saved
          if (!saved) return
          store.saveSucceeded(saved.path, store.workspaceName, saved.history)
          witnessSave(ws)
        } catch {
          return
        }
      }
    }
    const live = useStore.getState()
    // The recovered session replaces this one, and what this one was playing goes with it.
    cueEngine.stopForShowChange()
    live.loadWorkspace(
      snapshot.workspace.cues,
      name,
      snapshot.sourcePath,
      snapshot.workspace.audioSettings,
      snapshot.workspace.midiSettings,
      snapshot.workspace.showSettings,
      // The copy is this show as it was, so it keeps the show's identity.
      { id: snapshot.workspace.id, createdAt: snapshot.workspace.createdAt },
      snapshot.workspace.triggerGuard,
      snapshot.workspace.history ?? [],
      snapshot.workspace.lighting,
      snapshot.workspace.timecode,
      snapshot.workspace.videoOutputs,
      snapshot.workspace.cueLists,
      snapshot.workspace.pictures,
      snapshot.workspace.oscPatches
    )
    // The place as well as the cues: the next GO fires what it would have fired.
    if (standingOn !== null) live.select(standingOn.id)
    // Its files may have moved since, and its grouping may have needed repair on the way back.
    live.setMissingMedia(snapshot.missingMedia)
    live.setLoadNotes(snapshot.loadNotes)
    // Recovered work is unsaved by definition: the file on disk is older than this.
    live.markDirty()
    window.cuerunner.workspace.clearRecovery().catch(() => {})
    setLooking(false)
    setSnapshot(null)
  }
  const bringBack = (): void => {
    setBusy(true)
    void recover().finally(() => setBusy(false))
  }
  const discard = (): void => {
    window.cuerunner.workspace.clearRecovery().catch(() => {})
    setLooking(false)
    setSure(false)
    setSnapshot(null)
  }

  const cues = snapshot.workspace.cues.length
  const lists = snapshot.workspace.cueLists?.length ?? 1
  const missing = snapshot.missingMedia.length
  const repairs = snapshot.loadNotes.length

  return {
    note: {
      id: 'recovery',
      rank: 'decide',
      say: `Unsaved work on “${name}” was kept ${kept}.`,
      more: <>
        {hasFile ? 'It is newer than the saved file.' : 'This show was never saved to a file, so this is the only copy.'}
        {standing !== null && <> It was standing on <b>{standing}</b>.</>}
      </>,
      choices: [
        {
          label: 'Bring it back',
          does: hasFile ? 'Opens the kept work here. The saved file only changes when you save.' : 'Opens the kept work here, ready to be saved.',
          run: bringBack,
          main: true,
          disabled: busy
        },
        sure
          ? {
            // "Go back" stands where the first press was; the press that deletes is elsewhere.
            label: 'Go back',
            does: 'Delete the kept work for good?',
            run: () => setSure(false),
            confirm: { label: 'Yes, throw it away', run: discard, disabled: !armed || busy }
          }
          : {
            label: 'Throw it away',
            does: hasFile ? 'Deletes the kept work for good. The saved file stays as it is.' : 'Deletes the kept work for good. Nothing of this show is left.',
            run: () => setSure(true),
            disabled: busy
          }
      ],
      link: { label: 'What is in it', run: () => setLooking(true) }
    },
    sheet: looking ? (
      <Sheet title="Kept work" onClose={() => setLooking(false)} icon={<Ico name="clock" />} tone="warn">
        <p className="rd-say-soft">
          This is the show as it stood {kept}, a moment before the last session ended. Nothing here has been opened or changed yet.
        </p>
        <Rows>
          <Row>Show<small>{name}</small></Row>
          <Row>Kept<small>{new Date(snapshot.savedAt).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} at {clock(snapshot.savedAt)}</small></Row>
          <Row>Saved file<small>{snapshot.sourcePath ?? 'None. This show was never saved.'}</small></Row>
          <Row>In it<small>{cues === 1 ? '1 cue' : `${cues} cues`}{lists > 1 ? ` in ${lists} lists` : ''}</small></Row>
          {standing !== null && <Row>Standing on<small>{standing}</small></Row>}
          {missing > 0 && <Row level="look">{missing === 1 ? '1 of its files is not where it was left' : `${missing} of its files are not where they were left`}<small>The check lamp lists what is lost once the work is back.</small></Row>}
          {repairs > 0 && <Row level="look">It needed {repairs === 1 ? '1 repair' : `${repairs} repairs`} to open<small>What changed is listed once the work is back.</small></Row>}
        </Rows>
      </Sheet>
    ) : undefined
  }
}

/**
 * After the window stops, main starts it again, which closes the show that was open. This is
 * the one place that says so. Main hands the fact over once.
 */
export function useCrash(): Source {
  const [crash, setCrash] = useState<{ reason: string; at: number } | null>(null)
  const openReport = useStore(s => s.openReport)

  useEffect(() => {
    window.cuerunner.app
      .rendererCrash()
      .then(report => { if (report) setCrash(report) })
      .catch(() => { /* nothing to say if the bridge is not there */ })
  }, [])

  if (crash === null) return { note: null }
  return {
    note: {
      id: `crash:${crash.at}`,
      rank: 'failed',
      say: `CueRunner’s window stopped at ${clock(crash.at)} and started again.`,
      more: `That closed the show. The saved file is untouched. (${crash.reason})`,
      acts: [
        { label: 'Report this', run: openReport },
        { label: 'OK', run: () => setCrash(null) }
      ]
    }
  }
}
