import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { useStore } from '../store'
import { normalizeVideoOutputs, type OutputStatus, type OutputWarp, type VideoOutput } from '../../../shared/visual'
import { invert3, isConvexQuad, project, squareToQuad, warpQuad, type Mat3, type Point } from '../../../shared/visualWarp'
import { Ico } from './icons'
import { useWords } from './words'

// Lining a screen up with what it is thrown onto. The picture the screen is showing is drawn
// large, with a handle on each corner and one on each edge: a corner is dragged to where the
// picture should reach, an edge is pulled inward to fade the picture out towards it (for two
// projectors that overlap). The handle last touched is said as a sentence under the picture,
// with its numbers as words, for the last millimetre.

/** How often the picture is fetched while a screen is being lined up. */
const SHOT_MS = 250
/** How far past the screen's own edge a handle can be dragged, in pixels of this page. */
const PAD = 26
/** One press of an arrow key, as a fraction of the screen; with Shift it is ten of them. */
const NUDGE = 0.001

type Edge = 'left' | 'right' | 'top' | 'bottom'
type Handle = { kind: 'corner'; index: number } | { kind: 'edge'; edge: Edge }

const EDGES: readonly Edge[] = ['left', 'right', 'top', 'bottom']
/** The corners in the order a warp keeps them, each with the edges it is measured in from. */
const CORNERS = [
  { name: 'top left', side: 'left', level: 'top', sx: 1, sy: 1 },
  { name: 'top right', side: 'right', level: 'top', sx: -1, sy: 1 },
  { name: 'bottom right', side: 'right', level: 'bottom', sx: -1, sy: -1 },
  { name: 'bottom left', side: 'left', level: 'bottom', sx: 1, sy: -1 }
] as const

const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1]
const idOf = (handle: Handle): string => handle.kind === 'corner' ? `corner${handle.index}` : handle.edge
const hold = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max)
const fine = (value: number): number => Math.round(value * 10000) / 10000
/** A fraction as the percent a person reads: two places, and no trailing noughts. */
const pct = (unit: number): number => Math.round(unit * 10000) / 100

/** What is said about a screen that has been lined up, or null for one that has not. */
export function linedUp(warp: OutputWarp): string | null {
  const pinned = warp.corners.some(corner => corner.x !== 0 || corner.y !== 0)
  const soft = EDGES.filter(edge => warp.blend[edge] > 0)
  const edges = soft.length === 0 ? null
    : soft.length === 4 ? 'all four edges are soft'
    : soft.length === 1 ? `its ${soft[0]} edge is soft`
    : `its ${soft.slice(0, -1).join(', ')} and ${soft[soft.length - 1]} edges are soft`
  if (!pinned && edges === null) return null
  const said = pinned ? (edges === null ? 'its corners are pinned' : `its corners are pinned and ${edges}`) : edges!
  return `${said.charAt(0).toUpperCase()}${said.slice(1)}.`
}

// One drag, or one run of arrow presses on one handle, is one step of undo: the first write
// of it goes through the store's own action, which records it, and the rest replace what that
// write put there. Anything else that touches the history in between starts a new step.
let gesture: { key: string; at: number; past: unknown } | null = null
let drags = 0

function keepWarp(id: string, warp: OutputWarp, key: string, timed: boolean): void {
  const state = useStore.getState()
  const now = Date.now()
  const full = `${id}:${key}`
  const fresh = gesture === null || gesture.key !== full || gesture.past !== state.past || (timed && now - gesture.at > 1000)
  if (fresh) state.updateVideoOutput(id, { warp })
  else useStore.setState(s => ({ videoOutputs: normalizeVideoOutputs(s.videoOutputs.map(output => output.id === id ? { ...output, warp } : output)) }))
  gesture = { key: full, at: now, past: useStore.getState().past }
}

/**
 * A number that is typed. `live` keeps every number as it is typed, so the picture follows;
 * without it the number is kept on Enter or on leaving the field, so a half-typed size is
 * never held to its range.
 */
