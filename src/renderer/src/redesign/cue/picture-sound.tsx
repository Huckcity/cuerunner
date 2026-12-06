import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useStore } from '../../store'
import type { AudioCrosspoint } from '../../../../shared/cue'
import type { VideoCue } from '../../../../shared/visual'
import type { FadeShape, FadeShapePreset } from '../../../../shared/fadeShape'
import { audioRoutingOf, patchChannelsLabel } from '../../../../shared/audioRouting'
import { audioEngine } from '../../engine/audioEngineClient'
import { cueEngine } from '../../engine/CueEngine'
import { audition, type AuditionState } from '../../engine/audition'
import { useNav } from '../nav'
import { plainly } from '../page'
import { Instrument, Line, type Offer } from './parts'
import { Drop, ShapeEditor, SHAPE_SAID, Slide, type Kept } from './picture-bits'

// A video's sound. It is an engine voice like a sound cue's: its level is in the cue's main
// sentence, and where it sits, how its fades run and where it goes are sentences here.

type Tok = (id: string, label: ReactNode, editor: ReactNode, add?: boolean) => ReactNode
type Set = (patch: Partial<VideoCue>) => void

/** How a video's sound fades when its cue says nothing: in on a line, out on an S-curve, as a sound cue's does. */
const USUAL_IN: FadeShapePreset = 'linear'
const USUAL_OUT: FadeShapePreset = 'sCurve'

/** What the engine and the sound card say about a video's sound: read once per file. */
export function useSoundFacts(cue: VideoCue | null): { fileChannels: number; deviceChannels: number; silent: boolean } {
  const outputDeviceId = useStore(s => s.audioSettings.outputDeviceId)
  const [fileChannels, setFileChannels] = useState(0)
  const [silent, setSilent] = useState(false)
  const [deviceChannels, setDeviceChannels] = useState(2)
  const id = cue?.id ?? '', filePath = cue?.filePath ?? ''
  useEffect(() => {
    setSilent(false)
    if (filePath === '') { setFileChannels(0); return }
    let current = true
    audioEngine.prepare(id, filePath)
      .then(metadata => { if (current) setFileChannels(metadata.channels) })
      .catch((error: unknown) => {
        if (!current) return
        setFileChannels(0)
        setSilent((error as { code?: string } | null)?.code === 'no-audio')
      })
    return () => { current = false }
  }, [id, filePath])
  useEffect(() => {
    if (cue === null) return
    let current = true
    audioEngine.devices()
      .then(devices => {
        if (!current) return
        const device = devices.find(entry => entry.id === outputDeviceId) ?? devices.find(entry => entry.isDefault)
        if (device && device.channels > 0) setDeviceChannels(device.channels)
      })
      .catch(() => {})
    return () => { current = false }
  }, [outputDeviceId, cue === null])
  return { fileChannels, deviceChannels, silent }
}

function panSaid(pan: number): string {
  const amount = Math.round(Math.abs(pan) * 100)
  if (amount === 0) return 'in the middle'
  if (amount === 100) return pan < 0 ? 'hard left' : 'hard right'
  return `${amount}% to the ${pan < 0 ? 'left' : 'right'}`
}

