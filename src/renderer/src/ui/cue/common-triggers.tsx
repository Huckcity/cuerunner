import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useStore } from '../../store'
import type { Cue, CueTrigger, MscCommand, MscFormat, TriggerMidiMessage } from '../../../../shared/cue'
import type { ShowEvent } from '../../../../shared/show'
import { formatFrames, formatTimecode, positionAt, rateInfo } from '../../../../shared/timecode'
import { triggerFromEvent } from '../../utils/triggerLearn'
import { parseTriggerText } from '../../utils/timecodeText'
import { clockSeconds, formatClockTime, MAX_GRACE_MINUTES } from '../../engine/clockTriggers'
import { timecodeStatus, useTimecodeStatus } from '../../engine/timecodeStatus'
import { cuesOnHotkey, hotkeyConflict, hotkeyFromPress, normalizeHotkey, tileKeysOf } from '../../utils/hotkeys'
import { MSC_COMMANDS, MSC_COMMAND_NAME, MSC_FORMATS, MSC_FORMAT_NAME } from '../../utils/msc'
import { formatShortcut } from '../../utils/shortcuts'
import { useNav } from '../nav'
import { Num, Pick } from '../words'

// What fires a cue besides GO, each said as a sentence: a key on this keyboard, a time of
// day, a message from a desk or controller, a frame of the incoming timecode. A key and a
// message are taken by doing them ("press it now", "send it now"); everything can be typed.

type Tok = (id: string, label: ReactNode, editor: ReactNode, add?: boolean) => ReactNode

/** What a sentence here is written with: the cue it is about and its pressable words. */
export interface Says {
  cue: Cue
  tok: Tok
  setOpen: (id: string | null) => void
}

/** The ways of firing that are being added and have no value yet. */
export type Draft = 'key' | 'clock' | 'heard' | 'osc' | 'timecode'
export const draftId = (draft: Draft): string => `new:${draft}`

type Of<K extends CueTrigger['kind']> = Extract<CueTrigger, { kind: K }>

const fresh = (): string => crypto.randomUUID()

