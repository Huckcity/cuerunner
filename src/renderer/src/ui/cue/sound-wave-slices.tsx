import { memo, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../../store'
import type { AudioCue } from '../../../../shared/cue'
import { setPlayCount, SLICE_SKIP, SLICE_VAMP, type CueSlices } from '../../../../shared/slices'
import {
  drawnPieces, formatMarkerTime, inSliceView, labelFit, msToX, nudgeCount, pieceLabel, placeMarker, snapToOnset, xToMs,
  type SlicePlace, type SliceView
} from '../../utils/sliceMarkers'
import { Ico } from '../icons'
import { Num } from '../words'

// A cut-up sound's slices, on the waveform itself. A cut is a line with a grip at its top:
// held and moved, nudged with the arrows, taken out with Delete or its cross. Each slice
// between two cuts wears one chip saying how it plays, and pressing the chip changes that.

/** The band along the top of the waveform the chips and grips sit in, CSS px. */
export const CHIP_ROW_PX = 30

/** How far an arrow moves a cut or an end, ms: plain, with Shift, with Alt. */
export const NUDGE_MS = 10
export const NUDGE_SHIFT_MS = 100
export const NUDGE_ALT_MS = 1

/** The slices a cue has, or the one piece a cue without them is. */
export function slicesOf(cue: AudioCue): CueSlices {
  return cue.slices ?? { markers: [], playCounts: [1] }
}

/** Where the music is in the slices while the cue plays. */
export interface SliceLive {
  place: SlicePlace
  positionMs: number
}

/** A jump the playhead just made (a loop going round, a slice passed over), drawn for a moment. */
export interface SliceJump {
  id: number
  fromMs: number
  toMs: number
}

/** How a slice plays, in a word or two. */
export function countSaid(count: number): string {
  if (count < 0) return 'held'
  if (count === SLICE_SKIP) return 'skipped'
  return count === 1 ? 'once' : count === 2 ? 'twice' : `${count} times`
}

/** The narrowest the words about a slice going round are set in, CSS px: narrower, they would be a word a line. */
export const TURNING_MIN_PX = 120

/**
 * Where the words about the slice the music is going round in sit, under its chip: inside the
 * slice, set over as many lines as they need, so they never run on under the next slice's chip.
 * A slice too narrow for them has them centred under it, kept inside the drawing.
 */
export function turningPlace(left: number, right: number, width: number): { left: number; maxWidth: number } {
  const room = right - left - 8
  if (room >= TURNING_MIN_PX) return { left: left + 4, maxWidth: room }
  const wide = Math.max(0, Math.min(TURNING_MIN_PX, width - 8))
  return { left: Math.max(4, Math.min(width - 4 - wide, (left + right) / 2 - wide / 2)), maxWidth: wide }
}

/** What a chip says in the width its slice leaves it: the words, a shorter form, or nothing. */
function chipSays(count: number, width: number): { text: string; loop: boolean } {
  const words = countSaid(count)
  const held = count < 0
  if (width >= words.length * 6.6 + 16 + (held ? 16 : 0)) return { text: words, loop: held }
  if (labelFit(width) === 'none' || width < 22) return { text: '', loop: false }
  return held ? { text: '', loop: true } : { text: pieceLabel(count, 'short'), loop: false }
}

interface Props {
  cue: AudioCue
  /** The file's length, ms. */
  fileMs: number
  /** The window in view, with the width it is drawn at. */
  view: SliceView
  onsets: readonly number[]
  live: SliceLive | null
  jumps: SliceJump[]
  /** The release cue aimed at this sound, by name; null when there is none. */
  release: string | null
  /** Where an open chip's choices are hung: outside the drawing, which would cut them off. */
  host: HTMLElement | null
  /** Moves a cut onto the zero crossing beside it; resolves to where it went. */
  refine: (ms: number) => Promise<number>
  /** Takes cut `index` out, and says what became of its two slices. `byHand` is the cross, pressed with the mouse. */
  remove: (index: number, byHand?: boolean) => void
}

export const Slices = memo(function Slices({ cue, fileMs, view, onsets, live, jumps, release, host, refine, remove }: Props) {
  const setCueSlices = useStore(s => s.setCueSlices)
  const endSliceDrag = useStore(s => s.endSliceDrag)
  const selected = useStore(s => s.selectedSliceMarker)
  const selectSliceMarker = useStore(s => s.selectSliceMarker)

  const slices = slicesOf(cue)
  const cut = slices.markers.length > 0
  const regionStart = cue.startTime
  const regionEnd = cue.endTime ?? (fileMs > 0 ? fileMs : cue.duration)
  const pieces = cut ? drawnPieces(slices, regionStart, regionEnd) : []
  const selectedIndex = selected !== null && selected.cueId === cue.id && selected.index < slices.markers.length ? selected.index : null

  const layer = useRef<HTMLDivElement>(null)
  const drag = useRef<{ index: number; pointerId: number; moved: boolean } | null>(null)
  const [dragging, setDragging] = useState<number | null>(null)
  /** The slice whose chip is open, and where its choices hang from. */
  const [pick, setPick] = useState<{ piece: number; x: number; y: number } | null>(null)

  /** The cue as the store holds it now: a handler runs after the draw that made it. */
  const now = (): CueSlices => {
    const found = useStore.getState().cues.find(entry => entry.id === cue.id)
    return slicesOf(found?.type === 'audio' ? found as AudioCue : cue)
  }
  const move = (index: number, ms: number, gesture: string): void => setCueSlices(cue.id, placeMarker(now(), index, ms, fileMs), gesture)
  const setCount = (piece: number, count: number, gesture?: string): void => setCueSlices(cue.id, setPlayCount(now(), piece, count), gesture)
  const chipOf = (piece: number): HTMLElement | null => layer.current?.querySelector<HTMLElement>(`.rd-sw-chip[data-piece="${piece}"]`) ?? null

  // A window that moves under an open chip leaves its choices hanging from nowhere.
  useEffect(() => setPick(null), [view.startMs, view.spanMs, view.width, slices.markers.length])

  // ── Holding a cut ──

  const hold = (e: ReactPointerEvent<HTMLElement>, index: number): void => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { index, pointerId: e.pointerId, moved: false }
    setDragging(index)
    selectSliceMarker({ cueId: cue.id, index })
    // The grip takes the keyboard too, so the arrows and Delete act on what was just taken hold of.
    layer.current?.querySelector<HTMLElement>(`.rd-sw-grip[data-cut="${index}"]`)?.focus({ preventScroll: true })
  }
  const held = (e: ReactPointerEvent<HTMLElement>): void => {
    const current = drag.current
    if (current === null || current.pointerId !== e.pointerId) return
    const rect = layer.current?.getBoundingClientRect()
    if (rect === undefined) return
    const raw = xToMs(e.clientX - rect.left, view)
    // Shift is the free hand: no note pulls the cut while it is down.
    current.moved = true
    move(current.index, e.shiftKey ? raw : snapToOnset(raw, onsets, view), `drag:${current.index}`)
  }
  const letGo = (e: ReactPointerEvent<HTMLElement>): void => {
    const current = drag.current
    if (current === null || current.pointerId !== e.pointerId) return
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    drag.current = null
    setDragging(null)
    if (!current.moved || e.shiftKey) { endSliceDrag(); return }
    // Onto the zero crossing beside where it was let go, as part of the same edit.
    const placed = now().markers[current.index]
    void refine(placed).then(at => {
      if (now().markers[current.index] === placed && at !== placed) move(current.index, at, `drag:${current.index}`)
    }).finally(() => endSliceDrag())
  }

  const gripKey = (e: ReactKeyboardEvent<HTMLElement>, index: number): void => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      e.stopPropagation()
      const step = e.altKey ? NUDGE_ALT_MS : e.shiftKey ? NUDGE_SHIFT_MS : NUDGE_MS
      // A held arrow is one edit: its repeats fold into it until the key comes up.
      move(index, now().markers[index] + (e.key === 'ArrowLeft' ? -step : step), `nudge:${index}`)
      selectSliceMarker({ cueId: cue.id, index })
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      e.stopPropagation()
      remove(index)
    }
  }

  const chipKey = (e: ReactKeyboardEvent<HTMLElement>, piece: number): void => {
    // Space is GO wherever it is pressed: on a chip it must not open the choices as well.
    if (e.key === ' ') { e.preventDefault(); return }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      e.stopPropagation()
      setCount(piece, nudgeCount(now().playCounts[piece] ?? 1, e.key === 'ArrowUp' ? 1 : -1), `count:${piece}`)
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return
    // Straight from the keys: a number is that many times, 0 passes it over, H holds it.
    const count = /^[0-9]$/.test(e.key) ? Number(e.key) : /^[hv]$/i.test(e.key) ? SLICE_VAMP : null
    if (count === null) return
    e.preventDefault()
    e.stopPropagation()
    setCount(piece, count)
  }

  const openPick = (piece: number): void => {
    const chip = chipOf(piece)
    if (pick?.piece === piece || chip === null || host === null) { setPick(null); return }
    const at = chip.getBoundingClientRect()
    const within = host.getBoundingClientRect()
    setPick({ piece, x: at.left - within.left, y: at.bottom - within.top + 6 })
  }
  const closePick = (piece: number): void => {
    setPick(null)
    endSliceDrag()
    requestAnimationFrame(() => chipOf(piece)?.focus({ preventScroll: true }))
  }

  // ── Drawing ──

  const x = (ms: number): number => msToX(ms, view)
  const clampX = (value: number): number => Math.max(0, Math.min(view.width, value))
  const outside = (marker: number): boolean => marker <= regionStart || marker >= regionEnd
  const shown = pieces
    .filter(piece => piece.toMs >= view.startMs && piece.fromMs <= view.startMs + view.spanMs)
    .map(piece => ({ ...piece, left: clampX(x(piece.fromMs)), right: clampX(x(piece.toMs)) }))
    .filter(piece => piece.right - piece.left >= 0.5)

  /** Chips and grips in the order they come in the file, so Tab walks the sound left to right. */
  const row: Array<{ kind: 'chip'; order: number; at: number } | { kind: 'grip'; index: number; at: number }> = [
    ...shown.map((piece, order) => ({ kind: 'chip' as const, order, at: piece.fromMs + 1e-6 })),
    ...slices.markers.map((marker, index) => ({ kind: 'grip' as const, index, at: marker }))
  ].sort((a, b) => a.at - b.at)

  const chip = (order: number) => {
    const piece = shown[order]
    const room = piece.right - piece.left - 12
    const says = chipSays(piece.count, room)
    const playing = live !== null && live.place.piece === piece.index
    const name = `Slice ${pieces.findIndex(entry => entry.index === piece.index) + 1} of ${pieces.length}, from ${formatMarkerTime(piece.fromMs)} to ${formatMarkerTime(piece.toMs)}: ${countSaid(piece.count)}`
    return (
      <button
        key={`chip-${piece.index}`} type="button" className="rd-sw-chip"
        data-piece={piece.index} data-kind={piece.count < 0 ? 'held' : piece.count === SLICE_SKIP ? 'skipped' : undefined}
        data-playing={playing} data-open={pick?.piece === piece.index} data-bare={says.text === '' && !says.loop}
        style={{ left: (piece.left + piece.right) / 2, maxWidth: Math.max(6, room) }}
        aria-label={name} aria-haspopup="true" aria-expanded={pick?.piece === piece.index}
        title={`${name}. Press to change, or type a number`}
        onPointerDown={e => e.stopPropagation()}
        onDoubleClick={e => e.stopPropagation()}
        onClick={() => openPick(piece.index)}
        onKeyDown={e => chipKey(e, piece.index)}
        onKeyUp={() => endSliceDrag()}
      >
        {says.loop && <Ico name="loop" />}{says.text}
      </button>
    )
  }

  const grip = (index: number) => {
    const marker = slices.markers[index]
    if (!inSliceView(marker, view)) return null
    return (
      <div
        key={`grip-${index}`} className="rd-sw-grip" role="slider" tabIndex={0}
        data-cut={index} data-selected={selectedIndex === index} data-held={dragging === index} data-outside={outside(marker)}
        style={{ left: x(marker) }}
        aria-label={`Cut ${index + 1} of ${slices.markers.length}${outside(marker) ? ', outside the part that plays' : ''}`}
        aria-valuemin={0} aria-valuemax={Math.round(fileMs)} aria-valuenow={Math.round(marker)}
        aria-valuetext={`${formatMarkerTime(marker)}, then ${countSaid(slices.playCounts[index + 1] ?? 1)}`}
        title="Hold to move this cut (Shift to place it freely). Arrows nudge it, Delete takes it out"
        onPointerDown={e => hold(e, index)} onPointerMove={held} onPointerUp={letGo} onPointerCancel={letGo}
        onFocus={() => selectSliceMarker({ cueId: cue.id, index })}
        onKeyDown={e => gripKey(e, index)}
        onKeyUp={() => endSliceDrag()}
        onDoubleClick={e => e.stopPropagation()}
      />
    )
  }

  // What the slice the music is in says about itself while it goes round.
  const turning = live === null ? null : shown.find(piece => piece.index === live.place.piece && (piece.count < 0 || piece.count > 1)) ?? null
  const turningSays = turning === null || live === null ? ''
    : turning.count < 0
      ? `Pass ${live.place.pass}. ${release === null ? 'Nothing is set to release it yet' : `${release} lets it go`}`
      : `Pass ${Math.min(live.place.pass, turning.count)} of ${turning.count}`

  return (
    <div ref={layer} className="rd-sw-slices" data-cuts={slices.markers.length} data-playing-piece={live?.place.piece ?? undefined} data-pass={live?.place.pass ?? undefined}>
      {/* What a slice does is drawn down over its music: held is tinted, passed over is struck out. */}
      {shown.map(piece => {
        const playing = live !== null && live.place.piece === piece.index
        const kind = piece.count < 0 ? 'held' : piece.count === SLICE_SKIP ? 'skipped' : null
        if (kind === null && !playing) return null
        return <i key={`tint-${piece.index}`} className="rd-sw-tint" data-kind={kind ?? undefined} data-playing={playing} style={{ left: piece.left, width: piece.right - piece.left }} />
      })}

      {slices.markers.map((marker, index) => inSliceView(marker, view) && (
        <div key={`cut-${index}`} className="rd-sw-cut" data-cut={index} data-selected={selectedIndex === index} data-held={dragging === index} data-outside={outside(marker)} style={{ left: x(marker) }}>
          <i onPointerDown={e => hold(e, index)} onPointerMove={held} onPointerUp={letGo} onPointerCancel={letGo} onDoubleClick={e => e.stopPropagation()} />
          {dragging === index && <span className="rd-sw-at" data-side={x(marker) > view.width - 70 ? 'left' : 'right'}>{formatMarkerTime(marker)}</span>}
          {selectedIndex === index && dragging !== index && (
            <button
              type="button" className="rd-sw-cut-x" tabIndex={-1} title="Take this cut out" aria-label={`Take cut ${index + 1} out`}
              onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()} onClick={() => remove(index, true)}
            ><Ico name="x" /></button>
          )}
        </div>
      ))}

      {cut && (
        <div className="rd-sw-row" role="group" aria-label={`The slices of ${cue.name || 'this sound'}`}>
          {row.map(item => item.kind === 'chip' ? chip(item.order) : grip(item.index))}
        </div>
      )}

      {turning !== null && (
        <span
          className="rd-sw-turning" data-kind={turning.count < 0 ? 'held' : undefined}
          style={turningPlace(turning.left, turning.right, view.width)}
        >{turningSays}</span>
      )}

      {jumps.map(jump => {
        const from = clampX(x(jump.fromMs))
        const to = clampX(x(jump.toMs))
        return <i key={jump.id} className="rd-sw-jump" data-direction={jump.toMs < jump.fromMs ? 'back' : 'forward'} style={{ left: Math.min(from, to), width: Math.max(2, Math.abs(from - to)) }} />
      })}

      {pick !== null && host !== null && createPortal(
        <CountPick
          key={pick.piece}
          count={slices.playCounts[pick.piece] ?? 1}
          at={pick}
          chip={`.rd-sw-chip[data-piece="${pick.piece}"]`}
          onChoose={count => { setCount(pick.piece, count); closePick(pick.piece) }}
          onType={count => setCount(pick.piece, count, `typed:${pick.piece}`)}
          onClose={() => closePick(pick.piece)}
        />, host
      )}
    </div>
  )
})

