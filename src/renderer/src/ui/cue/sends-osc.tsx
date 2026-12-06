import type { ReactNode } from 'react'
import { useStore } from '../../store'
import type { Cue, OscArg, OscArgType, OscCue, OscMessage, OscPatch } from '../../../../shared/cue'
import { oscDestination, oscMessages, oscMessagesPatch } from '../../../../shared/cueTargets'
import { OSC_DEFAULTS } from '../../utils/cueDefaults'
import { Ico } from '../icons'
import { Text, useWords } from '../words'
import { Adder, Line, Lines } from './parts'
import type { SentenceProps } from './kit'
import { Drop, inParagraph, plus, SendNow, Unset, useFocus, type Tok } from './sends-kit'
import { useNav } from '../nav'

// OSC: an address, the values that go with it, and where it is sent. A cue can send several.

/** The kinds a value can be, as an OSC chart names them. */
const ARG_TYPES: Array<{ value: OscArgType; label: string; title: string }> = [
  { value: 'i', label: 'int', title: 'A whole number (OSC int)' },
  { value: 'f', label: 'float', title: 'A number with a decimal point (OSC float)' },
  { value: 's', label: 'text', title: 'Text (OSC string)' },
  { value: 'T', label: 'true', title: 'True' },
  { value: 'F', label: 'false', title: 'False' }
]

/** A value as the sentence writes it, so its kind can be read off it: 1, 1.0, “go”, true. */
function argWord(arg: OscArg): string {
  if (arg.type === 'T') return 'true'
  if (arg.type === 'F') return 'false'
  if (arg.type === 's') return `“${String(arg.value)}”`
  const value = Number(arg.value)
  if (!Number.isFinite(value)) return '0'
  return arg.type === 'f' && Number.isInteger(value) ? value.toFixed(1) : String(value)
}

/**
 * The value as another kind. A number stays the number it was between int and float; anything
 * else starts from that kind's nothing, so the kind the word says is the kind that is sent.
 */
function asType(arg: OscArg, type: OscArgType): OscArg {
  if (type === arg.type) return arg
  if (type === 's') return { type, value: arg.type === 'i' || arg.type === 'f' ? String(arg.value) : '' }
  if (type === 'T' || type === 'F') return { type, value: 0 }
  const number = arg.type === 'T' || arg.type === 'F' ? 0 : Number(arg.value)
  const kept = Number.isFinite(number) ? number : 0
  return { type, value: type === 'i' ? Math.round(kept) : kept }
}

function ArgEdit({ arg, onChange, onRemove }: { arg: OscArg; onChange: (next: OscArg) => void; onRemove: () => void }) {
  const numeric = arg.type === 'i' || arg.type === 'f'
  const field = useFocus()
  return (
    <span className="rd-sends-arg">
      <span className="rd-sends-seg" role="group" aria-label="Kind of value">
        {ARG_TYPES.map(entry => (
          <button key={entry.value} data-on={entry.value === arg.type} title={entry.title} onClick={() => onChange(asType(arg, entry.value))}>{entry.label}</button>
        ))}
      </span>
      {numeric && (
        <span className="rd-num-edit">
          <input
            type="number" ref={field} step={arg.type === 'i' ? 1 : 'any'} value={Number(arg.value)} aria-label="Value"
            onChange={e => { const next = Number(e.currentTarget.value); if (Number.isFinite(next)) onChange({ type: arg.type, value: arg.type === 'i' ? Math.round(next) : next }) }}
          />
        </span>
      )}
      {arg.type === 's' && (
        <span className="rd-num-edit rd-text-edit">
          <input type="text" ref={field} value={String(arg.value)} aria-label="Value" spellCheck={false} onChange={e => onChange({ type: 's', value: e.currentTarget.value })} />
        </span>
      )}
      <span className="rd-pick"><button className="rd-sends-out" onClick={onRemove}>Take this value out</button></span>
    </span>
  )
}

const ownAddress = (message: OscMessage): string => (message.host === '' ? '' : `${message.host}:${message.port}`)

/** "desk.local:8000" as a host and a port; a host alone keeps the port the message had. */
function parseAddress(text: string, port: number): { host: string; port: number } {
  const match = /^(.*?)(?::(\d{1,5}))?$/.exec(text.trim())
  const typed = match?.[2] === undefined ? NaN : Number(match[2])
  return { host: match?.[1] ?? text.trim(), port: typed >= 1 && typed <= 65535 ? typed : port }
}