export function Amount({ value, onKeep, min, max, step = 1, unit, live = false, label, focus = true }: {
  value: number; onKeep: (value: number) => void; min: number; max: number; step?: number; unit?: string; live?: boolean; label: string; focus?: boolean
}) {
  const [text, setText] = useState(String(value))
  const state = useRef({ text, kept: value, onKeep })
  state.current.text = text
  state.current.onKeep = onKeep
  const keep = (raw: string): void => {
    const next = Number(raw)
    if (raw.trim() === '' || !Number.isFinite(next)) return
    const held = hold(next, min, max)
    if (held === state.current.kept) return
    state.current.kept = held
    state.current.onKeep(held)
  }
  // A word's editor is taken away when something else is pressed, before the field can say it
  // was left: what was typed is kept then too.
  useEffect(() => () => keep(state.current.text), [])
  return (
    <>
      <input
        type="number" autoFocus={focus} value={text} min={min} max={max} step={step} aria-label={label}
        onFocus={e => e.currentTarget.select()}
        onChange={e => { setText(e.currentTarget.value); if (live) keep(e.currentTarget.value) }}
        onBlur={e => keep(e.currentTarget.value)}
      />
      {unit}
    </>
  )
}

export function LineUp({ output, status, preview }: { output: VideoOutput; status: OutputStatus | undefined; preview: string | null }) {
  const words = useWords(output.id)
  const [shot, setShot] = useState<string | null>(preview)
  const [natural, setNatural] = useState<number | null>(null)
  const [selected, setSelected] = useState<Handle | null>(null)
  const [folded, setFolded] = useState(false)
  const frame = useRef<HTMLDivElement>(null)
  const drag = useRef<{ handle: Handle; dx: number; dy: number; key: string } | null>(null)
  const pending = useRef<{ u: number; v: number } | null>(null)
  const raf = useRef(0)

  // The picture, fetched often enough that a dragged corner is seen to move.
  useEffect(() => {
    let cancelled = false
    let waiting = false
    const fetch = (): void => {
      if (waiting) return
      waiting = true
      void window.cuerunner.output.preview(output.id)
        .then(url => { if (!cancelled && url !== null) setShot(url) })
        .catch(() => {})
        .finally(() => { waiting = false })
    }
    fetch()
    const timer = setInterval(fetch, SHOT_MS)
    return () => { cancelled = true; clearInterval(timer) }
  }, [output.id])

  useEffect(() => () => cancelAnimationFrame(raf.current), [])
  useEffect(() => {
    if (!folded) return
    const timer = setTimeout(() => setFolded(false), 3000)
    return () => clearTimeout(timer)
  }, [folded])

  const warp = output.warp
  const quad = warpQuad(warp.corners)
  const convex = isConvexQuad(quad)
  // Where the screen draws the picture: pinned, unless it cannot pin (no graphics card) or
  // the corners fold it over itself.
  const pinned = convex && status?.renderer !== 'canvas'
  const forward = pinned ? squareToQuad(quad) ?? IDENTITY : IDENTITY
  const back = invert3(forward) ?? IDENTITY
  const at = (u: number, v: number): Point => project(forward, u, v)
  const edgeAt: Record<Edge, Point> = {
    left: at(warp.blend.left, 0.5),
    right: at(1 - warp.blend.right, 0.5),
    top: at(0.5, warp.blend.top),
    bottom: at(0.5, 1 - warp.blend.bottom)
  }
  const place = (handle: Handle): Point => handle.kind === 'corner' ? quad[handle.index] : edgeAt[handle.edge]

  /** The warp as the store has it this instant: a drag writes many times between renders. */
  const current = (): OutputWarp => useStore.getState().videoOutputs.find(candidate => candidate.id === output.id)?.warp ?? warp

  const setCorner = (index: number, next: Point, key: string, timed: boolean): void => {
    const now = current()
    const corners = now.corners.map((corner, i) => i === index ? { x: fine(hold(next.x, -1, 1)), y: fine(hold(next.y, -1, 1)) } : corner) as OutputWarp['corners']
    // A corner dragged across another folds the picture over itself, which the screen will
    // not draw: the corner stops where the picture still holds.
    if (isConvexQuad(warpQuad(now.corners)) && !isConvexQuad(warpQuad(corners))) { setFolded(true); return }
    keepWarp(output.id, { ...now, corners }, key, timed)
  }
  const setEdge = (edge: Edge, value: number, key: string, timed: boolean): void => {
    const now = current()
    keepWarp(output.id, { ...now, blend: { ...now.blend, [edge]: fine(hold(value, 0, 0.5)) } }, key, timed)
  }

  /** Puts a handle at a point of the screen, in fractions of its width and height. */
  const moveTo = (handle: Handle, u: number, v: number, key: string): void => {
    if (handle.kind === 'corner') {
      const base = warpQuad([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }])[handle.index]
      setCorner(handle.index, { x: u - base.x, y: v - base.y }, key, false)
      return
    }
    const inPicture = project(back, u, v)
    const value = handle.edge === 'left' ? inPicture.x : handle.edge === 'right' ? 1 - inPicture.x : handle.edge === 'top' ? inPicture.y : 1 - inPicture.y
    setEdge(handle.edge, value, key, false)
  }

  const pointerAt = (e: ReactPointerEvent): { u: number; v: number } | null => {
    const rect = frame.current?.getBoundingClientRect()
    if (rect === undefined || rect.width === 0 || rect.height === 0) return null
    return { u: (e.clientX - rect.left) / rect.width, v: (e.clientY - rect.top) / rect.height }
  }
  const down = (handle: Handle) => (e: ReactPointerEvent<HTMLButtonElement>): void => {
    if (e.button !== 0) return
    const point = pointerAt(e)
    if (point === null) return
    const here = place(handle)
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { handle, dx: point.u - here.x, dy: point.v - here.y, key: `drag${++drags}` }
    setSelected(handle)
  }
  const move = (e: ReactPointerEvent<HTMLButtonElement>): void => {
    const dragging = drag.current
    const point = pointerAt(e)
    const rect = frame.current?.getBoundingClientRect()
    if (dragging === null || point === null || rect === undefined) return
    const mx = PAD / rect.width
    const my = PAD / rect.height
    pending.current = { u: hold(point.u - dragging.dx, -mx, 1 + mx), v: hold(point.v - dragging.dy, -my, 1 + my) }
    if (raf.current !== 0) return
    raf.current = requestAnimationFrame(() => {
      raf.current = 0
      const target = pending.current
      const live = drag.current
      if (target !== null && live !== null) moveTo(live.handle, target.u, target.v, live.key)
    })
  }
  const up = (): void => { drag.current = null; pending.current = null }

  const key = (handle: Handle) => (e: ReactKeyboardEvent): void => {
    const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
    const dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
    if (dx === 0 && dy === 0) return
    e.preventDefault()
    e.stopPropagation()
    const step = e.shiftKey ? NUDGE * 10 : NUDGE
    const now = current()
    if (handle.kind === 'corner') {
      const corner = now.corners[handle.index]
      setCorner(handle.index, { x: corner.x + dx * step, y: corner.y + dy * step }, `key${idOf(handle)}`, true)
      return
    }
    const along = handle.edge === 'left' ? dx : handle.edge === 'right' ? -dx : handle.edge === 'top' ? dy : -dy
    if (along !== 0) setEdge(handle.edge, now.blend[handle.edge] + along * step, `key${idOf(handle)}`, true)
  }
  const back0 = (handle: Handle) => (): void => {
    if (handle.kind === 'corner') setCorner(handle.index, { x: 0, y: 0 }, `zero${idOf(handle)}`, true)
    else setEdge(handle.edge, 0, `zero${idOf(handle)}`, true)
  }

  // The screen's own picture sits letterboxed in its window, and the picture fetched is of
  // the window: the handles are laid over the part of it that is the screen.
  const composed = (status?.open ? status.width : output.width) / Math.max(1, status?.open ? status.height : output.height)
  const shown = natural ?? composed
  const inset: CSSProperties = shown > composed
    ? { top: 0, height: '100%', width: `${composed / shown * 100}%`, left: `${(1 - composed / shown) * 50}%` }
    : { left: 0, width: '100%', height: `${shown / composed * 100}%`, top: `${(1 - shown / composed) * 50}%` }
  const spot = (point: Point): CSSProperties => ({
    left: `clamp(${-PAD}px, ${point.x * 100}%, calc(100% + ${PAD}px))`,
    top: `clamp(${-PAD}px, ${point.y * 100}%, calc(100% + ${PAD}px))`
  })
  const points = (list: Point[]): string => list.map(point => `${fine(point.x * 100)},${fine(point.y * 100)}`).join(' ')
  const band: Record<Edge, Point[]> = {
    left: [at(0, 0), at(warp.blend.left, 0), at(warp.blend.left, 1), at(0, 1)],
    right: [at(1, 0), at(1 - warp.blend.right, 0), at(1 - warp.blend.right, 1), at(1, 1)],
    top: [at(0, 0), at(0, warp.blend.top), at(1, warp.blend.top), at(1, 0)],
    bottom: [at(0, 1), at(0, 1 - warp.blend.bottom), at(1, 1 - warp.blend.bottom), at(1, 1)]
  }
  const anySoft = EDGES.some(edge => warp.blend[edge] > 0)
  const isOn = (handle: Handle): boolean => selected !== null && idOf(selected) === idOf(handle)

  const corner = selected?.kind === 'corner' ? CORNERS[selected.index] : null
  const cornerAt = selected?.kind === 'corner' ? warp.corners[selected.index] : null

  return (
    <>
      <div className="rd-sn-stage" style={{ '--rd-sn-shape': shown } as CSSProperties}>
        <div className="rd-sn-shot">
          {shot !== null
            ? <img src={shot} alt={`What ${output.name} is showing`} draggable={false} onLoad={e => { const img = e.currentTarget; if (img.naturalHeight > 0) setNatural(img.naturalWidth / img.naturalHeight) }} />
            : <span>{status === undefined || !status.open ? 'Opening…' : 'No picture yet'}</span>}
          <div className="rd-sn-frame" ref={frame} style={inset}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {EDGES.filter(edge => warp.blend[edge] > 0).map(edge => (
                <g key={edge} data-on={selected?.kind === 'edge' && selected.edge === edge}>
                  <polygon className="rd-sn-band" points={points(band[edge])} />
                  <polyline className="rd-sn-soft" points={points(band[edge].slice(1, 3))} />
                </g>
              ))}
              <polygon className="rd-sn-quad" points={points(quad)} />
            </svg>
            {EDGES.map(edge => {
              const handle: Handle = { kind: 'edge', edge }
              return (
                <button
                  key={edge} className="rd-sn-h" data-kind="edge" data-edge={edge} data-on={isOn(handle)} style={spot(edgeAt[edge])}
                  aria-label={`The ${edge} edge`} title={`The ${edge} edge. Pull it inward to fade the picture out. Double-click to put it back.`}
                  onPointerDown={down(handle)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
                  onFocus={() => setSelected(handle)} onKeyDown={key(handle)} onDoubleClick={back0(handle)}
                />
              )
            })}
            {CORNERS.map((entry, index) => {
              const handle: Handle = { kind: 'corner', index }
              return (
                <button
                  key={entry.name} className="rd-sn-h" data-kind="corner" data-corner={index} data-on={isOn(handle)} style={spot(quad[index])}
                  aria-label={`The ${entry.name} corner`} title={`The ${entry.name} corner. Drag it to where the picture should reach. Double-click to put it back.`}
                  onPointerDown={down(handle)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
                  onFocus={() => setSelected(handle)} onKeyDown={key(handle)} onDoubleClick={back0(handle)}
                />
              )
            })}
          </div>
        </div>
      </div>

      {selected === null && !anySoft ? (
        <p className="rd-say-soft">Drag a corner to where the picture should reach. Pull an edge inward to fade the picture out towards it.</p>
      ) : (
        <p className="rd-say">
          {corner !== null && cornerAt !== null && selected?.kind === 'corner' && (
            <>
              The {corner.name} corner sits{' '}
              {words.tok(`x${selected.index}`, `${pct(cornerAt.x * corner.sx)}%`, (
                <span className="rd-num-edit">
                  <Amount key={`x${selected.index}`} label={`In from the ${corner.side}`} value={pct(cornerAt.x * corner.sx)} min={-100} max={100} step={0.1} unit="%" live
                    onKeep={value => setCorner(selected.index, { x: value / 100 * corner.sx, y: current().corners[selected.index].y }, `type-x${selected.index}`, true)} />
                </span>
              ))}
              {' '}in from the {corner.side} and{' '}
              {words.tok(`y${selected.index}`, `${pct(cornerAt.y * corner.sy)}%`, (
                <span className="rd-num-edit">
                  <Amount key={`y${selected.index}`} label={corner.level === 'top' ? 'Down from the top' : 'Up from the bottom'} value={pct(cornerAt.y * corner.sy)} min={-100} max={100} step={0.1} unit="%" live
                    onKeep={value => setCorner(selected.index, { x: current().corners[selected.index].x, y: value / 100 * corner.sy }, `type-y${selected.index}`, true)} />
                </span>
              ))}
              {corner.level === 'top' ? ' down from the top.' : ' up from the bottom.'}
            </>
          )}
          {selected?.kind === 'edge' && (
            <>
              The {selected.edge} edge fades out over{' '}
              {words.tok(selected.edge, `${pct(warp.blend[selected.edge])}%`, (
                <span className="rd-num-edit">
                  <Amount key={selected.edge} label={`How much of the picture the ${selected.edge} edge fades over`} value={pct(warp.blend[selected.edge])} min={0} max={50} step={0.1} unit="%" live
                    onKeep={value => setEdge(selected.edge, value / 100, `type-${selected.edge}`, true)} />
                </span>
              ))}
              {' '}of the picture.
            </>
          )}
          {anySoft && (
            <>
              {selected !== null && ' '}Soft edges fade on a curve of{' '}
              {words.tok('curve', String(Math.round(warp.gamma * 100) / 100), (
                <span className="rd-sn-curve">
                  <span className="rd-slide">
                    <input
                      type="range" min={0.1} max={5} step={0.1} value={warp.gamma} aria-label="The curve soft edges fade on"
                      onChange={e => { const gamma = Number(e.currentTarget.value); if (Number.isFinite(gamma)) keepWarp(output.id, { ...current(), gamma: hold(gamma, 0.1, 5) }, 'curve', true) }}
                    />
                    {(Math.round(warp.gamma * 10) / 10).toFixed(1)}
                  </span>
                  <small>Lower it if the overlap looks dark, raise it if it looks bright.</small>
                </span>
              ))}.
            </>
          )}
          {selected !== null && <span className="rd-sn-keys"> The arrow keys move it.</span>}
        </p>
      )}

      {folded && <p className="rd-sn-warn"><Ico name="warn" /><span>A corner cannot cross another: the picture would fold over itself.</span></p>}
      {!convex && !folded && <p className="rd-sn-warn"><Ico name="warn" /><span>The corners fold the picture over itself, so it is drawn without them. Move one back.</span></p>}
      {status?.renderer === 'canvas' && warp.corners.some(entry => entry.x !== 0 || entry.y !== 0) && (
        <p className="rd-sn-warn"><Ico name="warn" /><span>This computer is drawing this screen without its graphics card, so its picture is not pinned to the corners.</span></p>
      )}
    </>
  )
}
