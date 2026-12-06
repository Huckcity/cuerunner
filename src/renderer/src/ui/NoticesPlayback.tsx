import { useEffect, useRef, useState, type JSX } from 'react'
import { audioEngine } from '../engine/audioEngineClient'
import { useAudioEngineInfo } from '../hooks/useAudioEngineInfo'
import { useWorkspaceFootprint } from '../hooks/useWorkspaceFootprint'
import { Ico } from './icons'
import { useNav } from './nav'
import { times } from './NoticesKit'

// What the sound engine has to say for itself while the show is up: that it was restarted,
// that the show's files will not all fit in memory, that a sound stalled. The transport has
// one short line for it; the engine's own words are a hover or a press away.

interface Warning {
  /** A few words, for the one line the transport has. */
  short: string
  /** The whole of it. */
  full: string
}

/** The engine's own warnings, each with a few plain words to stand for it on the transport. */
const ENGINE_WORDS: ReadonlyArray<[RegExp, (match: RegExpExecArray) => string]> = [
  [/^device runs at (\d+) Hz/, match => `Sound is converted to ${Math.round(Number(match[1]) / 100) / 10} kHz`],
  [/^no audio device: the silent backend/, () => 'Running silent'],
  [/^streaming pre-roll is using/, () => 'Long sounds are near the memory limit'],
  [/^streaming underruns: (\d+)/, match => `A sound waited for its file ${times(Number(match[1]))}`],
  [/^device callback xruns: (\d+)/, match => `Sound dropped out ${times(Number(match[1]))}`],
  [/^dropped media chunks: (\d+)/, match => `Sound was lost ${times(Number(match[1]))}`],
  [/^output device (.+?) lost/, match => `${match[1]} was lost`],
  [/^audio engine has no device/, () => 'No sound device']
]

function engineWarning(text: string): Warning {
  for (const [pattern, say] of ENGINE_WORDS) {
    const match = pattern.exec(text)
    if (match !== null) return { short: say(match), full: text }
  }
  return { short: text, full: text }
}

/**
 * One line per engine restart this window has seen. The engine's client owns the list, so a
 * transport that is redrawn cannot lose the fact that the engine was replaced under the show.
 */
function useEngineRestarts(): number {
  const [restarts, setRestarts] = useState(() => audioEngine.sessionWarnings().length)
  useEffect(() => audioEngine.onSessionChange(() => setRestarts(audioEngine.sessionWarnings().length)), [])
  return restarts
}

/** What the audio engine has to say, for the transport (beside Pause). Nothing when there is nothing. */
export function PlaybackNote(): JSX.Element | null {
  const { info } = useAudioEngineInfo()
  const footprint = useWorkspaceFootprint(info)
  const restarts = useEngineRestarts()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    // Put away by a press anywhere else. Escape is left alone: it stops the show.
    const away = (e: MouseEvent): void => { if (ref.current !== null && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])

  // A restart leads: an engine replaced under a running show is the most urgent thing said
  // here. Then the show's files, which is what was just opened, then what the engine noticed.
  const warnings: Warning[] = [
    ...(restarts > 0 ? [{
      short: restarts === 1 ? 'Sound engine restarted' : `Sound engine restarted ${times(restarts)}`,
      full: `The sound engine stopped and started again${restarts === 1 ? '' : ` ${times(restarts)}`}. The show’s clock carried on, and what was playing went quiet.`
    }] : []),
    ...(footprint?.warning ? [{ short: 'Some sounds play from disk', full: footprint.warning }] : []),
    ...(info?.warnings ?? []).map(engineWarning)
  ]
  const count = warnings.length
  useEffect(() => { if (count === 0) setOpen(false) }, [count])
  if (count === 0) return null

  return (
    <div className="rd-nt-play" ref={ref} role="status">
      <button
        className="rd-nt-play-key" aria-expanded={open}
        title={warnings.map(warning => warning.full).join('\n')}
        onClick={() => setOpen(value => !value)}
      >
        <Ico name="warn" />
        <span>{warnings[0].short}</span>
        {count > 1 && <b>+{count - 1}</b>}
      </button>
      {open && (
        <div className="rd-nt-play-pop" role="dialog" aria-label="What the sound engine says">
          <ul>
            {warnings.map(warning => <li key={warning.full}><Ico name="warn" /><span>{warning.full}</span></li>)}
          </ul>
          <button className="rd-link" onClick={() => { setOpen(false); useNav.getState().openSheet('sound') }}>Open Sound</button>
        </div>
      )}
    </div>
  )
}
