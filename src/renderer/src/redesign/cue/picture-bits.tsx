import { useState, type ComponentType } from 'react'
import './picture.css'

export { Drop } from './parts'

// Small things the picture and light cues' details are written with.


/** A slider with what it reads beside it, for a word's editor. */
export function Slide({ value, onChange, min = 0, max = 1, step = 0.01, reads }: { value: number; onChange: (value: number) => void; min?: number; max?: number; step?: number; reads: string }) {
  return (
    <span className="rd-slide">
      <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.currentTarget.value))} />
      {reads}
    </span>
  )
}

export const tenth = (value: number): number => Math.round(value * 10) / 10
/** A share (0–1) as the percent that is typed for it, to one decimal place. */
export const asPercent = (share: number): number => Math.round(share * 1000) / 10
/** A time in a file, as a waveform writes it: "1:02.5". */
export function fileTime(ms: number): string {
  const tenths = Math.round(Math.max(0, ms) / 100)
  return `${Math.floor(tenths / 600)}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`
}

/** Details that start afresh for each cue: nothing half-open in one cue's is there in the next. */
export function fresh<P extends { cue: { id: string } }>(Inner: ComponentType<P>): ComponentType<P> {
  return function Fresh(props: P) { return <Inner key={props.cue.id} {...props} /> }
}

export interface Kept { has: (id: string) => boolean; keep: (id: string) => void; drop: (id: string) => void }

/**
 * The sentences that were asked for and are still at their plain values: "on layer 1". One
 * stays until its cross is pressed or another cue is chosen, so a sentence that was just
 * added does not vanish because nothing in it was changed yet.
 */
export function useKept(): Kept {
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set())
  return {
    has: id => kept.has(id),
    keep: id => setKept(was => new Set(was).add(id)),
    drop: id => setKept(was => { const next = new Set(was); next.delete(id); return next })
  }
}

// The shape of a fade is every fading cue's: see shape.tsx.
export { ShapeEditor, ShapeGlyph, SHAPE_SAID, type ShapeChoice } from './shape'
