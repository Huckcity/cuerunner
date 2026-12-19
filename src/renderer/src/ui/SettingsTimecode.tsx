import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { configureTimecode, useHeldToClock, useTimecodeSettings, useTimecodeStatus, type HeldToClock } from '../engine/timecodeStatus'
import {
  TIMECODE_HOLD_MAX_MS,
  TIMECODE_OFFSET_MAX_FRAMES,
  TIMECODE_RATES,
  TIMECODE_TOLERANCE_MAX_FRAMES,
  formatFrames,
  formatTimecode,
  framesToTimecode,
  parseTimecode,
  positionAt,
  rateInfo,
  timecodeToFrames,
  type TimecodeLockState,
  type TimecodeOnStop,
  type TimecodeReceiverStatus,
  type TimecodeSettings,
  type TimecodeShowSettings,
  type TimecodeSourceKind
} from '../../../shared/timecode'
import type { TimecodeInputs } from '../../../shared/ipc/timecode'
import { Ico } from './icons'
import { Part, Row, Rows, Sheet } from './page'
import { Pick, seconds, useWords } from './words'
import { Add, Caution, Choice, Drop, listed, Standing, standingWords, Typed, TypedNum } from './SettingsParts'

// Timecode: a clock sent by other gear (a lighting desk, a playback rig) that cues can fire
// from and the whole list can follow. Where the clock arrives is this computer's own: which
// port or socket the cable is in. How the show follows it is saved with the show.

type Source = Exclude<TimecodeSourceKind, 'none'>
const SOURCES: Array<{ value: Source; label: string; word: string }> = [
  { value: 'mtc', label: 'MTC, over MIDI', word: 'MTC' },
  { value: 'ltc', label: 'LTC, as sound on an input', word: 'LTC' },
  { value: 'artnet', label: 'Art-Net, over the network', word: 'Art-Net' }
]

/** The way the clock last arrived before it was switched off, so switching on goes back to it. */
let lastSource: Source | null = null

/** This computer's timecode set-up, and the way to change it and to switch it. */
export function useTimecodeSetup(): {
  settings: TimecodeSettings | null
  failed: string | null
  update: (patch: Partial<TimecodeSettings>) => void
  /** Switches the clock on or off. False when on needs a way in to be chosen first. */
  turn: (on: boolean) => boolean
} {
  const settings = useTimecodeSettings()
  const [failed, setFailed] = useState<string | null>(null)
  const update = (patch: Partial<TimecodeSettings>): void => {
    setFailed(null)
    configureTimecode(patch).catch(error => setFailed(error instanceof Error ? error.message : String(error)))
  }
  const turn = (on: boolean): boolean => {
    if (settings === null) return false
    if (!on) {
      if (settings.source !== 'none') lastSource = settings.source
      update({ source: 'none' })
      return true
    }
    if (lastSource === null) return false
    update({ source: lastSource })
    return true
  }
  return { settings, failed, update, turn }
}

const STATE: Record<TimecodeLockState, string> = { off: 'Off', waiting: 'Waiting', locked: 'Locked', freewheel: 'Freewheel', stopped: 'Stopped', lost: 'Lost' }

/** The label the clock reads now, carried on between readings so the frames tick by. */
function useClockLabel(receiver: TimecodeReceiverStatus): string | null {
  const moving = receiver.state === 'locked' || receiver.state === 'freewheel'
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!moving) return
    // Once a frame of the fastest rate: the label cannot change faster than that.
    const timer = setInterval(() => setNow(Date.now()), 33)
    return () => clearInterval(timer)
  }, [moving])
  const frames = positionAt(receiver, moving ? Math.max(now, receiver.at) : receiver.at)
  return frames === null ? null : formatFrames(Math.floor(frames), receiver.rate)
}

/**
 * The incoming clock as it reads now: where it is, whether it is being followed, on which
 * wire and at what rate, and the clocks the show's own timecode cues are sending.
 */
/**
 * What the hold is doing to one sound, said in one line: still measuring, or how far from the
 * clock and the speed it is playing at to stay there.
 */
export function holdWords(held: HeldToClock): string {
  const lead = `Holding ${held.label} to the clock: `
  if (held.measuring) return `${lead}measuring.`
  const ms = Math.round(Math.abs(held.gapMs))
  const where = ms === 0 ? 'on it' : `${ms} ms ${held.gapMs > 0 ? 'ahead' : 'behind'}`
  const pull = Math.abs(held.factor - 1) * 100
  const speed = pull < 0.005 ? '' : `, playing ${pull.toFixed(2)}% ${held.factor > 1 ? 'fast' : 'slow'}`
  return `${lead}${where}${speed}.`
}

