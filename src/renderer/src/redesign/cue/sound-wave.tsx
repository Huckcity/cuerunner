import { useEffect, useState } from 'react'
import { useStore } from '../../store'
import type { AudioCue } from '../../../../shared/cue'
import { audioRoutingOf } from '../../../../shared/audioRouting'
import { audition, type AuditionState } from '../../engine/audition'
import { useAudioEngineInfo } from '../../hooks/useAudioEngineInfo'
import { formatSampleRate } from '../../utils/sampleRate'
import { regionEndMs } from '../../utils/cueSplit'
import { WaveformPanel } from '../../components/waveform/WaveformPanel'
import { PlayGlyph, StopGlyph } from '../icons'
import { plainly } from '../page'
import { Instrument } from './parts'
import { clock, type FileFacts } from './sound-parts'

// A sound cue's instrument: the file drawn, with its ends, its slices and its playhead on it.
// The drawing is where a cue is trimmed and cut by hand; under it is what is done with the
// drawing in view: hearing the cue without running the show, and cutting it in two.

function useAudition(): AuditionState {
  const [state, setState] = useState(audition.current())
  useEffect(() => { const off = audition.subscribe(setState); return () => { off() } }, [])
  return state
}

/**
 * Hears the cue, or its whole file, on the show's listening output, without touching the show.
 * A show with one output has nowhere apart to listen, and there the cue is heard with GO.
 */
function Listen({ cue }: { cue: AudioCue }) {
  const settings = useStore(s => s.audioSettings)
  const updateAudioSettings = useStore(s => s.updateAudioSettings)
  const state = useAudition()
  const [asking, setAsking] = useState<'cue' | 'file' | null>(null)
  const routing = audioRoutingOf(settings)
  if (routing.patches.length === 0) return null

  const play = (what: 'cue' | 'file'): void => {
    const now = useStore.getState().audioSettings
    if (what === 'cue') audition.playCues([cue], now)
    else audition.playFile(cue.filePath, now)
  }
  // The first time, the show has not said where it listens: it is asked here, once.
  const hear = (what: 'cue' | 'file'): void => {
    if (routing.auditionPatchId === null) setAsking(what)
    else play(what)
  }
  const listenOn = (patchId: string): void => {
    updateAudioSettings({ auditionPatchId: patchId })
    if (asking !== null) play(asking)
    setAsking(null)
  }

  if (state.playing !== null) {
    return <button className="rd-csd-bar-btn" data-on="true" onClick={() => audition.stop()}><StopGlyph />Stop listening</button>
  }
  if (asking !== null) {
    return (
      <span className="rd-csd-ask">
        Listen on
        {routing.patches.map(patch => <button key={patch.id} className="rd-csd-bar-btn" onClick={() => listenOn(patch.id)}>{patch.name}</button>)}
      </span>
    )
  }
  const partOnly = cue.startTime > 0 || cue.endTime !== null || cue.trimSilence === true
  return (
    <>
      <button className="rd-csd-bar-btn" title="Hear this cue on the listening output, without running the show" onClick={() => hear('cue')}><PlayGlyph />Hear it</button>
      {partOnly && <button className="rd-csd-bar-btn" title="Hear the file from its start to its end" onClick={() => hear('file')}>Hear the whole file</button>}
      {state.refusal !== null && <span className="rd-csd-bar-warn" role="status">{plainly(state.refusal)}</span>}
    </>
  )
}

export function Wave({ cue, file }: { cue: AudioCue; file: FileFacts }) {
  const cursor = useStore(s => s.waveformCursor)
  const splitAudioCueAt = useStore(s => s.splitAudioCueAt)
  const hasPatches = useStore(s => (s.audioSettings.outputPatches?.length ?? 0) > 0)
  const { info } = useAudioEngineInfo()
  const splitAt = cursor !== null && cursor.cueId === cue.id && cursor.ms > cue.startTime && cursor.ms < regionEndMs(cue) ? cursor.ms : null
  // A file at another rate than the output plays as it should; it is said so two rigs can be compared.
  const engineRate = info?.sampleRate ?? 0
  const converted = file.rate > 0 && engineRate > 0 && file.rate !== engineRate
    ? `${formatSampleRate(file.rate)} file, played at ${formatSampleRate(engineRate)}`
    : null
  const bar = hasPatches || splitAt !== null
  return (
    <Instrument label="The sound file">
      <div className="rd-csd-wave" title={converted ?? undefined}><WaveformPanel /></div>
      {bar && (
        <div className="rd-csd-bar">
          <Listen key={cue.id} cue={cue} />
          {splitAt !== null && (
            <button className="rd-csd-bar-btn" title="Make this cue two: one up to here, one from here on" onClick={() => splitAudioCueAt(cue.id, splitAt)}>
              Split at {clock(splitAt)}
            </button>
          )}
        </div>
      )}
    </Instrument>
  )
}
