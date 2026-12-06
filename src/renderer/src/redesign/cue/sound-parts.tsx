import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useStore } from '../../store'
import type { AudioCrosspoint } from '../../../../shared/cue'
import { audioRoutingOf, patchChannelsLabel } from '../../../../shared/audioRouting'
import { DEFAULT_BEZIER, FADE_SHAPE_PRESETS, shapePath, type FadeShape, type FadeShapePreset } from '../../../../shared/fadeShape'
import { audioEngine } from '../../engine/audioEngineClient'
import { cueEngine } from '../../engine/CueEngine'
import { Pick } from '../words'
import { Drop, Instrument, Line } from './parts'

// What the sound cues' sentences are written with, beyond the words every cue has: a level
// that is slid, a time in a file, the shape of a fade, and where a sound comes out.

/** A time in a file as the waveform writes it: "1:02.5". */
export function clock(ms: number): string {
  const tenths = Math.round(Math.max(0, ms) / 100)
  return `${Math.floor(tenths / 600)}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`
}

/** "1:02.5", "62.5" or "1:02:03" as ms, or null for what is not a time. */
export function parseClock(text: string): number | null {
  const parts = text.trim().replace(',', '.').split(':')
  if (parts.length > 3 || parts.some(part => part.trim() === '' || !Number.isFinite(Number(part)) || Number(part) < 0)) return null
  return Math.round(parts.reduce((total, part) => total * 60 + Number(part), 0) * 1000)
}

/** A length of time for a sentence: tenths of a second, or hundredths under one. */
export function span(ms: number): string {
  return ms > 0 && ms < 1000 ? `${Math.round(ms / 10) / 100}s` : `${Math.round(ms / 100) / 10}s`
}

/** A time in the file, typed as it is read: minutes and seconds, or just seconds. */
export function Clock({ value, onChange }: { value: number; onChange: (ms: number) => void }) {
  return (
    <span className="rd-num-edit rd-csd-clock">
      <input
        type="text" autoFocus defaultValue={clock(value)} spellCheck={false} aria-label="Minutes and seconds"
        onFocus={e => e.currentTarget.select()}
        onChange={e => { const next = parseClock(e.currentTarget.value); if (next !== null) onChange(next) }}
      />
    </span>
  )
}

/** A level that is slid, said beside the slider, with the way back to where it rests. */
export function Slide({ value, min, max, step, say, rest, restLabel, wide = false, onChange }: {
  value: number; min: number; max: number; step: number; say: (value: number) => string
  rest?: number; restLabel?: string; wide?: boolean; onChange: (value: number) => void
}) {
  return (
    <span className="rd-slide rd-csd-slide" data-wide={wide}>
      <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.currentTarget.value))} />
      <b>{say(value)}</b>
      {rest !== undefined && <button disabled={value === rest} onClick={() => onChange(rest)}>{restLabel}</button>}
    </span>
  )
}

export function panWord(pan: number): string {
  const amount = Math.round(Math.abs(pan) * 100)
  if (amount === 0) return 'in the middle'
  if (amount === 100) return pan < 0 ? 'hard left' : 'hard right'
  return `${amount}% to the ${pan < 0 ? 'left' : 'right'}`
}

