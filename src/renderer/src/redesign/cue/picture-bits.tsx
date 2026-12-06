import { useRef, useState, type ComponentType, type PointerEvent as ReactPointerEvent } from 'react'
import { DEFAULT_BEZIER, shapePath, type FadeShape, type FadeShapePreset } from '../../../../shared/fadeShape'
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

// ── The shape of a fade ──────────────────────────────────────────────────────

export type ShapeChoice = FadeShapePreset | 'bezier'

/** How each shape is said of a fade. */
export const SHAPE_SAID: Record<ShapeChoice, string> = {
  linear: 'steady',
  sCurve: 'gentle at both ends',
  logarithmic: 'quick at first',
  exponential: 'slow at first',
  equalPower: 'equal power',
  bezier: 'a curve of your own'
}

const CHOICES: ShapeChoice[] = ['linear', 'sCurve', 'logarithmic', 'exponential', 'equalPower', 'bezier']
const SAMPLE: FadeShape = { kind: 'bezier', x1: 0.1, y1: 0.7, x2: 0.9, y2: 0.3 }
const PLOT_W = 190
const PLOT_H = 100

/** A fade's shape drawn small enough to sit beside its name. */
export function ShapeGlyph({ shape }: { shape: FadeShape }) {
  return <svg className="rd-pc-glyph" viewBox="-1 -1 20 13" aria-hidden="true"><path d={shapePath(shape, 18, 11)} /></svg>
}

/**
 * Chooses how a fade runs. Each shape is drawn beside its name, and the curve drawn is the
 * curve that plays; a curve of the user's own has two handles to drag.
 */
export function ShapeEditor({ shape, onChange }: {
  /** The shape as it plays now. */
  shape: FadeShape
  onChange: (shape: FadeShape) => void
}) {
  const svg = useRef<SVGSVGElement>(null)
  const choice: ShapeChoice = shape.kind === 'bezier' ? 'bezier' : shape.preset
  const own = shape.kind === 'bezier' ? shape : null
  const drag = (handle: 1 | 2) => (event: ReactPointerEvent<SVGCircleElement>): void => {
    if (own === null || svg.current === null) return
    const plot = svg.current
    event.preventDefault()
    const move = (moved: PointerEvent): void => {
      const box = plot.getBoundingClientRect()
      const x = Math.round(Math.min(1, Math.max(0, (moved.clientX - box.left) / box.width)) * 1000) / 1000
      const y = Math.round(Math.min(1, Math.max(0, 1 - (moved.clientY - box.top) / box.height)) * 1000) / 1000
      onChange(handle === 1 ? { ...own, x1: x, y1: y } : { ...own, x2: x, y2: y })
    }
    const up = (): void => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  return (
    <span className="rd-pc-shape">
      <span className="rd-pick">
        {CHOICES.map(entry => (
          <button key={entry} data-on={entry === choice} onClick={() => onChange(entry === 'bezier' ? (own ?? DEFAULT_BEZIER) : { kind: 'preset', preset: entry })}>
            <ShapeGlyph shape={entry === 'bezier' ? (own ?? SAMPLE) : { kind: 'preset', preset: entry }} />{SHAPE_SAID[entry]}
          </button>
        ))}
      </span>
      {own !== null && (
        <svg ref={svg} className="rd-pc-plot" viewBox={`0 0 ${PLOT_W} ${PLOT_H}`} width={PLOT_W} height={PLOT_H} role="img" aria-label="The curve, start to end. Drag its two handles.">
          <line className="rd-pc-plot-even" x1={0} y1={PLOT_H} x2={PLOT_W} y2={0} />
          <path className="rd-pc-plot-curve" d={shapePath(own, PLOT_W, PLOT_H)} />
          <line className="rd-pc-plot-arm" x1={0} y1={PLOT_H} x2={own.x1 * PLOT_W} y2={PLOT_H - own.y1 * PLOT_H} />
          <line className="rd-pc-plot-arm" x1={PLOT_W} y1={0} x2={own.x2 * PLOT_W} y2={PLOT_H - own.y2 * PLOT_H} />
          <circle className="rd-pc-plot-handle" cx={own.x1 * PLOT_W} cy={PLOT_H - own.y1 * PLOT_H} r={7} onPointerDown={drag(1)} />
          <circle className="rd-pc-plot-handle" cx={own.x2 * PLOT_W} cy={PLOT_H - own.y2 * PLOT_H} r={7} onPointerDown={drag(2)} />
        </svg>
      )}
    </span>
  )
}