// ── How a slice plays, chosen ───────────────────────────────────────────────

/**
 * The choices an open chip offers: once to four times as presses, more as a typed number, held
 * in a loop until it is released, or passed over. The arrows walk them, a number key chooses
 * that many times (0 passes the slice over), and Escape puts them away with nothing changed.
 */
function CountPick({ count, at, chip, onChoose, onType, onClose }: {
  count: number
  at: { x: number; y: number }
  /** The chip these hang from, which a press on does its own closing. */
  chip: string
  onChoose: (count: number) => void
  onType: (count: number) => void
  onClose: () => void
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const [more, setMore] = useState(count > 4)
  const [left, setLeft] = useState(at.x)
  // The waveform redraws on every frame while the sound plays: what the listeners call is read
  // through a ref, so they outlive those frames and the keyboard keeps its place.
  const act = useRef({ onChoose, onClose })
  act.current = { onChoose, onClose }

  // Kept inside the instrument: under its chip where there is room, against the edge where not.
  useLayoutEffect(() => {
    const el = ref.current
    const within = el?.parentElement
    if (el === null || within == null) return
    setLeft(Math.max(6, Math.min(at.x, within.clientWidth - el.offsetWidth - 6)))
  }, [at.x, more])

  useEffect(() => {
    (ref.current?.querySelector<HTMLElement>('button[data-on="true"]') ?? ref.current?.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); act.current.onClose(); return }
      const typing = e.target instanceof HTMLInputElement
      if (typing && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); act.current.onClose(); return }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        e.stopPropagation()
        const items = [...(ref.current?.querySelectorAll<HTMLElement>('button') ?? [])]
        const index = items.indexOf(document.activeElement as HTMLElement)
        items[(index + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus()
        return
      }
      const typed = /^[0-9]$/.test(e.key) ? Number(e.key) : /^[hv]$/i.test(e.key) ? SLICE_VAMP : null
      if (typed === null) return
      e.preventDefault()
      e.stopPropagation()
      act.current.onChoose(typed)
    }
    const away = (e: MouseEvent): void => {
      const target = e.target as HTMLElement | null
      if (ref.current?.contains(target) === true || target?.closest?.(chip) != null) return
      act.current.onClose()
    }
    window.addEventListener('keydown', key, true)
    document.addEventListener('mousedown', away)
    return () => {
      window.removeEventListener('keydown', key, true)
      document.removeEventListener('mousedown', away)
    }
  }, [chip])

  const choice = (value: number, label: string) => <button type="button" data-on={count === value} onClick={() => onChoose(value)}>{label}</button>
  return (
    <span ref={ref} className="rd-tok-pop rd-sw-pop" style={{ left, top: at.y }} role="group" aria-label="How this slice plays" onPointerDown={e => e.stopPropagation()}>
      <span className="rd-pick">
        {choice(1, 'once')}
        {choice(2, 'twice')}
        {choice(3, '3 times')}
        {choice(4, '4 times')}
        <button type="button" data-on={count > 4} onClick={() => { setMore(true); if (count <= 4) onType(5) }}>more times</button>
        {more && count > 0 && <Num value={count} unit="times" min={1} max={999} step={1} onChange={value => onType(Math.round(value))} />}
        <button type="button" data-on={count < 0} onClick={() => onChoose(SLICE_VAMP)}><Ico name="loop" />held in a loop until it is released</button>
        {choice(SLICE_SKIP, 'skipped')}
      </span>
    </span>
  )
}
