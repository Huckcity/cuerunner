import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { dcaGap, dcaLimit, dcaPlace, takesAssignment } from '../utils/desk'
import type { Dca, DeskSettings, RowMember } from '../../../shared/show'

// The small parts the Mics page and its sheets are both made of.

/** "Anna, Ben and Ruth", and a count once the list would run on. */
export function listed(names: string[], most = 6): string {
  const shown = names.length > most ? [...names.slice(0, most - 1), `${names.length - most + 1} more`] : names
  if (shown.length <= 1) return shown.join('')
  return `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`
}

/** Whether two rows of a scene hold the same thing. */
export const sameMember = (a: RowMember, b: RowMember): boolean => a.kind === b.kind && a.memberId === b.memberId

/**
 * Whether the desk is told which DCA a mic is on. An SQ and an Avantis are; a desk that takes
 * OSC or plain notes has no such thing, and an SQ on a MIDI port can only be told on and off.
 */
export const takesFaders = (desk: DeskSettings): boolean => takesAssignment(desk)

/** Whether this DCA of the show is one the desk has. */
export function faderOnDesk(desk: DeskSettings, dca: Dca, index: number): boolean {
  if (dcaGap(desk.profile, index) !== null) return false
  const place = dcaPlace(dca, index, desk.profile)
  const limit = dcaLimit(desk.profile)
  return place >= 0 && (limit === null || place < limit)
}

/**
 * Runs a commit on the way out of an open word. The open word takes Enter and Escape for
 * itself before a field in it can see them, so what was typed is kept when the word closes
 * for any reason but Escape — or, where a stray press must not make something, only when
 * Enter closed it.
 */
function useKeptOnLeaving(keep: () => void, enterOnly: boolean): void {
  const closedBy = useRef<string | null>(null)
  const run = useRef(keep)
  run.current = keep
  useEffect(() => {
    // Registered before the open word's own listener, so it hears the key first.
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape' || e.key === 'Enter') closedBy.current = e.key }
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('keydown', key, true)
      if (closedBy.current === 'Escape' || (enterOnly && closedBy.current !== 'Enter')) return
      run.current()
    }
  // Runs once, on the way out.
  }, [])
}

/** A word that is typed inside an open word. */
export function Typed({ value, placeholder, onCommit, enterOnly = false, wide = false }: { value: string; placeholder: string; onCommit: (value: string) => void; enterOnly?: boolean; wide?: boolean }) {
  const typed = useRef(value)
  useKeptOnLeaving(() => { const next = typed.current.trim(); if (next !== value.trim()) onCommit(next) }, enterOnly)
  return (
    <span className="rd-num-edit rd-text-edit rd-mx-typed" data-wide={wide}>
      <input
        type="text" autoFocus={!enterOnly} defaultValue={value} placeholder={placeholder} aria-label={placeholder} spellCheck={false}
        onFocus={e => e.currentTarget.select()}
        onChange={e => { typed.current = e.currentTarget.value }}
      />
    </span>
  )
}

/**
 * A number that is typed inside an open word, and kept once on the way out. A count or a
 * port is not a thing to apply a digit at a time: "24" must not pass through 2.
 */
export function TypedNum({ value, min, max, label, unit, canBeEmpty = false, focus = true, onCommit }: {
  value: number | null
  min: number
  max: number
  label: string
  unit?: string
  canBeEmpty?: boolean
  focus?: boolean
  onCommit: (value: number | null) => void
}) {
  const typed = useRef(value === null ? '' : String(value))
  useKeptOnLeaving(() => {
    const text = typed.current.trim()
    if (text === '') { if (canBeEmpty && value !== null) onCommit(null); return }
    const number = Number(text)
    if (!Number.isFinite(number)) return
    const next = Math.max(min, Math.min(max, Math.round(number)))
    if (next !== value) onCommit(next)
  }, false)
  return (
    <span className="rd-num-edit">
      <input
        type="number" autoFocus={focus} defaultValue={value ?? ''} min={min} max={max} step={1} aria-label={label}
        onFocus={e => e.currentTarget.select()}
        onChange={e => { typed.current = e.currentTarget.value }}
      />
      {unit}
    </span>
  )
}

/** A number picked from a short run of them, each one a press. */
export function Nums({ from, to, value, onPick, label }: { from: number; to: number; value: number | null; onPick: (value: number) => void; label: (value: number) => string }) {
  return (
    <span className="rd-mx-nums">
      {Array.from({ length: Math.max(0, to - from + 1) }, (_, index) => from + index).map(number => (
        <button key={number} data-on={number === value} aria-label={label(number)} onClick={() => onPick(number)}>{number}</button>
      ))}
    </span>
  )
}

