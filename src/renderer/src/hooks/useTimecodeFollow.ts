import { useEffect } from 'react'
import { cueEngine } from '../engine/CueEngine'
import { TimecodeChase } from '../engine/timecodeChase'
import { ClockHold, HOLD_EVERY_MS, HOLD_MAX_ROUND_TRIP_MS } from '../engine/timecodeHold'
import { heldToClock, setHeldToClock, setTimecodeSettings, setTimecodeStatus, timecodeStatus, type HeldToClock } from '../engine/timecodeStatus'
import { useStore } from '../store'
import { formatFrames, framesToMs, positionAt } from '../../../shared/timecode'
import { listMembership, MAIN_CUE_LIST_ID } from '../../../shared/cueLists'
import type { AudioCue, Cue } from '../../../shared/cue'
import type { VideoCue } from '../../../shared/visual'
import { slicesInUse } from '../../../shared/slices'
import { audioEngine } from '../engine/audioEngineClient'
import { visualCues } from '../engine/visualCues'

/**
 * Whether the hold may hold a cue: one that plays its file once, start to end. A loop or
 * slices move the playhead by design.
 */
export function holdable(cue: Cue): boolean {
  if (cue.type === 'audio') {
    const audio = cue as AudioCue
    return audio.loopCount === 0 && !slicesInUse(audio.slices)
  }
  if (cue.type === 'video') return (cue as VideoCue).loopCount === 0
  return false
}

/**
 * A video with no sound, read where its picture's plan has it now: the position in the file
 * the output draws to. The plan is on the engine clock, so it drifts off an incoming clock as
 * a sound would. Null when there is no picture up.
 */
function pictureReading(cueId: string): { runId: string; state: 'playing' | 'paused'; elapsedMs: number } | null {
  const runId = visualCues.playId(cueId)
  const where = visualCues.position(cueId, audioEngine.nowMs())
  if (runId === null || where === null) return null
  return { runId, state: visualCues.isPaused(cueId) ? 'paused' : 'playing', elapsedMs: where.positionMs }
}

/** How often the cue list looks at the clock between pushes, ms: well inside a frame. */
const LOOK_MS = 10

/**
 * Follows the clock main pushes: keeps the status the window draws, and fires the cues the
 * clock reaches — and, with chase on, puts the list where the clock is.
 *
 * The pushes come every 40 ms; the list looks every 10, carrying the clock on from the last
 * push at its own rate, so a cue fires on its frame rather than on the next push after it.
 */