/** The sentences a video's sound has, and the ones it could have. */
export function soundParts(cue: VideoCue, facts: { fileChannels: number; deviceChannels: number; silent: boolean }, set: Set, tok: Tok, setOpen: (id: string | null) => void, kept: Kept): { lines: ReactNode[]; offers: Offer[]; grid: ReactNode } {
  const pan = (value: number): void => { set({ pan: value }); cueEngine.setLiveParameter(cue.id, 'pan', value) }
  const route = (outputs: AudioCrosspoint[] | null): void => { set({ outputs }); cueEngine.setLiveRouting(cue.id) }

  const lines: ReactNode[] = []
  if (facts.silent) lines.push(<Line key="silent" dim>This video has no sound of its own, so only its picture plays.</Line>)

  const panned = cue.pan !== 0 || kept.has('pan')
  if (panned) lines.push(
    <Line key="pan">
      Its sound sits {tok('pan', panSaid(cue.pan), <Slide value={cue.pan} min={-1} max={1} onChange={value => pan(Math.abs(value) < 0.03 ? 0 : value)} reads={panSaid(cue.pan)} />)}.
      <Drop onPress={() => { pan(0); kept.drop('pan'); setOpen(null) }} />
    </Line>
  )

  const usual = (shape: FadeShape | null | undefined, preset: FadeShapePreset): boolean => shape === null || shape === undefined || (shape.kind === 'preset' && shape.preset === preset)
  const shaped = !usual(cue.fadeInShape, USUAL_IN) || !usual(cue.fadeOutShape, USUAL_OUT) || kept.has('shape')
  const shapeWord = (id: 'shape-in' | 'shape-out', shape: FadeShape | null | undefined, preset: FadeShapePreset, write: (shape: FadeShape | null) => void): ReactNode => {
    const plays: FadeShape = shape ?? { kind: 'preset', preset }
    // The shape a fade always had is no shape at all in the show's file.
    return tok(id, SHAPE_SAID[plays.kind === 'bezier' ? 'bezier' : plays.preset],
      <ShapeEditor shape={plays} onChange={next => write(next.kind === 'preset' && next.preset === preset ? null : next)} />)
  }
  if (shaped) lines.push(
    <Line key="shape">
      Its sound’s fade in is {shapeWord('shape-in', cue.fadeInShape, USUAL_IN, shape => set({ fadeInShape: shape }))}, and
      its fade out {shapeWord('shape-out', cue.fadeOutShape, USUAL_OUT, shape => set({ fadeOutShape: shape }))}.
      <Drop title="Back to the usual fades" onPress={() => { set({ fadeInShape: null, fadeOutShape: null }); kept.drop('shape'); setOpen(null) }} />
    </Line>
  )

  const patchId = cue.outputPatchId ?? ''
  const mode: 'through' | 'chosen' | 'nowhere' = cue.outputs === null ? 'through' : cue.outputs.length === 0 ? 'nowhere' : 'chosen'
  const routed = patchId !== '' || cue.outputs !== null || kept.has('route')
  if (routed) lines.push(
    <Line key="route">
      Its sound goes to {tok('patch', <PatchName id={patchId} />, <PatchPick id={patchId} onChange={next => { set({ outputPatchId: next }); setOpen(null) }} />)}
      {' '}{tok('route', mode === 'through' ? 'straight through' : mode === 'chosen' ? 'through the grid below' : 'but is kept silent', (
        <span className="rd-pick">
          <button data-on={mode === 'through'} onClick={() => { route(null); setOpen(null) }}>straight through</button>
          <button data-on={mode === 'chosen'} onClick={() => { route(cue.outputs !== null && cue.outputs.length > 0 ? cue.outputs : straight(facts.fileChannels, facts.deviceChannels)); setOpen(null) }}>through a grid of channels</button>
          <button data-on={mode === 'nowhere'} onClick={() => { route([]); setOpen(null) }}>but is kept silent</button>
        </span>
      ))}.
      <Drop title="Back to the main output, straight through" onPress={() => { set({ outputPatchId: null }); route(null); kept.drop('route'); setOpen(null) }} />
    </Line>
  )

  const offers: Offer[] = [
    { id: 'pan', label: 'Sound to one side', present: panned, add: () => { kept.keep('pan'); setOpen('pan') } },
    { id: 'shape', label: 'How its sound fades', present: shaped, add: () => { kept.keep('shape'); setOpen('shape-in') } },
    { id: 'route', label: 'Where its sound goes', present: routed, add: () => { kept.keep('route'); setOpen('route') } }
  ]
  const grid = mode === 'chosen' ? <Grid key="grid" outputs={cue.outputs ?? []} fileChannels={facts.fileChannels} deviceChannels={facts.deviceChannels} onChange={route} /> : null
  return { lines, offers, grid }
}

/** What "straight through" already does, as a grid to start changing: something that sounds right. */
function straight(fileChannels: number, deviceChannels: number): AudioCrosspoint[] {
  const channels = Math.max(1, Math.min(fileChannels || 2, deviceChannels || 2))
  return Array.from({ length: channels }, (_, channel) => ({ inputChannel: channel, outputChannel: channel, gain: 1 }))
}

function usePatches(): Array<{ id: string; name: string; channels: number[] }> {
  const settings = useStore(s => s.audioSettings)
  return useMemo(() => audioRoutingOf(settings).patches, [settings])
}

function PatchName({ id }: { id: string }) {
  const patches = usePatches()
  if (id === '') return <>the main output</>
  return <>{patches.find(patch => patch.id === id)?.name ?? 'an output this show no longer has'}</>
}

