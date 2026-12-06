import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { ServiceStatus } from '../../../shared/show'
import { Ico } from './icons'
import { Lamp, plainly, type Level } from './page'
import './settings.css'

// What every connection's set-up is written with: how it stands, said in a line with its
// switch, and words that are typed. A typed word is kept when it is left (Enter, a press
// elsewhere), never a letter at a time: a port or an address is live the moment it changes.

export function levelOf(service: ServiceStatus | undefined): Level {
  if (service === undefined || service.state === 'stopped') return 'off'
  if (service.state === 'failed') return 'broken'
  return service.state === 'degraded' || service.state === 'starting' ? 'look' : 'ok'
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return <button className="rd-switch" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />
}

/** How a background connection stands, in the words of somebody who did not write it. */
export function standingWords(service: ServiceStatus | undefined, on: boolean): { level: Level; words: string; detail: string } {
  if (!on) return { level: 'off', words: 'Off.', detail: '' }
  if (service === undefined || service.state === 'stopped') return { level: 'off', words: 'On, and not started yet.', detail: '' }
  if (service.state === 'failed') return { level: 'broken', words: 'Not working.', detail: plainly(service.error ?? service.detail) }
  if (service.state === 'degraded') return { level: 'look', words: 'Having trouble.', detail: plainly(service.error ?? service.detail) }
  if (service.state === 'starting') return { level: 'look', words: 'Starting…', detail: service.detail }
  return { level: 'ok', words: 'On.', detail: service.detail }
}

/** The first line of a set-up: a light, how it stands, and the switch. */
export function Standing({ level, children, detail, on, onSwitch, label }: { level: Level; children: ReactNode; detail?: string; on?: boolean; onSwitch?: (on: boolean) => void; label?: string }) {
  return (
    <div className="rd-st-standing" data-level={level}>
      <Lamp level={level} />
      <p>{children}{detail !== undefined && detail !== '' && <small>{detail}</small>}</p>
      {onSwitch !== undefined && <Switch on={on === true} onChange={onSwitch} label={label ?? 'On'} />}
    </div>
  )
}

/** Something the user should know before going on, with what can be done about it. */
export function Caution({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="rd-st-caution" role="status">
      <Ico name="warn" />
      <p>{children}</p>
      {action}
    </div>
  )
}

/** The clauses a set-up could have and does not: a quiet row that adds them. */
export function Add({ offers }: { offers: Array<{ id: string; label: string; add: () => void } | null> }) {
  const open = offers.filter(offer => offer !== null)
  if (open.length === 0) return null
  return (
    <div className="rd-st-add">
      <Ico name="plus" />
      {open.map(offer => <button key={offer.id} onClick={offer.add}>{offer.label}</button>)}
    </div>
  )
}

/** Takes a clause back out of a sentence. */
export function Drop({ onDrop, label }: { onDrop: () => void; label: string }) {
  return <button className="rd-icon-btn rd-st-drop" onClick={onDrop} title={label} aria-label={label}><Ico name="x" /></button>
}

/**
 * Keeps a typed word when its editor goes away with the cursor still in it (a field taken
 * off the page is not told it was left), unless it went away on Escape, which drops it.
 */
function useKeptOnLeaving(keep: () => void): { current: boolean } {
  const dropped = useRef(false)
  const act = useRef(keep)
  act.current = keep
  useEffect(() => {
    // Heard before the word's own Escape, which is added after this and closes the editor.
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape') dropped.current = true }
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('keydown', key, true); if (!dropped.current) act.current() }
  }, [])
  return dropped
}

/**
 * A word that is typed. It is kept when it is left: on Enter, on leaving the field, and when
 * its word closes under it. `check` says why what is typed cannot be kept; then it is not.
 */