export function TimecodeReadout() {
  const { receiver, generators } = useTimecodeStatus()
  const held = useHeldToClock()
  const label = useClockLabel(receiver)
  const facts = [
    receiver.detail || SOURCES.find(source => source.value === receiver.source)?.word || '',
    `${rateInfo(receiver.rate).label}${receiver.rateDetected ? ' (detected)' : ''}`,
    receiver.measuredFps !== null ? `measured ${receiver.measuredFps.toFixed(3)} fps` : '',
    receiver.direction === -1 ? 'running backwards' : ''
  ].filter(Boolean)
  return (
    <div className="rd-st-clock" data-state={receiver.state}>
      <div className="rd-st-clock-face">
        <b>{label ?? '--:--:--:--'}</b>
        <span>{STATE[receiver.state]}</span>
      </div>
      {receiver.source !== 'none' && <p>{facts.join(', ')}</p>}
      {held.map(entry => (
        <p key={entry.cueId} className="rd-st-held"><Ico name="clock" />{holdWords(entry)}</p>
      ))}
      {generators.map(gen => (
        <p key={gen.cueId}>
          <Ico name="send" />Sending {formatFrames(Math.floor(gen.frames), gen.rate)}{gen.running ? '' : ' (paused)'} on {listed(gen.outputs)}
        </p>
      ))}
    </div>
  )
}

/** The offset as a signed label, counted at 30 frames a second: `-00:00:10:00`. */
function formatOffset(frames: number): string {
  return (frames < 0 ? '-' : '') + formatTimecode(framesToTimecode(Math.abs(frames), '30'), '30')
}

function parseOffset(text: string): number | null {
  const trimmed = text.trim()
  const negative = trimmed.startsWith('-')
  const tc = parseTimecode(negative ? trimmed.slice(1) : trimmed, '30')
  if (tc === null) return null
  const frames = timecodeToFrames(tc, '30')
  if (frames > TIMECODE_OFFSET_MAX_FRAMES) return null
  return negative ? -frames : frames
}

const ON_STOP: Array<{ value: TimecodeOnStop; label: string; word: string }> = [
  { value: 'hold', label: 'The cues hold, and pick up again when it comes back', word: 'hold, and pick up again when it comes back' },
  { value: 'stop', label: 'The cues stop', word: 'stop' },
  { value: 'continue', label: 'The cues run on', word: 'run on' }
]

