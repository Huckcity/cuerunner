import type { ReactNode } from 'react'
import type { AudioEngineInfo } from '../engine/audioEngineClient'
import { backendHasNoDevice } from '../engine/audioDeviceSettings'
import { useWorkspaceFootprint } from '../hooks/useWorkspaceFootprint'
import { formatBytes } from '../utils/mediaFootprint'
import { formatDriftPpm } from '../utils/clockDrift'
import type { AudioOutputStatus } from '../../../shared/audio'
import { Ico } from './icons'
import { times, Warn } from './SoundParts'

// What the sound engine is doing, for someone chasing a crackle, a gap or a delay. Every
// figure is the engine's own reading of what it is running at, said as a sentence with what
// the figure means for what is heard.

/** The audio systems by the names their own settings screens use. */
const SYSTEMS: Record<string, string> = {
  wasapi: 'Windows audio (WASAPI)', asio: 'ASIO', coreaudio: 'Core Audio', alsa: 'ALSA', pulseaudio: 'PulseAudio', jack: 'JACK'
}

const count = (n: number, one: string, many: string): string => `${n.toLocaleString()} ${n === 1 ? one : many}`
const ms = (value: number): string => `${value.toFixed(1)} ms`

function Line({ children, level = 'plain', note }: { children: ReactNode; level?: 'plain' | 'warn'; note?: ReactNode }) {
  return (
    <div className="rd-so-line" data-level={level}>
      <p>{children}</p>
      {note !== undefined && <small>{note}</small>}
    </div>
  )
}

/** One more device a named output plays on: whether it is playing, and how it keeps step. */
function Extra({ status }: { status: AudioOutputStatus }) {
  if (status.failed) return <Line level="warn"><b>{status.name}</b> was lost{status.error ? `: ${status.error}` : ''}.</Line>
  if (!status.running) return <Line><b>{status.name}</b> is closed.</Line>
  const behind = status.latencyMs + status.deviceLatencyMs
  const slips = [
    status.underruns > 0 ? `ran dry ${times(status.underruns)}` : '',
    status.overruns > 0 ? `overflowed ${times(status.overruns)}` : '',
    status.resyncs > 0 ? `was pulled back into step ${times(status.resyncs)}` : ''
  ].filter(part => part !== '')
  return (
    <Line
      level={slips.length > 0 ? 'warn' : 'plain'}
      note={<>
        Its clock runs at {formatDriftPpm(status.driftPpm)} against the main one, which CueRunner corrects as it goes.
        {slips.length > 0 && <> Since it opened it {slips.length < 2 ? slips[0] : `${slips.slice(0, -1).join(', ')} and ${slips[slips.length - 1]}`}.</>}
      </>}
    >
      <b>{status.name}</b> is playing at {status.sampleRate.toLocaleString()} Hz on {count(status.channels, 'output', 'outputs')}, {ms(behind)} behind the main output:
      {' '}{ms(status.latencyMs)} to keep in step and {ms(status.deviceLatencyMs)} of its own.
    </Line>
  )
}

interface Props {
  info: AudioEngineInfo | null
  available: boolean
  statuses: AudioOutputStatus[]
  /** Why the device the show asks for would not open, in the engine's own words. */
  refusal?: string | null
  onBack: () => void
  /** Sends the show's settings again, which opens a device that was lost and leaves a healthy one alone. */
  onReopen: () => void
  reopening: boolean
}