function PatchPick({ id, onChange }: { id: string; onChange: (id: string | null) => void }) {
  const patches = usePatches()
  return (
    <span className="rd-pick rd-pick-list">
      <button data-on={id === ''} onClick={() => onChange(null)}>the main output</button>
      {patches.map(patch => (
        <button key={patch.id} data-on={patch.id === id} onClick={() => onChange(patch.id)}>{patch.name}, outputs {patchChannelsLabel(patch.channels)}</button>
      ))}
      {patches.length === 0 && <em>Named sets of outputs are made in Sound</em>}
    </span>
  )
}

/**
 * Which of the file's channels goes to which output, and how much of it: a square is pressed
 * to join the two, and pressed again to set how much or to part them.
 */
function Grid({ outputs, fileChannels, deviceChannels, onChange }: { outputs: AudioCrosspoint[]; fileChannels: number; deviceChannels: number; onChange: (outputs: AudioCrosspoint[]) => void }) {
  const [chosen, setChosen] = useState<{ row: number; column: number } | null>(null)
  const rows = Math.max(fileChannels, 2, ...outputs.map(entry => entry.inputChannel + 1))
  const columns = Math.max(deviceChannels, 2, ...outputs.map(entry => entry.outputChannel + 1))
  const at = (row: number, column: number): number => outputs.findIndex(entry => entry.inputChannel === row && entry.outputChannel === column)
  const press = (row: number, column: number): void => {
    if (at(row, column) < 0) onChange([...outputs, { inputChannel: row, outputChannel: column, gain: 1 }])
    setChosen({ row, column })
  }
  const index = chosen === null ? -1 : at(chosen.row, chosen.column)
  const point = index < 0 ? null : outputs[index]
  return (
    <Instrument label="Which channel of the video's sound goes to which output">
      <div className="rd-pc-grid-scroll">
        <table className="rd-pc-grid">
          <thead>
            <tr><th />{Array.from({ length: columns }, (_, column) => <th key={column} scope="col" title={`Output ${column + 1}`}>{column + 1}</th>)}</tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }, (_, row) => (
              <tr key={row}>
                <th scope="row">{rows === 2 ? (row === 0 ? 'Left' : 'Right') : `Channel ${row + 1}`}</th>
                {Array.from({ length: columns }, (_, column) => {
                  const found = at(row, column)
                  const gain = found < 0 ? 0 : outputs[found].gain
                  return (
                    <td key={column}>
                      <button
                        data-on={found >= 0} data-chosen={chosen?.row === row && chosen.column === column}
                        aria-label={`Channel ${row + 1} to output ${column + 1}${found < 0 ? ', not joined' : `, at ${Math.round(gain * 100)}%`}`}
                        onClick={() => press(row, column)}
                      >{found >= 0 && <i style={{ opacity: 0.3 + 0.7 * gain }} />}</button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="rd-pc-foot">
        {point === null ? <span className="rd-pc-facts">Across the top are the outputs. Press a square to join a channel to one.</span> : (
          <>
            <span className="rd-pc-facts">Channel {point.inputChannel + 1} to output {point.outputChannel + 1}</span>
            <Slide value={point.gain} reads={`${Math.round(point.gain * 100)}%`} onChange={gain => onChange(outputs.map((entry, i) => i === index ? { ...entry, gain } : entry))} />
            <button className="rd-pc-chip" onClick={() => { onChange(outputs.filter((_, i) => i !== index)); setChosen(null) }}>Part them</button>
          </>
        )}
      </div>
    </Instrument>
  )
}

/** The audition's state, kept current. */
function useAudition(): AuditionState {
  const [state, setState] = useState(audition.current())
  useEffect(() => audition.subscribe(setState), [])
  return state
}

/** Hears the video's sound on the listening output, without firing the show. */
export function Hear({ cue }: { cue: VideoCue }) {
  const state = useAudition()
  const playing = state.playing !== null
  if (cue.filePath === '') return null
  return (
    <>
      <button
        className="rd-pc-chip" data-on={playing} aria-pressed={playing}
        title={playing ? 'Stop listening' : 'Hear its sound on the listening output, without running the cue'}
        onClick={() => { if (playing) audition.stop(); else audition.playCues([cue], useStore.getState().audioSettings) }}
      >{playing ? 'Stop' : 'Hear it'}</button>
      {state.refusal !== null && !playing && (
        <button className="rd-pc-chip rd-pc-chip-warn" title={plainly(state.refusal)} onClick={() => useNav.getState().openSheet('sound')}>Choose where to listen</button>
      )}
    </>
  )
}
