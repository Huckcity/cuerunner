import type { ReactNode } from 'react'
import { useStore } from '../../store'
import type { MidiCue, MidiMessageKind, MscCommand, MscCue, MscFormat } from '../../../../shared/cue'
import { MSC_ALL_CALL, MSC_COMMANDS, MSC_FORMATS } from '../../utils/msc'
import { MSC_DEFAULTS } from '../../utils/cueDefaults'
import { sendMsc } from '../../engine/showControl'
import { Num, Pick, Text, useWords } from '../words'
import { Adder, Line, Lines } from './parts'
import type { SentenceProps } from './kit'
import { Chan, Drop, inParagraph, PortGone, PortPick, SendNow, Unset, usePortGone, usePortWord, useShown, Warn, type Tok } from './sends-kit'

// MIDI messages, and MIDI show control: what a desk or a console is told over a MIDI cable.

type Kind = MidiMessageKind['kind']

/** The kinds of message, as a manual lists them and as the sentence says them. */
const KINDS: Array<{ value: Kind; label: string; word: string }> = [
  { value: 'noteOn', label: 'Note on', word: 'note' },
  { value: 'noteOff', label: 'Note off', word: 'note off' },
  { value: 'cc', label: 'Control change (CC)', word: 'control change' },
  { value: 'programChange', label: 'Program change', word: 'program change' },
  { value: 'sysex', label: 'SysEx bytes', word: 'SysEx' }
]

