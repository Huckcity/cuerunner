import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useStore } from '../../store'
import type { AudioCrosspoint } from '../../../../shared/cue'
import { audioRoutingOf, patchChannelsLabel } from '../../../../shared/audioRouting'
import type { FadeShape, FadeShapePreset } from '../../../../shared/fadeShape'
import { audioEngine } from '../../engine/audioEngineClient'
import { cueEngine } from '../../engine/CueEngine'
import { Pick } from '../words'
import { Ico } from '../icons'
import { Drop, Instrument, Line } from './parts'
import { ShapeEditor, ShapeGlyph as FadeGlyph, type ShapeChoice } from './shape'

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

const shapeKey = (shape: FadeShape | null | undefined, usual: FadeShapePreset): ShapeChoice =>
  !shape ? usual : shape.kind === 'bezier' ? 'bezier' : shape.preset

/** Whether a fade has a shape other than the one it always had. */
export const shaped = (shape: FadeShape | null | undefined, usual: FadeShapePreset): boolean => shapeKey(shape, usual) !== usual

const drawnOr = (shape: FadeShape | null | undefined, usual: FadeShapePreset): FadeShape => shape ?? { kind: 'preset', preset: usual }

/** A fade's shape drawn small enough to sit in a word. */
export function ShapeGlyph({ shape, usual, down = false }: { shape: FadeShape | null | undefined; usual: FadeShapePreset; down?: boolean }) {
  return <FadeGlyph shape={drawnOr(shape, usual)} down={down} />
}

/**
 * How a sound's fade moves, under the fade's length in its word: every fading cue's shape
 * editor (shape.tsx). The shape a fade always had is `usual`, and choosing it writes no shape
 * at all. `down` draws it as a fade out, falling.
 */
export function Shape({ shape, usual, down = false, onChange }: {
  shape: FadeShape | null | undefined; usual: FadeShapePreset; down?: boolean; onChange: (shape: FadeShape | null) => void
}) {
  return (
    <span className="rd-csd-shape">
      <ShapeEditor shape={drawnOr(shape, usual)} down={down} onChange={next => onChange(next.kind === 'preset' && next.preset === usual ? null : next)} />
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
export function useOut(cue: Routed, rows: string[], tok: (id: string, label: ReactNode, editor: ReactNode) => ReactNode, setOpen: (id: string | null) => void, write: (patch: Partial<Routed>) => void): { line: ReactNode; grid: ReactNode; begin: () => void; begun: boolean } {
  const settings = useStore(s => s.audioSettings)
  // Asked for, the line stays while it is being worked on. It has two words, and a press on
  // one closes the other first: a line that lasted only as long as a word was open went from
  // under that press, so a cue could not be sent to a named output, or through the grid,
  // unless the other had been set first. A press anywhere else lets it go again.
  const [begun, setBegun] = useState(false)
  const mark = useRef<HTMLSpanElement>(null)
  useEffect(() => { setBegun(false) }, [cue.id])
  useEffect(() => {
    if (!begun) return
    const away = (e: MouseEvent): void => {
      const own = mark.current?.closest('.rd-line')
      if (own == null || !own.contains(e.target as Node)) setBegun(false)
    }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [begun])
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
      <span ref={mark} hidden />
      Goes to {where} {tok('way', WAYS.find(entry => entry.value === way)?.label, <Pick value={way} options={WAYS} onChange={setWay} />)}.
      <Drop title="Back to the main output, straight through" onPress={() => { write({ outputPatchId: null, outputs: null }); cueEngine.setLiveRouting(cue.id); setOpen(null); setBegun(false) }} />
    </Line>
  )
  const grid = way !== 'grid' ? null : (
    <Instrument label="Which channel goes to which output">
      <RouteGrid outputs={cue.outputs ?? []} rows={rows} columns={columns} onChange={route} />
    </Instrument>
  )
  // In a show with named outputs it begins on where the sound goes, which is the first thing asked.
  const begin = (): void => { setBegun(true); setOpen(patches.length > 0 ? 'patch' : 'way') }
  return { line, grid, begin, begun }
}

/**
 * The routing grid: the cue's channels down the side, the outputs along the top, a filled
 * square where one feeds the other. Pressing an empty square fills it; pressing a filled one
 * picks it, to set how much of it goes through, and pressing it again (or its cross) empties it.
 * Every cue that has sound to send somewhere uses this one.
 */
export function RouteGrid({ outputs, rows, columns, onChange }: { outputs: AudioCrosspoint[]; rows: string[]; columns: number; onChange: (outputs: AudioCrosspoint[]) => void }) {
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
          {outputs.length > 1 && (
            <button className="rd-csd-grid-part" title="Part them" aria-label={`Part ${names[pickedRow]} from output ${pickedColumn + 1}`}
              onClick={() => { onChange(outputs.filter((_, i) => i !== pickedIndex)); setPicked(null) }}><Ico name="x" /></button>
          )}
        </div>
      )}
    </div>
  )
}