export function Typed({ value, onKeep, placeholder, check, note, narrow = false }: { value: string; onKeep: (value: string) => void; placeholder?: string; check?: (text: string) => string | null; note?: string; narrow?: boolean }) {
  const [text, setText] = useState(value)
  const live = useRef(text)
  live.current = text
  const kept = useRef(value)
  const act = useRef({ onKeep, check })
  act.current = { onKeep, check }
  const keep = (): void => {
    const next = live.current.trim()
    if (dropped.current || next === kept.current || (act.current.check?.(next) ?? null) !== null) return
    kept.current = next
    act.current.onKeep(next)
  }
  const dropped = useKeptOnLeaving(keep)
  const wrong = check?.(text.trim()) ?? null
  return (
    <span className="rd-st-typed" data-narrow={narrow}>
      <span className="rd-num-edit rd-text-edit">
        <input
          type="text" autoFocus value={text} placeholder={placeholder} spellCheck={false} aria-invalid={wrong !== null}
          onFocus={e => e.currentTarget.select()}
          onChange={e => setText(e.currentTarget.value)}
          onBlur={keep}
        />
      </span>
      {wrong !== null ? <em data-wrong="true">{wrong}</em> : note !== undefined && <em>{note}</em>}
    </span>
  )
}

/** A number that is typed, kept when it is left and only when it is one this setting takes. */
export function TypedNum({ value, onKeep, min, max, unit, note, scale = 1 }: { value: number; onKeep: (value: number) => void; min: number; max: number; unit?: string; note?: string; scale?: number }) {
  // `scale` is how many of the stored unit make one of the shown: 1000 for seconds kept as ms.
  const shown = (stored: number): string => String(Math.round((stored / scale) * 1000) / 1000)
  const [text, setText] = useState(shown(value))
  const live = useRef(text)
  live.current = text
  const kept = useRef(value)
  const act = useRef(onKeep)
  act.current = onKeep
  const read = (from: string): number | null => {
    if (from.trim() === '') return null
    const typed = Number(from)
    if (!Number.isFinite(typed)) return null
    const stored = Math.round(typed * scale)
    return stored < min || stored > max ? null : stored
  }
  const keep = (): void => {
    const next = read(live.current)
    if (dropped.current || next === null || next === kept.current) return
    kept.current = next
    act.current(next)
  }
  const dropped = useKeptOnLeaving(keep)
  const wrong = text.trim() !== '' && read(text) === null
  return (
    <span className="rd-st-typed rd-st-typed-num">
      <span className="rd-num-edit">
        <input
          type="number" autoFocus value={text} min={min / scale} max={max / scale} step={scale === 1 ? 1 : 0.1} aria-invalid={wrong}
          onFocus={e => e.currentTarget.select()}
          onChange={e => setText(e.currentTarget.value)}
          onBlur={keep}
        />
        {unit}
      </span>
      {wrong ? <em data-wrong="true">From {shown(min)} to {shown(max)}.</em> : note !== undefined && <em>{note}</em>}
    </span>
  )
}

/** A list to choose one from, with a line under it when the choice needs explaining. */
export function Choice({ children, note }: { children: ReactNode; note?: string }) {
  return (
    <span className="rd-st-choice">
      <span className="rd-pick-list">{children}</span>
      {note !== undefined && <em>{note}</em>}
    </span>
  )
}

/** A list where any number can be on at once. It stays open while they are pressed. */
export function Many({ options, on, onToggle, note }: { options: Array<{ value: string; label: string }>; on: readonly string[]; onToggle: (value: string, on: boolean) => void; note?: string }) {
  return (
    <span className="rd-st-choice">
      <span className="rd-pick rd-pick-list rd-st-many">
        {options.map(option => {
          const chosen = on.includes(option.value)
          return (
            <button key={option.value} role="switch" aria-checked={chosen} data-on={chosen} onClick={() => onToggle(option.value, !chosen)}>
              <i aria-hidden="true" />{option.label}
            </button>
          )
        })}
      </span>
      {note !== undefined && <em>{note}</em>}
    </span>
  )
}

/** A new shared code: short enough to read out across a desk. */
export const newCode = (): string => crypto.randomUUID().slice(0, 8)

/** "a", "a and b", "a, b and c". */
export function listed(words: readonly string[]): string {
  if (words.length <= 1) return words[0] ?? ''
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
}