/** A SysEx body as it is typed: hex, two digits a byte. */
const hex = (data: number[] | undefined): string => (data ?? []).map(byte => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ')
const parseHex = (text: string): number[] =>
  text.split(/\s+/).map(part => (/^[0-9a-f]{1,2}$/i.test(part) ? parseInt(part, 16) : null)).filter((byte): byte is number => byte !== null)

/**
 * The message as another kind. Its numbers come with it where the new kind has a place for
 * them, so changing "note" to "note off" keeps the note, and a whole message is always written.
 */
function asKind(message: MidiMessageKind | undefined, kind: Kind): MidiMessageKind {
  const channel = message !== undefined && 'channel' in message ? message.channel ?? 1 : 1
  const first = message === undefined ? undefined : 'note' in message ? message.note : 'controller' in message ? message.controller : 'program' in message ? message.program : undefined
  const second = message === undefined ? undefined : 'velocity' in message ? message.velocity : 'value' in message ? message.value : undefined
  switch (kind) {
    case 'noteOn': return { kind, channel, note: first ?? 60, velocity: second ?? 127 }
    case 'noteOff': return { kind, channel, note: first ?? 60, velocity: second ?? 0 }
    case 'cc': return { kind, channel, controller: first ?? 0, value: second ?? 127 }
    case 'programChange': return { kind, channel, program: first ?? 0 }
    case 'sysex': return { kind, data: message?.kind === 'sysex' ? message.data : [] }
  }
}

interface MessageWords {
  tok: Tok
  close: () => void
  /** A prefix for the words' ids: one message's words must not open another's. */
  id: string
  message: MidiMessageKind
  change: (next: MidiMessageKind) => void
  /** Takes the message out, where that is offered from its first word. */
  remove?: () => void
}

/** One message, said the way a MIDI chart lists it: what, which number, on which channel, how hard. */
function messageWords({ tok, close, id, message, change, remove }: MessageWords): ReactNode {
  const kind = tok(`${id}-kind`, KINDS.find(entry => entry.value === message.kind)?.word, (
    <span className="rd-pick">
      {KINDS.map(entry => (
        <button key={entry.value} data-on={entry.value === message.kind} onClick={() => { change(asKind(message, entry.value)); close() }}>{entry.label}</button>
      ))}
      {remove !== undefined && <button className="rd-sends-out" onClick={() => { close(); remove() }}>Take this message out</button>}
    </span>
  ))
  const byte = (part: string, value: number, unit: string, write: (value: number) => void): ReactNode =>
    // `?? 0`: an older show's message whose kind changed can lack the new kind's numbers.
    tok(`${id}-${part}`, value ?? 0, <Num value={value ?? 0} unit={unit} min={0} max={127} step={1} onChange={next => write(Math.round(next))} />)
  const channel = (value: number, write: (channel: number) => void): ReactNode =>
    <>on channel {tok(`${id}-ch`, value ?? 1, <Chan value={value ?? 1} onChange={write} onPick={next => { write(next); close() }} />)}</>
  switch (message.kind) {
    case 'noteOn':
    case 'noteOff':
      return <>
        {kind} {byte('a', message.note, 'note number', note => change({ ...message, note }))}
        {' '}{channel(message.channel, next => change({ ...message, channel: next }))}
        {' '}at {byte('b', message.velocity, 'velocity', velocity => change({ ...message, velocity }))}
      </>
    case 'cc':
      return <>
        {kind} {byte('a', message.controller, 'controller number', controller => change({ ...message, controller }))}
        {' '}{channel(message.channel, next => change({ ...message, channel: next }))}
        {' '}at {byte('b', message.value, 'value', value => change({ ...message, value }))}
      </>
    case 'programChange':
      return <>
        {kind} {byte('a', message.program, 'program number', program => change({ ...message, program }))}
        {' '}{channel(message.channel, next => change({ ...message, channel: next }))}
      </>
    case 'sysex':
      return <>
        {kind} {tok(`${id}-bytes`, message.data.length === 0 ? <Unset>bytes to type</Unset> : hex(message.data),
          <Text value={hex(message.data)} placeholder="F0 41 10 42 12 … F7" onChange={text => change({ kind: 'sysex', data: parseHex(text) })} />)}
      </>
  }
}

/** What writes a MIDI cue's messages. */
function useMessages(cue: MidiCue): { change: (index: number, next: MidiMessageKind) => void; remove: (index: number) => void; add: () => void } {
  const update = useStore(s => s.updateCue)
  const write = (messages: MidiMessageKind[]): void => update(cue.id, { messages } as Partial<MidiCue>)
  return {
    change: (index, next) => write(cue.messages.map((message, at) => (at === index ? next : message))),
    remove: index => write(cue.messages.filter((_, at) => at !== index)),
    // The next message is nearly always for the same channel as the last.
    add: () => {
      const last = cue.messages[cue.messages.length - 1]
      write([...cue.messages, { kind: 'noteOn', channel: last !== undefined && 'channel' in last ? last.channel : 1, note: 60, velocity: 127 }])
    }
  }
}

export function MidiSentence({ cue, kit }: SentenceProps<MidiCue>) {
  const { set, tok, setOpen, wait, lead, then, more, delayClause, className } = kit
  const { change, remove } = useMessages(cue)
  const showPort = useStore(s => s.midiSettings.outputPortName)
  const port = usePortWord(cue.portName)
  const first = cue.messages[0]
  const others = cue.messages.length - 1
  const close = (): void => setOpen(null)
  return (
    <>
      <p className={className}>
        {wait}{lead('Send')}{' '}
        {first === undefined
          ? tok('m0-kind', <Unset>a message to choose</Unset>, (
            <span className="rd-pick">
              {KINDS.map(entry => (
                <button key={entry.value} onClick={() => { set({ messages: [asKind(undefined, entry.value)] }); close() }}>{entry.label}</button>
              ))}
            </span>
          ))
          : messageWords({ tok, close, id: 'm0', message: first, change: next => change(0, next), remove: others > 0 ? () => remove(0) : undefined })}
        {inParagraph(kit) && others > 0 && <> and {others} more</>}
        {' '}to {tok('port', port, <PortPick value={cue.portName} onChange={portName => { set({ portName }); close() }} />)}.{then}{more([delayClause])}
      </p>
      {!inParagraph(kit) && (
        <SendNow
          key={cue.id}
          blocked={cue.messages.length === 0 ? 'Choose a message first' : null}
          // The port the cue would use: its own, or the show's when it names none.
          send={() => window.cuerunner.midi.send({ portName: cue.portName || showPort, messages: cue.messages })}
        />
      )}
    </>
  )
}

/** The messages after the first, each a sentence of its own, and how the last run went. */
export function MidiDetails({ cue }: { cue: MidiCue }) {
  const { tok, setOpen } = useWords(cue.id)
  const { change, remove, add } = useMessages(cue)
  const rest = cue.messages.slice(1)
  const gone = usePortGone(cue.portName)
  return (
    <>
      {(rest.length > 0 || gone !== null) && (
        <Lines>
          {gone !== null && <PortGone port={gone} />}
          {rest.map((message, at) => (
            <Line key={at}>
              <Drop what="this message" onPress={() => remove(at + 1)} />
              Also {messageWords({ tok, close: () => setOpen(null), id: `m${at + 1}`, message, change: next => change(at + 1, next) })}.
            </Line>
          ))}
        </Lines>
      )}
      {cue.messages.length > 0 && <Adder offers={[{ id: 'message', label: 'Another message', present: false, add }]} />}
    </>
  )
}

// ── Show control ─────────────────────────────────────────────────────────────

/** The commands as a console's own panel prints them. */
const COMMAND_WORD: Record<MscCommand, string> = { go: 'GO', stop: 'STOP', resume: 'RESUME', load: 'LOAD', reset: 'RESET' }
const COMMAND_OPTIONS = MSC_COMMANDS.map(command => ({ value: command, label: COMMAND_WORD[command] }))

/** The kind of gear a command is for: a console acts only on its own kind, or on "everything". */
const FORMAT_WORD: Record<MscFormat, string> = {
  lighting: 'lighting', sound: 'sound', machinery: 'machinery', video: 'video', projection: 'projection', all: 'every kind of'
}
const FORMAT_OPTIONS = MSC_FORMATS.map(format => ({ value: format, label: format === 'all' ? 'every kind of gear' : `${FORMAT_WORD[format]} gear` }))

/** Why the show's desk cannot carry this cue, or null when it can. */
function useDeskProblem(): string | null {
  const kind = useStore(s => s.showSettings.desk.kind)
  if (kind === 'none') return 'This show has no desk set up'
  if (kind === 'osc') return 'This show’s desk takes OSC, which cannot carry this'
  return null
}

export function MscSentence({ cue, kit }: SentenceProps<MscCue>) {
  const { set, tok, open, setOpen, wait, lead, then, more, delayClause, className } = kit
  const deskProblem = useDeskProblem()
  const port = usePortWord(cue.portName)
  const close = (): void => setOpen(null)
  // A RESET names no cue: the command carries none, so the words for one are not offered.
  const namesACue = cue.command !== 'reset'
  const hasList = namesACue && (cue.cueList !== '' || open === 'list')
  const who = cue.destination === 'desk'
    ? deskProblem === null ? 'the show’s desk' : <Unset>the show’s desk</Unset>
    : <>the desk on {port}</>
  return (
    <>
      <p className={className}>
        {wait}{lead('Tell')} {tok('who', who, (
          <PortPick
            value={cue.destination === 'port' ? cue.portName : null}
            onChange={portName => { set({ destination: 'port', portName }); close() }}
            before={(
              <button data-on={cue.destination === 'desk'} onClick={() => { set({ destination: 'desk' }); close() }}>
                The show’s desk<small>{deskProblem === null ? 'on the connection the mics use' : deskProblem}</small>
              </button>
            )}
          />
        ))} to {tok('command', COMMAND_WORD[cue.command],
          <Pick value={cue.command} options={COMMAND_OPTIONS} onChange={command => { set({ command }); close() }} />)}
        {namesACue && <>
          {' '}{cue.cueNumber !== '' && 'cue '}{tok('cue', cue.cueNumber === '' ? 'its next cue' : cue.cueNumber,
            <Text value={cue.cueNumber} placeholder="Empty is its next cue" onChange={cueNumber => set({ cueNumber })} />)}
          {hasList && <> in list {tok('list', cue.cueList === '' ? 'to type' : cue.cueList,
            <Text value={cue.cueList} placeholder="Its cue list" onChange={cueList => set({ cueList })} />)}</>}
        </>}
        .{then}{more([delayClause, ...(namesACue ? [{ id: 'list', label: 'A cue list on that desk', present: hasList }] : [])])}
      </p>
      {!inParagraph(kit) && <SendNow key={cue.id} send={() => sendMsc(cue)} />}
    </>
  )
}

/** Who a show control command is addressed to, when that is not everyone, and how the last one went. */
export function MscDetails({ cue }: { cue: MscCue }) {
  const update = useStore(s => s.updateCue)
  const set = (patch: Partial<MscCue>): void => update(cue.id, patch)
  const { tok, setOpen } = useWords(cue.id)
  const shown = useShown(cue.id)
  const deskProblem = useDeskProblem()
  const addressed = cue.format !== MSC_DEFAULTS.format || cue.deviceId !== MSC_DEFAULTS.deviceId || shown.has('who')
  const lost = cue.destination === 'desk' && deskProblem !== null
  const port = usePortGone(cue.portName)
  const gone = cue.destination === 'port' ? port : null
  return (
    <>
      {(addressed || lost || gone !== null) && (
        <Lines>
          {lost && <Line><Warn>{deskProblem}. Choose a MIDI port for it.</Warn></Line>}
          {gone !== null && <PortGone port={gone} />}
          {addressed && (
            <Line>
              <Drop what="the address" onPress={() => { shown.hide('who'); set({ format: MSC_DEFAULTS.format, deviceId: MSC_DEFAULTS.deviceId }) }} />
              It is addressed to {tok('format', FORMAT_WORD[cue.format],
                <Pick value={cue.format} options={FORMAT_OPTIONS} onChange={format => { set({ format }); setOpen(null) }} />)} gear
              {' '}with device ID {tok('device', cue.deviceId === MSC_ALL_CALL ? `${MSC_ALL_CALL}, which is everyone` : cue.deviceId, (
                <span className="rd-pick">
                  <Num value={cue.deviceId} unit="device ID" min={0} max={127} step={1} onChange={deviceId => set({ deviceId: Math.round(deviceId) })} />
                  <button data-on={cue.deviceId === MSC_ALL_CALL} onClick={() => { set({ deviceId: MSC_ALL_CALL }); setOpen(null) }}>Everyone ({MSC_ALL_CALL})</button>
                </span>
              ))}.
            </Line>
          )}
        </Lines>
      )}
      <Adder offers={[{ id: 'who', label: 'Address one desk', present: addressed, add: () => { shown.show('who'); setOpen('device') } }]} />
    </>
  )
}