export function useTimecodeFollow(): void {
  useEffect(() => {
    let live = true
    window.cuerunner.timecode.status()
      .then(status => { if (live) setTimecodeStatus(status) })
      .catch(() => {})
    window.cuerunner.timecode.settings()
      .then(settings => { if (live) setTimecodeSettings(settings) })
      .catch(() => {})

    // Which list each cue is in, read once per edit of the cues rather than once per look.
    let membershipOf: { cues: Cue[]; of: Map<string, string> } | null = null
    const listOf = (cue: Cue): string => {
      const cues = useStore.getState().cues
      if (membershipOf?.cues !== cues) membershipOf = { cues, of: listMembership(cues) }
      return membershipOf.of.get(cue.id) ?? MAIN_CUE_LIST_ID
    }

    const chase = new TimecodeChase({
      getCues: () => useStore.getState().cues,
      // Each list follows the clock on its own terms: off, or this many frames later than the
      // show. A list taken out of the show is not on the clock at all.
      listShift: cue => {
        const list = useStore.getState().cueLists.find(entry => entry.id === listOf(cue))
        if (list === undefined) return 0
        if (list.disarmed === true || list.timecode?.enabled === false) return null
        return list.timecode?.offsetFrames ?? 0
      },
      settings: () => useStore.getState().timecode,
      fire: (cue, frames, rate) => {
        // The cause first, so the log reads in the order the show happened.
        useStore.getState().appendLog([{
          level: 'info',
          label: `${cue.number} · ${cue.name}`,
          message: `Triggered by timecode ${formatFrames(frames, rate)}`
        }])
        cueEngine.goById(cue.id)
      },
      chase: (cue, seekMs) => {
        useStore.getState().appendLog([{
          level: 'info',
          label: `${cue.number} · ${cue.name}`,
          message: `Chased timecode to ${(seekMs / 1000).toFixed(1)} s in`
        }])
        cueEngine.adoptCue(cue.id, seekMs)
      },
      stop: cueId => cueEngine.stop(cueId),
      isRunning: cueId => useStore.getState().running.has(cueId),
      log: message => useStore.getState().appendLog([{ level: 'info', message }])
    })

    const off = window.cuerunner.timecode.onEvents(status => {
      setTimecodeStatus(status)
      chase.update(status.receiver, Date.now())
    })
    const look = setInterval(() => {
      const receiver = timecodeStatus().receiver
      if (receiver.state === 'locked' || receiver.state === 'freewheel') chase.update(receiver, Date.now())
    }, LOOK_MS)

    // Sound and pictures the clock started are held to it while it is locked
    // (`timecodeHold.ts`): each one is read against the clock every half second, its speed
    // nudged, and put back if a nudge cannot close the gap. A one-shot audio or video cue
    // only: a loop or slices move the playhead by design, and only a list that follows the
    // clock has handed its cues to it. A video is read by its sound, which is where the
    // engine has it; a video with no sound by its picture's plan, which is on the same clock.
    const hold = new ClockHold()
    let reading = false
    const holdOnce = async (): Promise<void> => {
      const state = useStore.getState()
      const held = state.timecode.chase ? chase.clockCues() : []
      hold.keepOnly(held)
      // What the window says: only the sound read on this pass, so a cue that stopped, or a
      // clock that was lost, takes its line with it.
      const said: HeldToClock[] = []
      for (const cueId of held) {
        const cue = useStore.getState().cues.find(candidate => candidate.id === cueId)
        if (cue === undefined || !useStore.getState().running.has(cueId) || !holdable(cue)) continue
        const ownRate = cue.type === 'audio' ? (cue as AudioCue).playbackRate : 1
        // A reading not used leaves the line as the last one said it, rather than blinking.
        const before = heldToClock().find(entry => entry.cueId === cueId)
        const asked = Date.now()
        const progress = await window.cuerunner.audio.progress(cueId).catch(() => null)
          ?? (cue.type === 'video' ? pictureReading(cueId) : null)
        const answered = Date.now()
        if (!live) return
        // The reading is somewhere inside the round trip: one that took longer than a frame
        // or so cannot say when the sound was where it says, and is not used. A busy machine
        // is held less often, never held to a wrong reading.
        if (progress === null || answered - asked > HOLD_MAX_ROUND_TRIP_MS) {
          if (before !== undefined) said.push(before)
          continue
        }
        const wallMs = (asked + answered) / 2
        const receiver = timecodeStatus().receiver
        const frames = receiver.state === 'locked' && receiver.direction === 1 ? positionAt(receiver, wallMs) : null
        const action = hold.read(cueId, {
          runId: progress.runId,
          playing: progress.state === 'playing',
          elapsedMs: progress.elapsedMs,
          clockMs: frames === null ? null : framesToMs(frames, receiver.rate),
          wallMs,
          rate: ownRate,
          frameMs: framesToMs(1, receiver.rate)
        })
        if (action.kind === 'rate') cueEngine.holdToClock(cueId, action.factor)
        if (action.kind === 'relocate') {
          const apart = Math.abs(action.gapMs) / framesToMs(1, receiver.rate)
          useStore.getState().appendLog([{
            level: 'info',
            label: `${cue.number} · ${cue.name}`,
            message: `Put back on the clock: it was ${Math.round(Math.abs(action.gapMs))} ms (${apart.toFixed(1)} frames) ${action.gapMs > 0 ? 'ahead of' : 'behind'} it`
          }])
          cueEngine.seekCue(cueId, action.positionMs)
        }
        const state = hold.state(cueId)
        if (state !== null && frames !== null && progress.state === 'playing') said.push({ cueId, label: `${cue.number} · ${cue.name}`, ...state })
      }
      setHeldToClock(said)
    }
    const holdTick = setInterval(() => {
      // A read the engine is slow to answer is not stacked on by the next one.
      if (reading) return
      reading = true
      void holdOnce().finally(() => { reading = false })
    }, HOLD_EVERY_MS)

    return () => {
      live = false
      setHeldToClock([])
      off()
      clearInterval(look)
      clearInterval(holdTick)
    }
  }, [])

  // How the open show follows the clock is the show's, and main reads the stream with it:
  // its rate, its hold and its offset go over whenever a show is opened or they are edited.
  const show = useStore(s => s.timecode)
  useEffect(() => {
    window.cuerunner.timecode.show(show).catch(error => {
      useStore.getState().appendLog([{
        level: 'error',
        message: `Could not apply the show’s timecode settings: ${error instanceof Error ? error.message : String(error)}`
      }])
    })
  }, [show])
}
