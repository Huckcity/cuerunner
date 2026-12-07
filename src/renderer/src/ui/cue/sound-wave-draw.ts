import { DPR, inView, viewX, type WaveformPeaks, type WaveformRegion, type WaveformView } from '../../utils/waveform'

// The waveform's drawing: the file's shape, bright where the cue plays and dim where it does
// not, with the playhead, the cursor and the places a hand lands on. Its colours are the dark
// room's own, read from the page as it is drawn; what is held and pressed (the two ends, the
// cuts, the slices) is laid over it by sound-wave.tsx and sound-wave-slices.tsx.

/** The dark room's colours as the drawing uses them. */
export interface WaveInk {
  page: string
  lift: string
  rule: string
  soft: string
  faint: string
  blue: string
  ok: string
}

/** The --rd-* tokens where `el` stands, read now: a canvas cannot follow them by itself. */
export function readInk(el: Element): WaveInk {
  const style = getComputedStyle(el)
  const token = (name: string, otherwise: string): string => style.getPropertyValue(name).trim() || otherwise
  return {
    page: token('--rd-page', '#05070e'),
    lift: token('--rd-lift', '#141b30'),
    rule: token('--rd-rule', '#1d2640'),
    soft: token('--rd-soft', '#a7b0c9'),
    faint: token('--rd-faint', '#878fa7'),
    blue: token('--rd-blue', '#86a2ff'),
    ok: token('--rd-ok', '#2bd46c')
  }
}

/** One frame, placed as fractions of the file. */
export interface WaveFrame {
  /** The shape of the window in view, and the whole file's under it for what that does not reach. */
  peaks: WaveformPeaks | null
  whole: WaveformPeaks | null
  /** What the cue will sound: its part of the file, less any silence it skips. */
  played: WaveformRegion
  view: WaveformView
  /** Where the music is, while the cue plays. */
  play: number | null
  cursor: number | null
  /** Where the notes and hits begin. */
  onsets: number[]
  /** CSS px kept clear above the shape (the slices' chips sit there) and below it. */
  top: number
  bottom: number
}

const covers = (peaks: WaveformPeaks, from: number, to: number): boolean => to > (peaks.from ?? 0) && from < (peaks.to ?? 1)

/** The lowest and highest reading among the buckets a column of the drawing stands for. */
function extent(peaks: WaveformPeaks, from: number, to: number): [number, number] {
  const start = peaks.from ?? 0
  const span = Math.max(Number.EPSILON, (peaks.to ?? 1) - start)
  const first = Math.max(0, Math.min(peaks.buckets - 1, Math.floor(((from - start) / span) * peaks.buckets)))
  const last = Math.max(first + 1, Math.min(peaks.buckets, Math.ceil(((to - start) / span) * peaks.buckets)))
  let min = 0
  let max = 0
  for (let bucket = first; bucket < last; bucket++) {
    const low = peaks.values[bucket * 2]
    const high = peaks.values[bucket * 2 + 1]
    if (low < min) min = low
    if (high > max) max = high
  }
  return [min, max]
}

export function drawWave(canvas: HTMLCanvasElement, frame: WaveFrame, ink: WaveInk): void {
  const ctx = canvas.getContext('2d')
  if (ctx === null) return
  const { width, height } = canvas
  const { view } = frame
  const span = Math.max(Number.EPSILON, view.end - view.start)
  const top = frame.top * DPR
  const mid = top + (height - top - frame.bottom * DPR) / 2
  const reach = mid - top
  const clampX = (fraction: number): number => Math.max(0, Math.min(width, viewX(Math.max(0, Math.min(1, fraction)), view, width)))
  const from = clampX(frame.played.start)
  const to = clampX(frame.played.end)

  ctx.globalAlpha = 1
  ctx.fillStyle = ink.page
  ctx.fillRect(0, 0, width, height)
  // The part that plays stands on lit ground; the rest of the file is left in the dark.
  if (to > from) {
    ctx.globalAlpha = 0.62
    ctx.fillStyle = ink.lift
    ctx.fillRect(from, 0, to - from, height)
  }
  ctx.globalAlpha = 1
  ctx.fillStyle = ink.rule
  ctx.fillRect(0, Math.round(mid), width, Math.max(1, Math.floor(DPR)))

  const playX = frame.play === null ? null : viewX(frame.play, view, width)
  for (let x = 0; x < width; x++) {
    const columnFrom = view.start + (x / width) * span
    const columnTo = view.start + ((x + 1) / width) * span
    // The window's own shape where it has been read, the whole file's coarser one where it
    // has not yet, and nothing where neither reaches: never a shape nobody measured.
    const peaks = frame.peaks !== null && covers(frame.peaks, columnFrom, columnTo) ? frame.peaks
      : frame.whole !== null && covers(frame.whole, columnFrom, columnTo) ? frame.whole : null
    if (peaks === null) continue
    const [min, max] = extent(peaks, columnFrom, columnTo)
    const inside = x >= from && x < to
    ctx.globalAlpha = !inside ? 0.42 : playX !== null && x <= playX ? 1 : 0.7
    ctx.fillStyle = inside ? ink.blue : ink.faint
    const yMax = mid - max * reach
    ctx.fillRect(x, yMax, 1, Math.max(1, mid - min * reach - yMax))
  }

  // Where a note or a hit begins: a tick along the foot, the places an end or a cut lands on.
  ctx.globalAlpha = 0.8
  ctx.fillStyle = ink.faint
  const tick = 4 * DPR
  for (const onset of frame.onsets) {
    if (!inView(onset, view)) continue
    ctx.fillRect(clampX(onset), height - tick, Math.max(1, Math.floor(DPR)), tick)
  }

  // The cursor is a place, so it is dashed; the playhead is where the music is, and solid.
  if (frame.cursor !== null && inView(frame.cursor, view)) {
    const x = viewX(frame.cursor, view, width)
    ctx.globalAlpha = 1
    ctx.strokeStyle = ink.soft
    ctx.lineWidth = DPR
    ctx.setLineDash([3 * DPR, 3 * DPR])
    ctx.beginPath()
    ctx.moveTo(x + 0.5, 0)
    ctx.lineTo(x + 0.5, height)
    ctx.stroke()
    ctx.setLineDash([])
  }
  if (playX !== null && frame.play !== null && inView(frame.play, view)) {
    ctx.globalAlpha = 1
    ctx.fillStyle = ink.ok
    ctx.fillRect(playX - DPR, 0, 2 * DPR, height)
    ctx.beginPath()
    ctx.moveTo(playX - 5 * DPR, height)
    ctx.lineTo(playX + 5 * DPR, height)
    ctx.lineTo(playX, height - 7 * DPR)
    ctx.fill()
  }
  ctx.globalAlpha = 1
}
