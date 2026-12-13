import { useEffect, useState } from 'react'
import type { InputCue } from '../../../../shared/cue'
import type { AudioInputDevice, AudioInputStatus } from '../../../../shared/audio'
import { audioEngine } from '../../engine/audioEngineClient'
import { meterFraction } from '../../utils/levels'
import { Ico } from '../icons'
import { Instrument } from './parts'

// A live input's own gear: the inputs this computer has, and the level coming in on one of
// them, read while its cue is open on the page so it can be checked before the show.

/** How often an open input's level is read. */
const LEVEL_MS = 100

export interface InputList {
  /** The inputs this computer has, as the engine lists them. */
  devices: AudioInputDevice[]
  /**
   * Why there is no list, in the engine's words, as a sentence: a sound driver that faulted
   * or hung while it was asked (#84) is refused by name, and the chooser says so rather than
   * showing an empty menu. Null while the list is coming and once it has come.
   */
  refused: string | null
}

/** The inputs this computer has, as the engine lists them, or why it could not list them. */
export function useInputs(): InputList {
  const [list, setList] = useState<InputList>({ devices: [], refused: null })
  useEffect(() => {
    let current = true
    audioEngine.inputs().then(
      devices => { if (current) setList({ devices, refused: null }) },
      (error: unknown) => { if (current) setList({ devices: [], refused: asSentence(error) }) }
    )
    return () => { current = false }
  }, [])
  return list
}

/** What was thrown, as a sentence the window can say: the engine's words, capitalised. */
function asSentence(error: unknown): string {
  const words = (error instanceof Error ? error.message : String(error)).trim()
  if (words === '') return 'This computer did not say which inputs it has'
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export interface InputLevelReading {
  status: AudioInputStatus | null
  /** The input is open and its level is being read. */
  live: boolean
  /** Why it could not be opened, in the engine's words. */
  problem: string | null
  /** Opens the input now, so its level shows and its cue starts at once. */
  check: () => Promise<void>
}

export function useInputLevel(device: string): InputLevelReading {
  const [status, setStatus] = useState<AudioInputStatus | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const key = device === '' ? 'default' : device
  useEffect(() => {
    let stopped = false
    setStatus(null)
    setProblem(null)
    const read = async (): Promise<void> => {
      try {
        const feeds = await audioEngine.inputStatus()
        if (!stopped) setStatus(feeds.find(feed => feed.device === key || feed.device === device) ?? null)
      } catch { /* no engine: no reading */ }
    }
    void read()
    const id = window.setInterval(() => { void read() }, LEVEL_MS)
    return () => { stopped = true; window.clearInterval(id) }
  }, [device, key])
  const check = async (): Promise<void> => {
    setProblem(null)
    try { setStatus(await audioEngine.inputOpen({ device: key })) } catch (error) { setProblem(error instanceof Error ? error.message : String(error)) }
  }
  return { status, live: status?.running === true, problem, check }
}

/** The level coming in on each of the cue's channels, once the input is open. */
export function InputLevel({ cue, level }: { cue: InputCue; level: InputLevelReading }) {
  const { status, live, problem } = level
  if (problem !== null) return <p className="rd-csd-trouble rd-csd-trouble-alone" role="status"><Ico name="warn" />This input cannot be opened: {problem}</p>
  if (!live || status === null) return null
  const dropouts = status.underruns + status.resyncs
  return (
    <Instrument label="The level coming in">
      <div className="rd-csd-level">
        {cue.inputChannels.map(channel => {
          const peak = status.peaks[channel] ?? 0
          return (
            <div className="rd-csd-meter" key={channel} data-clipped={peak >= 1}>
              <span>{channel + 1}</span>
              <i><b style={{ width: `${Math.round(meterFraction(peak) * 100)}%` }} /></i>
            </div>
          )
        })}
        <p title={`Clock corrected ${status.ratioPpm >= 0 ? '+' : '−'}${Math.abs(status.ratioPpm).toFixed(0)} ppm`}>
          {status.name.charAt(0).toUpperCase() + status.name.slice(1)} at {status.sampleRate / 1000} kHz, {status.latencyMs.toFixed(1)} ms behind
          {dropouts > 0 && <b>, {dropouts} {dropouts === 1 ? 'dropout' : 'dropouts'}</b>}
        </p>
      </div>
    </Instrument>
  )
}