export function SoundEngine({ info, available, statuses, refusal = null, onBack, onReopen, reopening }: Props) {
  const footprint = useWorkspaceFootprint(info)
  const back = <button className="rd-so-back" onClick={onBack}><Ico name="chev" />Sound</button>
  if (info === null) {
    return (
      <section className="rd-so-part" data-step="engine">
        {back}
        <p className="rd-say rd-so-say">{available ? 'Asking the sound engine.' : 'The sound engine is not answering.'}</p>
      </section>
    )
  }

  const silent = backendHasNoDevice(info.backend)
  const block = info.bufferFrames
  const blockMs = block !== null && info.sampleRate > 0 ? (block / info.sampleRate) * 1000 : null
  const crackles = info.media.xruns
  const gaps = info.media.decodeUnderruns
  const dropped = info.media.droppedFileChunks
  const streaming = info.media.streamingVoices
  // Why some of the show's sounds are read from disk as they play, when any are.
  const overBudget = footprint !== null && info.cache.limitBytes > 0 && footprint.totalBytes > info.cache.limitBytes

  return (
    <section className="rd-so-part" data-step="engine">
      {back}
      <p className="rd-say rd-so-say">
        {silent
          ? 'This copy is running silent: it plays to no device at all.'
          : <>CueRunner is playing through {SYSTEMS[info.backend] ?? info.backend} on {info.deviceName || info.deviceId || "this computer's usual output"}{info.exclusive ? ', with other apps kept off it' : ''}.</>}
      </p>

      <div className="rd-so-lines">
        <Line note={blockMs !== null ? 'A smaller block answers GO sooner. A larger one gives the computer longer to be ready, which is the cure for crackles.' : undefined}>
          It runs at <b>{info.sampleRate.toLocaleString()} Hz</b>
          {info.channels > 0 && <> on <b>{count(info.channels, 'output', 'outputs')}</b></>}
          {block !== null && <>, handing over <b>{block.toLocaleString()} samples</b> at a time{blockMs !== null ? ` (${ms(blockMs)})` : ''}</>}.
        </Line>

        <Line>
          {info.latencySource === 'unknown' || info.latencyMs === null
            ? 'The device does not say how long sound takes to leave it.'
            : <>Sound leaves the device about <b>{ms(info.latencyMs)}</b> after it is played, {info.latencySource === 'measured' ? 'by the device\'s own measure' : 'by an estimate from the buffer'}.</>}
        </Line>

        <Line
          level={crackles > 0 || gaps > 0 || dropped > 0 ? 'warn' : 'plain'}
          note={crackles > 0 || gaps > 0 || dropped > 0
            ? <>
              {crackles > 0 && 'A missed turn is heard as a crackle: use a larger buffer. '}
              {(gaps > 0 || dropped > 0) && 'A wait for a file is heard as a gap: a slow, sleeping or network disk does it.'}
            </>
            : undefined}
        >
          {crackles === 0 && gaps === 0 && dropped === 0
            ? 'Nothing has dropped out since the engine started.'
            : <>
              Since the engine started, the computer missed its turn <b>{times(crackles)}</b> and a sound waited for its file <b>{times(gaps)}</b>
              {dropped > 0 && <>, and {count(dropped, 'piece of a file was', 'pieces of files were')} left out</>}.
            </>}
        </Line>

        <Line>
          {info.activeVoices === 0
            ? 'Nothing is playing now.'
            : <><b>{count(info.activeVoices, 'sound is', 'sounds are')}</b> playing now{streaming > 0 ? `, ${streaming === info.activeVoices ? (streaming === 1 ? 'read' : 'all read') : `${streaming} of them read`} from disk as ${streaming === 1 ? 'it plays' : 'they play'}` : ''}.</>}
        </Line>

        <Line
          note={footprint !== null && (overBudget || footprint.streaming > 0)
            ? overBudget
              ? `The show's sounds come to about ${formatBytes(footprint.totalBytes)}, more than is kept ready at once, so the rest are read from disk as they play.`
              : `${count(footprint.streaming, 'of the show\'s sounds is', 'of the show\'s sounds are')} too long to keep ready, and ${footprint.streaming === 1 ? 'is' : 'are'} read from disk as ${footprint.streaming === 1 ? 'it plays' : 'they play'}.`
            : undefined}
        >
          Sounds kept ready to play take <b>{formatBytes(info.media.residentBytes)}</b> of memory
          {info.cache.limitBytes > 0 && <>, {formatBytes(info.cache.bytes)} of the {formatBytes(info.cache.limitBytes)} set aside for them</>}.
        </Line>

        {statuses.map(status => <Extra key={status.device} status={status} />)}

        {info.lastError !== null && info.lastError !== '' && <Line level="warn">The last thing the device reported: {info.lastError}</Line>}
      </div>

      {/* A device that would not open again says so here, where the press was made. */}
      {!silent && refusal !== null && <Warn>The device would not open.<small>{refusal}</small></Warn>}
      {!silent && (
        <div className="rd-so-testrow">
          <button className="rd-btn" disabled={reopening} onClick={onReopen}><Ico name="refresh" />Open the device again</button>
          <p className="rd-say-soft">Brings back a device that was unplugged. One that is working is left alone.</p>
        </div>
      )}
    </section>
  )
}
