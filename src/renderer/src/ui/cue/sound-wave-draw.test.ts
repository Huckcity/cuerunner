// The waveform's drawing. A canvas cannot follow the room's colours by itself, so they are
// read from the page as it is drawn; and what is drawn is only ever what was measured: the
// window's own shape where it has been read, the whole file's where it has not, and nothing
// where neither reaches. The part the cue plays is lit, the rest is left dim.
import { describe, it, expect, afterEach } from 'vitest'
import type { WaveformPeaks } from '../../utils/waveform'
import { drawWave, readInk, type WaveFrame, type WaveInk } from './sound-wave-draw'

const INK: WaveInk = { page: 'page', lift: 'lift', rule: 'rule', soft: 'soft', faint: 'faint', blue: 'blue', ok: 'ok' }

interface Rect { x: number; y: number; w: number; h: number; style: string; alpha: number }
interface Path { points: Array<[number, number]>; style: string; dash: number[] }

/** A canvas that writes down what is drawn on it: jsdom has none that draws. */
function canvasOf(width: number, height: number): { canvas: HTMLCanvasElement; rects: Rect[]; strokes: Path[]; fills: Path[] } {
  const rects: Rect[] = []
  const strokes: Path[] = []
  const fills: Path[] = []
  let points: Array<[number, number]> = []
  let dash: number[] = []
  const ctx = {
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1,
    fillRect(x: number, y: number, w: number, h: number) { rects.push({ x, y, w, h, style: this.fillStyle, alpha: this.globalAlpha }) },
    setLineDash(next: number[]) { dash = next },
    beginPath() { points = [] },
    moveTo(x: number, y: number) { points.push([x, y]) },
    lineTo(x: number, y: number) { points.push([x, y]) },
    stroke() { strokes.push({ points, style: this.strokeStyle, dash }) },
    fill() { fills.push({ points, style: this.fillStyle, dash }) }
  }
  return { canvas: { width, height, getContext: () => ctx } as unknown as HTMLCanvasElement, rects, strokes, fills }
}

/** A shape that swings the same amount all the way along the part of the file it covers. */
const shape = (low: number, high: number, from = 0, to = 1, buckets = 100): WaveformPeaks =>
  ({ values: Array.from({ length: buckets * 2 }, (_, index) => index % 2 === 0 ? low : high), buckets, from, to })

const frame = (more: Partial<WaveFrame> = {}): WaveFrame => ({
  peaks: shape(-0.5, 0.5), whole: null, played: { start: 0, end: 1 }, view: { start: 0, end: 1 },
  play: null, cursor: null, onsets: [], top: 0, bottom: 0, ...more
})

/** The columns of the shape itself: one pixel wide, in the colour of sound that plays or does not (the ticks along the foot are not the shape). */
const columns = (rects: Rect[], style?: string): Rect[] =>
  rects.filter(rect => rect.w === 1 && (rect.style === 'blue' || rect.style === 'faint') && !(rect.y === 36 && rect.h === 4) && (style === undefined || rect.style === style))

describe('the colours the drawing is made in', () => {
  afterEach(() => { document.body.innerHTML = ''; document.head.querySelectorAll('style').forEach(style => style.remove()) })

  it('reads the room’s own colours from where the drawing stands', () => {
    const el = document.createElement('div')
    el.setAttribute('style', '--rd-page: #010203; --rd-blue:  #aabbcc ; --rd-ok: #00ff00')
    document.body.appendChild(el)
    expect(readInk(el)).toMatchObject({ page: '#010203', blue: '#aabbcc', ok: '#00ff00' })
  })

  it('falls back to the dark room’s colours for any the page does not give', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const ink = readInk(el)
    for (const colour of Object.values(ink)) expect(colour).toMatch(/^#[0-9a-f]{6}$/)
    // Light on dark: the page is the darkest thing in the drawing.
    const light = (hex: string): number => parseInt(hex.slice(1, 3), 16) + parseInt(hex.slice(3, 5), 16) + parseInt(hex.slice(5, 7), 16)
    for (const name of ['lift', 'rule', 'soft', 'faint', 'blue', 'ok'] as const) expect(light(ink[name])).toBeGreaterThan(light(ink.page))
  })
})