/** A list in words: "1", "1 and 2", "1, 2 and 5". */
export function listed(items: Array<string | number>): string {
  if (items.length <= 1) return String(items[0] ?? '')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

// ── The shape of a fade ─────────────────────────────────────────────────────

const SHAPE_WORDS: Record<FadeShapePreset | 'bezier', string> = {
  linear: 'steady',
  sCurve: 'gentle at both ends',
  logarithmic: 'quick at first',
  exponential: 'slow at first',
  equalPower: 'equal power',
  bezier: 'a curve of your own'
}

const shapeKey = (shape: FadeShape | null | undefined, usual: FadeShapePreset): FadeShapePreset | 'bezier' =>
  !shape ? usual : shape.kind === 'bezier' ? 'bezier' : shape.preset

/** Whether a fade has a shape other than the one it always had. */
export const shaped = (shape: FadeShape | null | undefined, usual: FadeShapePreset): boolean => shapeKey(shape, usual) !== usual

/** A fade's shape drawn small enough to sit in a word. */
export function ShapeGlyph({ shape, usual, down = false }: { shape: FadeShape | null | undefined; usual: FadeShapePreset; down?: boolean }) {
  const drawn: FadeShape = shape ?? { kind: 'preset', preset: usual }
  return (
    <svg className="rd-csd-glyph" viewBox="-1 -1 18 12" role="img" aria-label={SHAPE_WORDS[shapeKey(shape, usual)]}>
      <path d={shapePath(drawn, 16, 10)} transform={down ? 'translate(0 10) scale(1 -1)' : undefined} />
    </svg>
  )
}

const PLOT_W = 188
const PLOT_H = 92

/**
 * How a fade moves: one of the shapes with a name, or a curve drawn by its two handles. The
 * shape a fade always had is `usual`, and choosing it writes no shape at all. `down` draws it
 * as a fade out, falling.
 */
export function Shape({ shape, usual, down = false, onChange }: {
  shape: FadeShape | null | undefined; usual: FadeShapePreset; down?: boolean; onChange: (shape: FadeShape | null) => void
}) {
  const plot = useRef<SVGSVGElement>(null)
  const key = shapeKey(shape, usual)
  const own = shape?.kind === 'bezier' ? shape : null
  const choose = (next: FadeShapePreset | 'bezier'): void => {
    if (next === 'bezier') onChange(own ?? DEFAULT_BEZIER)
    else onChange(next === usual ? null : { kind: 'preset', preset: next })
  }
  // A handle follows the pointer inside the box: across is the share of the time, up is the
  // share of the change. A fade out is drawn falling, so its picture is the curve upside down.
  const drag = (handle: 1 | 2) => (event: React.PointerEvent<SVGCircleElement>): void => {
    const svg = plot.current
    if (own === null || svg === null) return
    event.preventDefault()
    const move = (moved: PointerEvent): void => {
      const box = svg.getBoundingClientRect()
      const round = (n: number): number => Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000
      const x = round((moved.clientX - box.left) / box.width)
      const up = 1 - (moved.clientY - box.top) / box.height
      const y = round(down ? 1 - up : up)
      onChange(handle === 1 ? { ...own, x1: x, y1: y } : { ...own, x2: x, y2: y })
    }
    const up = (): void => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const at = (y: number): number => (down ? y : 1 - y) * PLOT_H
  return (
    <span className="rd-csd-shape">
      <span className="rd-csd-shapes" role="group" aria-label="Shape">
        {[...FADE_SHAPE_PRESETS, 'bezier' as const].map(entry => (
          <button key={entry} data-on={entry === key} title={SHAPE_WORDS[entry]} aria-label={SHAPE_WORDS[entry]} onClick={() => choose(entry)}>
            <ShapeGlyph shape={entry === 'bezier' ? (own ?? { kind: 'bezier', x1: 0.1, y1: 0.7, x2: 0.9, y2: 0.3 }) : { kind: 'preset', preset: entry }} usual={usual} down={down} />
          </button>
        ))}
      </span>
      <span className="rd-csd-shape-say">{SHAPE_WORDS[key]}</span>
      {own !== null && (
        <svg ref={plot} className="rd-csd-plot" viewBox={`0 0 ${PLOT_W} ${PLOT_H}`} width={PLOT_W} height={PLOT_H} role="img" aria-label="The curve. Drag its two handles.">
          <path d={shapePath(own, PLOT_W, PLOT_H)} transform={down ? `translate(0 ${PLOT_H}) scale(1 -1)` : undefined} />
          <line x1={0} y1={at(0)} x2={own.x1 * PLOT_W} y2={at(own.y1)} />
          <line x1={PLOT_W} y1={at(1)} x2={own.x2 * PLOT_W} y2={at(own.y2)} />
          <circle cx={own.x1 * PLOT_W} cy={at(own.y1)} r={7} onPointerDown={drag(1)} />
          <circle cx={own.x2 * PLOT_W} cy={at(own.y2)} r={7} onPointerDown={drag(2)} />
        </svg>
      )}
    </span>
  )
}

// ── What the engine knows ───────────────────────────────────────────────────

export interface FileFacts { channels: number; rate: number; fault: string | null }

/** A file's channels and rate as the engine reads them, or why it cannot play it. */
export function useFile(cueId: string, filePath: string): FileFacts {
  const [facts, setFacts] = useState<FileFacts>({ channels: 0, rate: 0, fault: null })
  useEffect(() => {
    setFacts({ channels: 0, rate: 0, fault: null })
    if (filePath === '') return
    let current = true
    audioEngine.prepare(cueId, filePath)
      .then(metadata => { if (current) setFacts({ channels: metadata.channels, rate: metadata.sampleRate, fault: null }) })
      .catch((error: unknown) => {
        if (!current) return
        // Only what is wrong with the file is said on the cue; an engine that is not answering
        // is every cue's trouble, and the sound lamp's to report.
        const code = (error as { code?: unknown } | null)?.code
        const about = code === 'decode' || code === 'format-unavailable'
        setFacts({ channels: 0, rate: 0, fault: about ? (error instanceof Error ? error.message : String(error)) : null })
      })
    return () => { current = false }
  }, [cueId, filePath])
  return facts
}

/** How many outputs the show's sound device has; two until it says. */
export function useDeviceOutputs(): number {
  const deviceId = useStore(s => s.audioSettings.outputDeviceId)
  const [channels, setChannels] = useState(2)
  useEffect(() => {
    let current = true
    audioEngine.devices()
      .then(devices => {
        const device = devices.find(entry => entry.id === deviceId) ?? devices.find(entry => entry.isDefault)
        if (current && device && device.channels > 0) setChannels(device.channels)
      })
      .catch(() => { /* no list yet: a stereo pair */ })
    return () => { current = false }
  }, [deviceId])
  return channels
}

// ── Where a sound comes out ─────────────────────────────────────────────────

type Way = 'straight' | 'grid' | 'silent'
const WAYS: Array<{ value: Way; label: string }> = [
  { value: 'straight', label: 'straight through' },
  { value: 'grid', label: 'through the grid below' },
  { value: 'silent', label: 'but is kept silent' }
]
const wayOf = (outputs: AudioCrosspoint[] | null): Way => outputs === null ? 'straight' : outputs.length === 0 ? 'silent' : 'grid'

interface Routed { id: string; outputs: AudioCrosspoint[] | null; outputPatchId?: string | null }

/** Whether a cue's sound goes anywhere but straight out of the show's main output. */
export const routed = (cue: Routed): boolean => cue.outputs !== null || (cue.outputPatchId ?? null) !== null

/**
 * Where a cue's sound goes, as a sentence, and the grid that draws it when the cue has one.
 * `rows` names the cue's own channels: a file's left and right, or a live input's channels.
 */
export function useOut(cue: Routed, rows: string[], tok: (id: string, label: ReactNode, editor: ReactNode) => ReactNode, setOpen: (id: string | null) => void, write: (patch: Partial<Routed>) => void): { line: ReactNode; grid: ReactNode } {
  const settings = useStore(s => s.audioSettings)
  const deviceOutputs = useDeviceOutputs()
  const patches = audioRoutingOf(settings).patches
  const patchId = cue.outputPatchId ?? null
  const patch = patches.find(entry => entry.id === patchId)
  const way = wayOf(cue.outputs)
  const reach = (cue.outputs ?? []).reduce((most, point) => Math.max(most, point.outputChannel + 1), 0)
  const columns = Math.min(32, Math.max(patch ? patch.channels.length : deviceOutputs, reach, 1))

  // A running cue hears its routing change as it is drawn.
  const route = (outputs: AudioCrosspoint[] | null): void => { write({ outputs }); cueEngine.setLiveRouting(cue.id) }
  const setWay = (next: Way): void => {
    if (next === 'straight') route(null)
    else if (next === 'silent') route([])
    else if (way !== 'grid') {
      // A grid starts as what straight through already does, so it sounds right before it is changed.
      route(Array.from({ length: Math.max(1, Math.min(rows.length, columns)) }, (_, channel) => ({ inputChannel: channel, outputChannel: channel, gain: 1 })))
    }
    setOpen(null)
  }

  const where = patches.length === 0 && patchId === null
    ? 'the main output'
    : tok('patch', patch ? patch.name : patchId === null ? 'the main output' : 'an output this show no longer has', (
      <span className="rd-pick rd-pick-list rd-csd-pick">
        <button data-on={patchId === null} onClick={() => { write({ outputPatchId: null }); setOpen(null) }}>the main output</button>
        {patches.map(entry => (
          <button key={entry.id} data-on={entry.id === patchId} onClick={() => { write({ outputPatchId: entry.id }); setOpen(null) }}>
            {entry.name} <small>{patchChannelsLabel(entry.channels)}</small>
          </button>
        ))}
      </span>
    ))

  const line = (
    <Line>
      Goes to {where} {tok('way', WAYS.find(entry => entry.value === way)?.label, <Pick value={way} options={WAYS} onChange={setWay} />)}.
      <Drop title="Back to the main output, straight through" onPress={() => { write({ outputPatchId: null, outputs: null }); cueEngine.setLiveRouting(cue.id); setOpen(null) }} />
    </Line>
  )
  const grid = way !== 'grid' ? null : (
    <Instrument label="Which channel goes to which output">
      <Grid outputs={cue.outputs ?? []} rows={rows} columns={columns} onChange={route} />
    </Instrument>
  )
  return { line, grid }
}

/**
 * The routing grid: the cue's channels down the side, the outputs along the top, a filled
 * square where one feeds the other. Pressing an empty square fills it; pressing a filled one
 * picks it, to set how much of it goes through, and pressing it again empties it.
 */
function Grid({ outputs, rows, columns, onChange }: { outputs: AudioCrosspoint[]; rows: string[]; columns: number; onChange: (outputs: AudioCrosspoint[]) => void }) {
  const [picked, setPicked] = useState<string | null>(null)
  const height = Math.max(rows.length, outputs.reduce((most, point) => Math.max(most, point.inputChannel + 1), 0))
  const names = Array.from({ length: height }, (_, row) => rows[row] ?? String(row + 1))
  const find = (row: number, column: number): number => outputs.findIndex(point => point.inputChannel === row && point.outputChannel === column)
  const press = (row: number, column: number): void => {
    const key = `${row}:${column}`
    const index = find(row, column)
    if (index < 0) {
      onChange([...outputs, { inputChannel: row, outputChannel: column, gain: 1 }])
      setPicked(key)
    } else if (picked === key) {
      // One square has to stay: a grid with nothing in it is a cue kept silent, which is said in words.
      if (outputs.length > 1) { onChange(outputs.filter((_, i) => i !== index)); setPicked(null) }
    } else setPicked(key)
  }
  const [pickedRow, pickedColumn] = picked === null ? [-1, -1] : picked.split(':').map(Number)
  const pickedIndex = picked === null ? -1 : find(pickedRow, pickedColumn)
  const level = (gain: number): string => `${Math.round(gain * 100)}%`
  return (
    <div className="rd-csd-grid">
      <div className="rd-csd-grid-scroll">
        <table>
          <thead>
            <tr>
              <td />
              {Array.from({ length: columns }, (_, column) => <th key={column} scope="col" title={`Output ${column + 1}`}>{column + 1}</th>)}
            </tr>
          </thead>
          <tbody>
            {names.map((name, row) => (
              <tr key={row}>
                <th scope="row">{name}</th>
                {Array.from({ length: columns }, (_, column) => {
                  const index = find(row, column)
                  const gain = index < 0 ? 0 : outputs[index].gain
                  return (
                    <td key={column}>
                      <button
                        data-on={index >= 0} data-picked={picked === `${row}:${column}`} aria-pressed={index >= 0}
                        aria-label={`${name} to output ${column + 1}${index >= 0 ? `, ${level(gain)}` : ''}`}
                        style={index >= 0 ? { '--rd-csd-gain': gain } as React.CSSProperties : undefined}
                        onClick={() => press(row, column)}
                      >{index >= 0 && gain < 0.995 ? Math.round(gain * 100) : ''}</button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pickedIndex >= 0 && (
        <div className="rd-csd-grid-foot">
          <span>{names[pickedRow]} to output {pickedColumn + 1}</span>
          <input
            type="range" min={0} max={1} step={0.01} value={outputs[pickedIndex].gain} aria-label="How much goes through"
            onChange={e => { const gain = Number(e.currentTarget.value); onChange(outputs.map((point, i) => i === pickedIndex ? { ...point, gain } : point)) }}
          />
          <b>{level(outputs[pickedIndex].gain)}</b>
        </div>
      )}
    </div>
  )
}