export function TimecodeSheet({ onClose, choose = false }: { onClose: () => void; choose?: boolean }) {
  const { settings, failed, update, turn } = useTimecodeSetup()
  // How the show follows the clock is the show's own: saved in the file, and undone with undo.
  const show = useStore(s => s.timecode)
  const setShow = useStore(s => s.setTimecode)
  const service = useStore(s => s.showServices.find(entry => entry.id === 'timecode'))
  const [inputs, setInputs] = useState<TimecodeInputs>({ midi: [], audio: [] })
  const [offsetAdded, setOffsetAdded] = useState(false)
  const { tok, setOpen } = useWords()

  useEffect(() => { window.cuerunner.timecode.inputs().then(setInputs).catch(() => {}) }, [])
  // Switched on with no way in chosen yet: the choice is the first thing asked.
  useEffect(() => { if (choose) setOpen('source') }, [choose])  // eslint-disable-line react-hooks/exhaustive-deps

  if (settings === null) {
    return <Sheet title="Timecode" onClose={onClose} icon={<Ico name="clock" />}><p className="rd-say-soft">Reading this computer’s settings…</p></Sheet>
  }

  const on = settings.source !== 'none'
  const standing = standingWords(service, on)
  const source = SOURCES.find(entry => entry.value === settings.source)
  const pickSource = (
    <Choice note="Kept on this computer. It does not travel with the show.">
      <Pick value={settings.source} options={SOURCES} onChange={next => { update({ source: next as Source }); setOpen(null) }} />
    </Choice>
  )
  const offset = show.offsetFrames !== 0 || offsetAdded

  return (
    <Sheet title="Timecode" onClose={onClose} icon={<Ico name="clock" />} tone={standing.level === 'ok' ? 'ok' : standing.level === 'off' ? undefined : 'warn'}>
      <Standing
        level={standing.level} detail={standing.level === 'ok' ? '' : standing.detail} on={on} label="Timecode"
        onSwitch={next => { if (!turn(next)) setOpen('source') }}
      >
        {on ? (standing.level === 'ok' ? 'On. Listening for the clock.' : standing.words) : 'Off. No clock is listened for.'}
      </Standing>
      {failed !== null && <Caution>{failed}</Caution>}

      <Rows>
        <Row>
          The clock arrives as {tok('source', source?.word ?? 'choose how', pickSource)}
          {settings.source === 'mtc' && (
            <> on {tok('mtc', settings.mtcPort === '' ? 'the first MIDI input there is' : settings.mtcPort, (
              <Choice note={inputs.midi.length === 0 ? 'No MIDI input is plugged in.' : undefined}>
                <Pick
                  value={settings.mtcPort}
                  options={[
                    { value: '', label: 'The first one there is' },
                    ...(settings.mtcPort !== '' && !inputs.midi.includes(settings.mtcPort) ? [{ value: settings.mtcPort, label: `${settings.mtcPort} (not plugged in)` }] : []),
                    ...inputs.midi.map(port => ({ value: port, label: port }))
                  ]}
                  onChange={mtcPort => { update({ mtcPort }); setOpen(null) }}
                />
              </Choice>
            ))}</>
          )}
          {settings.source === 'ltc' && (
            <> on {tok('ltc', settings.ltcDevice === '' ? 'the usual sound input' : settings.ltcDevice, (
              <Choice note={inputs.audio.length === 0 ? 'No sound input was found.' : undefined}>
                <Pick
                  value={settings.ltcDevice}
                  options={[
                    { value: '', label: 'This computer’s usual input' },
                    ...(settings.ltcDevice !== '' && !inputs.audio.includes(settings.ltcDevice) ? [{ value: settings.ltcDevice, label: `${settings.ltcDevice} (not plugged in)` }] : []),
                    ...inputs.audio.map(device => ({ value: device, label: device }))
                  ]}
                  onChange={ltcDevice => { update({ ltcDevice }); setOpen(null) }}
                />
              </Choice>
            ))}, channel {tok('ltc-ch', settings.ltcChannel + 1, <TypedNum value={settings.ltcChannel + 1} min={1} max={32} onKeep={channel => update({ ltcChannel: channel - 1 })} />)}</>
          )}
          {settings.source === 'artnet' && (
            <> on port {tok('artnet', settings.artnetPort, <TypedNum value={settings.artnetPort} min={1} max={65535} note="Art-Net’s own port is 6454." onKeep={artnetPort => update({ artnetPort })} />)}</>
          )}.
        </Row>
      </Rows>

      {on && <TimecodeReadout />}

      <Part title="How this show follows it">
        <Rows>
          <Row>
            It is read at {tok('rate', show.rate === 'auto' ? 'the rate it declares' : rateInfo(show.rate).label, (
              <Pick
                value={show.rate}
                options={[{ value: 'auto', label: 'The rate it declares' }, ...TIMECODE_RATES.map(rate => ({ value: rate, label: rateInfo(rate).label }))]}
                onChange={rate => { setShow({ rate: rate as TimecodeShowSettings['rate'] }); setOpen(null) }}
              />
            ))}.
          </Row>
          <Row>
            The cue list {tok('chase', show.chase ? 'follows' : 'does not follow', (
              <Choice note="Following is chase: move the clock, and each cue is put where the clock is.">
                <Pick
                  value={show.chase ? 'yes' : 'no'}
                  options={[{ value: 'no', label: 'Does not follow the clock' }, { value: 'yes', label: 'Follows the clock' }]}
                  onChange={next => { setShow({ chase: next === 'yes' }); setOpen(null) }}
                />
              </Choice>
            ))} the clock.
            {!show.chase && <small>Cues set to fire at a time on the clock still do.</small>}
          </Row>
          {show.chase && (
            <Row>
              When the clock stops, the cues {tok('on-stop', ON_STOP.find(entry => entry.value === show.onStop)?.word, (
                <Pick value={show.onStop} options={ON_STOP} onChange={onStop => { setShow({ onStop }); setOpen(null) }} />
              ))}.
            </Row>
          )}
          <Row>
            A clock that drops out is carried on for {tok('hold', show.holdMs === 0 ? 'no time at all' : seconds(show.holdMs), (
              <TypedNum value={show.holdMs} min={0} max={TIMECODE_HOLD_MAX_MS} scale={1000} unit="seconds" note="Freewheel. After this it counts as lost." onKeep={holdMs => setShow({ holdMs })} />
            ))}.
          </Row>
          <Row>
            A skip of up to {tok('tolerance', show.toleranceFrames === 1 ? '1 frame' : `${show.toleranceFrames} frames`, (
              <TypedNum value={show.toleranceFrames} min={0} max={TIMECODE_TOLERANCE_MAX_FRAMES} unit="frames" note="A bigger jump is a move, and fires nothing." onKeep={toleranceFrames => setShow({ toleranceFrames })} />
            ))} still fires what it skipped.
          </Row>
          {offset && (
            <Row actions={<Drop label="Take the offset away" onDrop={() => { setShow({ offsetFrames: 0 }); setOffsetAdded(false) }} />}>
              {tok('offset', formatOffset(show.offsetFrames), (
                <Typed
                  value={formatOffset(show.offsetFrames)} placeholder="00:00:10:00" narrow
                  note="Hours, minutes, seconds, frames, at 30 frames a second. A minus in front takes it away."
                  check={text => (parseOffset(text) === null ? 'Write it like 00:00:10:00.' : null)}
                  onKeep={text => { const frames = parseOffset(text); if (frames !== null) setShow({ offsetFrames: frames }) }}
                />
              ))} is added to the clock before any cue reads it.
            </Row>
          )}
        </Rows>
        <Add offers={[offset ? null : { id: 'offset', label: 'An offset', add: () => { setOffsetAdded(true); setOpen('offset') } }]} />
        <p className="rd-say-soft">This part is saved with the show. Where the clock arrives is kept on this computer.</p>
      </Part>
    </Sheet>
  )
}