/** The places this show's other OSC messages go, so a second cue does not retype the first's. */
function addressesIn(cues: readonly Cue[]): string[] {
  const seen = new Set<string>()
  for (const cue of cues) {
    if (cue.type !== 'osc') continue
    for (const message of oscMessages(cue)) if (message.patchId === '' && message.host !== '') seen.add(ownAddress(message))
  }
  return [...seen]
}

/** Where a message goes: one of the show's named places, an address another cue uses, or one typed here. */
function DestinationPick({ message, patches, addresses, onChange }: { message: OscMessage; patches: readonly OscPatch[]; addresses: string[]; onChange: (patch: Partial<OscMessage>, done: boolean) => void }) {
  const own = message.patchId === ''
  const gone = !own && !patches.some(patch => patch.id === message.patchId)
  const field = useFocus(own)
  return (
    <span className="rd-pick rd-pick-list rd-sends-list">
      {gone && <button data-on="true"><Ico name="warn" />A place that is no longer in this show</button>}
      {patches.map(patch => (
        <button key={patch.id} data-on={patch.id === message.patchId} onClick={() => onChange({ patchId: patch.id }, true)}>
          {patch.name || 'Untitled'}<small>{patch.host}:{patch.port}</small>
        </button>
      ))}
      {addresses.filter(address => !own || address !== ownAddress(message)).map(address => (
        <button key={address} onClick={() => onChange({ patchId: '', ...parseAddress(address, message.port) }, true)}>{address}</button>
      ))}
      <input
        type="text" ref={field} defaultValue={own ? ownAddress(message) : ''} placeholder="192.168.1.20:8000" aria-label="Address and port" spellCheck={false}
        onBlur={e => {
          const typed = e.currentTarget.value.trim()
          if (typed !== '' && (!own || typed !== ownAddress(message))) onChange({ patchId: '', ...parseAddress(typed, message.port || OSC_DEFAULTS.port) }, false)
        }}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
      />
      {/* A place given a name is kept with the show's other connections, and listed here by that name. */}
      <button className="rd-sends-name" onClick={() => useNav.getState().openSetting('remote')}>Give a place a name, in Settings</button>
    </span>
  )
}

interface MessageWords {
  tok: Tok
  setOpen: (id: string | null) => void
  /** A prefix for the words' ids: one message's words must not open another's. */
  id: string
  message: OscMessage
  patches: readonly OscPatch[]
  addresses: string[]
  change: (patch: Partial<OscMessage>) => void
  /** Takes the message out, where that is offered from its address. */
  remove?: () => void
}

/** One message as its chart writes it: the address, the values with it, and where it goes. */
function messageWords({ tok, setOpen, id, message, patches, addresses, change, remove }: MessageWords): ReactNode {
  const destination = oscDestination(message, patches)
  const where = 'error' in destination ? <Unset>a place that is gone</Unset>
    : destination.via !== null ? destination.via || 'an untitled place'
    : message.host === '' ? <Unset>an address to type</Unset> : ownAddress(message)
  const setArg = (at: number, next: OscArg): void => change({ args: message.args.map((arg, index) => (index === at ? next : arg)) })
  return (
    <>
      {tok(`${id}-address`, message.address.trim() === '' ? <Unset>an address to type</Unset> : message.address, (
        <span className="rd-pick">
          <Text value={message.address} placeholder="/cue/3/go" onChange={address => change({ address })} />
          {remove !== undefined && <button className="rd-sends-out" onClick={() => { setOpen(null); remove() }}>Take this message out</button>}
        </span>
      ))}
      {message.args.length > 0 && <> with {message.args.map((arg, at) => (
        <span key={at}>
          {at > 0 && (at === message.args.length - 1 ? ' and ' : ', ')}
          {tok(`${id}-arg${at}`, argWord(arg), (
            <ArgEdit arg={arg} onChange={next => setArg(at, next)} onRemove={() => { setOpen(null); change({ args: message.args.filter((_, index) => index !== at) }) }} />
          ))}
        </span>
      ))}</>}
      {' '}to {tok(`${id}-to`, where, (
        <DestinationPick message={message} patches={patches} addresses={addresses} onChange={(patch, done) => { change(patch); if (done) setOpen(null) }} />
      ))}
    </>
  )
}

