import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useStore } from '../../store'
import { Ico } from '../icons'
import { Num } from '../words'
import type { Kit } from './kit'
import './sends.css'

import { Line, Unset, Warn } from './parts'

export { Drop, Unset, Warn } from './parts'

// What the sentences of the sending cues share: a word that still has to be chosen, the MIDI
// port a cue sends to, a channel out of sixteen, the press that sends the cue's message now,
// and how its last run went.

export type Tok = Kit['tok']

/** Whether the sentence is one of several in a press's paragraph, where its details are not drawn. */
export const inParagraph = (kit: Kit): boolean => kit.className.includes('rd-sentence-sub')

/** "1", "1 and 2", "1, 2 and 10". */
export function listed(items: Array<string | number>): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

/**
 * The sentences a cue shows because their "+" was pressed, before they hold anything worth
 * keeping. Moving to another cue forgets them.
 */
export function useShown(reset: unknown): { has: (id: string) => boolean; show: (id: string) => void; hide: (id: string) => void } {
  const [shown, setShown] = useState<string[]>([])
  useEffect(() => setShown([]), [reset])
  return {
    has: id => shown.includes(id),
    show: id => setShown(list => (list.includes(id) ? list : [...list, id])),
    hide: id => setShown(list => list.filter(entry => entry !== id))
  }
}

/**
 * The sentence's quiet plus, for clauses that have to write something to exist (another
 * value, another message) as well as the ones that only open a word.
 */
export function plus(kit: Kit, items: Array<{ id: string; label: string; present: boolean; add?: () => void }>): ReactNode {
  const missing = items.filter(item => !item.present)
  if (missing.length === 0) return null
  return <> {kit.tok('more', <Ico name="plus" />, (
    <span className="rd-pick">
      {missing.map(item => <button key={item.id} onClick={() => { item.add?.(); kit.setOpen(item.id) }}>{item.label}</button>)}
    </span>
  ), true)}</>
}

/**
 * Puts the caret in a field when its editor opens, without scrolling the panel to it: an
 * editor that opens past the panel's edge is pulled back inside just after it appears, and a
 * field focused before then drags the whole panel sideways.
 */
export function useFocus(on = true): RefObject<HTMLInputElement | null> {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!on) return
    ref.current?.focus({ preventScroll: true })
    ref.current?.select()
  }, [])   // eslint-disable-line react-hooks/exhaustive-deps
  return ref
}

/** This machine's MIDI outputs, listed afresh each time something asks. */
function usePorts(): string[] {
  const [ports, setPorts] = useState<string[]>([])
  useEffect(() => {
    let live = true
    window.cuerunner.midi.listPorts().then(list => { if (live) setPorts(list) }).catch(() => {})
    return () => { live = false }
  }, [])
  return ports
}

/** How a cue's MIDI port reads in its sentence: its own, or the show's when it names none. */
export function usePortWord(portName: string): ReactNode {
  const showPort = useStore(s => s.midiSettings.outputPortName)
  if (portName !== '') return portName
  return showPort === '' ? <Unset>a MIDI port to choose</Unset> : 'the show’s MIDI port'
}

/**
 * The MIDI port a cue sends to when this machine does not have it now, or null: the port the
 * cue names, or the show's own when it names none. Nothing is said until the machine has answered.
 */
export function usePortGone(portName: string): string | null {
  const showPort = useStore(s => s.midiSettings.outputPortName)
  const name = portName !== '' ? portName : showPort
  const [ports, setPorts] = useState<string[] | null>(null)
  useEffect(() => {
    let live = true
    setPorts(null)
    if (name === '') return
    window.cuerunner.midi.listPorts().then(list => { if (live) setPorts(list) }).catch(() => {})
    return () => { live = false }
  }, [name])
  return name !== '' && ports !== null && !ports.includes(name) ? name : null
}

/** The line a cue says under its sentence when the port it sends to is not there. */
export function PortGone({ port }: { port: string }) {
  return <Line><Warn>{port} is not plugged in.</Warn></Line>
}