/** "Mon, Wed and Fri". */
const listed = (words: string[]): string =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`

/**
 * What a word opens to. These sentences sit at the foot of a panel that scrolls, and an
 * editor here can grow after it opens (a complaint under a field, a number beside a choice),
 * so it is kept inside the panel whenever its size changes: pulled in from the right edge,
 * and scrolled to when it reaches below the fold.
 */
export function Pop({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const pop = ref.current?.parentElement
    const host = pop?.closest<HTMLElement>('.rd-bounds')
    if (!pop || !host) return
    const place = (): void => {
      // A number field takes the focus as it appears and is scrolled to before its editor
      // has been pulled in, which leaves the panel pushed sideways. It is put back.
      host.scrollLeft = 0
      pop.style.transform = ''
      const over = pop.getBoundingClientRect().right - (host.getBoundingClientRect().right - 12)
      if (over > 0) pop.style.transform = `translateX(${-over}px)`
      const below = pop.getBoundingClientRect().bottom - (host.getBoundingClientRect().bottom - 8)
      if (below > 0) host.scrollTop += below
    }
    place()
    const watch = new ResizeObserver(place)
    watch.observe(pop)
    return () => watch.disconnect()
  }, [])
  return <span className="rd-common-pop" data-wide={wide} ref={ref}>{children}</span>
}

/** Puts the caret in a field as it appears, without the panel jumping to it. */
function useFocus(on: boolean): RefObject<HTMLInputElement | null> {
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!on) return
    field.current?.focus({ preventScroll: true })
    field.current?.select()
  }, [])   // eslint-disable-line react-hooks/exhaustive-deps
  return field
}

/**
 * A word that is typed and has to make sense before it is kept: a time, a key, an address.
 * Kept on Enter and on leaving it, said to be wrong while it is, and dropped on Escape.
 */
function Typed({ value, placeholder, judge = () => null, onKeep, focus = true, blank = false }: {
  value: string
  placeholder: string
  /** Why this cannot be kept, or null when it can. */
  judge?: (text: string) => string | null
  onKeep: (text: string) => void
  focus?: boolean
  /** Whether it may be emptied: then nothing typed is kept as nothing. */
  blank?: boolean
}) {
  const [text, setText] = useState(value)
  const latest = useRef({ text, value, judge, onKeep, blank })
  latest.current = { text, value, judge, onKeep, blank }
  const dropped = useRef(false)
  const kept = useRef(value)
  const keep = (): void => {
    const now = latest.current
    const typed = now.text.trim()
    if (dropped.current || typed === now.value || typed === kept.current) return
    if (typed === '' ? !now.blank : now.judge(typed) !== null) return
    kept.current = typed
    now.onKeep(typed)
  }
  useEffect(() => {
    // Escape closes the word before this field hears of it. Seen here first, it drops what
    // was typed; closing any other way keeps it.
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape') dropped.current = true }
    window.addEventListener('keydown', key, true)
    return () => { window.removeEventListener('keydown', key, true); keep() }
  }, [])   // eslint-disable-line react-hooks/exhaustive-deps
  const field = useFocus(focus)
  const wrong = text.trim() === '' ? null : judge(text.trim())
  return (
    <>
      <input
        className="rd-common-typed" type="text" ref={field} value={text} placeholder={placeholder} spellCheck={false}
        onChange={e => setText(e.currentTarget.value)}
        onBlur={keep}
      />
      {wrong !== null && <span className="rd-common-say">{wrong}</span>}
    </>
  )
}

// ── A key ───────────────────────────────────────────────────────────────────

/** Takes the next key pressed. A key the app answers itself is refused, with the reason. */
function KeyCatch({ onKey }: { onKey: (key: string) => void }) {
  const cueLists = useStore(s => s.cueLists)
  const [said, setSaid] = useState<string | null>(null)
  const box = useRef<HTMLSpanElement>(null)
  const refuse = (key: string): string | null => {
    const taken = hotkeyConflict(key, { tileKeys: tileKeysOf(cueLists) })
    return taken === null ? null : `${taken}.`
  }
  const latest = useRef({ refuse, onKey })
  latest.current = { refuse, onKey }
  useEffect(() => {
    const el = box.current
    if (el === null) return
    el.focus()
    // Heard on the box itself, before the window's own keys: the press is taken here and
    // goes no further, so Space does not GO and F5 does not change rooms while a key is
    // being chosen. Tab still moves on, to the field where a key can be typed.
    const down = (e: KeyboardEvent): void => {
      if (e.code === 'Tab') return
      const pressed = hotkeyFromPress(e)
      if (pressed === null) return
      e.preventDefault()
      e.stopPropagation()
      if (e.repeat) return
      const no = latest.current.refuse(pressed)
      if (no === null) latest.current.onKey(pressed)
      else setSaid(no)
    }
    el.addEventListener('keydown', down)
    return () => el.removeEventListener('keydown', down)
  }, [])
  return (
    <Pop wide>
      <span className="rd-common-catch" ref={box} tabIndex={0} role="button" aria-label="Press the key now">Press the key now</span>
      {said !== null && <span className="rd-common-say">{said}</span>}
      <Typed
        value="" placeholder="or type it, like Shift+F7" focus={false}
        judge={text => {
          const key = normalizeHotkey(text)
          return key === null ? 'That is not a key a cue can answer.' : refuse(key)
        }}
        onKeep={text => { const key = normalizeHotkey(text); if (key !== null) onKey(key) }}
      />
    </Pop>
  )
}

function KeySaid({ trigger, says, change }: { trigger: Of<'hotkey'>; says: Says; change: (next: CueTrigger) => void }) {
  const cues = useStore(s => s.cues)
  const cueLists = useStore(s => s.cueLists)
  const others = cuesOnHotkey(cues, trigger.key, says.cue.id)
  // A show can carry a key that has since been given to a cart tile, or was written by hand.
  const taken = hotkeyConflict(trigger.key, { tileKeys: tileKeysOf(cueLists) })
  return (
    <>
      Also fires when {says.tok(`${trigger.id}:key`, formatShortcut(trigger.key),
        <KeyCatch onKey={key => { change({ ...trigger, key }); says.setOpen(null) }} />)} is pressed
      {others.length === 1 && <>, and so does cue{'\u00a0'}{others[0].number}</>}
      {others.length > 1 && <>, and so do {others.length} other cues</>}.
      {taken !== null && <span className="rd-common-trouble"> {taken}, so this does nothing.</span>}
    </>
  )
}

// ── A time of day ───────────────────────────────────────────────────────────

const DAYS: ReadonlyArray<{ day: number; label: string }> = [
  { day: 1, label: 'Mon' }, { day: 2, label: 'Tue' }, { day: 3, label: 'Wed' }, { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' }, { day: 6, label: 'Sat' }, { day: 0, label: 'Sun' }
]

function daysSaid(days: number[]): string {
  const on = new Set(days)
  if (on.size === 0 || on.size === 7) return 'every day'
  if (on.size === 5 && !on.has(0) && !on.has(6)) return 'on weekdays'
  if (on.size === 2 && on.has(0) && on.has(6)) return 'at weekends'
  return `on ${listed(DAYS.filter(entry => on.has(entry.day)).map(entry => entry.label))}`
}

const judgeClock = (text: string): string | null => clockSeconds(text) === null ? 'Write it as 19:30 or 19:30:15.' : null
const clockTime = (text: string): string => formatClockTime(clockSeconds(text) ?? 0)

function ClockSaid({ trigger, says, change }: { trigger: Of<'clock'>; says: Says; change: (next: CueTrigger) => void }) {
  const { tok } = says
  const toggle = (day: number): void => change({
    ...trigger,
    days: trigger.days.includes(day) ? trigger.days.filter(entry => entry !== day) : [...trigger.days, day].sort((a, b) => a - b)
  })
  const late = trigger.missed === 'fire'
  return (
    <>
      Also fires at {tok(`${trigger.id}:time`, trigger.time, (
        <Pop><Typed value={trigger.time} placeholder="19:30" judge={judgeClock} onKeep={text => change({ ...trigger, time: clockTime(text) })} /></Pop>
      ))}
      {' '}{tok(`${trigger.id}:days`, daysSaid(trigger.days), (
        <Pop>
          <span className="rd-pick">
            <button data-on={trigger.days.length === 0} onClick={() => change({ ...trigger, days: [] })}>every day</button>
          </span>
          <span className="rd-common-days" role="group" aria-label="Days">
            {DAYS.map(({ day, label }) => (
              <button key={day} aria-pressed={trigger.days.includes(day)} onClick={() => toggle(day)}>{label}</button>
            ))}
          </span>
        </Pop>
      ))}. If the show is not open at that moment, it {tok(`${trigger.id}:missed`, late ? `fires up to ${trigger.graceMinutes} min late` : 'is skipped', (
        <Pop wide>
          <span className="rd-pick">
            <button data-on={!late} onClick={() => change({ ...trigger, missed: 'skip', graceMinutes: 0 })}>is skipped</button>
            <button data-on={late} onClick={() => change({ ...trigger, missed: 'fire', graceMinutes: trigger.graceMinutes > 0 ? trigger.graceMinutes : 5 })}>fires late, if it is no more than</button>
            {late && (
              <Num value={trigger.graceMinutes} unit="min late" min={1} max={MAX_GRACE_MINUTES} step={1}
                onChange={value => change({ ...trigger, graceMinutes: Math.round(value) })} />
            )}
          </span>
        </Pop>
      ))}.
    </>
  )
}

// ── A message from other gear ───────────────────────────────────────────────

/** The trigger an incoming event would be, whichever kind it is, or null when it is none. */
function heardAs(event: ShowEvent): CueTrigger | null {
  return triggerFromEvent('eos', event) ?? triggerFromEvent('osc', event) ?? triggerFromEvent('msc', event) ?? triggerFromEvent('midi', event)
}

/**
 * Waits for the next message from a desk or a controller and hands it over as a trigger.
 * Only what arrives after it began counts: the last thing already heard is where it starts.
 */
function Listen({ onHeard, write }: { onHeard: (trigger: CueTrigger) => void; write: (what: 'osc' | 'eos' | 'midi' | 'msc' | 'timecode') => void }) {
  const showEvents = useStore(s => s.showEvents)
  const oscIn = useStore(s => s.showSettings.oscIn)
  const midiIn = useStore(s => s.showSettings.midiIn)
  const { receiver } = useTimecodeStatus()
  const openSetting = useNav(s => s.openSetting)
  const seen = useRef<ShowEvent | null>(null)
  const begun = useRef(false)
  useEffect(() => {
    const last = showEvents[showEvents.length - 1] ?? null
    if (!begun.current) { begun.current = true; seen.current = last; return }
    // The store trims the list from the front, so the place is kept by the event itself.
    const from = seen.current === null ? 0 : showEvents.indexOf(seen.current) + 1
    for (let i = from; i < showEvents.length; i++) {
      const trigger = heardAs(showEvents[i])
      if (trigger === null) continue
      seen.current = showEvents[i]
      onHeard(trigger)
      return
    }
    seen.current = last ?? seen.current
  }, [showEvents])   // eslint-disable-line react-hooks/exhaustive-deps

  const midiOn = midiIn.enabled
  const midiFrom = midiIn.portNames.length === 0 ? 'every MIDI input' : `MIDI from ${listed(midiIn.portNames)}`
  const hears = [oscIn.enabled ? `OSC on port ${oscIn.port}` : null, midiOn ? midiFrom : null].filter((entry): entry is string => entry !== null)
  return (
    <Pop wide>
      {hears.length > 0 && (
        <span className="rd-common-live"><i aria-hidden="true" /><span>Send it from the desk or controller now. Listening for {hears.join(' and ')}.</span></span>
      )}
      {!oscIn.enabled && (
        <span className="rd-common-note">OSC is not being listened for. <button className="rd-link" onClick={() => openSetting('remote')}>Turn it on</button></span>
      )}
      {!midiOn && (
        <span className="rd-common-note">MIDI is not being listened for. <button className="rd-link" onClick={() => openSetting('midi')}>Choose an input</button></span>
      )}
      <span className="rd-common-or">
        or write it
        <button onClick={() => write('osc')}>OSC</button>
        <button onClick={() => write('eos')}>ETC Eos</button>
        <button onClick={() => write('midi')}>MIDI</button>
        <button onClick={() => write('msc')}>Show control</button>
        <button onClick={() => write('timecode')}>Timecode</button>
      </span>
      {receiver.frames !== null && <TakeNow onTake={timecode => onHeard({ id: fresh(), kind: 'timecode', timecode })} />}
    </Pop>
  )
}

function OscSaid({ trigger, says, change }: { trigger: Of<'osc'>; says: Says; change: (next: CueTrigger) => void }) {
  return (
    <>
      Also fires when the OSC message {says.tok(`${trigger.id}:address`, trigger.address, (
        <Pop wide><Typed value={trigger.address} placeholder="/eos/cue/12/fire" onKeep={address => change({ ...trigger, address })} /></Pop>
      ))} arrives.
    </>
  )
}

function EosSaid({ trigger, says, change }: { trigger: Of<'eos'>; says: Says; change: (next: CueTrigger) => void }) {
  return (
    <>
      Also fires when ETC Eos runs cue {says.tok(`${trigger.id}:cue`, trigger.cueNumber || 'a number', (
        <Pop><Typed value={trigger.cueNumber} placeholder="12" onKeep={cueNumber => change({ ...trigger, cueNumber })} /></Pop>
      ))} in list {says.tok(`${trigger.id}:list`, trigger.cueList || '1', (
        <Pop><Typed blank value={trigger.cueList} placeholder="1" onKeep={cueList => change({ ...trigger, cueList: cueList || '1' })} /></Pop>
      ))}.
    </>
  )
}

const MIDI_KINDS: Array<{ value: TriggerMidiMessage['kind']; label: string }> = [
  { value: 'noteOn', label: 'a note' },
  { value: 'cc', label: 'a controller' },
  { value: 'programChange', label: 'a program change' }
]
const midiNumber = (message: TriggerMidiMessage): number =>
  message.kind === 'cc' ? message.controller : message.kind === 'programChange' ? message.program : message.note
const midiMessage = (kind: TriggerMidiMessage['kind'], channel: number, value: number): TriggerMidiMessage =>
  kind === 'cc' ? { kind, channel, controller: value } : kind === 'programChange' ? { kind, channel, program: value } : { kind: 'noteOn', channel, note: value }
const midiSaid = (message: TriggerMidiMessage): string =>
  message.kind === 'cc' ? `controller ${message.controller}` : message.kind === 'programChange' ? `program ${message.program}` : `note ${message.note}`
const within = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, Math.round(value)))

/** The MIDI inputs this machine has, to choose where a message comes from. */
function Inputs({ value, onChange, address = false }: { value: string; onChange: (name: string) => void; address?: boolean }) {
  const [ports, setPorts] = useState<string[] | null>(null)
  useEffect(() => {
    let live = true
    window.cuerunner.midi.listInputPorts().then(names => { if (live) setPorts(names) }, () => { if (live) setPorts([]) })
    return () => { live = false }
  }, [])
  const names = ports === null ? [] : value !== '' && !ports.includes(value) ? [value, ...ports] : ports
  return (
    <Pop wide={address}>
      <span className="rd-pick rd-pick-list">
        {ports !== null && names.length === 0 && <em>No MIDI input is plugged in</em>}
        {names.map(name => <button key={name} data-on={name === value} onClick={() => onChange(name)}>{name}</button>)}
      </span>
      {address && (
        // A desk that sends show control over the network is named by its address.
        <Typed value="" placeholder="or its address, like 10.0.0.5:6000" focus={false} onKeep={onChange} />
      )}
    </Pop>
  )
}

const from = (device: string): ReactNode => device === '' ? <span className="rd-common-need">choose where from</span> : device

function MidiSaid({ trigger, says, change }: { trigger: Of<'midi'>; says: Says; change: (next: CueTrigger) => void }) {
  const { tok, setOpen } = says
  const { message } = trigger
  const number = midiNumber(message)
  // A show saved while a release could be chosen can carry one. Nothing answers it.
  const release = (message.kind as string) === 'noteOff'
  return (
    <>
      Also fires when {tok(`${trigger.id}:what`, release ? `note ${number} let go` : midiSaid(message), (
        <Pop>
          <span className="rd-pick">
            {MIDI_KINDS.map(kind => (
              <button key={kind.value} data-on={!release && kind.value === message.kind}
                onClick={() => change({ ...trigger, message: midiMessage(kind.value, message.channel, number) })}>{kind.label}</button>
            ))}
            <Num value={number} unit="" min={0} max={127} step={1}
              onChange={value => change({ ...trigger, message: midiMessage(release ? 'noteOn' : message.kind, message.channel, within(value, 0, 127)) })} />
          </span>
        </Pop>
      ))} arrives on channel {tok(`${trigger.id}:channel`, message.channel, (
        <Pop>
          <Num value={message.channel} unit="" min={1} max={16} step={1}
            onChange={value => change({ ...trigger, message: { ...message, channel: within(value, 1, 16) } })} />
        </Pop>
      ))} from {tok(`${trigger.id}:from`, from(trigger.device),
        <Inputs value={trigger.device} onChange={device => { change({ ...trigger, device }); setOpen(null) }} />)}.
      {release && <span className="rd-common-trouble"> A note being let go never fires a cue.</span>}
    </>
  )
}

const MSC_COMMAND_PICK = MSC_COMMANDS.map(value => ({ value, label: MSC_COMMAND_NAME[value] }))
const MSC_FORMAT_PICK = MSC_FORMATS.map(value => ({ value, label: MSC_FORMAT_NAME[value].toLowerCase() }))

function MscSaid({ trigger, says, change }: { trigger: Of<'msc'>; says: Says; change: (next: CueTrigger) => void }) {
  const { tok, setOpen } = says
  const named = trigger.cueNumber !== '' || trigger.cueList !== ''
  return (
    <>
      Also fires when {tok(`${trigger.id}:from`, from(trigger.device),
        <Inputs address value={trigger.device} onChange={device => { change({ ...trigger, device }); setOpen(null) }} />)}
      {' '}sends the show control command {tok(`${trigger.id}:command`, MSC_COMMAND_NAME[trigger.command], (
        <Pop><Pick<MscCommand> value={trigger.command} options={MSC_COMMAND_PICK} onChange={command => { change({ ...trigger, command }); setOpen(null) }} /></Pop>
      ))} for {tok(`${trigger.id}:format`, MSC_FORMAT_NAME[trigger.format].toLowerCase(), (
        <Pop><Pick<MscFormat> value={trigger.format} options={MSC_FORMAT_PICK} onChange={format => { change({ ...trigger, format }); setOpen(null) }} /></Pop>
      ))} to device {tok(`${trigger.id}:id`, trigger.deviceId, (
        <Pop>
          <Num value={trigger.deviceId} unit="" min={0} max={127} step={1} onChange={value => change({ ...trigger, deviceId: within(value, 0, 127) })} />
          <span className="rd-common-note">127 is every device.</span>
        </Pop>
      ))}, naming {tok(`${trigger.id}:cue`, trigger.cueNumber === '' ? 'no cue' : `cue ${trigger.cueNumber}`, (
        <Pop wide>
          <Typed blank value={trigger.cueNumber} placeholder="The cue number it names" onKeep={cueNumber => change({ ...trigger, cueNumber })} />
          <span className="rd-common-note">Every part has to match what the desk sends. Left empty, this answers a command that names no cue.</span>
        </Pop>
      ))}
      {named && <> in {tok(`${trigger.id}:list`, trigger.cueList === '' ? 'no list' : `list ${trigger.cueList}`, (
        <Pop wide><Typed blank value={trigger.cueList} placeholder="The list it names" onKeep={cueList => change({ ...trigger, cueList })} /></Pop>
      ))}</>}.
    </>
  )
}

// ── A frame of the timecode ─────────────────────────────────────────────────

/** The frame the incoming clock is on, taken as it runs: play to the moment, press this. */
function TakeNow({ onTake }: { onTake: (timecode: string) => void }) {
  return (
    <button className="rd-btn" onClick={() => {
      const now = timecodeStatus().receiver
      const frames = positionAt(now, Date.now())
      if (frames !== null) onTake(formatFrames(Math.floor(frames), now.rate))
    }}>Take the timecode as it is now</button>
  )
}

function TimecodeEdit({ value, onKeep }: { value: string; onKeep: (timecode: string) => void }) {
  const { receiver } = useTimecodeStatus()
  const openSetting = useNav(s => s.openSetting)
  const rate = receiver.rate
  return (
    <Pop wide>
      <Typed
        value={value} placeholder="01:00:10:00, or 3610s"
        judge={text => parseTriggerText(text, rate) === null ? `That is not a frame at ${rateInfo(rate).label}, the rate the timecode is read at.` : null}
        onKeep={text => { const parsed = parseTriggerText(text, rate); if (parsed !== null) onKeep(formatTimecode(parsed, rate)) }}
      />
      {receiver.frames !== null
        ? <TakeNow onTake={onKeep} />
        : receiver.source === 'none'
          ? <span className="rd-common-note">No timecode is coming in. <button className="rd-link" onClick={() => openSetting('timecode')}>Set it up</button></span>
          : <span className="rd-common-note">Waiting for the timecode to start.</span>}
    </Pop>
  )
}

function TimecodeSaid({ trigger, says, change }: { trigger: Of<'timecode'>; says: Says; change: (next: CueTrigger) => void }) {
  return (
    <>
      Also fires when the timecode reaches {says.tok(`${trigger.id}:at`, trigger.timecode,
        <TimecodeEdit value={trigger.timecode} onKeep={timecode => { change({ ...trigger, timecode }); says.setOpen(null) }} />)}.
    </>
  )
}

// ── Any of them ─────────────────────────────────────────────────────────────

/** One way the cue is fired besides GO, as a sentence whose words change it. */
export function TriggerSaid({ trigger, says, change }: { trigger: CueTrigger; says: Says; change: (next: CueTrigger) => void }) {
  switch (trigger.kind) {
    case 'hotkey': return <KeySaid trigger={trigger} says={says} change={change} />
    case 'clock': return <ClockSaid trigger={trigger} says={says} change={change} />
    case 'osc': return <OscSaid trigger={trigger} says={says} change={change} />
    case 'eos': return <EosSaid trigger={trigger} says={says} change={change} />
    case 'midi': return <MidiSaid trigger={trigger} says={says} change={change} />
    case 'msc': return <MscSaid trigger={trigger} says={says} change={change} />
    case 'timecode': return <TimecodeSaid trigger={trigger} says={says} change={change} />
  }
}

/** How a trigger is named on its remove button. */
export function triggerName(trigger: CueTrigger): string {
  switch (trigger.kind) {
    case 'hotkey': return `the key ${formatShortcut(trigger.key)}`
    case 'clock': return `the time ${trigger.time}`
    case 'osc': return `the OSC message ${trigger.address}`
    case 'eos': return `ETC Eos cue ${trigger.cueList || '1'}/${trigger.cueNumber}`
    case 'midi': return `the MIDI ${midiSaid(trigger.message)}`
    case 'msc': return `the show control command ${MSC_COMMAND_NAME[trigger.command]}`
    case 'timecode': return `the timecode ${trigger.timecode}`
  }
}

/**
 * A way of firing that is being added: the sentence it will be, with its one word open and
 * waiting for a value. `add` writes the trigger; `open` is given the word to leave open
 * after it, or null.
 */
export function NewTrigger({ draft, says, add }: { draft: Draft; says: Says; add: (trigger: CueTrigger, open?: string) => void }) {
  const { tok, setOpen } = says
  const id = draftId(draft)
  if (draft === 'key') {
    return <>Also fires when {tok(id, 'a key', <KeyCatch onKey={key => add({ id: fresh(), kind: 'hotkey', key })} />)} is pressed.</>
  }
  if (draft === 'clock') {
    return (
      <>Also fires at {tok(id, 'a time', (
        <Pop>
          <Typed value="" placeholder="19:30" judge={judgeClock}
            onKeep={text => add({ id: fresh(), kind: 'clock', time: clockTime(text), days: [], missed: 'skip', graceMinutes: 0 })} />
        </Pop>
      ))} every day.</>
    )
  }
  if (draft === 'osc') {
    return (
      <>Also fires when the OSC message {tok(id, 'an address', (
        <Pop wide><Typed value="" placeholder="/eos/cue/12/fire" onKeep={address => add({ id: fresh(), kind: 'osc', address })} /></Pop>
      ))} arrives.</>
    )
  }
  if (draft === 'timecode') {
    return <>Also fires when the timecode reaches {tok(id, 'a frame', <TimecodeEdit value="" onKeep={timecode => add({ id: fresh(), kind: 'timecode', timecode })} />)}.</>
  }
  // A MIDI message or a show control command has too many parts to type into one field: it
  // is written with what a desk most often sends, and its words are there to be changed.
  const write = (what: 'osc' | 'eos' | 'midi' | 'msc' | 'timecode'): void => {
    if (what === 'osc' || what === 'timecode') { setOpen(draftId(what)); return }
    if (what === 'eos') {
      const trigger: CueTrigger = { id: fresh(), kind: 'eos', cueList: '1', cueNumber: '1' }
      add(trigger, `${trigger.id}:cue`)
      return
    }
    const chosen = useStore.getState().showSettings.midiIn.portNames[0]
    window.cuerunner.midi.listInputPorts().catch(() => [] as string[]).then(ports => {
      const device = chosen ?? ports[0] ?? ''
      const trigger: CueTrigger = what === 'midi'
        ? { id: fresh(), kind: 'midi', device, message: { kind: 'noteOn', channel: 1, note: 60 } }
        : { id: fresh(), kind: 'msc', device, deviceId: 127, format: 'all', command: 'go', cueNumber: '', cueList: '' }
      add(trigger, `${trigger.id}:${what === 'midi' ? 'what' : 'command'}`)
    })
  }
  return <>Also fires when {tok(id, 'a message', <Listen onHeard={trigger => add(trigger)} write={write} />)} arrives.</>
}
