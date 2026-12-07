import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'

// The small things the Packs page says its sentences with: a word that is typed, a number
// that is typed, and a button that opens a short list.

/**
 * An open word's editor opens under its word, which near the foot of a page is out of sight.
 * This brings the whole of it into view as it opens.
 */
function useShown<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null)
  useEffect(() => { (ref.current?.closest('.rd-tok-pop') ?? ref.current)?.scrollIntoView({ block: 'nearest' }) }, [])
  return ref
}

/** Whatever an open word holds, brought into view as it opens. */
export function Shown({ children }: { children: ReactNode }) {
  const ref = useShown<HTMLSpanElement>()
  return <span className="rd-pk-shown" ref={ref}>{children}</span>
}

/**
 * A word that is typed inside an open word. The open word takes Enter and Escape for itself
 * before a field in it can see them, so the field is kept on the way out: when the word
 * closes for any reason but Escape — or, where a stray press must not make something, only
 * when Enter closed it. A receiver's name or address is live the moment it changes, so it is
 * never written a letter at a time.
 */
export function Typed({ value, placeholder, onCommit, enterOnly = false, wide = false }: {
  value: string
  placeholder: string
  onCommit: (value: string) => void
  enterOnly?: boolean
  wide?: boolean
}) {
  const typed = useRef(value)
  const closedBy = useRef<string | null>(null)
  const commit = useRef(onCommit)
  commit.current = onCommit
  useEffect(() => {
    // Registered before the open word's own listener, so it hears the key first.
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape' || e.key === 'Enter') closedBy.current = e.key }
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('keydown', key, true)
      const next = typed.current.trim()
      if (closedBy.current === 'Escape' || (enterOnly && closedBy.current !== 'Enter')) return
      if (next !== value.trim()) commit.current(next)
    }
  // Runs once, on the way out.
  }, [])
  return (
    <span className="rd-num-edit rd-text-edit rd-pk-typed" data-wide={wide}>
      <input
        type="text" autoFocus={!enterOnly} defaultValue={value} placeholder={placeholder} aria-label={placeholder} spellCheck={false}
        onFocus={e => e.currentTarget.select()}
        onChange={e => { typed.current = e.currentTarget.value }}
      />
    </span>
  )
}

/**
 * A number that is typed inside an open word, kept the same way: once, on the way out. What
 * was typed is brought inside its limits; something that is not a number changes nothing.
 * `below` is for a level that is always under zero (a signal in dBm), so the minus sign need
 * not be typed. `back` offers the usual value again, for a clause that can be taken away.
 */
export function TypedNum({ value, unit, min, max, places = 0, below = false, note, back, onCommit }: {
  value: number
  unit: string
  min: number
  max: number
  places?: number
  below?: boolean
  note?: string
  back?: { label: string; value: number; done: () => void }
  onCommit: (value: number) => void
}) {
  const typed = useRef(String(value))
  const closedBy = useRef<string | null>(null)
  const commit = useRef(onCommit)
  commit.current = onCommit
  useEffect(() => {
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape' || e.key === 'Enter') closedBy.current = e.key }
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('keydown', key, true)
      if (closedBy.current === 'Escape') return
      const text = typed.current.trim().replace(',', '.').replace('−', '-')
      if (text === '') return
      const read = Number(text)
      if (!Number.isFinite(read)) return
      const scale = 10 ** places
      const next = Math.round(Math.max(min, Math.min(max, below ? -Math.abs(read) : read)) * scale) / scale
      if (next !== value) commit.current(next)
    }
  // Runs once, on the way out.
  }, [])
  const shown = useShown<HTMLSpanElement>()
  return (
    <span className="rd-pk-num" ref={shown}>
      <span className="rd-num-edit">
        <input
          type="text" inputMode="decimal" autoFocus defaultValue={String(value)} aria-label={unit} spellCheck={false}
          onFocus={e => e.currentTarget.select()}
          onChange={e => { typed.current = e.currentTarget.value }}
        />
        {unit}
      </span>
      {note !== undefined && <em>{note}</em>}
      {back !== undefined && (
        <button className="rd-link" onClick={() => { typed.current = String(back.value); closedBy.current = 'back'; back.done() }}>{back.label}</button>
      )}
    </span>
  )
}

/**
 * A button that opens a short list under itself. While the list is open Escape closes it
 * and goes no further, as an open word does; a press on anything in it closes it too.
 */
export function Menu({ label, children, side = 'left', main = false, quiet = false, disabled = false }: {
  label: ReactNode
  children: ReactNode
  side?: 'left' | 'right'
  main?: boolean
  quiet?: boolean
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent): void => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.stopPropagation(); e.preventDefault(); setOpen(false)
    }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', key, true)
    ref.current?.querySelector('.rd-menu')?.scrollIntoView({ block: 'nearest' })
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key, true) }
  }, [open])
  return (
    <span className="rd-pk-menu" ref={ref} data-side={side}>
      <button
        className={quiet ? 'rd-link' : main ? 'rd-btn rd-btn-main' : 'rd-btn'} aria-haspopup="menu" aria-expanded={open} disabled={disabled}
        onClick={() => setOpen(value => !value)}
      >{label}</button>
      {open && <div className="rd-menu" role="menu" onClick={() => setOpen(false)}>{children}</div>}
    </span>
  )
}

/** One choice in a `Menu`: what it is, and a line under it saying what for. */
export function Choice({ children, say, onPick }: { children: ReactNode; say?: string; onPick: () => void }) {
  return (
    <button role="menuitem" className="rd-pk-choice" onClick={onPick}>
      <span><b>{children}</b>{say !== undefined && <small>{say}</small>}</span>
    </button>
  )
}
