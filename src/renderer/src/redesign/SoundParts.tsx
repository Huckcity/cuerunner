import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { audioEngine } from '../engine/audioEngineClient'
import { masterDb, setMasterDb, subscribeMaster, MASTER_FLOOR_DB, MASTER_TOP_DB } from '../utils/masterLevel'
import { formatDb, meterFraction, METER_POLL_MS } from '../components/layout/OutputStrip'
import type { AudioMeters } from '../../../shared/audio'
import { Ico } from './icons'

// The pieces the Sound sheet is built from: a meter bar, a level, a switch, a warning.

const FALL = 0.82

// ── The meters ───────────────────────────────────────────────────────────────
// One reading feeds every bar on screen: the transport's, the sheet's, each output's.

type Painter = (reading: AudioMeters) => void
const painters = new Set<Painter>()
let meterTimer: number | null = null

export function watchMeters(painter: Painter): () => void {
  painters.add(painter)
  if (meterTimer === null) {
    meterTimer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return
      audioEngine.meters()
        .then(reading => { for (const paint of [...painters]) paint(reading) })
        .catch(() => { /* No engine, no reading: the bars stay where they fell to. */ })
    }, METER_POLL_MS)
  }
  return () => {
    painters.delete(painter)
    if (painters.size === 0 && meterTimer !== null) { window.clearInterval(meterTimer); meterTimer = null }
  }
}

/** One bar of a meter. `read` picks its peak out of a reading. */
export function Bar({ read }: { read: (reading: AudioMeters) => number }) {
  const cover = useRef<HTMLSpanElement>(null)
  const reader = useRef(read)
  reader.current = read
  useEffect(() => {
    let shown = 0
    return watchMeters(reading => {
      shown = Math.max(meterFraction(reader.current(reading)), shown * FALL)
      if (cover.current) cover.current.style.transform = `scaleX(${1 - shown})`
    })
  }, [])
  return <span className="rd-so-track"><span className="rd-so-cover" ref={cover} /></span>
}

// Whether the output has hit the top since it was last cleared. The transport watches for it
// all the time, so the sheet knows about a clip from before it was opened.
let clipped = false
const clipListeners = new Set<() => void>()
export function setClipped(next: boolean): void {
  if (clipped === next) return
  clipped = next
  for (const listener of clipListeners) listener()
}
const subscribeClip = (listener: () => void): (() => void) => { clipListeners.add(listener); return () => clipListeners.delete(listener) }
export const useClipped = (): boolean => useSyncExternalStore(subscribeClip, () => clipped)

// ── Small controls ───────────────────────────────────────────────────────────

/** A level in dB, dragged. Double-click is normal. */
export function Fader({ value, onChange, floor, top, label, id }: { value: number; onChange: (db: number) => void; floor: number; top: number; label: string; id?: string }) {
  return (
    <input
      id={id} type="range" className="rd-so-vol" aria-label={label} min={floor} max={top} step={0.5} value={value}
      style={{ '--at': `${((value - floor) / (top - floor)) * 100}%` } as React.CSSProperties}
      onChange={e => onChange(Number(e.target.value))}
      onDoubleClick={() => onChange(0)}
      title={`${label} ${formatDb(value)}. Double-click for normal.`}
    />
  )
}

/** A level as it is said: normal, or how far from it. */
export const levelWord = (db: number): string => (db === 0 ? 'normal' : formatDb(db))

export function Volume() {
  const db = useSyncExternalStore(subscribeMaster, masterDb)
  return <Fader value={db} onChange={setMasterDb} floor={MASTER_FLOOR_DB} top={MASTER_TOP_DB} label="Volume" />
}

/** A thing that opens a small editor under itself when pressed, as a word does: here, a bar of the meter. */
export function Pop({ open, onOpen, label, title, children }: { open: boolean; onOpen: (open: boolean) => void; label: ReactNode; title: string; children: ReactNode }) {
  const wrap = useRef<HTMLSpanElement>(null)
  const pop = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent): void => { if (wrap.current && !wrap.current.contains(e.target as Node)) onOpen(false) }
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopPropagation(); onOpen(false) } }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key, true) }
  }, [open, onOpen])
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
    <span className="rd-so-pop" ref={wrap}>
      <button className="rd-so-pop-b" title={title} aria-expanded={open} onClick={() => onOpen(!open)}>{label}</button>
      {open && <span className="rd-tok-pop" ref={pop}>{children}</span>}
    </span>
  )
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return <button className="rd-switch" role="switch" aria-checked={on} aria-label={label} title={label} onClick={() => onChange(!on)} />
}

/** Something wrong, said where the meter is, with what to do about it beside it. */
export function Warn({ children, fixes }: { children: ReactNode; fixes?: ReactNode }) {
  return (
    <div className="rd-so-warn" role="status">
      <Ico name="warn" />
      <p>{children}</p>
      {fixes !== undefined && <span className="rd-so-fixes">{fixes}</span>}
    </div>
  )
}

export const times = (count: number): string => (count === 1 ? 'once' : count === 2 ? 'twice' : `${count.toLocaleString()} times`)
export const kHz = (hz: number): string => `${Math.round(hz / 100) / 10} kHz`
