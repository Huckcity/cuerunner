import { useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { DEFAULT_BEZIER, FADE_SHAPE_PRESETS, shapePath, type FadeShape, type FadeShapePreset } from '../../../../shared/fadeShape'
import './shape.css'

// How a fade runs, for every cue that fades: a sound coming in, a picture dissolving, a light
// changing, a fade cue. One set of words, one way to choose, one curve to draw.

export type ShapeChoice = FadeShapePreset | 'bezier'
export type DrawnShape = Extract<FadeShape, { kind: 'bezier' }>

/** How each shape is said of a fade. */
export const SHAPE_SAID: Record<ShapeChoice, string> = {
  linear: 'steady',
  sCurve: 'gentle at both ends',
  logarithmic: 'quick at first',
  exponential: 'slow at first',
  equalPower: 'equal power',
  bezier: 'a curve of your own'
}

export const SHAPE_CHOICES: ShapeChoice[] = [...FADE_SHAPE_PRESETS, 'bezier']

export const choiceOf = (shape: FadeShape): ShapeChoice => shape.kind === 'bezier' ? 'bezier' : shape.preset

/** What "a curve of your own" looks like in the list before one has been drawn. */
const SAMPLE: DrawnShape = { kind: 'bezier', x1: 0.1, y1: 0.7, x2: 0.9, y2: 0.3 }

/**
 * A fade's shape drawn small enough to sit in a word or beside its name. `down` draws it falling,
 * as a fade out. Beside its name it is only a drawing (`named`): said once, by the name.
 */
export function ShapeGlyph({ shape, down = false, named = false }: { shape: FadeShape; down?: boolean; named?: boolean }) {
  const said = named ? { 'aria-hidden': true } : { role: 'img', 'aria-label': SHAPE_SAID[choiceOf(shape)] }
  return (
    <svg className="rd-shape-glyph" viewBox="-1 -1 20 13" {...said}>
      <path d={shapePath(shape, 18, 11)} transform={down ? 'translate(0 11) scale(1 -1)' : undefined} />
    </svg>
  )
}

/** The shapes by name, each drawn beside its name as it will play. */
export function ShapePick({ value, drawn, down = false, onChange }: {
  value: ShapeChoice
  /** The curve of the user's own, if one has been drawn: it is what that choice shows. */
  drawn?: DrawnShape | null
  down?: boolean
  onChange: (choice: ShapeChoice) => void
}) {
  return (
    <span className="rd-pick rd-shape-pick">
      {SHAPE_CHOICES.map(entry => (
        <button key={entry} data-on={entry === value} onClick={() => onChange(entry)}>
          <ShapeGlyph shape={entry === 'bezier' ? (drawn ?? SAMPLE) : { kind: 'preset', preset: entry }} down={down} named />{SHAPE_SAID[entry]}
        </button>
      ))}
    </span>
  )
}

const PLOT_W = 240
const PLOT_H = 120

/**
 * A curve drawn by hand: time runs left to right and the change bottom to top (top to bottom
 * for a fade out, `down`). Its two handles are dragged. `wide` lets it fill the box it is in.
 */
export function ShapePlot({ shape, down = false, wide = false, onChange }: { shape: DrawnShape; down?: boolean; wide?: boolean; onChange: (shape: DrawnShape) => void }) {
  const svg = useRef<SVGSVGElement>(null)
  const drag = (handle: 1 | 2) => (event: ReactPointerEvent<SVGCircleElement>): void => {
    const plot = svg.current
    if (plot === null) return
    event.preventDefault()
    const move = (moved: PointerEvent): void => {
      const box = plot.getBoundingClientRect()
      const round = (n: number): number => Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000
      const x = round((moved.clientX - box.left) / box.width)
      const up = 1 - (moved.clientY - box.top) / box.height
      const y = round(down ? 1 - up : up)
      onChange(handle === 1 ? { ...shape, x1: x, y1: y } : { ...shape, x2: x, y2: y })
    }
    const up = (): void => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const at = (y: number): number => (down ? y : 1 - y) * PLOT_H
  return (
    <svg
      ref={svg} className="rd-shape-plot" data-wide={wide} viewBox={`0 0 ${PLOT_W} ${PLOT_H}`}
      width={wide ? undefined : PLOT_W} height={wide ? undefined : PLOT_H}
      role="img" aria-label="The curve, start to end. Drag its two handles."
    >
      <line className="rd-shape-even" x1={0} y1={at(0)} x2={PLOT_W} y2={at(1)} />
      <line className="rd-shape-arm" x1={0} y1={at(0)} x2={shape.x1 * PLOT_W} y2={at(shape.y1)} />
      <line className="rd-shape-arm" x1={PLOT_W} y1={at(1)} x2={shape.x2 * PLOT_W} y2={at(shape.y2)} />
      <path className="rd-shape-curve" d={shapePath(shape, PLOT_W, PLOT_H)} transform={down ? `translate(0 ${PLOT_H}) scale(1 -1)` : undefined} />
      <circle className="rd-shape-handle" data-handle="1" cx={shape.x1 * PLOT_W} cy={at(shape.y1)} r={7} onPointerDown={drag(1)} />
      <circle className="rd-shape-handle" data-handle="2" cx={shape.x2 * PLOT_W} cy={at(shape.y2)} r={7} onPointerDown={drag(2)} />
    </svg>
  )
}

/** Chooses how a fade runs, for a word's editor: the shapes by name, and the curve to draw when it is one of the user's own. */
export function ShapeEditor({ shape, down = false, onChange }: {
  /** The shape as it plays now. */
  shape: FadeShape
  down?: boolean
  onChange: (shape: FadeShape) => void
}) {
  const own = shape.kind === 'bezier' ? shape : null
  return (
    <span className="rd-shape">
      <ShapePick value={choiceOf(shape)} drawn={own} down={down} onChange={choice => onChange(choice === 'bezier' ? (own ?? DEFAULT_BEZIER) : { kind: 'preset', preset: choice })} />
      {own !== null && <span className="rd-shape-inset rd-dark"><ShapePlot shape={own} down={down} onChange={onChange} /></span>}
    </span>
  )
}