/**
 * The MIDI ports a cue can send to: the show's own first, then what is plugged in now, and a
 * field for a port that is not here today. `value` is null when the cue sends some other way
 * (`before` is where that way is offered).
 */
export function PortPick({ value, onChange, before }: { value: string | null; onChange: (port: string) => void; before?: ReactNode }) {
  const ports = usePorts()
  const showPort = useStore(s => s.midiSettings.outputPortName)
  return (
    <span className="rd-pick rd-pick-list rd-sends-list">
      {before}
      <button data-on={value === ''} onClick={() => onChange('')}>
        The show’s MIDI port<small>{showPort === '' ? 'not chosen yet' : showPort}</small>
      </button>
      {ports.map(port => <button key={port} data-on={port === value} onClick={() => onChange(port)}>{port}</button>)}
      {value !== null && value !== '' && !ports.includes(value) && (
        <button data-on="true" onClick={() => onChange(value)}>{value}<small>not connected</small></button>
      )}
      <input
        type="text" placeholder="Or type a port’s name" aria-label="Port name" spellCheck={false}
        onBlur={e => { const typed = e.currentTarget.value.trim(); if (typed !== '' && typed !== value) onChange(typed) }}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
      />
    </span>
  )
}

/** Sixteen channels to press. `marks` are the ones worth noticing (the ones a file uses). */
export function Sixteen({ value, onPick, marks }: { value: number | null; onPick: (channel: number) => void; marks?: ReadonlySet<number> }) {
  return (
    <span className="rd-sends-grid">
      {Array.from({ length: 16 }, (_, index) => index + 1).map(channel => (
        <button
          key={channel} data-on={channel === value} data-mark={marks === undefined ? undefined : marks.has(channel)}
          title={marks?.has(channel) ? 'The file uses this channel' : undefined}
          onClick={() => onPick(channel)}
        >{channel}</button>
      ))}
    </span>
  )
}

/** A MIDI channel: typed, or pressed. */
export function Chan({ value, onChange, onPick }: { value: number; onChange: (channel: number) => void; onPick: (channel: number) => void }) {
  return (
    <span className="rd-sends-chan">
      <Num value={value} unit="channel" min={1} max={16} step={1} onChange={next => onChange(Math.round(next))} />
      <Sixteen value={value} onPick={onPick} />
    </span>
  )
}

type Outcome = { ok: true } | { ok: false; reason: string } | null

/**
 * Sends what the cue would send, now, without running the cue: no delay, nothing started
 * after it, nothing in the show's record. It is how a connection is checked before the
 * house opens. What happened is said beside it, in the wire's own words when it did not go.
 */
export function SendNow({ send, blocked }: { send: () => Promise<{ ok: boolean; error?: string }>; blocked?: string | null }) {
  const [outcome, setOutcome] = useState<Outcome>(null)
  const [sending, setSending] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const press = async (): Promise<void> => {
    setSending(true)
    window.clearTimeout(timer.current)
    try {
      const result = await send()
      setOutcome(result.ok ? { ok: true } : { ok: false, reason: result.error ?? 'it did not leave' })
    } catch (error) {
      setOutcome({ ok: false, reason: error instanceof Error ? error.message : String(error) })
    } finally {
      setSending(false)
    }
    // "Sent" is a nod and goes; a failure stays until the next try.
    timer.current = window.setTimeout(() => setOutcome(current => (current?.ok ? null : current)), 2000)
  }

  return (
    <div className="rd-sends-now">
      <button className="rd-btn" disabled={sending || (blocked !== undefined && blocked !== null)} title={blocked ?? 'Send it without running the cue'} onClick={() => { void press() }}>
        <Ico name="send" />Send it now
      </button>
      {outcome !== null && <span data-ok={outcome.ok} role="status">{outcome.ok ? 'Sent' : `Not sent: ${outcome.reason}`}</span>}
    </div>
  )
}