/** What writes an OSC cue's messages. A cue saved with one message in its own fields is rewritten as a list on its first change. */
function useMessages(cue: OscCue): { messages: OscMessage[]; change: (index: number, patch: Partial<OscMessage>) => void; remove: (index: number) => void; add: () => void } {
  const update = useStore(s => s.updateCue)
  const messages = oscMessages(cue)
  const write = (next: OscMessage[]): void => update(cue.id, oscMessagesPatch(next))
  return {
    messages,
    change: (index, patch) => write(messages.map((message, at) => (at === index ? { ...message, ...patch } : message))),
    remove: index => write(messages.filter((_, at) => at !== index)),
    // A new message goes where the last one went: the second is usually the next command to the same desk.
    add: () => {
      const last = messages[messages.length - 1]
      write([...messages, { patchId: last?.patchId ?? '', host: last?.host ?? OSC_DEFAULTS.host, port: last?.port ?? OSC_DEFAULTS.port, address: '', args: [] }])
    }
  }
}

/** Adds a value to a message and opens it. A new value is a float, which is what most desks expect. */
const newArg: OscArg = { type: 'f', value: 0 }

export function OscSentence({ cue, cues, kit }: SentenceProps<OscCue>) {
  const { tok, setOpen, wait, lead, then, delayClause, className } = kit
  const patches = useStore(s => s.oscPatches)
  const { messages, change, remove, add } = useMessages(cue)
  const first = messages[0]
  const others = messages.length - 1
  const unsendable = messages.find(message => message.address.trim() === '' || 'error' in oscDestination(message, patches) || (message.patchId === '' && message.host === ''))
  const send = async (): Promise<{ ok: boolean; error?: string }> => {
    // The same order GO sends them in; the first that does not leave is the answer.
    for (const message of messages) {
      const destination = oscDestination(message, patches)
      if ('error' in destination) return { ok: false, error: destination.error }
      const result = await window.cuerunner.osc.send({ host: destination.host, port: destination.port, address: message.address, args: message.args })
      if (!result.ok) return result
    }
    return { ok: true }
  }
  return (
    <>
      <p className={className}>
        {wait}{lead('Send')}{' '}
        {first === undefined
          ? <Unset>nothing yet</Unset>
          : messageWords({ tok, setOpen, id: 'm0', message: first, patches, addresses: addressesIn(cues), change: patch => change(0, patch), remove: others > 0 ? () => remove(0) : undefined })}
        {inParagraph(kit) && others > 0 && <> and {others} more</>}
        .{then}{plus(kit, [
          delayClause,
          ...(first === undefined
            ? [{ id: 'm0-address', label: 'A message', present: false, add }]
            : [{ id: `m0-arg${first.args.length}`, label: first.args.length === 0 ? 'A value to send with it' : 'Another value', present: false, add: () => change(0, { args: [...first.args, newArg] }) }])
        ])}
      </p>
      {!inParagraph(kit) && <SendNow key={cue.id} send={send} blocked={messages.length === 0 || unsendable !== undefined ? 'Give every message an address and a place to go first' : null} />}
    </>
  )
}

/** The messages after the first, each a sentence of its own, and how the last run went. */
export function OscDetails({ cue }: { cue: OscCue }) {
  const cues = useStore(s => s.cues)
  const patches = useStore(s => s.oscPatches)
  const { tok, setOpen } = useWords(cue.id)
  const { messages, change, remove, add } = useMessages(cue)
  const addresses = addressesIn(cues)
  const rest = messages.slice(1)
  return (
    <>
      {rest.length > 0 && (
        <Lines>
          {rest.map((message, at) => {
            const index = at + 1
            const id = `m${index}`
            return (
              <Line key={index}>
                <Drop what="this message" onPress={() => remove(index)} />
                Also {messageWords({ tok, setOpen, id, message, patches, addresses, change: patch => change(index, patch) })}.{' '}
                {tok(`${id}-more`, <Ico name="plus" />, (
                  <span className="rd-pick">
                    <button onClick={() => { change(index, { args: [...message.args, newArg] }); setOpen(`${id}-arg${message.args.length}`) }}>
                      {message.args.length === 0 ? 'A value to send with it' : 'Another value'}
                    </button>
                  </span>
                ), true)}
              </Line>
            )
          })}
        </Lines>
      )}
      {messages.length > 0 && <Adder offers={[{ id: 'message', label: 'Another message', present: false, add: () => { add(); setOpen(`m${messages.length}-address`) } }]} />}
    </>
  )
}
