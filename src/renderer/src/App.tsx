import { useEffect } from 'react'
import { useAutosave } from './hooks/useAutosave'
import { usePlaybackBridge } from './hooks/usePlaybackBridge'
import { useMediaLengths } from './hooks/useMediaLengths'
import { useSilenceTrim } from './hooks/useSilenceTrim'
import { useShowBridge } from './hooks/useShowBridge'
import { useCueTriggers } from './hooks/useCueTriggers'
import { useHotkeyTriggers } from './hooks/useHotkeyTriggers'
import { useClockTriggers } from './hooks/useClockTriggers'
import { useOscFeedback } from './hooks/useOscFeedback'
import { useOscPortReport } from './hooks/useOscPortReport'
import { useDeskButtons } from './hooks/useDeskButtons'
import { useHighestWins } from './hooks/useHighestWins'
import { useCompanionPublisher } from './hooks/useCompanionPublisher'
import { useRedundancy } from './hooks/useRedundancy'
import { useTimecodeFollow } from './hooks/useTimecodeFollow'
import { useOutputs } from './hooks/useOutputs'
import { useAudioRoutingSync } from './hooks/useAudioRoutingSync'
import { useLogFile } from './hooks/useLogFile'
import { useLightingBridge } from './hooks/useLightingBridge'
import { useEosBridge } from './hooks/useEosBridge'
import { useTileKeys } from './hooks/useTileKeys'
import { useUpdates } from './hooks/useUpdates'
import { useShowMode } from './hooks/useShowMode'
import { useStore } from './store'
import { Shell } from './ui/Shell'

/**
 * The window: the bridges between the show and the machine it runs on, and the shell that
 * draws it. Everything on screen is the shell's (`ui/`); what is here runs whatever is on screen.
 */
export function App() {
  useAutosave()
  usePlaybackBridge()
  // A loaded show measures its files before anything asks for a length.
  useMediaLengths()
  // And a show playing with the silence trim on measures where its sound starts and
  // stops, so firing a cue never waits on a scan.
  useSilenceTrim()
  useShowBridge()
  useCueTriggers()
  useHotkeyTriggers()
  useClockTriggers()
  useOscFeedback()
  useOscPortReport()
  useDeskButtons()
  useHighestWins()
  useCompanionPublisher()
  // The other machine on the desk: what it is doing with the show, and what to do with
  // the show it hands over.
  useRedundancy()
  // The session log, written to disk as it is written on screen.
  useLogFile()
  // The lighting engine is told where the show's universes go whenever that changes.
  useLightingBridge()
  // The ETC Eos console service follows lighting.eos whenever it changes.
  useEosBridge()
  // The incoming SMPTE clock: its status for the window, and the cues it fires.
  useTimecodeFollow()
  // The video outputs: which the show declares, what they report, and the timers on them.
  useOutputs()
  // A cart's tiles that have keys of their own answer them wherever the show is standing.
  useTileKeys()
  useAudioRoutingSync()
  // Show (F5): the room the show is run from, read-only and in large type.
  const [showMode, toggleShowMode] = useShowMode()
  // Updates follow the show: main is told whether it is running, in Show Mode, a file.
  useUpdates(showMode)

  useEffect(() => {
    return window.cuerunner.app.onMenuAction((action) => {
      // The File menu's actions are the toolbar's (useWorkspace lives there).
      if (action !== 'undo' && action !== 'redo') return
      // The menu accelerator swallows the keystroke, so a focused text field never
      // receives it. Route the action to the field's own editing undo instead of the
      // cue history (which only covers cues).
      const active = document.activeElement
      const isTextField =
        active instanceof HTMLTextAreaElement ||
        (active instanceof HTMLElement && active.isContentEditable) ||
        (active instanceof HTMLInputElement && active.type !== 'range')
      if (isTextField) {
        document.execCommand(action)
        return
      }

      const store = useStore.getState()
      if (action === 'undo') store.undo()
      else if (action === 'redo') store.redo()
    })
  }, [])

  // Main-process failures (IPC handlers, the native modules, a crashed child process)
  // have no console a packaged build can show, so they land in the session log.
  useEffect(() => {
    // A failure in the main process can land before this runs — during startup, which is
    // when a native module or a port is most likely to fail — so the backlog is taken as
    // well as the subscription. Subscribing first means a failure in between is caught
    // by one of the two; the set keeps it from being logged twice.
    const delivered = new Set<string>()
    const off = window.cuerunner.app.onMainError((message) => {
      delivered.add(message)
      useStore.getState().appendLog([{ level: 'error', message, origin: 'main' }])
    })
    void window.cuerunner.app.drainMainErrors()
      .then(messages => {
        for (const message of messages) {
          if (delivered.has(message)) continue
          useStore.getState().appendLog([{ level: 'error', message, origin: 'main' }])
        }
      })
      // A renderer that cannot read the backlog still runs the show; it just starts
      // with whatever the subscription catches.
      .catch(() => {})
    return off
  }, [])

  return <Shell showMode={showMode} toggleShowMode={toggleShowMode} />
}