/** A name written where it stands: it looks like text and is typed over. */
export function Inline({ value, placeholder, label, mark, bold = false, onCommit, onEnter }: {
  value: string
  placeholder: string
  label: string
  /** What this field is, for finding it again after the list has changed under it. */
  mark: Record<string, string>
  bold?: boolean
  onCommit: (value: string) => void
  onEnter?: (input: HTMLInputElement) => void
}) {
  return (
    <input
      key={value} className="rd-mx-inline" data-bold={bold} {...mark}
      type="text" defaultValue={value} placeholder={placeholder} aria-label={label} spellCheck={false}
      // A column cuts a long name short; the whole of it is read here.
      title={value === '' ? undefined : value}
      onBlur={e => {
        const next = e.currentTarget.value.trim()
        // A name that is not taken (a scene called nothing) leaves the one it had showing.
        e.currentTarget.value = value
        if (next !== value) onCommit(next)
      }}
      onKeyDown={e => {
        if (e.key === 'Enter') { const input = e.currentTarget; input.blur(); onEnter?.(input) }
        if (e.key === 'Escape') { e.currentTarget.value = value; e.currentTarget.blur() }
      }}
    />
  )
}

/**
 * What a press inside the grid opens. The grid scrolls sideways and would clip anything hung
 * inside it, so this is pinned to the window beside the thing that was pressed, and goes
 * when the page moves under it.
 */
export function Pop({ anchor, label, onClose, children }: { anchor: HTMLElement; label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ left: number; top: number } | null>(null)
  const close = useRef(onClose)
  close.current = onClose
  useLayoutEffect(() => {
    const el = ref.current
    if (el === null) return
    const from = anchor.getBoundingClientRect()
    const size = el.getBoundingClientRect()
    const left = Math.max(8, Math.min(from.left, window.innerWidth - size.width - 8))
    const below = from.bottom + 6
    const top = below + size.height > window.innerHeight - 8 ? Math.max(8, from.top - 6 - size.height) : below
    setAt({ left, top })
  }, [anchor])
  useEffect(() => {
    const inside = (target: EventTarget | null): boolean => target instanceof Node && ref.current !== null && ref.current.contains(target)
    const away = (e: MouseEvent): void => {
      // A press on the word it hangs from is that word's own toggle.
      if (inside(e.target) || (e.target instanceof Node && anchor.contains(e.target))) return
      close.current()
    }
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close.current(); return }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      // The arrows walk what can be pressed, round and round.
      const items = [...(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])]
      if (items.length === 0) return
      e.stopPropagation(); e.preventDefault()
      const on = items.indexOf(document.activeElement as HTMLElement)
      items[e.key === 'ArrowDown' ? (on + 1) % items.length : on <= 0 ? items.length - 1 : on - 1].focus()
    }
    const moved = (e: Event): void => { if (!inside(e.target)) close.current() }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', key, true)
    window.addEventListener('scroll', moved, true)
    window.addEventListener('resize', moved)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', key, true)
      window.removeEventListener('scroll', moved, true)
      window.removeEventListener('resize', moved)
    }
  }, [anchor])
  // The keyboard goes into what opened, on the choice that stands, so Enter and the arrows are
  // its own; and back to the word it hangs from when it closes with the keyboard still in it.
  const shown = at !== null
  useEffect(() => {
    if (!shown) return
    const el = ref.current
    const first = el?.querySelector<HTMLElement>('button[aria-pressed="true"]:not(:disabled)') ?? el?.querySelector<HTMLElement>('button:not(:disabled)')
    first?.focus({ preventScroll: true })
    return () => {
      // What had the keyboard has gone from the page, so nothing has it: a press somewhere
      // else has already taken it there, and is left alone.
      if (anchor.isConnected && (document.activeElement === null || document.activeElement === document.body)) anchor.focus({ preventScroll: true })
    }
  }, [shown, anchor])
  return (
    <div ref={ref} className="rd-mx-pop" role="dialog" aria-label={label} style={at === null ? { left: 0, top: 0, visibility: 'hidden' } : at}>
      {children}
    </div>
  )
}

/** Several people: the mark of a group of mics. */
export function GroupGlyph() {
  return (
    <svg className="rd-ico" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M6 3a2.2 2.2 0 1 0 0 4.4A2.2 2.2 0 0 0 6 3zM1.5 13.5a4.5 4.5 0 0 1 9 0M10.6 3.3a2.2 2.2 0 0 1 0 3.9M12 9.6a4.5 4.5 0 0 1 2.5 3.9" />
    </svg>
  )
}