describe('one frame of the waveform', () => {
  it('draws nothing at all on a canvas that cannot be drawn on', () => {
    const canvas = { width: 100, height: 40, getContext: () => null } as unknown as HTMLCanvasElement
    expect(() => drawWave(canvas, frame(), INK)).not.toThrow()
  })

  it('clears to the page and rules a centre line across it', () => {
    const { canvas, rects } = canvasOf(100, 40)
    drawWave(canvas, frame(), INK)
    expect(rects[0]).toEqual({ x: 0, y: 0, w: 100, h: 40, style: 'page', alpha: 1 })
    expect(rects).toContainEqual({ x: 0, y: 20, w: 100, h: 1, style: 'rule', alpha: 1 })
  })

  it('draws a column for every pixel of a file that has been read, as tall as the sound swings', () => {
    const { canvas, rects } = canvasOf(100, 40)
    drawWave(canvas, frame(), INK)
    const drawn = columns(rects)
    expect(drawn).toHaveLength(100)
    expect(drawn.map(rect => rect.x)).toEqual(Array.from({ length: 100 }, (_, x) => x))
    // Half scale either side of the centre line.
    expect(drawn.every(rect => rect.y === 10 && rect.h === 20)).toBe(true)
  })

  it('still marks silence: a column is never thinner than a pixel', () => {
    const { canvas, rects } = canvasOf(100, 40)
    drawWave(canvas, frame({ peaks: shape(0, 0) }), INK)
    expect(columns(rects)).toHaveLength(100)
    expect(columns(rects).every(rect => rect.h === 1 && rect.y === 20)).toBe(true)
  })

  it('lights the part the cue plays and leaves the rest of the file dim', () => {
    const { canvas, rects } = canvasOf(100, 40)
    drawWave(canvas, frame({ played: { start: 0.25, end: 0.75 } }), INK)
    expect(rects).toContainEqual({ x: 25, y: 0, w: 50, h: 40, style: 'lift', alpha: 0.62 })
    const played = columns(rects, 'blue')
    const rest = columns(rects, 'faint')
    expect(played.map(rect => rect.x)).toEqual(Array.from({ length: 50 }, (_, x) => x + 25))
    expect(rest).toHaveLength(50)
    expect(Math.min(...played.map(rect => rect.alpha))).toBeGreaterThan(Math.max(...rest.map(rect => rect.alpha)))
  })

  it('lights no ground for a cue that plays nothing of what is in view', () => {
    const { canvas, rects } = canvasOf(100, 40)
    drawWave(canvas, frame({ played: { start: 0.4, end: 0.4 } }), INK)
    expect(rects.some(rect => rect.style === 'lift')).toBe(false)
    expect(columns(rects, 'blue')).toHaveLength(0)
  })

  it('draws what has played brighter than what is still to come', () => {
    const { canvas, rects } = canvasOf(100, 40)
    drawWave(canvas, frame({ play: 0.5 }), INK)
    const played = columns(rects, 'blue')
    expect(played.filter(rect => rect.x <= 50).every(rect => rect.alpha === 1)).toBe(true)
    expect(played.filter(rect => rect.x > 50).every(rect => rect.alpha < 1)).toBe(true)
  })

  describe('never a shape nobody measured', () => {
    const window = { start: 0.5, end: 1 }

    it('draws nothing where neither the window’s shape nor the whole file’s reaches', () => {
      const { canvas, rects } = canvasOf(100, 40)
      // The window has been read; the view is still the whole file, and the whole file has not.
      drawWave(canvas, frame({ peaks: shape(-0.5, 0.5, 0.5, 1), whole: null }), INK)
      expect(columns(rects).map(rect => rect.x)).toEqual(Array.from({ length: 50 }, (_, x) => x + 50))
    })

    it('draws the whole file’s coarser shape where the window’s own has not been read yet', () => {
      const { canvas, rects } = canvasOf(100, 40)
      drawWave(canvas, frame({ peaks: shape(-1, 1, 0.5, 1), whole: shape(-0.5, 0.5) }), INK)
      const drawn = columns(rects)
      expect(drawn).toHaveLength(100)
      expect(drawn.filter(rect => rect.x < 50).every(rect => rect.h === 20)).toBe(true)
      expect(drawn.filter(rect => rect.x >= 50).every(rect => rect.h === 40)).toBe(true)
    })

    it('draws nothing while nothing has been read', () => {
      const { canvas, rects } = canvasOf(100, 40)
      drawWave(canvas, frame({ peaks: null, whole: null }), INK)
      expect(columns(rects)).toHaveLength(0)
    })

    it('stretches the window’s shape across the canvas when the window is what is in view', () => {
      const { canvas, rects } = canvasOf(100, 40)
      drawWave(canvas, frame({ peaks: shape(-0.5, 0.5, 0.5, 1), view: window }), INK)
      expect(columns(rects)).toHaveLength(100)
    })

    it('takes the loudest reading of the buckets a column stands for', () => {
      const { canvas, rects } = canvasOf(10, 40)
      const values = new Array(200).fill(0)
      // One loud sample in the 35th of a hundred buckets: the fourth column of ten.
      values[35 * 2] = -1
      values[35 * 2 + 1] = 1
      drawWave(canvas, frame({ peaks: { values, buckets: 100 } }), INK)
      const tall = rects.filter(rect => rect.w === 1 && rect.h === 40)
      expect(tall.map(rect => rect.x)).toEqual([3])
    })
  })

  it('keeps the room it is given above and below the shape clear', () => {
    const { canvas, rects } = canvasOf(100, 60)
    drawWave(canvas, frame({ peaks: shape(-1, 1), top: 16, bottom: 4 }), INK)
    // 16 kept above, 4 below: the shape fills the 40 between, about its own centre.
    expect(rects).toContainEqual({ x: 0, y: 36, w: 100, h: 1, style: 'rule', alpha: 1 })
    const drawn = rects.filter(rect => rect.w === 1 && rect.style === 'blue')
    expect(drawn.every(rect => rect.y === 16 && rect.h === 40)).toBe(true)
  })

  it('ticks along the foot where a note or a hit begins, for the ones in view', () => {
    const { canvas, rects } = canvasOf(100, 40)
    drawWave(canvas, frame({ view: { start: 0.5, end: 1 }, peaks: null, onsets: [0.1, 0.5, 0.75, 1] }), INK)
    const ticks = rects.filter(rect => rect.y === 36 && rect.h === 4)
    expect(ticks.map(rect => rect.x)).toEqual([0, 50, 100])
  })

  it('draws the cursor dashed, because it is a place, and only when it is in view', () => {
    const shown = canvasOf(100, 40)
    drawWave(shown.canvas, frame({ cursor: 0.3 }), INK)
    expect(shown.strokes).toHaveLength(1)
    expect(shown.strokes[0].style).toBe('soft')
    expect(shown.strokes[0].dash.length).toBeGreaterThan(0)
    expect(shown.strokes[0].points).toEqual([[30.5, 0], [30.5, 40]])

    const away = canvasOf(100, 40)
    drawWave(away.canvas, frame({ cursor: 0.3, view: { start: 0.5, end: 1 }, peaks: null }), INK)
    expect(away.strokes).toHaveLength(0)
  })

  it('draws the playhead solid, where the music is, and only while it is in view', () => {
    const playing = canvasOf(100, 40)
    drawWave(playing.canvas, frame({ play: 0.6 }), INK)
    expect(playing.rects).toContainEqual({ x: 59, y: 0, w: 2, h: 40, style: 'ok', alpha: 1 })
    expect(playing.fills).toHaveLength(1)
    expect(playing.fills[0].style).toBe('ok')

    const away = canvasOf(100, 40)
    drawWave(away.canvas, frame({ play: 0.2, view: { start: 0.5, end: 1 }, peaks: null }), INK)
    expect(away.rects.some(rect => rect.style === 'ok')).toBe(false)
    expect(away.fills).toHaveLength(0)

    const stopped = canvasOf(100, 40)
    drawWave(stopped.canvas, frame({ play: null }), INK)
    expect(stopped.rects.some(rect => rect.style === 'ok')).toBe(false)
  })
})
