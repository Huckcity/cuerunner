import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useStore } from '../store'
import { nextFreeAddress, type DmxProtocol, type FixtureType, type LightingSettings } from '../../../shared/dmx'

// The small things the Lights page and its parts are all built with: an edit to the rig, a
// button that opens something under itself, and words that are typed and kept on the way out.

/**
 * One change to the rig, made to the rig as it is now and not as it was when a word was
 * opened: a name typed into an open word is kept as the word closes, which can be after
 * something else has already changed.
 */
export function edit(change: (lighting: LightingSettings) => LightingSettings): void {
  const state = useStore.getState()
  const next = change(state.lighting)
  if (next !== state.lighting) state.setLighting(next)
}

/**
 * A button that opens something under itself. It closes on a press elsewhere, on Enter and
 * on Escape, and keeps those two keys to itself while it is open.
 */
export function Pop({ label, children, className, title, disabled = false }: {
  label: ReactNode
  children: (close: () => void) => ReactNode
  className?: string
  title?: string
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  const pop = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent): void => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' && e.key !== 'Enter') return
      // Enter on a button here is that button's press, and not a way out.
      if (e.key === 'Enter' && e.target instanceof HTMLButtonElement && ref.current?.contains(e.target)) return
      e.stopPropagation()
      setOpen(false)
    }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key, true) }
  }, [open])
  // Pulled back inside the page when it would run off the right of it.
  useLayoutEffect(() => {
    const el = pop.current
    if (!open || el === null) return
    el.style.transform = ''
    const host = el.closest('.rd-bounds')?.getBoundingClientRect()
    if (host === undefined) return
    const over = el.getBoundingClientRect().right - (host.right - 12)
    if (over > 0) el.style.transform = `translateX(${-over}px)`
  }, [open])
  return (
    <span className="rd-tok-wrap rd-lx-popwrap" ref={ref}>
      <button className={className} title={title} disabled={disabled} aria-expanded={open} data-open={open} onClick={() => setOpen(value => !value)}>{label}</button>
      {open && <span className="rd-tok-pop rd-lx-pop" ref={pop}>{children(() => setOpen(false))}</span>}
    </span>
  )
}

/**
 * Puts the typing in a field as it appears, with what is there selected. Done after the open
 * word has been pulled back inside the page, and without scrolling to it: a field focused
 * where it first lands, off the edge, drags the page sideways to show itself.
 */
function useTyping(): RefObject<HTMLInputElement | null> {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    ref.current?.focus({ preventScroll: true })
    ref.current?.select()
  }, [])
  return ref
}

/** Which key closed the open word a field sits in, heard before the word hears it. */
function useClosedBy(): { current: string | null } {
  const closedBy = useRef<string | null>(null)
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' || (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement))) closedBy.current = e.key
    }
    document.addEventListener('keydown', key, true)
    return () => document.removeEventListener('keydown', key, true)
  }, [])
  return closedBy
}

/**
 * A word that is typed. It is kept as its editor closes, however it closes but by Escape, so
 * a name is one change and one step of undo. `make` is for a field that makes something:
 * only Enter does that, and an empty field still counts.
 */
export function Typed({ value, placeholder, onDone, make = false, wide = false }: {
  value: string
  placeholder: string
  onDone: (value: string) => void
  make?: boolean
  wide?: boolean
}) {
  const typed = useRef(value)
  const done = useRef(onDone)
  done.current = onDone
  const closedBy = useClosedBy()
  const field = useTyping()
  useEffect(() => () => {
    if (closedBy.current === 'Escape') return
    if (make) { if (closedBy.current === 'Enter') done.current(typed.current.trim()) }
    else if (typed.current.trim() !== value.trim()) done.current(typed.current.trim())
  // Runs once, on the way out.
  }, [])
  return (
    <span className="rd-num-edit rd-text-edit" data-wide={wide}>
      <input ref={field} type="text" defaultValue={value} placeholder={placeholder} aria-label={placeholder} spellCheck={false}
        onChange={e => { typed.current = e.currentTarget.value }} />
    </span>
  )
}

/** A number that is typed, and kept the same way: once, as its editor closes. */
export function KeptNum({ value, min, max, onDone, before, after }: {
  value: number
  min: number
  max: number
  onDone: (value: number) => void
  before?: string
  after?: ReactNode
}) {
  const typed = useRef(String(value))
  const done = useRef(onDone)
  done.current = onDone
  const closedBy = useClosedBy()
  const field = useTyping()
  useEffect(() => () => {
    if (closedBy.current === 'Escape' || typed.current.trim() === '') return
    const next = Math.round(Number(typed.current))
    if (!Number.isFinite(next)) return
    const held = Math.max(min, Math.min(max, next))
    if (held !== value) done.current(held)
  }, [])
  return (
    <span className="rd-num-edit">
      {before}
      <input ref={field} type="number" defaultValue={value} min={min} max={max} step={1} aria-label={before ?? 'Number'}
        onChange={e => { typed.current = e.currentTarget.value }} />
      {after}
    </span>
  )
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return <button className="rd-switch" role="switch" aria-checked={on} aria-label={label} title={label} onClick={() => onChange(!on)} />
}

// ── Words for the rig ────────────────────────────────────────────────────────

const PLAIN_NAMES: Record<string, string> = {
  'builtin:dimmer': 'plain',
  'builtin:rgb': 'colour (RGB)',
  'builtin:dimmer-rgb': 'colour (dimmer + RGB)',
  'builtin:rgbw': 'colour (RGBW)',
  'builtin:rgba': 'colour (RGBA)',
  'builtin:rgbawuv': 'colour (RGBAW + UV)',
  'builtin:moving-head': 'moving-head'
}

/** A kind of light, as it is said in a sentence: "4 colour (RGB) lights". */
export const typeName = (type: FixtureType): string =>
  PLAIN_NAMES[type.id] ?? (type.manufacturer && type.manufacturer !== 'Generic' ? `${type.manufacturer} ${type.name}` : type.name)

export const PROTOCOLS: Array<{ value: DmxProtocol; label: string }> = [
  { value: 'sacn', label: 'sACN' },
  { value: 'artnet', label: 'Art-Net' }
]

export const protocolName = (protocol: DmxProtocol): string => (protocol === 'sacn' ? 'sACN' : 'Art-Net')

/** How many lines of 512 addresses are looked along for room before giving up. */
const LINES = 16

/** The first line of 512 addresses with room, and where on it the next light would start. */
export function roomFor(lighting: LightingSettings, channels: number): { universe: number; address: number } | null {
  for (let universe = 1; universe <= LINES; universe++) {
    const address = nextFreeAddress(lighting, universe, channels)
    if (address !== null) return { universe, address }
  }
  return null
}

/** Whether a show's lights are on more than the one line most small rigs have. */
export function manyLines(lighting: LightingSettings): boolean {
  return lighting.fixtures.some(fixture => fixture.universe !== 1) || lighting.outputs.some(output => output.universe !== 1)
}
